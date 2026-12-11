import { expect, test } from 'bun:test';
import { resolve } from 'node:path';
import { purityViolations } from '../../../scripts/core-purity';

test('core.ts is pure', () => {
  expect(purityViolations(resolve(import.meta.dir, '../src/core.ts'), () => false)).toEqual([]);
});
