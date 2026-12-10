import { expect, test } from 'bun:test';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { purityViolations } from '../../../scripts/core-purity';

const source = resolve(import.meta.dir, '../src');
const contract = join(source, 'contract');
const coreDirs = readdirSync(source, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => join(source, entry.name, 'core'))
  .filter((directory) => existsSync(directory));

function files(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return files(path);
    return entry.name.endsWith('.ts') ? [path] : [];
  });
}

function isInside(directory: string, target: string): boolean {
  const path = relative(directory, target);
  return path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

for (const directory of [...coreDirs, contract]) {
  for (const file of files(directory)) {
    test(`${relative(source, file)} is pure`, () => {
      expect(purityViolations(file, (specifier) => {
        const target = resolve(dirname(file), specifier);
        return isInside(directory, target) || isInside(contract, target);
      })).toEqual([]);
    });
  }
}
