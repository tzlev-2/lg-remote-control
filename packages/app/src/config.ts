const MODULES = ['ui', 'webos', 'wol', 'dlna', 'presets'] as const;
export type ModuleName = (typeof MODULES)[number];

export interface Config {
  port: number;
  modules: Set<ModuleName>;
  tvsFile: string;
  presetsFile: string;
  pagesFile: string;
  screenBaseUrl?: string;
  uiDir: string;
  interfaces: string[];
}

const list = (value: string | undefined) => (value ?? '').split(',').map((item) => item.trim()).filter(Boolean);

export function readConfig(env: Record<string, string | undefined>, root: string, resolve: (root: string, path: string) => string): Config {
  const wanted = env.MODULES === undefined ? [...MODULES] : list(env.MODULES);
  for (const name of wanted) if (!MODULES.includes(name as ModuleName)) throw new Error(`מודול לא מוכר: ${name}. האפשרויות: ${MODULES.join(', ')}`);
  const port = Number(env.PORT ?? 3006);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`פורט לא תקין: ${env.PORT}`);
  return {
    port,
    modules: new Set(wanted as ModuleName[]),
    tvsFile: resolve(root, env.TVS_FILE ?? 'data/tvs.json'),
    presetsFile: resolve(root, env.PRESETS_FILE ?? 'data/presets.json'),
    pagesFile: resolve(root, env.PAGES_FILE ?? 'data/pages.json'),
    screenBaseUrl: env.SCREEN_BASE_URL?.trim(),
    uiDir: resolve(root, env.UI_DIR ?? 'packages/webos-remote-ui/build'),
    interfaces: list(env.DLNA_INTERFACES)
  };
}
