import { rename } from 'node:fs/promises';
import { addTv, moveTv, parseTvs, removeTv, renameTv, saveTvKey } from '../core/tvs.ts';
import type { TvStore } from '../ports.ts';

export async function openTvs(path: string): Promise<TvStore> {
  const file = Bun.file(path);
  let tvs = (await file.exists()) ? parseTvs(await file.json()) : [];
  if (!tvs.length) console.warn(`אין מסכים בקובץ ${path}`);
  let writing: Promise<void> = Promise.resolve();
  const save = () => {
    const text = JSON.stringify(tvs, null, 2);
    return (writing = writing.catch(() => {}).then(async () => {
      await Bun.write(`${path}.new`, text);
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
