import { expect, test } from 'bun:test';
import fc from 'fast-check';
import { listTvs } from '../src/tvs/server/list.ts';
import type { TvStore } from '../src/tvs/ports.ts';
import { DIAL_TARGET, findWakeup, matchDialDatagram, parseWakeup } from '../src/tvs/core/dial.ts';
import { tvId, tvListView, tvTargets } from '../src/tvs/core/targets.ts';
import { addTv, isPrivateIp, moveTv, parseTvs, publicTv, readName, removeTv, renameTv, saveTvKey } from '../src/tvs/core/tvs.ts';

test('TV records trim identifiers and keep the legacy key private', () => {
  const [tv] = parseTvs([{ name: ' Room ', ip: ' 192.168.1.2 ', 'secert-key': 'old', 'client-key': 'new' }]);
  expect(tv).toMatchObject({ name: 'Room', ip: '192.168.1.2', 'client-key': 'new' });
  expect(publicTv(tv!)).not.toHaveProperty('client-key');
  expect(publicTv(tv!)).not.toHaveProperty('secert-key');
  expect(() => parseTvs({})).toThrow();
  expect(() => parseTvs([{ name: 'Missing IP' }])).toThrow();
});

test('TV list updates preserve the identity and settings of a device that moved', () => {
  const room = { name: 'Room', label: 'Living room', ip: '10.0.0.5', 'mac-address': 'A0:B1:C2:00:00:05', 'client-key': 'old', wol_broadcast: '10.0.0.255' };
  const rooms = [room];
  const twoRooms = addTv(rooms, { name: ' Room ', ip: '10.0.0.6' });
  expect(twoRooms[1]).toEqual({ name: 'Room 2', ip: '10.0.0.6' });
  const moved = addTv(twoRooms, { name: 'Ignored', ip: '10.0.0.7', 'mac-address': 'a0-b1-c2-00-00-05' });
  expect(moved[0]).toEqual({ ...room, ip: '10.0.0.7' });
  expect(rooms).toEqual([room]);
  expect(saveTvKey(moved, '10.0.0.7', 'old')).toBe(moved);
  expect(saveTvKey(moved, '10.0.0.8', 'new')).toBe(moved);
  const updated = saveTvKey(moved, '10.0.0.7', 'new');
  expect(updated[0]?.['client-key']).toBe('new');
  const reordered = moveTv(renameTv(updated, 'Room', 'Music'), 'Room', 100);
  expect(reordered.map((item) => item.name)).toEqual(['Room 2', 'Room']);
  expect(removeTv(reordered, 'Room 2')).toEqual([{ ...room, ip: '10.0.0.7', label: 'Music', 'client-key': 'new' }]);
});

test('TV name and IPv4 validation', () => {
  expect(readName(' Room ')).toBe('Room');
  for (const invalid of [' ', 'x'.repeat(41), null, 1]) expect(readName(invalid)).toBeUndefined();
  expect(readName('x'.repeat(40))).toHaveLength(40);
  for (const ip of ['10.0.0.1', '172.16.0.1', '172.31.255.255', '192.168.0.1']) expect(isPrivateIp(ip)).toBe(true);
  for (const ip of ['172.15.0.1', '172.32.0.1', '192.168.0.256', '10.0.0', '127.0.0.1', '::1']) expect(isPrivateIp(ip)).toBe(false);
});

