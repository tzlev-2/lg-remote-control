/** שרת בדיקות: מגיש את ה-build בשורש ומדמה את proxy-server ואת המסך. הרצה: bun e2e/mock-server.ts */
import { join } from 'node:path';
import { fallbackDocument, isUiNavigation } from 'app/contract';

const build = join(import.meta.dir, '..', 'build');
const initialApps = [
  { id: 'example.video', title: 'Video', icon: 'http://192.0.2.42/icons/video.png' },
  { id: 'example.radio', title: 'רדיו' },
  { id: 'example.photos', title: 'Photos', icon: 'http://192.0.2.42/icons/broken.png' }
];
const initialLaunchPoints = [
  { id: 'example.video', lptype: 'bookmark', title: 'Video shortcut', params: { target: 'https://example.com/episode' } },
  { id: 'example.video', lptype: 'default', title: 'Video', icon: 'http://192.0.2.42/icons/video.png', largeIcon: 'http://192.0.2.42/icons/video-large.png' },
  { id: 'example.radio', lptype: 'default', title: 'רדיו' },
  { id: 'example.photos', lptype: 'default', title: 'Photos', icon: 'http://192.0.2.42/icons/photos.png' },
  { id: 'example.video', lptype: 'default', title: 'Duplicate video' }
];
const appDefaults = { music: true, apps: initialApps, appsDelay: 0, appsFailed: false, launchPoints: initialLaunchPoints, launchPointsFailed: false, foregroundAppId: 'example.video' };
const pagesDefaults = { pages: [{ name: 'Example', url: 'https://example.com/saved' }], pagesFailed: false };
const screenDefaults = { screenDelay: 0, screenError: '' };
const browserDefaults = { launchDelay: 0, launchFailed: false, closeDelay: 0, closeFailed: false, browserForegroundDelay: 0, foregroundDelay: 0, toastFailed: false };
const browserId = 'com.webos.app.browser';
const tv = { presence: null as null | { state: 'on' | 'off' | 'standby' | 'screenOff'; paired: boolean }, on: true, stage: 'idle', player: null as null | { entries: number[]; current: number; phase: string; failure?: string }, checkDelay: 0, dropOnPowerOff: false, reject: false, prompt: false, volume: 12, muted: false, log: [] as string[], found: false, paired: false, ...appDefaults, ...pagesDefaults, ...screenDefaults, ...browserDefaults };
const songs = ['לכה דודי', 'שלום עליכם', 'מנוחה ושמחה', 'יום זה לישראל'];
let undo: { token: string; player: typeof tv.player } | undefined;
const powerStreams = new Set<ReadableStreamDefaultController<Uint8Array>>();
const powerEvent = () => `event: power\ndata: ${JSON.stringify({ id: 'example-living-room', ...tv.presence, since: new Date().toISOString() })}\n\n`;
const sockets = new Set<Bun.ServerWebSocket<{ target: string }>>();

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540"><rect width="960" height="540" fill="#24566b"/><circle cx="700" cy="150" r="70" fill="#f2c14e"/><path d="M0 420l260-190 210 150 170-110 320 220v50H0z" fill="#12313d"/></svg>`;
interface Item { name: string; label?: string; ip: string; 'mac-address'?: string; wol_broadcast?: string; 'client-key'?: string }
const initial: Item[] = [
  { name: 'example-basement', label: 'מסך לדוגמה', ip: '192.0.2.41', 'mac-address': 'AA:BB:CC:00:00:41', 'client-key': 'k41' },
  { name: 'example-living-room', label: 'מסך משפחתי', ip: '192.0.2.42', 'mac-address': 'AA:BB:CC:00:00:42', wol_broadcast: '192.0.2.255', 'client-key': 'k42' },
  { name: 'example-bedroom', label: 'מסך חדר שינה', ip: '192.0.2.43', 'mac-address': 'AA:BB:CC:00:00:43', 'client-key': 'k43' }
];
let list = [...initial];
let fixture = 0;

