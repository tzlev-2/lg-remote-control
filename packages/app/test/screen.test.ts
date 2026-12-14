import { expect, test } from 'bun:test';
import { encodeScreenMessage, SCREEN_MESSAGE_PARAMETER, SCREEN_TEXT_LIMIT, SCREEN_TITLE_LIMIT } from '../src/contract/index.ts';
import { createApp, readConfig } from '../src/main.ts';
import { createBunRuntime } from '../src/runtime/bun.ts';
import { createNodeRuntime } from '../src/runtime/node.ts';
import type { Runtime } from '../src/runtime/ports.ts';
import { matchingInterface } from '../src/screen/core/address.ts';
import { renderScreenMessage } from '../src/screen/core/message.ts';

const ipv4 = (address: string, netmask: string, internal = false) => ({
  family: 'IPv4' as const, address, netmask, internal, mac: '00:00:00:00:00:00', cidr: null
});

test('the standalone message escapes all HTML syntax and preserves text direction and line breaks', () => {
  const html = renderScreenMessage({
    title: '</title><script>1</script>',
    text: 'שורה ראשונה\n<img src=x onerror=alert(1)> & "quote" \'quote\''
  });
  expect(html).toStartWith('<!doctype html>');
  expect(html).toContain('<title>&lt;/title&gt;&lt;script&gt;1&lt;/script&gt;</title>');
  expect(html).toContain('<h1 dir="auto">&lt;/title&gt;&lt;script&gt;1&lt;/script&gt;</h1>');
  expect(html).toContain('<p dir="auto">שורה ראשונה\n&lt;img src=x onerror=alert(1)&gt; &amp; &quot;quote&quot; &#39;quote&#39;</p>');
  expect(html).toContain('white-space: pre-wrap');
  expect(html).not.toMatch(/<(img|script|link)\b/);
  expect(renderScreenMessage({ text: 'Hello' })).not.toContain('<h1');
});

test('subnet selection uses the full netmask and prefers the most specific match', () => {
  const interfaces = {
    other: [ipv4('192.0.2.90', '255.255.255.128')],
    broad: [ipv4('192.0.3.40', '255.255.254.0')],
    local: [ipv4('192.0.2.193', '255.255.255.192')],
    internal: [ipv4('192.0.2.197', '255.255.255.255', true)],
    split: [ipv4('192.0.2.199', '255.0.255.0')],
    v6: [{ family: 'IPv6', address: '2001:db8::1', netmask: 'ffff:ffff::', internal: false }],
    missing: undefined
  };
  expect(matchingInterface('192.0.2.197', interfaces)).toBe('192.0.2.193');
  expect(matchingInterface('192.0.2.140', interfaces)).toBe('192.0.3.40');
  expect(matchingInterface('192.0.2.90', interfaces)).toBe('192.0.2.90');
  expect(matchingInterface('192.0.2.197', { internal: interfaces.internal, split: interfaces.split })).toBeUndefined();
  expect(matchingInterface('198.51.100.10', interfaces)).toBeUndefined();
  expect(matchingInterface('192.0.2.257', interfaces)).toBeUndefined();
  expect(matchingInterface('2001:db8::1', interfaces)).toBeUndefined();
});

const tvId = 'Example & TV';
const tvPath = `/api/screen?${new URLSearchParams({ tv: tvId })}`;
const tvs = {
  all: () => [{ name: tvId, ip: '192.0.2.197' }],
  saveKey: async () => {},
  add: async () => {},
  rename: async () => {},
  move: async () => {},
  remove: async () => {}
};

function appWith(env: Record<string, string> = {}, runtime: Runtime = createBunRuntime(), networkInterfaces: Runtime['networkInterfaces'] = () => ({
  other: [ipv4('192.0.2.90', '255.255.255.128')],
  local: [ipv4('192.0.2.193', '255.255.255.128')]
})) {
  const config = readConfig({ MODULES: 'ui', PORT: '4567', ...env }, import.meta.dir);
  return createApp({ config, tvs, watcher: null, power: null }, { ...runtime, networkInterfaces });
}

