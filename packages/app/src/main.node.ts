import { dirname, join } from 'node:path';
import { readConfig, start } from './main.ts';
import { createNodeRuntime } from './runtime/node.ts';

function nativeConfig() {
  // scriptc reports Node compatibility versions, but there is no V8 in the native executable.
  if (typeof process.versions.v8 !== 'undefined') return undefined;
  // scriptc 0.5.2's Windows stream objects need the readline symbols linked by stdin use.
  if (process.platform === 'win32') process.stdin.pause();
  const root = dirname(process.execPath);
  const config = readConfig(process.env, root);
  if (process.env.UI_DIR === undefined) config.uiDir = join(root, 'ui');
  return config;
}

const runtime = createNodeRuntime();
const { port, app } = await start(runtime, nativeConfig());
runtime.serve(port, app);