Bun.serve<{ target: string }, never>({
  port: Number(process.env.PORT ?? 4180),
  idleTimeout: 60,
  async fetch(request, server) {
    const url = new URL(request.url);
    if (url.pathname === '/mock') {
      if (request.method === 'POST') {
        const body = (await request.json()) as Partial<typeof tv> & { drop?: boolean; dropButtons?: boolean; reset?: boolean };
        if (body.drop) for (const socket of sockets) socket.close();
        delete body.drop;
        if (body.dropButtons) for (const socket of sockets) if (socket.data.target.includes('pointer')) socket.close();
        delete body.dropButtons;
        if (body.reset) {
          fixture++;
          undo = undefined;
          list = [...initial];
          tv.presence = null;
          Object.assign(tv, appDefaults, pagesDefaults, screenDefaults, browserDefaults);
        }
        delete body.reset;
        Object.assign(tv, body);
        if (tv.presence) for (const stream of powerStreams) { try { stream.enqueue(new TextEncoder().encode(powerEvent())); } catch { powerStreams.delete(stream); } }
      }
      return Response.json(tv);
    }
    if (url.pathname === '/ws') {
      return server.upgrade(request, { data: { target: url.searchParams.get('targetUrl') ?? '' } })
        ? undefined
        : new Response('upgrade', { status: 400 });
    }
    if (url.pathname === '/api/wake') {
      const body = (await request.json()) as { dryRun?: boolean; broadcast?: string };
      if (!body.dryRun) {
        tv.log.push(`wake ${body.broadcast ?? 'default'}`);
        await Bun.sleep(400);
        tv.on = true;
      } else await Bun.sleep(tv.checkDelay);
      return Response.json({ status: tv.on ? 'awake' : 'offline' });
    }
    if (url.pathname === '/proxy') {
      if (url.searchParams.get('url') === initialApps[2].icon) return new Response(null, { status: 404 });
      return new Response(svg, { headers: { 'content-type': 'image/svg+xml' } });
    }
    if (url.pathname === '/api/tvs/events') {
      let controller: ReadableStreamDefaultController<Uint8Array>;
      return new Response(new ReadableStream({ start(c) { controller = c; powerStreams.add(c); if (tv.presence) c.enqueue(new TextEncoder().encode(powerEvent())); }, cancel() { powerStreams.delete(controller); } }), { headers: { 'content-type': 'text/event-stream' } });
    }
    if (url.pathname === '/api/tvs' && request.method === 'POST') {
      const body = (await request.json()) as { ip: string; name?: string };
      if (list.some((item) => item.ip === body.ip)) return Response.json({ error: 'המסך כבר ברשימה.' }, { status: 409 });
      list.push({ name: body.name ?? body.ip, ip: body.ip });
      return Response.json({ id: body.name ?? body.ip });
    }
    if (url.pathname.startsWith('/api/tvs/')) {
      const item = list.find((tv) => tv.name === decodeURIComponent(url.pathname.slice(9)))!;
      const rest = list.filter((tv) => tv !== item);
      if (request.method === 'DELETE') list = rest;
      else {
        const body = (await request.json()) as { name?: string; to?: number };
        if (body.name) list = list.map((tv) => (tv === item ? { ...tv, label: body.name } : tv));
        if (body.to !== undefined) list = rest.toSpliced(body.to, 0, item);
      }
      return Response.json({ ok: true });
    }
    if (url.pathname === '/api/tvs') {
      const tvs = list.map(({ 'client-key': _, ...item }) => ({ id: item.name, ...item, ...(tv.presence && item.name === 'example-living-room' ? { power: { ...tv.presence, since: new Date().toISOString() } } : {}) }));
      const fresh = { name: 'LG Bedroom', ip: '192.0.2.44' } as Item;
      if (tv.paired) tvs.push({ id: fresh.name, ...fresh, 'mac-address': 'AA:BB:CC:00:00:44' });
      const found = tv.found && !tv.paired ? [{ id: 'uuid:lg', ...fresh }] : [];
      return Response.json({ music: tv.music, remote: true, found, tvs: [...tvs, { id: 'uuid:kodi', name: 'Kodi', ip: '192.0.2.50', dlnaOnly: true }] });
    }
    if (url.pathname === '/api/pages') {
      return tv.pagesFailed ? Response.json({ error: 'invalid file' }, { status: 500 }) : Response.json(tv.pages);
    }
    if (url.pathname === '/api/screen') {
      tv.log.push(`screen base ${url.searchParams.get('tv')}`);
      if (tv.screenDelay) {
        await Bun.sleep(tv.screenDelay);
        tv.log.push('screen base settled');
      }
      return tv.screenError
        ? Response.json({ error: tv.screenError }, { status: 503 })
        : Response.json({ base: 'http://192.0.2.10:3006/remote' });
    }
    if (url.pathname === '/api/media') return Response.json([{ id: 'nas', name: 'סרטונים' }]);
    if (url.pathname === '/api/media/nas/items') {
      if (url.searchParams.get('folder') === '0') return Response.json([{ id: 'f', title: 'שירי שבת', kind: 'folder', playable: false }]);
      return Response.json(songs.map((title, i) => ({ id: `s${i}`, title, kind: 'video', duration: 200, playable: true })));
    }
    if (url.pathname.startsWith('/api/players/') && url.pathname.endsWith('/events')) {
      let timer: ReturnType<typeof setInterval>;
      const stream = new ReadableStream({
        start(controller) {
          let sent = '';
          timer = setInterval(() => {
            const entries = tv.player?.entries ?? [];
            const view = JSON.stringify({
              stage: tv.stage, phase: tv.player?.phase ?? 'idle', current: tv.player?.current ?? null, position: 42, duration: 200,
              entries: entries.map((i) => ({ key: i, server: 'nas', item: 's' + i % songs.length, title: songs[i % songs.length], duration: 200 })), ...(tv.stage === 'failed' && { failure: tv.player?.failure ?? 'noWake' })
            });
            if (view !== sent) controller.enqueue(`data: ${(sent = view)}\n\n`);
          }, 30);
        },
        cancel: () => clearInterval(timer)
      });
      return new Response(stream, { headers: { 'content-type': 'text/event-stream' } });
    }
    if (url.pathname.startsWith('/api/players/')) {
      const body = (await request.json()) as { action: string; items?: string[]; token?: string; item?: string; key?: number; to?: number };
      tv.log.push(`${decodeURIComponent(url.pathname.split('/').at(-1)!)} ${body.action} ${body.item ?? body.key ?? ''}`.trim());
      const index = Number(body.item?.slice(1) ?? 0);
      const selection = body.items?.map((id) => Number(id.slice(1))) ?? (body.item ? [index] : songs.map((_, i) => i));
      if (body.action === 'undo') {
        if (!undo || undo.token !== body.token) return Response.json({ ok: false }, { status: 409 });
        tv.player = undo.player;
        undo = undefined;
      } else if (body.action === 'enqueue' || body.action === 'remove') {
        undo = { token: crypto.randomUUID(), player: structuredClone(tv.player) };
        tv.player ??= { entries: [], current: -1, phase: 'idle' };
        const position = tv.player.entries.length + 1;
        if (body.action === 'remove') tv.player.entries = tv.player.entries.filter((key) => key !== body.key);
        else {
          const base = Math.ceil((Math.max(-1, ...tv.player.entries) + 1) / songs.length) * songs.length;
          tv.player.entries.push(...selection.map((i) => i + base));
        }
        return Response.json({ ok: true, token: undo.token, position });
      } else if (body.action === 'clear') {
        tv.player = null;
        tv.stage = 'idle';
      } else if (body.action === 'play' || body.action === 'jump') {
        if (!tv.on && !url.pathname.includes('kodi')) {
          tv.stage = 'waking';
          await Bun.sleep(600);
          tv.on = true;
          tv.stage = 'starting';
          await Bun.sleep(200);
        }
        tv.stage = 'done';
        const entries = body.action === 'jump' ? tv.player!.entries : selection;
        tv.player = { entries, current: body.key ?? entries[0]!, phase: 'playing' };
      } else if (tv.player) {
        if (body.action === 'pause') tv.player.phase = 'paused';
        if (body.action === 'resume') tv.player.phase = 'playing';
        if (body.action === 'next') tv.player.current = tv.player.entries[tv.player.entries.indexOf(tv.player.current) + 1]!;
        if (body.action === 'stop') tv.player.phase = 'idle';
        if (body.action === 'move') {
          const rest = tv.player.entries.filter((key) => key !== body.key);
          tv.player.entries = rest.toSpliced(body.to!, 0, body.key!);
        }
      }
      return Response.json({ ok: true });
    }
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return Response.json({ error: 'not found' }, { status: 404 });
    }
    if (/^\/v[23](?:\/|$)/.test(url.pathname)) return Response.redirect(new URL('/', url), 302);
    if (request.method === 'GET' || request.method === 'HEAD') {
      const path = url.pathname.slice(1) || 'index.html';
      if (path.split('/').every((part) => part !== '.' && part !== '..' && !part.includes('\\'))) {
        const file = Bun.file(join(build, path));
        if (await file.exists()) return new Response(file);
      }
      if (isUiNavigation(url.pathname)) {
        return new Response(Bun.file(join(build, fallbackDocument)), { headers: { 'cache-control': 'no-cache', 'x-mock-navigation': url.pathname } });
      }
    }
    return new Response('not found', { status: 404 });
  },
  websocket: {
    open(ws) {
      sockets.add(ws);
      if (!tv.on) ws.close();
      else setTimeout(() => ws.send('{"type":"proxy_connected"}'), 80);
    },
    close(ws) {
      sockets.delete(ws);
    },
    message(ws, data) {
      const text = String(data);
      if (ws.data.target.includes('pointer')) {
        tv.log.push(text.match(/name:(\w+)/)?.[1] ?? text);
        return;
      }
      const message = JSON.parse(text);
      // השרת האמיתי שולח כל הודעה פעמיים.
      const reply = (body: object) => {
        const raw = JSON.stringify({ id: message.id, ...body });
        ws.send(raw);
        ws.send(raw);
      };
      if (message.type === 'register') {
        // המפתח נמצא בשרת.
        tv.log.push(`register ${message.payload['client-key'] ?? list.find((item) => ws.data.target.includes(item.ip))?.['client-key']}`);
        if (tv.reject) return reply({ type: 'error', error: '403 rejected' });
        const registered = () => {
          if (ws.data.target.includes('192.0.2.44')) tv.paired = true;
          reply({ type: 'registered', payload: { 'client-key': 'stored' } });
        };
        if (!tv.prompt) return registered();
        reply({ type: 'response', payload: { pairingType: 'PROMPT' } });
        setTimeout(registered, 1500);
        return;
      }
      const uri = message.uri.replace('ssap://', '');
      const later = (delay: number, done: () => void, label: string) => {
        if (!delay) {
          done();
          return;
        }
        const startedIn = fixture;
        setTimeout(() => {
          if (fixture !== startedIn) return;
          if (ws.readyState === WebSocket.OPEN) done();
          tv.log.push(`${label} settled`);
        }, delay);
      };
      if (uri === 'system.launcher/launch' || uri === 'system.launcher/close') {
        tv.log.push(`${uri} ${JSON.stringify(message.payload)}`);
        if (message.payload.id !== browserId) return reply({ type: 'response', payload: { returnValue: true } });
        const launch = uri === 'system.launcher/launch';
        const failed = launch ? tv.launchFailed : tv.closeFailed;
        if (launch && !failed) {
          later(tv.browserForegroundDelay, () => { tv.foregroundAppId = browserId; }, 'browser foreground');
        }
        later(launch ? tv.launchDelay : tv.closeDelay, () => {
          if (!launch && !failed && tv.foregroundAppId === browserId) tv.foregroundAppId = 'example.video';
          reply({ type: 'response', payload: { returnValue: !failed } });
        }, launch ? 'launch' : 'close');
        return;
      }
      if (uri !== 'audio/getVolume') tv.log.push(message.payload?.text ?? message.payload?.message ?? uri);
      if (uri === 'system.notifications/createToast' && tv.toastFailed) {
        return reply({ type: 'response', payload: { returnValue: false } });
      }
      if (uri === 'com.webos.applicationManager/listLaunchPoints') {
        const payload = tv.launchPointsFailed ? { returnValue: false } : { returnValue: true, launchPoints: tv.launchPoints };
        return reply({ type: 'response', payload });
      }
      if (uri === 'com.webos.applicationManager/listApps') {
        const payload = tv.appsFailed ? { returnValue: false } : { returnValue: true, apps: tv.apps };
        const send = () => {
          if (ws.readyState === WebSocket.OPEN) reply({ type: 'response', payload });
        };
        if (tv.appsDelay) {
          const startedIn = fixture;
          setTimeout(() => {
            if (fixture !== startedIn) return;
            send();
            tv.log.push('listApps settled');
          }, tv.appsDelay);
        } else send();
        return;
      }
      if (uri === 'com.webos.applicationManager/getForegroundAppInfo') {
        const appId = tv.foregroundAppId;
        later(tv.foregroundDelay, () => reply({ type: 'response', payload: { returnValue: true, appId } }), 'foreground');
        return;
      }
      if (uri === 'audio/volumeUp') tv.volume++;
      if (uri === 'audio/volumeDown') tv.volume--;
      if (uri === 'audio/setMute') tv.muted = message.payload.mute;
      if (uri === 'system/turnOff') {
        tv.on = false;
        if (tv.dropOnPowerOff) {
          for (const socket of sockets) socket.close();
          return;
        }
      }
      const payload = uri.endsWith('getPointerInputSocket')
        ? { socketPath: 'wss://tv/pointer' }
        : uri === 'tv/executeOneShot'
          ? { imageUri: 'http://tv/shot.jpg' }
          : uri === 'audio/getVolume'
            ? { volumeStatus: { volume: tv.volume, muteStatus: tv.muted } }
            : { returnValue: true };
      reply({ type: 'response', payload });
      if (uri === 'system/turnOff') setTimeout(() => sockets.forEach((socket) => socket.close()), 150);
    }
  }
});
