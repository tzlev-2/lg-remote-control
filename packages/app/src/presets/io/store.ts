import type { Preset } from '../core/preset.ts';

export function presetLoader(path: string) {
  return async (): Promise<Record<string, Preset>> => ((await Bun.file(path).exists()) ? Bun.file(path).json() : {});
}
