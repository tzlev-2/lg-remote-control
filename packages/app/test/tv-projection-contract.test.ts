import { expect, test } from 'bun:test';
import fc from 'fast-check';
import type { Power, PowerState, PublicTv } from '../src/contract/index.ts';
import { tvListView, type Target } from '../src/tvs/core/targets.ts';
import { publicTv } from '../src/tvs/core/tvs.ts';
import type { TvStore } from '../src/tvs/ports.ts';
import { listTvs } from '../src/tvs/server/list.ts';

const allowed = ['ip', 'label', 'mac-address', 'name', 'wol_broadcast'].sort();
const hasOnlyPublicFields = (value: object) => Object.keys(value).sort().join('|') === allowed.join('|');

test('public TV projection preserves each optional field and hides private variations', () => {
  for (let mask = 0; mask < 8; mask++) {
    const visible = {
      name: 'Synthetic', ip: '192.0.2.1',
      label: mask & 1 ? 'Display' : undefined,
      'mac-address': mask & 2 ? '00:01:02:03:04:05' : undefined,
      wol_broadcast: mask & 4 ? '192.0.2.255' : undefined
    };
    const left = { ...visible, 'client-key': 'pair-a', 'secert-key': 'old-a', internal: 'internal-a', udn: 'private-a' };
    const right = { ...visible, 'client-key': 'pair-b', 'secert-key': 'old-b', internal: 'internal-b', udn: 'private-b' };
    const projected = publicTv(left);
    expect(projected).toStrictEqual(visible);
    expect(publicTv(right)).toStrictEqual(projected);
    expect(hasOnlyPublicFields(projected)).toBe(true);
    expect(hasOnlyPublicFields({ ...projected, extra: 'private' })).toBe(false);
    const json = JSON.parse(JSON.stringify(projected));
    for (const key of ['label', 'mac-address', 'wol_broadcast'] as const) {
      expect(Object.hasOwn(json, key)).toBe(visible[key] !== undefined);
    }
  }
});

const write = async () => { throw new Error('TV listing must leave pairing data alone'); };
const fields = (mask: number, index: number) => ({
  name: `Synthetic ${index}`,
  ip: `192.0.2.${index + 1}`,
  label: mask & 1 ? 'Display' : undefined,
  'mac-address': mask & 2 ? '02:00:00:00:00:05' : undefined,
  wol_broadcast: mask & 4 ? '192.0.2.255' : undefined
});
const powers = ['unknown', 'on', 'standby', 'screenOff', 'off'] as const;

async function checkListing(masks: number[], music: boolean, remote: boolean, powerState: PowerState, secrets: string) {
  const savedFields = masks.map(fields);
  const discoveredFields = masks.map((mask, index) => fields(mask, index + 16));
  const power: Power = { state: powerState, since: '2000-01-01T00:00:00Z', paired: true };
  const expected = {
    tvs: [
      ...savedFields.map((tv) => ({ id: tv.name, ...tv, power })),
      ...discoveredFields.flatMap((tv, index) => remote && index % 2 === 0
        ? []
        : [{ id: `uuid:synthetic-${index}`, ...tv, dlnaOnly: true }]
      )
    ],
    found: discoveredFields.flatMap((tv, index) => remote && index % 2 === 0
      ? [{ id: `uuid:synthetic-${index}`, ...tv }]
      : []
    ),
    music,
    remote
  };
  const paired = (tv: PublicTv, prefix: string) => ({
    ...tv, 'client-key': `prefix:${prefix}:${secrets}`, 'secert-key': `legacy:${prefix}`, internal: `internal:${prefix}`
  });
  for (const prefix of ['left', 'right']) {
    const saved = savedFields.map((tv) => ({ ...paired(tv, prefix), udn: `uuid:${prefix}` }));
    const found: Target[] = discoveredFields.map((tv, index) => ({
      tv: { ...paired(tv, prefix), udn: `uuid:synthetic-${index}` },
      dlnaOnly: true,
      lg: index % 2 === 0
    }));
    const store: TvStore = { all: () => saved, saveKey: write, add: write, rename: write, move: write, remove: write };
    expect(tvListView(saved, found, music, remote, () => power)).toStrictEqual(expected);
    const response = await listTvs(store, () => found, music, remote, () => power).request('/api/tvs');
    expect(response.status).toBe(200);
    expect(await response.json()).toStrictEqual(JSON.parse(JSON.stringify(expected)));
  }
}

test('saved and discovered TV lists keep the same public fields when pairing data changes', async () => {
  const masks = Array.from({ length: 8 }, (_, index) => index);
  for (const remote of [false, true]) {
    for (const music of [false, true]) {
      await checkListing([], music, remote, 'unknown', '');
      for (const state of powers) await checkListing(masks, music, remote, state, '');
    }
  }
  await fc.assert(fc.asyncProperty(
    fc.array(fc.integer({ min: 0, max: 7 }), { maxLength: 8 }),
    fc.boolean(), fc.boolean(), fc.constantFrom(...powers), fc.string(),
    checkListing
  ), { seed: 20261220, numRuns: 20 });
});

test('a discovered TV uses its UDN as its public identifier', () => {
  const tv = (suffix: string) => ({ tv: { ...fields(0, 0), udn: `uuid:synthetic-${suffix}` }, dlnaOnly: true, lg: true });
  const a = tvListView([], [tv('a')], false, true).found;
  const b = tvListView([], [tv('b')], false, true).found;
  expect(a).toStrictEqual([{ ...fields(0, 0), id: 'uuid:synthetic-a' }]);
  expect(b).toStrictEqual([{ ...a[0], id: 'uuid:synthetic-b' }]);
});
