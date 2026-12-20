import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFile, cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer as createHttpsServer } from 'node:https';
import { createServer } from 'node:net';
import { networkInterfaces, tmpdir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import WebSocket, { WebSocketServer } from 'ws';
import { startMediaServer } from './media-server-fixture.mjs';

const flags = new Set();
let commandIndex = 2;
while (['--portable', '--dlna', '--lg-dlna'].includes(process.argv[commandIndex])) {
  flags.add(process.argv[commandIndex++]);
}
const portable = flags.has('--portable');
const lgDlna = flags.has('--lg-dlna');
const dlna = flags.has('--dlna') || lgDlna;
const [command, ...args] = process.argv.slice(commandIndex);
assert(command, 'Pass the app command and its arguments to the smoke test.');
const uiDir = portable ? join(dirname(resolve(command)), 'ui') : fileURLToPath(new URL('../../webos-remote-ui/build/', import.meta.url));
const asset = (await readdir(uiDir, { recursive: true }))
  .map((path) => path.split(sep).join('/'))
  .find((path) => path.includes('/immutable/') && path.endsWith('.js'));
assert(asset, 'Build the UI before running the smoke test.');

async function listen(server, port = 0, host = '127.0.0.1') {
  const ready = once(server, 'listening');
  server.listen(port, host);
  await ready;
  return server.address().port;
}

async function close(server) {
  if (!server?.listening) return;
  await new Promise((resolve) => server.close(resolve));
}

async function waitForApp(base, app) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (app.exitCode !== null || app.signalCode !== null) throw new Error('The app exited during startup.');
    try {
      return await fetch(`${base}/api/tvs`, { signal: AbortSignal.timeout(250) });
    } catch {
      await delay(50);
    }
  }
  throw new Error('The app did not start in time.');
}

