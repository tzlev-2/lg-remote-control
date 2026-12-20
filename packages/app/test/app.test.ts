import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Device } from 'dlna.js';
import { addKey, takeKey } from '../src/remote/core/keys.ts';
import { fakeNetwork, NAS, settle } from './fake.ts';
import { replyGate } from './playback-fixture.ts';
import { createApp, readConfig } from '../src/main.ts';
import { createBunRuntime } from '../src/runtime/bun.ts';
import { createNodeRuntime } from '../src/runtime/node.ts';
import { images } from '../src/images/server/routes.ts';
import { parseWakeup } from '../src/tvs/core/dial.ts';
import { openTvs } from '../src/tvs/io/store.ts';
import { parseTvs, publicTv } from '../src/tvs/core/tvs.ts';
import { tvTarget } from '../src/remote/server/routes.ts';
import { compareMediaNames } from '../src/media/index.ts';

let dir: string;
beforeAll(async () => void (dir = await mkdtemp(join(tmpdir(), 'app-'))));
afterAll(() => rm(dir, { recursive: true }));

test.each([
  ['Bun', createBunRuntime],
  ['Node', createNodeRuntime],
] as const)('%s sorts media names with Hebrew collation and numeric digit runs', async (_name, createRuntime) => {
  const net = fakeNetwork();
  const server = await net.dlna.connect(NAS);
  const names = ['ABC', 'פרק 10', 'פרק 2', 'אבג', 'Episode 2 Part 10', 'episode 002 part 2', 'מלך 10', 'מלכ 2'];
  const devices = new Map(names.map((name, i) => {
    const id = `uuid:media-${i}`;
    return [id, new Device({ ...server.info, udn: id, name }, NAS, net.ports)];
  }));
  const watcher = { devices, search: async () => {}, close: async () => {} };
  const config = readConfig({ MODULES: 'dlna' }, dir);
  const tvs = await openTvs(join(dir, 'media-tvs.json'));
  const app = createApp({ config, tvs, watcher, power: null }, createRuntime());

  const response = await app.request('/api/media');
  expect(response.status).toBe(200);
  const listed = await response.json() as { name: string }[];
  expect(listed.map(({ name }) => name)).toEqual([
    'אבג', 'מלכ 2', 'מלך 10', 'פרק 2', 'פרק 10', 'ABC', 'episode 002 part 2', 'Episode 2 Part 10',
  ]);
});

test('the native comparator folds each final letter and compares large digit runs exactly', () => {
  expect(compareMediaNames('ךםןףץ', 'כמנפצ')).toBe(0);
  expect(compareMediaNames('Episode 0002', 'episode 2')).toBe(0);
  expect(compareMediaNames('Épisode 2', 'épisode 02')).toBe(0);
  expect(compareMediaNames('פרק 9007199254740992', 'פרק 9007199254740993')).toBeLessThan(0);
  expect(compareMediaNames('𐐀', '😀')).toBeLessThan(0);
});

async function setup({ on = true, listed = true, modules, maker }: { on?: boolean; listed?: boolean; modules?: string; maker?: string } = {}) {
  const tvsFile = join(dir, `${crypto.randomUUID()}.json`);
  await Bun.write(tvsFile, JSON.stringify(listed ? [{ name: 'Salon', ip: '10.0.0.5', 'mac-address': 'AA:BB:CC:00:00:05', wol_broadcast: '10.0.0.255', 'client-key': 'secret' }] : []));
  await Bun.write(join(dir, 'presets.json'), JSON.stringify({ p: { renderer: { macAddress: 'aa-bb-cc-00-00-05' }, mediaServer: { udn: 'nas', folder: { objectId: '0' } } } }));
  const net = fakeNetwork({ folderSize: 3, maker });
  const power = { on, log: [] as string[], async wake(mac: string, to?: string) { power.log.push(`${mac} ${to}`); power.on = true; }, isAwake: async () => power.on };
  const config = readConfig({ MODULES: modules, PRESETS_FILE: join(dir, 'presets.json'), UI_DIR: dir }, dir);
  const watcher = config.modules.has('dlna') ? await net.dlna.watch() : null;
  await settle();
  const tvs = await openTvs(tvsFile);
  const app = createApp({ config, tvs, watcher, power: config.modules.has('wol') ? power : null, neighbor: async () => ({ 'mac-address': 'AA:BB:CC:00:00:99', wol_broadcast: '10.0.0.255' }) }, createBunRuntime());
  const post = (path: string, body: object, headers = {}) => app.request(path, { method: 'POST', body: JSON.stringify(body), headers });
  const get = async (path: string) => (await app.request(path)).json() as any;
  return { app, net, power, tvs, tvsFile, post, get, watcher };
}

