import { start } from './main.ts';
import { createNodeRuntime } from './runtime/node.ts';

const runtime = createNodeRuntime();
const { port, app } = await start(runtime);
runtime.serve(port, app);
