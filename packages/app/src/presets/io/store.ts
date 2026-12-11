import { readFile } from 'node:fs/promises';
import type { Preset } from '../core/preset.ts';

export function presetLoader(path: string) {
  return async (): Promise<Record<string, Preset>> => {
    const stored = await readFile(path).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR' || error.code === 'EISDIR') return null;
      throw error;
    });
    return stored === null ? {} : JSON.parse(new TextDecoder().decode(stored));
  };
}
