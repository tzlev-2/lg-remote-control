import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import SwaggerParser from '@apidevtools/swagger-parser';
import { fakeNetwork, settle } from './fake.ts';
import { createApp, readConfig } from '../src/main.ts';
import { createBunRuntime } from '../src/runtime/bun.ts';
import { openTvs } from '../src/tvs/io/store.ts';
import { SESSION_ACTIONS } from '../src/remote/core/api-doc.ts';
import { parseCommand } from '../src/remote/core/command.ts';
import { PLAYER_ACTIONS } from '../src/playback/core/api-doc.ts';
import { parseAction } from '../src/playback/core/actions.ts';
import { parseWake } from '../src/power/core/wake.ts';
import { isPrivateIp } from '../src/tvs/core/tvs.ts';
import type { OpenApiDocument } from '../src/contract/index.ts';
import { GUIDE_ORDER, fullDocument, stale } from '../scripts/agent-docs.ts';

let dir: string;
beforeAll(async () => void (dir = await mkdtemp(join(tmpdir(), 'api-docs-'))));
afterAll(() => rm(dir, { recursive: true }));

async function appWith(modules?: string) {
  const tvsFile = join(dir, `${crypto.randomUUID()}.json`);
  await Bun.write(tvsFile, '[]');
  const config = readConfig({ MODULES: modules, PRESETS_FILE: join(dir, 'presets.json'), UI_DIR: dir }, dir);
  const watcher = config.modules.has('dlna') ? await fakeNetwork().dlna.watch() : null;
  await settle();
  const power = { wake: async () => {}, isAwake: async () => true };
  return createApp({ config, tvs: await openTvs(tvsFile), watcher, power: config.modules.has('wol') ? power : null }, createBunRuntime());
}

/** Routes that are on purpose not in the API description: the web remote's own socket and pages. */
const UNDOCUMENTED = new Set(['/ws', '*', '/*', '/v2', '/v2/*', '/v3', '/v3/*']);

test.each([undefined, 'ui', 'webos', 'wol', 'dlna', 'dlna,presets', 'webos,wol'])('modules %p: every route is described, and nothing else', async (modules) => {
  const app = await appWith(modules);
  const routes = app.routes
    .filter((route) => route.method !== 'ALL' && !UNDOCUMENTED.has(route.path))
    .map((route) => `${route.method} ${route.path.replace(/:(\w+)/g, '{$1}')}`);
  const doc = (await (await app.request('/api/openapi.json')).json()) as OpenApiDocument;
  const described = Object.entries(doc.paths).flatMap(([path, item]) => Object.keys(item).map((method) => `${method.toUpperCase()} ${path}`));
  expect([...new Set(routes)].sort()).toEqual(described.sort());
});

test('the full description is valid OpenAPI 3.1', async () => {
  await SwaggerParser.validate(structuredClone(fullDocument()) as never);
});

test('every session command example is accepted by the parser', () => {
  for (const [action, doc] of Object.entries(SESSION_ACTIONS)) {
    expect(doc.example.action).toBe(action);
    expect(parseCommand(doc.example)).toMatchObject({ kind: action });
  }
  expect(parseCommand({ action: 'move', dx: 65, dy: 0 }).kind).toBe('error');
});

test('every player action example is accepted by the parser', () => {
  for (const [action, doc] of Object.entries(PLAYER_ACTIONS)) {
    expect(doc.example.action).toBe(action);
    const parsed = parseAction(doc.example, true);
    expect(parsed.kind === 'load' ? parsed.action : parsed.kind).toBe(action as never);
  }
});

test('the wake example is accepted by the parser', () => {
  const example = fullDocument().paths['/api/wake']!.post!.requestBody!.content['application/json']!.example;
  expect(parseWake(example, isPrivateIp).kind).toBe('wake');
});

test('the generated guides, skills and embedded guides are up to date', async () => {
  expect(await stale()).toEqual([]);
});

test('the server serves the index and the guides', async () => {
  const app = await appWith('ui');
  const index = await (await app.request('/llms.txt')).text();
  for (const name of GUIDE_ORDER) expect(index).toContain(`(/api/docs/${name})`);
  expect(index).toContain('(/api/openapi.json)');

  const list = (await (await app.request('/api/docs')).json()) as { guides: { name: string; url: string }[] };
  expect(list.guides.map((guide) => guide.name)).toEqual(GUIDE_ORDER);

  const response = await app.request('/api/docs/pointer');
  expect(response.headers.get('content-type')).toContain('text/markdown');
  const body = await response.text();
  expect(body).toContain('# The pointer');
  expect(body).toContain('](/api/docs/remote-sessions)');
  expect(body).not.toMatch(/\]\([a-z-]+\.md/);
  expect(body).not.toContain('<!-- generated');

  expect((await app.request('/api/docs/nope')).status).toBe(404);
});
