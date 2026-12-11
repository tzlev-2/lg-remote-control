import { start } from './main.ts';
import { createBunRuntime } from './runtime/bun.ts';

async function main() {
  const runtime = createBunRuntime();
  const { port, app } = await start(runtime);
  return { port, fetch: app.fetch, websocket: runtime.websocket, idleTimeout: 120 };
}

export default import.meta.main ? await main() : undefined;