const until = async (check: () => boolean) => {
  for (let i = 0; i < 300 && !check(); i++) await Bun.sleep(10);
  expect(check()).toBe(true);
};

test('רשימת המסכים לא מגלה מפתחות', async () => {
  const { app } = await setup();
  const text = await (await app.request('/api/tvs')).text();
  expect(text).toContain('Salon');
  expect(text).not.toContain('secret');
});

test('נגן DLNA שאינו ברשימה מופיע בה', async () => {
  const { get, post, net } = await setup({ listed: false });
  expect((await get('/api/tvs')).tvs).toEqual([{ id: 'uuid:tv', name: 'TV <salon>', ip: '10.0.0.5', dlnaOnly: true }]);
  await post('/api/players/uuid:tv', { action: 'play', server: 'uuid:nas', folder: '0' });
  await until(() => net.tv.state === 'PLAYING');
});

test('שיר במסך כבוי: נדלק ומנגן מהשיר שנבחר', async () => {
  const { post, net, power } = await setup({ on: false });
  expect((await post('/api/players/Salon', { action: 'play', server: 'uuid:nas', folder: '0', item: 'i1' })).status).toBe(200);
  await until(() => net.tv.state === 'PLAYING');
  expect(net.tv.url).toBe('http://10.0.0.9/a1.mp3');
  expect(power.log).toEqual(['AA:BB:CC:00:00:05 10.0.0.255']);
}, 10_000);

test('האירועים מראים מה מתנגן', async () => {
  const { app, post, net } = await setup();
  await post('/api/players/Salon', { action: 'play', server: 'uuid:nas', folder: '0' });
  await until(() => net.tv.state === 'PLAYING');
  await net.clock.advance(1000);
  const reader = (await app.request('/api/players/Salon/events')).body!.getReader();
  const view = JSON.parse(new TextDecoder().decode((await reader.read()).value).replace('data: ', ''));
  expect(view).toMatchObject({ stage: 'done', phase: 'playing' });
  expect(view.entries.map((entry: any) => entry.title)).toEqual(['Song 0 & more', 'Song 1 & more', 'Song 2 & more']);
  await reader.cancel();
  expect((await post('/api/players/Salon', { action: 'pause' })).status).toBe(200);
  expect(net.tv.state).toBe('PAUSED_PLAYBACK');
  expect((await post('/api/players/Salon', { action: 'explode' })).status).toBe(400);
});

test('פריסט מנגן, ובפעם השנייה עוצר', async () => {
  const { app, net } = await setup();
  expect((await app.request('/api/play-preset/p')).status).toBe(200);
  expect(net.tv.state).toBe('PLAYING');
  expect((await app.request('/api/play-preset/p')).status).toBe(409);
  expect(net.tv.state).toBe('STOPPED');
  expect((await app.request('/api/play-preset/constructor')).status).toBe(404);
});

test('פריסט עם MAC מספרי מחזיר 404 כשאין מסכים', async () => {
  const tvsFile = join(dir, 'empty-tvs.json');
  const presetsFile = join(dir, 'numeric-mac-presets.json');
  await Bun.write(tvsFile, '[]');
  await Bun.write(presetsFile, JSON.stringify({
    p: { renderer: { macAddress: 123 }, mediaServer: { udn: 'nas', folder: { objectId: '0' } } }
  }));
  const config = readConfig({ MODULES: 'dlna,presets', PRESETS_FILE: presetsFile }, dir);
  const tvs = await openTvs(tvsFile);
  const watcher = { devices: new Map(), search: async () => {}, close: async () => {} };
  const app = createApp({ config, tvs, watcher, power: null }, createBunRuntime());

  const response = await app.request('/api/play-preset/p');
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: 'המסך של הפריסט לא נמצא ברשימת המסכים.' });
});

