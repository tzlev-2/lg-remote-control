import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer as createHttpsServer } from 'node:https';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const [command, ...args] = process.argv.slice(2);
assert(command, 'Pass the app command and its arguments to the smoke test.');
const uiDir = fileURLToPath(new URL('../../webos-remote-ui/build/', import.meta.url));
const asset = (await readdir(uiDir, { recursive: true })).find((path) => path.includes('/immutable/') && path.endsWith('.js'));
assert(asset, 'Build the UI before running the smoke test.');

async function listen(server) {
  const ready = once(server, 'listening');
  server.listen(0, '127.0.0.1');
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
const tvsFile = join(dir, 'tvs.json');
let app;
let exited;
let imageServer;
try {
  await writeFile(tvsFile, JSON.stringify([{ name: 'Test display', ip: '127.0.0.1' }]));
  const key = join(dir, 'key.pem');
  const cert = join(dir, 'cert.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
    '-subj', '/CN=localhost', '-keyout', key, '-out', cert], { stdio: 'ignore' });
  imageServer = createHttpsServer({ key: await readFile(key), cert: await readFile(cert) }, (_request, response) => {
    response.writeHead(200, { 'content-type': 'image/png' });
    response.end(image);
  });
  const imagePort = await listen(imageServer);
  const reservation = createServer();
  const port = await listen(reservation);
  await close(reservation);
  app = spawn(command, args, {
    stdio: 'inherit',
    env: { ...process.env, PORT: String(port), MODULES: 'ui,webos', TVS_FILE: tvsFile, UI_DIR: uiDir }
  });
  exited = once(app, 'exit');
  // Surface spawn errors here even if startup is still retrying its HTTP probe.
  void exited.catch(() => {});
  const base = `http://127.0.0.1:${port}`;
  const tvs = await waitForApp(base, app);
  assert.equal(tvs.status, 200);
  assert.match(await tvs.text(), /Test display/);
  const request = (path) => fetch(base + path, { signal: AbortSignal.timeout(12_000) });

  const index = await request('/');
  assert.equal(index.status, 200);
  assert.match(index.headers.get('content-type'), /^text\/html\b/);
  await index.arrayBuffer();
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

  const proxied = await request(`/proxy?url=${encodeURIComponent(`https://127.0.0.1:${imagePort}/image`)}`);
  assert.equal(proxied.status, 200);
  assert.equal(proxied.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await proxied.arrayBuffer()), image);

  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws?targetUrl=invalid`, { handshakeTimeout: 5000 });
  try {
    const [code, reason] = await once(socket, 'close', { signal: AbortSignal.timeout(5000) });
    assert.equal(code, 1008);
    assert.equal(reason.toString(), 'target not allowed');
  } finally {
    socket.terminate();
  }
  console.log('Entry smoke passed: TV list, UI, manifest, immutable JS, missing asset, self-signed HTTPS image, and WebSocket close 1008.');
} finally {
  try {
    if (app && app.exitCode === null && app.signalCode === null) app.kill();
    if (exited) await exited;
  } finally {
    imageServer?.closeAllConnections();
    await close(imageServer);
    await rm(dir, { recursive: true, force: true });
  }
}