for (const [name, runtime] of [['Bun', createBunRuntime], ['Node', createNodeRuntime]] as const) {
  test(`${name} routes use the selected TV and port, independently of the Host header`, async () => {
    const app = appWith({}, runtime());
    const response = await app.request(`https://example.com${tvPath}`, { headers: { Host: 'example.com:1234' } });
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ base: 'http://192.0.2.193:4567' });

    const query = new URLSearchParams({ text: 'שלום + & <b>\nHello', title: '<title>' });
    const page = await app.request(`/screen?${query}`);
    expect(page.status).toBe(200);
    expect(page.headers.get('content-type')).toStartWith('text/html');
    expect(page.headers.get('cache-control')).toBe('no-store');
    expect(page.headers.get('referrer-policy')).toBe('no-referrer');
    expect(await page.text()).toContain('שלום + &amp; &lt;b&gt;\nHello');
  });
}

test('the configured URL takes precedence without reading interfaces or requiring a TV ID', async () => {
  const app = appWith({ SCREEN_BASE_URL: ' https://example.com/remote/ ' }, createBunRuntime(), () => {
    throw new Error('unexpected interface lookup');
  });
  const response = await app.request('/api/screen');
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ base: 'https://example.com/remote' });
});

test('screen base reports missing, unknown or unreachable TVs and invalid configuration explicitly', async () => {
  const app = appWith({}, createBunRuntime(), () => ({}));
  expect((await app.request('/api/screen')).status).toBe(400);
  expect((await app.request('/api/screen?tv=unknown')).status).toBe(404);
  const unavailable = await app.request(tvPath);
  expect(unavailable.status).toBe(503);
  expect(await unavailable.json()).toEqual({ error: expect.stringContaining('SCREEN_BASE_URL') });
  for (const base of ['ftp://example.com', 'https://example.com/?invalid=1', 'https://user@example.com']) {
    expect((await appWith({ SCREEN_BASE_URL: base }).request(tvPath)).status).toBe(503);
  }
});

test('message limits include the exact boundary and reject blank messages', async () => {
  const app = appWith();
  expect((await app.request('/screen')).status).toBe(400);
  for (const [text, title, status] of [
    [' \n\t ', '', 400],
    ['x'.repeat(SCREEN_TEXT_LIMIT), 'י'.repeat(SCREEN_TITLE_LIMIT), 200],
    ['א'.repeat(SCREEN_TEXT_LIMIT + 1), '', 400],
    ['Hello', 'י'.repeat(SCREEN_TITLE_LIMIT + 1), 400]
  ] as const) {
    const query = new URLSearchParams({ text, title });
    expect((await app.request(`/screen?${query}`)).status).toBe(status);
  }
});

test('a literal percent sign in a message URL is rendered as text', async () => {
  const response = await appWith().request('/screen?text=100%');
  expect(response.status).toBe(200);
  expect(await response.text()).toContain('<p dir="auto">100%</p>');
});

test('encoded text and title survive a browser decoding the complete launch URL', async () => {
  const message = { text: 'שלום & <בדיקה>\nLG screen check', title: 'עברית & <English>' };
  const encoded = encodeScreenMessage(message);
  expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
  expect(JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'))).toEqual(message);

  const legacy = new URLSearchParams(message);
  const changedLegacy = new URL(decodeURIComponent(`https://example.com/screen?${legacy}`));
  expect(changedLegacy.searchParams.get('text')).toBe('שלום ');

  const query = new URLSearchParams({ [SCREEN_MESSAGE_PARAMETER]: encoded, text: 'Older format' });
  const response = await appWith().request(decodeURIComponent(`https://example.com/screen?${query}`));
  expect(response.status).toBe(200);
  const html = await response.text();
  expect(html).toContain('<title>עברית &amp; &lt;English&gt;</title>');
  expect(html).toContain('<p dir="auto">שלום &amp; &lt;בדיקה&gt;\nLG screen check</p>');
  expect(html).not.toContain('Older format');
});

test('malformed or overlong encoded messages are rejected', async () => {
  const app = appWith();
  const invalid = ['', '_w', 'bm90LWpzb24', 'YWJj=', encodeScreenMessage({ text: 'x'.repeat(SCREEN_TEXT_LIMIT + 1) })];
  for (const candidate of invalid) {
    const query = new URLSearchParams({ [SCREEN_MESSAGE_PARAMETER]: candidate, text: 'Valid legacy text' });
    expect((await app.request(`/screen?${query}`)).status).toBe(400);
  }
});

test('both screen routes are off without the ui module', async () => {
  const app = appWith({ MODULES: '' });
  expect((await app.request(tvPath)).status).toBe(404);
  expect((await app.request('/screen?text=Hello')).status).toBe(404);
});