test('כל מודול עובד לבד', async () => {
  const remote = await setup({ modules: 'webos,wol' });
  expect(await remote.get('/api/tvs')).toMatchObject({ music: false, remote: true });
  expect((await remote.app.request('/api/media')).status).toBe(404);
  expect(await (await remote.post('/api/wake', { ipAddress: '10.0.0.5', dryRun: true })).json()).toEqual({ status: 'awake' });
  const music = await setup({ modules: 'dlna' });
  expect(await music.get('/api/tvs')).toMatchObject({ music: true, remote: false });
  expect((await music.post('/api/wake', {})).status).toBe(404);
  await music.post('/api/players/Salon', { action: 'play', server: 'uuid:nas', folder: '0' });
  await until(() => music.net.tv.state === 'PLAYING');
});

test('גישה רק למכשירים מוכרים', async () => {
  const { app, post } = await setup();
  for (const url of ['http://127.0.0.1/', 'http://10.0.0.77/', 'file:///etc/passwd', 'x']) {
    expect((await app.request(`/proxy?url=${encodeURIComponent(url)}`)).status).toBeGreaterThanOrEqual(400);
  }
  expect(tvTarget('wss://10.0.0.5:3001')).not.toBeNull();
  for (const bad of ['wss://example.com:3001', 'ws://127.0.0.1:3000', 'ws://10.0.0.5:22', 'http://10.0.0.5:3000', undefined]) expect(tvTarget(bad)).toBeNull();
  expect((await post('/api/wake', {}, { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
  await Bun.write(join(dir, '..', 'app-outside.txt'), 'x');
  expect((await app.request('/..%2fapp-outside.txt')).status).toBe(404);
  await rm(join(dir, '..', 'app-outside.txt'));
});

test('מפתח חיבור נשאר בשרת', async () => {
  const { tvs, tvsFile } = await setup();
  expect(JSON.parse(addKey('{"type":"register","payload":{"a":1}}', 'k')).payload).toEqual({ a: 1, 'client-key': 'k' });
  expect(addKey('{"type":"request"}', 'k')).toBe('{"type":"request"}');
  const taken = takeKey('{"type":"registered","payload":{"client-key":"new"}}');
  expect(taken.key).toBe('new');
  expect(taken.text).not.toContain('new');
  await tvs.saveKey('10.0.0.5', 'new');
  expect((await Bun.file(tvsFile).json())[0]).toMatchObject({ name: 'Salon', 'client-key': 'new', wol_broadcast: '10.0.0.255' });
});

test('רשימה מהשרת הישן: המפתח נקרא, ולא יוצא לדפדפן', async () => {
  const [tv] = parseTvs([{ name: 'Salon', ip: '10.0.0.5', 'secert-key': 'old' }]);
  expect(tv!['client-key']).toBe('old');
  expect(JSON.stringify(publicTv(tv!))).not.toContain('old');
  expect(parseTvs([{ name: 'Salon', ip: '10.0.0.5', 'secert-key': 'old', 'client-key': 'new' }])[0]!['client-key']).toBe('new');
});

test('קישור שמור לשרת הישן מגיע לממשק', async () => {
  const { app } = await setup();
  for (const path of ['/v2', '/v2/', '/v3/']) expect((await app.request(path)).headers.get('location')).toBe('/');
});

test('SPA routes use the fallback without swallowing reserved paths or missing assets', async () => {
  const { app } = await setup({ modules: 'ui,webos' });
  await Bun.write(join(dir, '200.html'), '<html>SPA shell</html>');
  const uiPaths = [
    '/tv/uuid%3Atest/remote',
    '/tv/name%2Fpart/remote/message',
    '/tv/test/music/server/folder%2Fchild',
    '/tv/test/music/server/chapter.1',
    '/settings/test',
    '/tv/test/apps/'
  ];
  for (const path of uiPaths) {
    const response = await app.request(path);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('<html>SPA shell</html>');
    expect(response.headers.get('cache-control')).toBe('no-cache');
  }
  for (const path of ['/ws', '/missing.js', '/tv/test/remote/missing.js', '/unknown', '/tv/test/remote/%ZZ', '/api/nope']) {
    expect((await app.request(path)).status).toBe(404);
  }
  expect((await app.request('/screen')).status).toBe(400);
  expect((await app.request('/proxy')).status).toBe(400);
  expect((await app.request('/api/nope')).headers.get('content-type')).toContain('application/json');
  await rm(join(dir, '200.html'));
});

test('צילום מסך בלי סוג קובץ מוצג, ותוכן אחר נחסם', async () => {
  // Bun.serve מוסיף סוג קובץ לבד, ולכן התשובה נכתבת ישירות.
  const bodies: Record<string, Uint8Array> = { '/a.jpg': new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), '/b': new TextEncoder().encode('<html>') };
  const tv = Bun.listen({
    hostname: '127.0.0.1',
    port: 0,
    socket: {
      data(socket, data) {
        const body = bodies[String(data).split(' ')[1]!]!;
        socket.write(`HTTP/1.1 200 OK\r\nContent-Length: ${body.length}\r\nConnection: close\r\n\r\n`);
        socket.end(body);
      }
    }
  });
  const app = images(createBunRuntime().fetchImage, (host) => host === '127.0.0.1');
  const load = (path: string) => app.request(`/proxy?url=${encodeURIComponent(`http://127.0.0.1:${tv.port}${path}`)}`);
  const picture = await load('/a.jpg');
  expect(picture.headers.get('content-type')).toBe('image/jpeg');
  expect((await picture.arrayBuffer()).byteLength).toBe(4);
  expect((await load('/b')).status).toBe(500);
  tv.stop(true);
});

test('מסך LG שאינו ברשימה מוצע לחיבור, ולא כנגן בלבד', async () => {
  const lg = await setup({ listed: false, maker: 'LG Electronics.' });
  expect(await lg.get('/api/tvs')).toMatchObject({ tvs: [], found: [{ id: 'uuid:tv', name: 'TV <salon>', ip: '10.0.0.5' }] });
  const listed = await setup({ maker: 'LG Electronics.' });
  expect((await listed.get('/api/tvs')).found).toEqual([]);
  // בלי מודול השלט אפשר רק לנגן בו.
  const music = await setup({ listed: false, maker: 'LG Electronics.', modules: 'dlna' });
  expect(await music.get('/api/tvs')).toMatchObject({ tvs: [{ id: 'uuid:tv', dlnaOnly: true }], found: [] });
});

test('הוספת מסך: שם ייחודי, ומסך שכתובתו השתנתה לא מוכפל', async () => {
  const { tvs, tvsFile } = await setup();
  await tvs.add({ name: 'Salon', ip: '10.0.0.6', 'mac-address': 'AA:BB:CC:00:00:06', 'client-key': 'b' });
  await tvs.add({ name: 'x', ip: '10.0.0.77', 'mac-address': 'aa-bb-cc-00-00-05', 'client-key': 'c' });
  expect((await Bun.file(tvsFile).json()).map((tv: any) => [tv.name, tv.ip, tv['client-key']])).toEqual([['Salon', '10.0.0.77', 'c'], ['Salon 2', '10.0.0.6', 'b']]);
});

test('פרטי ההדלקה של מסך שזוהה', () => {
  expect(parseWakeup('HTTP/1.1 200 OK\r\nST: x\r\nWAKEUP: MAC=aa:bb:cc:00:00:05;Timeout=60\r\n\r\n')).toBe('AA:BB:CC:00:00:05');
  expect(parseWakeup('HTTP/1.1 200 OK\r\nST: x\r\n\r\n')).toBeUndefined();
});

test('עריכת רשימת המסכים', async () => {
  const { app, post, get, tvsFile } = await setup();
  const send = async (method: string, path: string, body?: object, headers = {}) => (await app.request(path, { method, body: JSON.stringify(body), headers })).status;
  expect((await (await post('/api/tvs', { ip: '10.0.0.9', name: 'מרפסת/גג' })).json()) as any).toEqual({ id: 'מרפסת/גג' });
  expect((await post('/api/tvs', { ip: '10.0.0.9' })).status).toBe(409);
  for (const body of [{ ip: '8.8.8.8' }, { ip: '10.0.0.8', mac: 'x' }, { ip: '10.0.0.8', name: ' ' }]) expect((await post('/api/tvs', body)).status).toBe(400);

  const path = `/api/tvs/${encodeURIComponent('מרפסת/גג')}`;
  expect(await send('PATCH', path, { to: 0 })).toBe(200);
  expect(await send('PATCH', '/api/tvs/Salon', { name: 'סלון' })).toBe(200);
  expect(await send('PATCH', '/api/tvs/Salon', { name: '' })).toBe(400);
  expect(await send('PATCH', '/api/tvs/none', { name: 'x' })).toBe(404);
  expect((await get('/api/tvs')).tvs).toMatchObject([{ id: 'מרפסת/גג', 'mac-address': 'AA:BB:CC:00:00:99' }, { id: 'Salon', label: 'סלון' }]);
  expect((await Bun.file(tvsFile).json())[1]).toMatchObject({ name: 'Salon', 'client-key': 'secret' });

  expect(await send('DELETE', path, undefined, { 'sec-fetch-site': 'cross-site' })).toBe(403);
  expect(await send('DELETE', path)).toBe(200);
  expect(await Bun.file(tvsFile).json()).toHaveLength(1);
});

async function queueFixture(on: boolean) {
  const { app, post, net, power, watcher } = await setup({ on });
  const path = '/api/players/Salon';
  const edit = (action: string, extra: object = {}) => post(path, { action, server: 'uuid:nas', folder: '0', ...extra });
  const snapshot = async () => {
    const reader = (await app.request(path + '/events')).body!.getReader();
    try {
      return JSON.parse(new TextDecoder().decode((await reader.read()).value).slice(6)) as import('../src/contract/index.ts').PlayerView;
    } finally {
      await reader.cancel();
    }
  };
  const keys = async () => (await snapshot()).entries.map((item) => item.key);
  const titles = async () => (await snapshot()).entries.map((entry) => entry.title);
  return { edit, snapshot, keys, titles, net, power, watcher };
}

test('offline queue edits never wake the TV, and only the latest edit can be undone', async () => {
  const { edit, keys, titles, snapshot, net, power } = await queueFixture(false);
  for (const items of [[], ['i0', 'i0'], [42]]) expect((await edit('enqueue', { items })).status).toBe(400);
  expect((await edit('enqueue', { items: ['i0', 'absent'] })).status).toBe(404);
  const first = await (await edit('enqueue', { items: ['i0', 'i2'] })).json() as { token: string };
  const original = await keys();
  expect(await titles()).toEqual(['Song 0 & more', 'Song 2 & more']);
  const extra = await (await edit('enqueue', { item: 'i1' })).json() as { token: string; position: number };
  expect(extra.position).toBe(3);
  expect((await edit('undo', { token: first.token })).status).toBe(409);
  expect((await edit('clear', { expectedKeys: original })).status).toBe(409);
  expect((await edit('play', { expectedKeys: original })).status).toBe(409);
  expect((await edit('undo', { token: extra.token })).status).toBe(200);
  expect((await edit('undo', { token: extra.token })).status).toBe(409);
  expect(await keys()).toEqual(original);
  await edit('move', { key: original[1], to: 0 });
  const removed = await (await edit('remove', { key: original[0] })).json() as { token: string };
  expect(await keys()).toEqual([original[1]]);
  await edit('undo', { token: removed.token });
  expect(await keys()).toEqual([...original].reverse());
  expect(await snapshot()).toMatchObject({ stage: 'idle', phase: 'idle' });
  expect(power.log).toEqual([]);
  await edit('jump', { key: original[1] });
  await until(() => net.tv.state === 'PLAYING');
  expect(power.log).toHaveLength(1);
  expect(net.tv.url).toEndWith('/a2.mp3');
  expect(await titles()).toEqual(['Song 2 & more', 'Song 0 & more']);
}, 10_000);

test('filtered playback, live edits and append after stopping a twelve-song queue', async () => {
  const { edit, keys, titles, net, snapshot } = await queueFixture(true);
  await edit('play', { items: ['i1', 'i2'], expectedKeys: [] });
  await until(() => net.tv.state === 'PLAYING');
  await net.clock.advance(1000);
  expect(await titles()).toEqual(['Song 1 & more', 'Song 2 & more']);
  expect((await snapshot()).entries[0]).toMatchObject({ server: 'uuid:nas', item: 'i1' });
  const entry = (await keys())[1];
  const removed = await (await edit('remove', { key: entry })).json() as { token: string };
  expect(await titles()).toEqual(['Song 1 & more']);
  expect((await edit('undo', { token: removed.token })).status).toBe(200);
  expect(await titles()).toEqual(['Song 1 & more', 'Song 2 & more']);
  const added = await (await edit('enqueue', { items: ['i0', 'i2'] })).json() as { token: string };
  expect((await keys()).length).toBe(4);
  expect((await edit('undo', { token: added.token })).status).toBe(200);
  expect((await keys()).length).toBe(2);
  await edit('enqueue', { item: 'i0' });
  await Promise.all([edit('enqueue'), edit('enqueue'), edit('enqueue')]);
  const original = await keys();
  expect(original).toHaveLength(12);
  await edit('stop');
  expect(net.tv.state).toBe('STOPPED');
  const more = await (await edit('enqueue', { item: 'i2' })).json() as { position: number };
  expect(more.position).toBe(13);
  expect((await snapshot()).entries[12]).toMatchObject({ server: 'uuid:nas', item: 'i2' });
  expect((await keys()).slice(0, 12)).toEqual(original);
  expect((await snapshot()).phase).toBe('idle');
  expect(net.tv.state).toBe('STOPPED');
  await edit('jump', { key: (await keys())[12] });
  await until(() => net.tv.state === 'PLAYING');
  await net.clock.advance(1000);
  expect(net.tv.url).toEndWith('/a2.mp3');
  expect(await keys()).toHaveLength(13);
  expect((await edit('clear', { expectedKeys: await keys() })).status).toBe(200);
  expect(await keys()).toEqual([]);
  expect(net.tv.state).toBe('STOPPED');
});

test('a second play request keeps playing after the first renderer retry expires', async () => {
  const { edit, snapshot, net } = await queueFixture(true);
  net.tv.refuseOnce = 1;
  expect((await edit('play', { items: ['i0'] })).status).toBe(200);
  await net.clock.advance(599);
  expect((await snapshot()).stage).toBe('starting');
  expect((await edit('play', { items: ['i1'] })).status).toBe(200);
  await net.clock.advance(3000);
  expect(await snapshot()).toMatchObject({ stage: 'done', phase: 'playing', entries: [{ item: 'i1' }] });
  expect(net.tv.state).toBe('PLAYING');
  expect(net.tv.url).toEndWith('/a1.mp3');
  expect(net.tv.log).not.toContain('stop');
  expect((await edit('stop')).status).toBe(200);
  expect(net.tv.state).toBe('STOPPED');
});

test('a late Play rejection cannot overwrite a newer request for the same item in SSE', async () => {
  const { edit, snapshot, net, watcher } = await queueFixture(true);
  const gate = replyGate();
  const http = net.ports.http;
  let dispatched = 0;
  net.ports.http = async (call) => {
    const response = await http(call);
    if (call.headers?.SOAPAction?.endsWith('#Play"') && ++dispatched === 1) await gate.wait();
    return response;
  };
  try {
    expect((await edit('play', { items: ['i0'] })).status).toBe(200);
    await until(() => dispatched === 1);
    expect((await edit('play', { items: ['i0'] })).status).toBe(200);
    await settle();
    expect((await snapshot()).stage).toBe('starting');
    expect(dispatched).toBe(1);
    gate.respond('failure');
    await net.clock.advance(3000);
    expect(dispatched).toBe(2);
    expect(await snapshot()).toMatchObject({ stage: 'done', phase: 'playing', entries: [{ item: 'i0' }] });
    expect(net.tv.state).toBe('PLAYING');
    expect(net.tv.log).not.toContain('stop');
  } finally {
    gate.respond('success');
    await settle();
    try {
      await edit('stop');
    } finally {
      await watcher?.close();
    }
  }
});
