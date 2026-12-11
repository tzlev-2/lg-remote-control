import { createRequire } from 'node:module';

// Without a visible compiler, dependency-cruiser silently skips TypeScript files.
try {
  createRequire(import.meta.resolve('dependency-cruiser')).resolve('typescript');
} catch (error) {
  throw new Error('dependency-cruiser cannot resolve TypeScript. Run bun install --linker hoisted at the workspace root.', { cause: error });
}

const src = '^src/';
const feature = `${src}([a-z0-9-]+)/`;
const runtimeEntry = `${src}(runtime/(bun|node)|main\\.(bun|node))\\.ts$`;
const runtimePackage = '^(bun(?::|$)|hono/(bun|cloudflare-workers)(/|$)|@hono/node-server|@hono/node-ws(/|$)|ws(/|$))';
const resolvedRuntimePackage = '(?:^|/)node_modules/(?:bun(?:/|$)|hono/(?:dist/)?(?:(?:types|cjs)/)?adapter/(?:bun|cloudflare-workers)(?:/|$)|@hono/node-server|@hono/node-ws(?:/|$)|ws(?:/|$))';
const runtimePort = String.raw`${src}runtime/ports\.ts$`;
const contract = `${src}contract/`;
const libraryCore = '^(?!src/).+/(dist|src)/core(?:/|\\.)';

export default {
  forbidden: [
    {
      name: 'runtime-packages-stay-in-adapters',
      severity: 'error',
      from: { path: src, pathNot: runtimeEntry },
      to: { path: `${runtimePackage}|${resolvedRuntimePackage}` },
    },
    ...['bun', 'node'].map((runtime) => ({
      name: `only-entry-point-imports-${runtime}-adapter`,
      severity: 'error',
      from: { path: src, pathNot: `${src}main\\.${runtime}\\.ts$` },
      to: { path: `${src}runtime/${runtime}\\.ts$` },
    })),
    {
      name: 'runtime-entry-points-are-executable-only',
      severity: 'error',
      from: { path: src },
      to: { path: `${src}main\\.(bun|node)\\.ts$` },
    },
    {
      name: 'core-stays-in-feature',
      severity: 'error',
      from: { path: `${feature}core/` },
      to: { pathNot: [`${src}$1/core/`, contract, libraryCore] },
    },
    {
      name: 'contract-stays-pure',
      severity: 'error',
      from: { path: contract },
      to: { pathNot: [contract, libraryCore] },
    },
    {
      name: 'ports-import-only-own-core',
      severity: 'error',
      from: { path: `${feature}ports\\.ts$`, pathNot: runtimePort },
      to: { pathNot: `${src}$1/core/` },
    },
    {
      name: 'port-imports-are-types',
      severity: 'error',
      from: { path: `${feature}ports\\.ts$` },
      to: { dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'nothing-imports-server',
      severity: 'error',
      from: { path: src, pathNot: [`${feature}server/`, `${src}main\\.ts$`] },
      to: { path: `${feature}server/` },
    },
    {
      name: 'use-public-feature-api',
      severity: 'error',
      from: { path: feature },
      to: { path: feature, pathNot: [`${src}$1/`, `${feature}index\\.ts$`, runtimePort] },
    },
    {
      name: 'imports-must-resolve',
      severity: 'error',
      from: { path: src },
      to: { couldNotResolve: true },
    },
  ],
  options: {
    tsConfig: { fileName: 'tsconfig.json' },
    tsPreCompilationDeps: true,
    doNotFollow: { path: 'node_modules' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['bun', 'import', 'require', 'node', 'default', 'types'],
    },
  },
};
