import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { addTv, moveTv, parseTvs, removeTv, renameTv, saveTvKey } from '../core/tvs.ts';
import type { TvStore } from '../ports.ts';

export async function openTvs(path: string): Promise<TvStore> {
  const stored = await readFile(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR' || error.code === 'EISDIR') return null;
    throw error;
  });
  let tvs = stored === null ? [] : parseTvs(JSON.parse(new TextDecoder().decode(stored)));
  if (!tvs.length) console.warn(`אין מסכים בקובץ ${path}`);
  let writing: Promise<void> = Promise.resolve();
  const save = () => {
    const text = JSON.stringify(tvs, null, 2);
    return (writing = writing.catch(() => {}).then(async () => {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(`${path}.new`, text);
      await rename(`${path}.new`, path);
    }));
  };
  return {
    all: () => tvs,
    saveKey(ip, key) {
      const updated = saveTvKey(tvs, ip, key);
      if (updated === tvs) return writing;
      tvs = updated;
      return save();
    },
    add(tv) {
      tvs = addTv(tvs, tv);
      return save();
    },
    rename(name, label) {
      tvs = renameTv(tvs, name, label);
      return save();
    },
    move(name, to) {
      tvs = moveTv(tvs, name, to);
      return save();
    },
    remove(name) {
      tvs = removeTv(tvs, name);
      return save();
    }
  };
}
