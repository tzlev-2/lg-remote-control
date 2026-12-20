import { createPresence } from './presence/io/tracker.ts';
import { presenceRoutes } from './presence/server/routes.ts';
import { fileURLToPath } from 'node:url';
import { join, normalize, resolve, sep } from 'node:path';
import { createDlna, nodePorts, type Watcher } from 'dlna.js';
import { Hono } from 'hono';
import { isAwake, wake } from 'wake-on-lan';
import { docsApi } from './api/core/api-doc.ts';
import { buildDocument } from './api/core/document.ts';
import { apiDocs } from './api/server/routes.ts';
import { readConfig as parseConfig, type Config } from './config.ts';
import { fallbackDocument, isUiNavigation, type ApiSection } from './contract/index.ts';
import { imagesApi } from './images/core/api-doc.ts';
import { images } from './images/server/routes.ts';
import { findDevice } from './media/index.ts';
import { dlnaHttp } from './media/io/dlna-http.ts';
import { mediaApi } from './media/core/api-doc.ts';
import { media } from './media/server/routes.ts';
import { pagesApi } from './pages/core/api-doc.ts';
import { pages } from './pages/server/routes.ts';
import { playbackApi } from './playback/core/api-doc.ts';
import { createPlayers } from './playback/index.ts';
import { playerRoutes } from './playback/server/routes.ts';
import { powerApi } from './power/core/api-doc.ts';
import type { Power } from './power/index.ts';
import { wol } from './power/server/routes.ts';
import { presetsApi } from './presets/core/api-doc.ts';
import { presetLoader } from './presets/io/store.ts';
import { presets } from './presets/server/routes.ts';
import { remoteApi } from './remote/core/api-doc.ts';
import { createRelay } from './remote/io/relay.ts';
import { createSessions } from './remote/io/sessions.ts';
import { remoteRoutes } from './remote/server/routes.ts';
import { sessionRoutes } from './remote/server/sessions.ts';
import type { Runtime } from './runtime/ports.ts';
import { screenApi } from './screen/core/api-doc.ts';
import { screen } from './screen/server/routes.ts';
import { findNeighbor, isPrivateIp, openTvs, tvId, tvTargets, type FindNeighbor, type Tv, type TvStore } from './tvs/index.ts';
import { tvsApi } from './tvs/core/api-doc.ts';
import { listTvs } from './tvs/server/list.ts';
import { settings } from './tvs/server/settings.ts';

export function readConfig(env: Record<string, string | undefined>, root: string): Config {
  return parseConfig(env, root, resolve);
}

/** The API description of the features that are on, in the order of the routes. */
export function apiSections(on: { remote: boolean; power: boolean; music: boolean; presets: boolean; ui: boolean }): ApiSection[] {
  return [
    docsApi,
    tvsApi,
    ...(on.remote ? [remoteApi] : []),
    ...(on.power ? [powerApi] : []),
    ...(on.music ? [mediaApi, playbackApi] : []),
    ...(on.music && on.presets ? [presetsApi] : []),
    ...(on.ui ? [pagesApi, screenApi] : []),
    imagesApi
  ];
}

export interface Parts {
  config: Config;
  tvs: TvStore;
  /** בלי DLNA: null. */
  watcher: Watcher | null;
  /** בלי הדלקה מרחוק: null. */
  power: Power | null;
  neighbor?: FindNeighbor;
  presence?: ReturnType<typeof createPresence>;
}

