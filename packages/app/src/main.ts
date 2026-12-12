import { fileURLToPath } from 'node:url';
import { join, normalize, resolve, sep } from 'node:path';
import { watch, type Watcher } from 'dlna.js';
import { Hono } from 'hono';
import { isAwake, wake } from 'wake-on-lan';
import { readConfig as parseConfig, type Config } from './config.ts';
import { images } from './images/server/routes.ts';
import { findDevice } from './media/index.ts';
import { media } from './media/server/routes.ts';
import { createPlayers } from './playback/index.ts';
import { playerRoutes } from './playback/server/routes.ts';
import type { Power } from './power/index.ts';
import { wol } from './power/server/routes.ts';
import { presetLoader } from './presets/io/store.ts';
import { presets } from './presets/server/routes.ts';
import { createRelay } from './remote/io/relay.ts';
import { createSessions } from './remote/io/sessions.ts';
import { remoteRoutes } from './remote/server/routes.ts';
import { sessionRoutes } from './remote/server/sessions.ts';
import type { Runtime } from './runtime/ports.ts';
import { findNeighbor, isPrivateIp, openTvs, tvId, tvTargets, type FindNeighbor, type Tv, type TvStore } from './tvs/index.ts';
import { listTvs } from './tvs/server/list.ts';
import { settings } from './tvs/server/settings.ts';

export function readConfig(env: Record<string, string | undefined>, root: string): Config {
  return parseConfig(env, root, resolve);
}

export interface Parts {
  config: Config;
  tvs: TvStore;
  /** בלי DLNA: null. */
  watcher: Watcher | null;
  /** בלי הדלקה מרחוק: null. */
  power: Power | null;
  neighbor?: FindNeighbor;
}

/** מחבר את המודולים הפעילים. כל מודול עובד גם כשהאחרים כבויים. */
export function createApp({ config, tvs, watcher, power, neighbor = findNeighbor }: Parts, runtime: Runtime) {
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

  app.route('/', listTvs(tvs, others, !!watcher, !!relay));
  app.route('/', settings(tvs, neighbor));
  if (relay) app.route('/', remoteRoutes(relay, runtime.upgradeWebSocket));
  if (sessions) app.route('/', sessionRoutes(sessions));
  if (power) app.route('/', wol(power, isPrivateIp));
  if (watcher && players) {
    app.route('/', media(watcher, runtime.compareMediaNames));
    app.route('/', playerRoutes(players));
    if (config.modules.has('presets')) app.route('/', presets(presetLoader(config.presetsFile), players, targets, idOf));
  }
  app.route('/', images(runtime.fetchImage, (host) =>
    tvs.all().some((tv) => tv.ip === host) || !!relay?.isOpen(host) || [...(watcher?.devices.values() ?? [])].some((device) => device.address === host)
  ));
  app.all('/api/*', (c) => c.json({ error: 'לא נמצא' }, 404));

  if (config.modules.has('ui')) {
    // כתובות הממשק בשרת הישן, למי ששמר קישור.
    for (const old of ['/v2', '/v2/*', '/v3', '/v3/*']) app.get(old, (c) => c.redirect('/'));
    app.get('*', async (c) => {
      let path: string;
      try {
        path = normalize(join(config.uiDir, decodeURIComponent(c.req.path)));
      } catch {
        return c.notFound();
      }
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

export async function start(runtime: Runtime) {
  const config = readConfig(process.env, fileURLToPath(new URL('../../../', import.meta.url)));
  const tvs = await openTvs(config.tvsFile);

  const watcher = config.modules.has('dlna')
    ? await watch({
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

  const app = createApp({ config, tvs, watcher, power: config.modules.has('wol') ? { wake, isAwake } : null }, runtime);

  process.on('unhandledRejection', (error) => console.error('שגיאה לא צפויה', error));

  console.log(`השרת פועל בפורט ${config.port}. מודולים: ${[...config.modules].join(', ')}`);
  return { port: config.port, app };
}