test('TV targets prefer saved records by IP or UDN and classify discovered renderers', () => {
  const room = { name: 'Room', ip: '10.0.0.5', udn: 'UUID:ROOM', 'client-key': 'secret' };
  const makeDevice = (id: string, address: string, manufacturer?: string, isRenderer = true) => ({
    id, name: id, address, info: { manufacturer }, isRenderer
  });
  const targets = tvTargets([room], [
    makeDevice('uuid:room', '10.0.0.6', 'LG'),
    makeDevice('uuid:same-ip', room.ip),
    makeDevice('uuid:lg', '10.0.0.7', 'lg Electronics.'),
    makeDevice('uuid:other', '10.0.0.8', 'LGE'),
    makeDevice('uuid:nas', '10.0.0.9', undefined, false)
  ]);
  expect(targets.map(({ tv, dlnaOnly }) => [tvId([room], tv), dlnaOnly])).toEqual([
    ['Room', false], ['uuid:lg', true], ['uuid:other', true]
  ]);
  const others = targets.filter((item) => item.dlnaOnly);
  const remote = tvListView([room], others, true, true);
  expect(remote.tvs.map(({ id }) => id)).toEqual(['Room', 'uuid:other']);
  expect(remote.found.map(({ id }) => id)).toEqual(['uuid:lg']);
  expect(JSON.stringify(remote)).not.toContain('secret');
  expect(tvListView([room], others, true, false).tvs.map(({ id }) => id)).toEqual(['Room', 'uuid:lg', 'uuid:other']);
});

test('DIAL matches the LOCATION hostname and returns the first usable WAKEUP address', () => {
  const reply = (location: string, wakeup: string) => ({
    location, udn: 'uuid:tv', headers: { ST: DIAL_TARGET, WAKEUP: wakeup }
  });
  const wrong = reply('http://10.0.0.50/description', 'MAC=00:00:00:00:00:50');
  const malformed = reply('10.0.0.5/path', 'MAC=00:00:00:00:00:51');
  const missing = reply('http://10.0.0.5/', 'Timeout=60');
  const matching = reply('http://10.0.0.5:8080/description', 'MAC=aa-bb-cc-dd-ee-05;Timeout=60');
  expect(findWakeup('10.0.0.5', [wrong, malformed, missing])).toBeUndefined();
  expect(findWakeup('10.0.0.5', [wrong, malformed, missing, matching])).toBe('AA:BB:CC:DD:EE:05');
  expect(parseWakeup('HTTP/1.1 200 OK\r\nwakeup: MAC=aa-bb-cc-dd-ee-05\r\n')).toBe('AA:BB:CC:DD:EE:05');
});

test('DIAL still accepts WAKEUP from an older reply without other SSDP headers', () => {
  const text = 'HTTP/1.1 200 OK\r\nLOCATION: http://10.0.0.5/description\r\nWAKEUP: MAC=aa-bb-cc-dd-ee-05\r\n';
  expect(matchDialDatagram('10.0.0.5', text)).toEqual({ kind: 'legacy', mac: 'AA:BB:CC:DD:EE:05' });
  expect(matchDialDatagram('10.0.0.5', text + `ST: ${DIAL_TARGET}\r\nUSN: uuid:tv\r\n\r\n`)).toEqual({ kind: 'standard' });
  expect(matchDialDatagram('10.0.0.50', text)).toBeUndefined();
  expect(matchDialDatagram('10.0.0.5', 'WAKEUP: MAC=aa-bb-cc-dd-ee-05\r\n')).toBeUndefined();
});

test('only public TV fields survive projection and the HTTP response, independent of pairing', async () => {
  const absent = fc.option(fc.string(), { nil: undefined });
  const visible = fc.record({
    name: fc.string({ minLength: 1 }), ip: fc.ipV4(), label: absent, 'mac-address': absent, wol_broadcast: absent
  });
  await fc.assert(fc.asyncProperty(visible, fc.string(), async (fields, key) => {
    const record = { ...fields, udn: 'private-id', 'client-key': key, 'secert-key': 'legacy' };
    const write = async () => { throw new Error('GET attempted to modify a TV'); };
    const store: TvStore = { all: () => [record], saveKey: write, add: write, rename: write, move: write, remove: write };
    const api = listTvs(store, () => [], true, true);
    for (const value of [key, key + 'x']) {
      record['client-key'] = value;
      expect(publicTv(record)).toStrictEqual(fields);
      const response = await api.request('/api/tvs');
      expect(response.status).toBe(200);
      const expected = JSON.parse(JSON.stringify({ id: fields.name, ...fields }));
      expect(await response.json()).toStrictEqual({ tvs: [expected], found: [], music: true, remote: true });
    }
  }), { numRuns: 40 });
});
