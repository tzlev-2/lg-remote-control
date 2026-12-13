import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp, readConfig } from '../src/main.ts';
import { createBunRuntime } from '../src/runtime/bun.ts';
import { createNodeRuntime } from '../src/runtime/node.ts';
import type { Runtime } from '../src/runtime/ports.ts';
import { openTvs } from '../src/tvs/index.ts';

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'saved-pages-')); });
afterEach(() => rm(dir, { recursive: true, force: true }));

async function appWith(env: Record<string, string>, runtime: Runtime = createBunRuntime()) {
  const config = readConfig({ MODULES: 'ui', ...env }, dir);
  const tvs = await openTvs(config.tvsFile);
  return createApp({ config, tvs, watcher: null, power: null }, runtime);
}

for (const [name, createRuntime] of [['Bun', createBunRuntime], ['Node', createNodeRuntime]] as const) {
  test(`${name} serves a configured saved pages file`, async () => {
    const saved = [{ name: 'Example', url: 'https://example.com/guide' }, { name: 'News', url: 'http://example.com/news' }];
    await writeFile(join(dir, 'saved.json'), JSON.stringify(saved));
    const app = await appWith({ PAGES_FILE: 'saved.json' }, createRuntime());
    const response = await app.request('/api/pages');
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual(saved);
  });
}

test('a missing default file is empty and edits are read on the next request', async () => {
  const app = await appWith({});
  const empty = await app.request('/api/pages');
  expect(empty.status).toBe(200);
  expect(await empty.json()).toEqual([]);

  const saved = [{ name: 'Example', url: 'https://example.com' }];
  await mkdir(join(dir, 'data'), { recursive: true });
  await writeFile(join(dir, 'data/pages.json'), JSON.stringify(saved));
  expect(await (await app.request('/api/pages')).json()).toEqual(saved);
});

test.each(['[', '{}', '[{"name":"Example"}]', '[{"name":"Example","url":"ftp://example.com"}]'])(
  'an invalid saved pages file (%p) returns a JSON error',
  async (source) => {
    await writeFile(join(dir, 'saved.json'), source);
    const app = await appWith({ PAGES_FILE: 'saved.json' });
    const response = await app.request('/api/pages');
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: expect.any(String) });
  }
);

test('saved pages are unavailable with the ui module disabled', async () => {
  const app = await appWith({ MODULES: '' });
  expect((await app.request('/api/pages')).status).toBe(404);
});