/** מחבר את המודולים הפעילים. כל מודול עובד גם כשהאחרים כבויים. */
export function createApp({ config, tvs, watcher, power, neighbor = findNeighbor, presence }: Parts, runtime: Runtime) {
  const app = new Hono();
  const targets = () => tvTargets(tvs.all(), watcher?.devices.values() ?? []);
  const idOf = (tv: Tv) => tvId(tvs.all(), tv);
  const players = watcher
    ? createPlayers((id) => targets().find((item) => idOf(item.tv) === id)?.tv, watcher, power, (id) => findDevice(watcher, id))
    : null;
  const others = () => watcher ? targets().filter((item) => item.dlnaOnly) : [];
  const relay = config.modules.has('webos')
    ? createRelay<Tv>(runtime.connectTv, {
        isKnown: (ip) => tvs.all().some((tv) => tv.ip === ip),
        keyFor: (ip) => tvs.all().find((tv) => tv.ip === ip)?.['client-key'],
        saveKey: (ip, key) => tvs.saveKey(ip, key),
        addWithKey: (tv, key) => tvs.add({ ...tv, 'client-key': key })
      }, async (ip) => {
        const tv = others().find((item) => item.lg && item.tv.ip === ip)?.tv;
        return tv && { name: tv.name, ip, ...(await neighbor(ip)) };
      })
    : null;
  const sessions = config.modules.has('webos')
    ? createSessions(runtime.connectTv, {
        find: (id) => {
          const tv = tvs.all().find((item) => tvId(tvs.all(), item) === id);
          return tv && { ip: tv.ip, key: tv['client-key'] };
        },
        saveKey: (ip, key) => tvs.saveKey(ip, key)
      })
    : null;

  app.use('/api/*', async (c, next) => {
    // דף באתר אחר לא יכול לשלוח פקודות למסך.
    if (c.req.method !== 'GET' && c.req.header('sec-fetch-site') === 'cross-site') return c.json({ error: 'forbidden' }, 403);
    await next();
  });

  app.route('/', presenceRoutes(presence?.all, presence?.subscribe));
  app.route('/', listTvs(tvs, others, !!watcher, !!relay, presence?.get));
  app.route('/', settings(tvs, neighbor));
  app.use('/ws', async (c, next) => {
    if (c.req.header('upgrade')?.toLowerCase() !== 'websocket') return c.notFound();
    await next();
  });
  if (relay) app.route('/', remoteRoutes(relay, runtime.upgradeWebSocket));
  if (sessions) app.route('/', sessionRoutes(sessions));
  if (power) app.route('/', wol(power, isPrivateIp));
  if (watcher && players) {
    app.route('/', media(watcher, runtime.compareMediaNames));
    app.route('/', playerRoutes(players));
    if (config.modules.has('presets')) app.route('/', presets(presetLoader(config.presetsFile), players, targets, idOf));
  }
  const ui = config.modules.has('ui');
  if (ui) {
    app.route('/', pages(() => runtime.readTextFile(config.pagesFile)));
    app.route('/', screen({
      baseUrl: config.screenBaseUrl,
      port: config.port,
      findTvIp: (id) => targets().find(({ tv }) => idOf(tv) === id)?.tv.ip,
      networkInterfaces: runtime.networkInterfaces
    }));
  }
  app.route('/', images(runtime.fetchImage, (host) =>
    tvs.all().some((tv) => tv.ip === host) || !!relay?.isOpen(host) || [...(watcher?.devices.values() ?? [])].some((device) => device.address === host)
  ));
  const on = { remote: !!sessions, power: !!power, music: !!(watcher && players), presets: config.modules.has('presets'), ui };
  app.route('/', apiDocs(buildDocument(apiSections(on))));
  app.all('/api/*', (c) => c.json({ error: 'לא נמצא' }, 404));

  if (ui) {
    // כתובות הממשק בשרת הישן, למי ששמר קישור.
    for (const old of ['/v2', '/v2/*', '/v3', '/v3/*']) app.get(old, (c) => c.redirect('/'));
    app.get('*', async (c) => {
      const requestPath = c.req.path;
      let decodedPath: string;
      try {
        decodedPath = decodeURIComponent(requestPath);
      } catch {
        return c.notFound();
      }
      // Match the route before using its decoded path as a file name. An ID can contain an encoded slash.
      if (requestPath !== '/' && isUiNavigation(requestPath)) {
        const response = await runtime.readStaticFile(join(config.uiDir, fallbackDocument));
        if (!response) return c.notFound();
        response.headers.set('cache-control', 'no-cache');
        return response;
      }
      const path = normalize(join(config.uiDir, decodedPath));
      if (path !== config.uiDir && !path.startsWith(config.uiDir + sep)) return c.notFound();
      const response = await runtime.readStaticFile(/[/\\]$/.test(path) || path === config.uiDir ? join(path, 'index.html') : path);
      if (!response) return c.notFound();
      const lasting = c.req.path.includes('/immutable/');
      response.headers.set('cache-control', lasting ? 'public, max-age=31536000, immutable' : 'no-cache');
      return response;
    });
  }
  return app;
}

export async function start(runtime: Runtime, config = readConfig(process.env, fileURLToPath(new URL('../../../', import.meta.url)))) {
  const tvs = await openTvs(config.tvsFile);

  const watcher = config.modules.has('dlna')
    ? await createDlna({ ...nodePorts, http: dlnaHttp }).watch({
        interfaces: config.interfaces,
        onFound: (device) => console.log(`+ ${device.name} (${device.address})`),
        onLost: (device) => console.log(`- ${device.name} (${device.address})`),
        onError: (error) => console.warn(String(error))
      }).catch((error) => {
        // תקלה ב־DLNA לא משביתה את השלט.
        console.error('DLNA לא פועל:', error);
        return null;
      })
    : null;

  const presence = createPresence(() => tvs.all(), runtime.probeTcp, runtime.connectTv);
  const app = createApp({ config, tvs, watcher, power: config.modules.has('wol') ? { wake, isAwake } : null, presence }, runtime);
  process.once('exit', () => presence.close());

  process.on('unhandledRejection', (error) => console.error('שגיאה לא צפויה', error));

  console.log(`השרת פועל בפורט ${config.port}. מודולים: ${[...config.modules].join(', ')}`);
  return { port: config.port, app, close: () => presence.close() };
}