const dir = await mkdtemp(join(tmpdir(), 'lg-remote-entry-'));
const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR9sAAAAASUVORK5CYII=', 'base64');
const bundle = join(dir, 'release layout');
const tvsFile = portable ? join(bundle, 'data', 'tvs.json') : join(dir, 'tvs.json');
const pagesFile = join(dirname(tvsFile), 'pages.json');
const savedPages = [{ name: 'Example', url: 'https://example.com' }];
let app;
let exited;
let imageServer;
let tvHttps;
let tvServer;
let mediaServer;
try {
  const executable = portable ? join(bundle, basename(command)) : command;
  if (portable) {
    await mkdir(dirname(tvsFile), { recursive: true });
    await copyFile(command, executable);
    await cp(uiDir, join(bundle, 'ui'), { recursive: true });
  }
  const key = join(dir, 'key.pem');
  const cert = join(dir, 'cert.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
    '-subj', '/CN=localhost', '-keyout', key, '-out', cert], { stdio: 'ignore' });
  const credentials = { key: await readFile(key), cert: await readFile(cert) };
  imageServer = createHttpsServer(credentials, (_request, response) => {
    response.writeHead(200, { 'content-type': 'image/png' });
    response.end(image);
  });
  const imagePort = await listen(imageServer);
  tvHttps = createHttpsServer(credentials);
  tvServer = new WebSocketServer({ server: tvHttps });
  const toasts = [];
  const buttons = [];
  const powerSubscriptions = new Map();
  tvServer.on('connection', (tv, request) => {
    tv.on('error', () => tv.terminate());
    // The session API connects like a client of the TV: control socket at /, button socket at /pointer.
    if (request.url === '/pointer') return void tv.on('message', (message) => buttons.push(message.toString()));
    if (request.url === '/') {
      tv.on('message', (data) => {
        const message = JSON.parse(data.toString());
        if (message.type === 'register') {
          tv.send(JSON.stringify({ id: message.id, type: 'registered', payload: { 'client-key': message.payload['client-key'] } }));
          return;
        }
        if (message.type === 'subscribe' && message.uri.endsWith('/getPowerState')) {
          powerSubscriptions.set(tv, message.id);
          tv.once('close', () => powerSubscriptions.delete(tv));
          tv.send(JSON.stringify({ id: message.id, type: 'response', payload: { subscribed: true, state: 'Active' } }));
          return;
        }
        if (message.type === 'unsubscribe') {
          powerSubscriptions.delete(tv);
          return;
        }
        if (message.uri.endsWith('getPointerInputSocket')) {
          tv.send(JSON.stringify({ id: message.id, type: 'response', payload: { returnValue: true, socketPath: `wss://${request.socket.localAddress}:3001/pointer` } }));
          return;
        }
        if (message.uri.endsWith('createToast')) toasts.push(message.payload.message);
        tv.send(JSON.stringify({ id: message.id, type: 'response', payload: { returnValue: true } }));
      });
      return;
    }
    assert.equal(request.url, '/control?test=1');
    tv.on('message', (message) => {
      // Split the reply and interleave a control frame as an independent peer.
      tv.send('{"echo":', { fin: false });
      tv.ping('tv');
      tv.send(message.toString(), { fin: false });
      tv.send('}');
    });
  });
  // The app accepts WebOS targets only on ports 3000 and 3001.
  const tvInterfaces = Object.values(networkInterfaces()).flat().filter((address) =>
    address?.family === 'IPv4' && /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(address.address)
  );
  assert(tvInterfaces.length, 'The WebOS smoke fixture requires an existing private IPv4 interface.');
  if (dlna) {
    mediaServer = await startMediaServer(tvInterfaces.filter(({ internal }) => !internal).map(({ address }) => address), lgDlna);
    console.log('The DLNA fixture received local SSDP multicast on its test interface.');
  }
  const tvAddress = mediaServer?.address ?? tvInterfaces[0].address;
  await listen(tvHttps, 3001, tvAddress);
  await writeFile(tvsFile, JSON.stringify([{ name: 'Test display', ip: '127.0.0.1' }, { name: 'Session display', ip: tvAddress, udn: mediaServer?.renderer, 'client-key': 'smoke-key' }]));
  await writeFile(pagesFile, JSON.stringify(savedPages));
  const reservation = createServer();
  const port = await listen(reservation);
  await close(reservation);
  const env = { ...process.env, PORT: String(port), MODULES: dlna ? 'ui,webos,dlna' : 'ui,webos' };
  if (dlna) env.DLNA_INTERFACES = tvAddress;
  delete env.SCREEN_BASE_URL;
  if (portable) {
    delete env.UI_DIR;
    delete env.TVS_FILE;
    delete env.PRESETS_FILE;
    delete env.PAGES_FILE;
  } else {
    env.UI_DIR = uiDir;
    env.TVS_FILE = tvsFile;
    env.PAGES_FILE = pagesFile;
  }
  function launchApp(appEnv) {
    app = spawn(executable, args, { cwd: portable ? dir : undefined, stdio: 'inherit', env: appEnv });
    exited = once(app, 'exit');
    // Surface spawn errors here even if startup is still retrying its HTTP probe.
    void exited.catch(() => {});
  }
  launchApp(env);
  const base = `http://127.0.0.1:${port}`;
  const tvs = await waitForApp(base, app);
  assert.equal(tvs.status, 200);
  const tvsBody = await tvs.text();
  assert.match(tvsBody, /Test display/);
  assert.ok(JSON.parse(tvsBody).tvs.every(tv => tv.power), 'saved TVs expose power');
  const events = await fetch(`${base}/api/tvs/events`, { signal: AbortSignal.timeout(12_000) });
  assert.match(events.headers.get('content-type'), /^text\/event-stream/);
  const reader = events.body.getReader();
  const decoder = new TextDecoder();
  const states = new Map();
  let buffer = '';
  let sentStandby = false;
  try {
    while (states.get('Session display')?.state !== 'standby') {
      const { done, value } = await reader.read();
      assert.equal(done, false, 'Power event stream ended');
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split('\n\n');
      buffer = frames.pop();
      for (const frame of frames) {
        if (!frame.startsWith('event: power\n')) continue;
        const power = JSON.parse(frame.split('\ndata: ')[1]);
        states.set(power.id, power);
      }
      if (!sentStandby && states.get('Session display')?.state === 'on' && states.get('Test display')?.state === 'off') {
        assert.equal(states.get('Session display').paired, true);
        assert.equal(states.get('Test display').paired, false);
        assert.equal(powerSubscriptions.size, 1, 'Only the paired TV has a power subscription');
        for (const [socket, id] of powerSubscriptions) {
          socket.send(JSON.stringify({ id, type: 'response', payload: { state: 'Active Standby' } }));
        }
        sentStandby = true;
      }
    }
    assert.ok(sentStandby, 'A paired TV received a live standby update');
  } finally {
    await reader.cancel();
  }
  const request = (path) => fetch(base + path, { signal: AbortSignal.timeout(12_000) });
  if (mediaServer) {
    assert.equal(JSON.parse(tvsBody).music, true, 'DLNA playback must be enabled.');
    await mediaServer.waitForDiscovery(base);
    const playerEvents = await request('/api/players/Session%20display/events');
    assert.equal(playerEvents.status, 200);
    assert.match(playerEvents.headers.get('content-type'), /^text\/event-stream/);
    const playerReader = playerEvents.body.getReader();
    const playerDecoder = new TextDecoder();
    let playerBuffer = '';
    try {
      while (!playerBuffer.includes('\n\n')) {
        const { done, value } = await playerReader.read();
        assert.equal(done, false, 'Player event stream ended before its initial snapshot');
        playerBuffer += playerDecoder.decode(value, { stream: true });
      }
      const [first] = playerBuffer.split('\n\n');
      assert.match(first, /^data: /, 'The browser receives an unnamed SSE message');
      assert.deepEqual(JSON.parse(first.slice('data: '.length)), {
        stage: 'idle', phase: 'idle', current: null, position: 0, entries: []
      });
      console.log('Player SSE sent its initial idle snapshot.');
      const edit = async (command) => {
        const response = await fetch(base + '/api/players/Session%20display', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify(command), signal: AbortSignal.timeout(6000)
        });
        const reply = await response.text();
        assert.equal(response.status, 200, reply);
        return JSON.parse(reply);
      };
      const readPlayer = async () => {
        playerBuffer = playerBuffer.slice(playerBuffer.indexOf('\n\n') + 2);
        while (!playerBuffer.includes('\n\n')) {
          const { done, value } = await playerReader.read();
          assert.equal(done, false);
          playerBuffer += playerDecoder.decode(value, { stream: true });
        }
        return JSON.parse(playerBuffer.split('\n\n')[0].slice(6));
      };
      const nextState = async () => {
        const state = await readPlayer();
        assert.equal(state.phase, 'idle');
        assert.equal(state.stage, 'idle');
        return state.entries;
      };
      const target = { action: 'enqueue', server: mediaServer.id, folder: '0' };
      await edit({ ...target, items: Array.from({ length: 12 }, (_, i) => 'i' + i) });
      const firstTwelve = await nextState();
      assert.equal(firstTwelve.length, 12);
      assert.equal(firstTwelve[2].server, mediaServer.id);
      assert.equal(firstTwelve[2].item, 'i2');
      const added = await edit({ ...target, item: 'i12' });
      assert.equal(added.position, 13);
      assert.equal((await nextState())[12].title, 'Song 12');
      await edit({ action: 'undo', token: added.token });
      assert.deepEqual(await nextState(), firstTwelve);
      const removed = await edit({ action: 'remove', key: firstTwelve[3].key });
      assert.equal((await nextState()).length, 11);
      await edit({ action: 'undo', token: removed.token });
      assert.deepEqual(await nextState(), firstTwelve);
      await edit({ action: 'clear', expectedKeys: firstTwelve.map(({ key }) => key) });
      assert.deepEqual(await nextState(), []);
      assert.equal(mediaServer.playing, false);
      console.log('Offline queue, filtered enqueue, append, remove, undo and clear passed.');
      await edit({ ...target, action: 'play', items: ['i3', 'i5'], expectedKeys: [] });
      let live = await readPlayer();
      while (['checking', 'waking', 'finding', 'starting'].includes(live.stage)) live = await readPlayer();
      assert.equal(live.stage, 'done', JSON.stringify(live));
      assert.equal(mediaServer.playing, 'http://192.0.2.1/3.mp3');
      assert.deepEqual(live.entries.map(({ server, item, title }) => [server, item, title]), [
        [mediaServer.id, 'i3', 'Song 3'], [mediaServer.id, 'i5', 'Song 5']
      ]);
      await edit({ ...target, item: 'i7' });
      do { live = await readPlayer(); } while (live.entries.length === 2);
      assert.equal(live.entries[2].item, 'i7');
      await edit({ action: 'clear', expectedKeys: live.entries.map(({ key }) => key) });
      assert.equal(mediaServer.playing, false);
      console.log('Renderer started the selection, preserved the source IDs and stopped.');
    } finally {
      await playerReader.cancel();
    }
  }
  const pages = await fetch(`${base}/api/pages`);
  assert.equal(pages.status, 200);
  assert.deepEqual(await pages.json(), savedPages);

  // Compare the app's networkInterfaces() result to the Node process running the fixture.
  const screenBase = await request('/api/screen?tv=Session%20display');
  const screenBaseBody = await screenBase.json();
  assert.equal(screenBase.status, 200, `The app could not enumerate a matching IPv4 interface: ${JSON.stringify(screenBaseBody)}`);
  assert.deepEqual(screenBaseBody, { base: `http://${tvAddress}:${port}` });
  const screenPage = await request('/screen?text=Hello+%26+%3Cscript%3E%0A%D7%A9%D7%9C%D7%95%D7%9D&title=Example');
  assert.equal(screenPage.status, 200);
  assert.match(screenPage.headers.get('content-type'), /^text\/html\b/);
  assert.match(await screenPage.text(), /<title>Example<\/title>[\s\S]*Hello &amp; &lt;script&gt;\nשלום/);
  const launchMessage = { text: 'שלום & <בדיקה>\nLG screen check', title: 'Example & Test' };
  const encodedMessage = Buffer.from(JSON.stringify(launchMessage), 'utf8').toString('base64url');
  const launchedPage = await request(decodeURIComponent(`/screen?message=${encodedMessage}`));
  assert.equal(launchedPage.status, 200);
  assert.match(await launchedPage.text(), /<title>Example &amp; Test<\/title>[\s\S]*שלום &amp; &lt;בדיקה&gt;\nLG screen check/);

  const index = await request('/');
  assert.equal(index.status, 200);
  assert.match(index.headers.get('content-type'), /^text\/html\b/);
  await index.arrayBuffer();
  const shell = await readFile(join(uiDir, '200.html'), 'utf8');
  for (const path of ['/tv/Test%20display/remote', '/tv/uuid%3Atest/music/server/folder%2Fchild', '/settings/Test%20display']) {
    const response = await request(path);
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get('content-type'), /^text\/html\b/);
    assert.equal(await response.text(), shell, path);
  }
  const unknownApi = await request('/api/nope');
  assert.equal(unknownApi.status, 404);
  assert.match(unknownApi.headers.get('content-type'), /^application\/json\b/);
  await unknownApi.json();
  for (const path of ['/ws', '/tv/test/remote/missing.js']) {
    assert.equal((await request(path)).status, 404, path);
  }
  for (const path of ['/v2/tv/test/apps', '/v3/tv/test/apps']) {
    const response = await fetch(base + path, { redirect: 'manual' });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), '/');
  }
  const manifest = await request('/manifest.webmanifest');
  assert.equal(manifest.status, 200);
  assert.match(manifest.headers.get('content-type'), /^application\/manifest\+json\b/);
  assert.deepEqual(await manifest.json(), JSON.parse(await readFile(join(uiDir, 'manifest.webmanifest'), 'utf8')));
  const js = await request(`/${asset}`);
  assert.equal(js.status, 200);
  assert.equal(js.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  await js.arrayBuffer();
  const missing = await request('/__entry-smoke-missing__.js');
  assert.equal(missing.status, 404);
  await missing.arrayBuffer();

  const openapi = await request('/api/openapi.json');
  assert.equal(openapi.status, 200);
  const doc = await openapi.json();
  assert.equal(doc.openapi, '3.1.0');
  assert.ok(doc.paths['/api/sessions/{sid}'], 'the remote routes are described');
  if (dlna) {
    assert.ok(doc.paths['/api/players/{id}'], 'the player route is described when DLNA is enabled');
    console.log('DLNA smoke passed: music=true, GET /api/media found the fixture by UUID and name, and OpenAPI describes the player route.');
  } else {
    assert.equal(doc.paths['/api/players/{id}'], undefined, 'music is off, so its routes are not described');
  }
  const llms = await request('/llms.txt');
  assert.equal(llms.status, 200);
  assert.match(await llms.text(), /\(\/api\/docs\/pointer\)/);
  const guide = await request('/api/docs/pointer');
  assert.equal(guide.status, 200);
  assert.match(await guide.text(), /^# The pointer/);

  const proxied = await request(`/proxy?url=${encodeURIComponent(`https://127.0.0.1:${imagePort}/image`)}`);
  assert.equal(proxied.status, 200);
  assert.equal(proxied.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await proxied.arrayBuffer()), image);

  const target = encodeURIComponent(`wss://${tvAddress}:3001/control?test=1`);
  const browser = new WebSocket(`ws://127.0.0.1:${port}/ws?targetUrl=${target}`, { handshakeTimeout: 5000 });
  let stage = 'waiting for the WSS client to connect';
  try {
    try {
      const connected = await once(browser, 'message', { signal: AbortSignal.timeout(5000) });
      assert.deepEqual(JSON.parse(connected[0].toString()), { type: 'proxy_connected' });
      stage = 'waiting for the relayed WSS reply';
      const reply = once(browser, 'message', { signal: AbortSignal.timeout(5000) });
      browser.send('{"type":"probe",', { fin: false });
      browser.send('"value":"hello"}');
      assert.deepEqual(JSON.parse((await reply)[0].toString()), { echo: { type: 'probe', value: 'hello' } });
      stage = 'waiting for the browser-side pong';
      const pong = once(browser, 'pong', { signal: AbortSignal.timeout(5000) });
      browser.ping('browser');
      assert.equal((await pong)[0].toString(), 'browser');
      stage = 'waiting for the clean close handshake';
      const closed = once(browser, 'close', { signal: AbortSignal.timeout(5000) });
      browser.close(1000, 'done');
      const [code, reason] = await closed;
      assert.equal(code, 1000);
      assert.equal(reason.toString(), 'done');
    } catch (error) {
      throw new Error(stage, { cause: error });
    }
  } finally {
    browser.terminate();
  }

  const json = (path, method, body) => fetch(base + path, {
    method, body: body && JSON.stringify(body), headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(12_000)
  });
  const opened = await json('/api/tvs/Session%20display/sessions', 'POST');
  assert.equal(opened.status, 201, await opened.clone().text());
  const { session } = await opened.json();
  const toast = await json(`/api/sessions/${session}`, 'POST', { action: 'toast', message: 'smoke' });
  assert.deepEqual(await toast.json(), { ok: true });
  assert.deepEqual(toasts, ['smoke']);
  const press = await json(`/api/sessions/${session}`, 'POST', { action: 'press', name: 'HOME' });
  assert.deepEqual(await press.json(), { ok: true });
  const move = await json(`/api/sessions/${session}`, 'POST', { action: 'move', dx: 10, dy: -4 });
  assert.deepEqual(await move.json(), { ok: true });
  for (let attempt = 0; attempt < 50 && buttons.length < 2; attempt++) await delay(20);
  assert.deepEqual(buttons, ['type:button\nname:HOME\n\n', 'type:move\ndx:10\ndy:-4\ndown:0\n\n']);
  assert.equal((await json(`/api/sessions/${session}`, 'DELETE')).status, 200);

  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws?targetUrl=invalid`, { handshakeTimeout: 5000 });
  try {
    const [code, reason] = await once(socket, 'close', { signal: AbortSignal.timeout(5000) });
    assert.equal(code, 1008);
    assert.equal(reason.toString(), 'target not allowed');
  } finally {
    socket.terminate();
  }

  // Stop accepting TCP connections while the existing power WebSocket is still open.
  // A TV's Wi-Fi can disappear without sending a close frame.
  assert.equal(powerSubscriptions.size, 1);
  tvHttps.close();
  assert.equal(powerSubscriptions.size, 1);
  let powerAfterPortLoss;
  for (let attempt = 0; attempt < 65; attempt++) {
    const response = await request('/api/tvs');
    powerAfterPortLoss = (await response.json()).tvs.find(({ id }) => id === 'Session display').power;
    if (powerAfterPortLoss.state === 'off') break;
    await delay(250);
  }
  assert.equal(powerAfterPortLoss?.state, 'off', 'Power tracking recovers when the TV disappears without a close frame');
  console.log('Power smoke passed: SSAP standby and TCP loss with the control socket still open.');

  if (portable) {
    console.log('Relocated binary loaded the bundled UI and adjacent TV configuration without path overrides.');
    app.kill();
    await exited;
    const overridePort = await listen(reservation);
    await close(reservation);
    const overrideBase = new URL(base);
    overrideBase.port = String(overridePort);
    launchApp({ ...env, PORT: String(overridePort), SCREEN_BASE_URL: 'https://example.com/remote/' });
    const restarted = await waitForApp(overrideBase.origin, app);
    await restarted.arrayBuffer();
    const override = await fetch(new URL('/api/screen', overrideBase), { signal: AbortSignal.timeout(12_000) });
    assert.equal(override.status, 200);
    assert.deepEqual(await override.json(), { base: 'https://example.com/remote' });
  }
  console.log('Entry smoke passed: TV list, UI, manifest, immutable JS, missing asset, screen URL and HTML, API description and guides, self-signed HTTPS image, WSS relay round trip, ping/pong, agent session (toast, button and pointer move), and WebSocket closes 1000/1008.');
} finally {
  try {
    if (app && app.exitCode === null && app.signalCode === null) app.kill();
    if (exited) await exited;
  } finally {
    if (tvServer) {
      for (const tv of tvServer.clients) tv.terminate();
      tvServer.close();
    }
    imageServer?.closeAllConnections();
    await Promise.all([close(imageServer), close(tvHttps), mediaServer?.close()]);
    await rm(dir, { recursive: true, force: true });
  }
}
