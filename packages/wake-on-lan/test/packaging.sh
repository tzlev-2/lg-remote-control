#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "$0")/../../.." && pwd)
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT

cd "$root/packages/wake-on-lan"
tarball=$(npm pack --silent --pack-destination "$scratch")
mkdir "$scratch/consumer"
cd "$scratch/consumer"
printf '{"private":true}\n' > package.json
npm install --ignore-scripts --no-audit --no-fund "$scratch/$tarball" >/dev/null

entry=node_modules/wake-on-lan
test -f "$entry/dist/index.js"
test -f "$entry/dist/index.d.ts"
test ! -e "$entry/src"
test -z "$(find "$entry" -name '*.test.*' -o -name '*.tsbuildinfo')"

cat > consumer.mjs <<'JS'
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as wol from 'wake-on-lan';

const require = createRequire(import.meta.url);
const expected = [
  'broadcastFor', 'buildMagicPacket', 'checkPing', 'checkPingWithRetries',
  'isAwake', 'localNetworks', 'networkFor', 'parseMac', 'readMac',
  'sendWakeOnLan', 'waitAwake', 'wake', 'wakeDeviceAndVerify'
];
for (const api of [wol, require('wake-on-lan')]) {
  const namespaceMarkers = ['__esModule', 'default', 'module.exports'];
  assert.deepEqual(Object.keys(api).filter((name) => !namespaceMarkers.includes(name)).sort(), expected);
  for (const name of expected) assert.equal(typeof api[name], 'function');
}
assert.match(import.meta.resolve('wake-on-lan'), /\/dist\/index\.js$/);
const mac = [0x02, 0x01, 0x02, 0x03, 0x04, 0x05];
assert.deepEqual([...wol.buildMagicPacket('02:01:02:03:04:05')], [
  ...Array(6).fill(0xff), ...Array.from({ length: 16 }, () => mac).flat()
]);
for (const awake of [false, true]) {
  const controller = new AbortController();
  const reply = Promise.withResolvers();
  let probes = 0;
  let delays = 0;
  const waiting = wol.waitAwake('192.0.2.5', 5000, {
    signal: controller.signal,
    isAwake() { probes++; return reply.promise; },
    async sleep() { delays++; }
  });
  assert.equal(probes, 1);
  controller.abort();
  reply.resolve(awake);
  assert.equal(await waiting, false);
  assert.equal(delays, 0);
}
JS
node consumer.mjs
bun consumer.mjs

cat > consumer.mts <<'TS'
import { buildMagicPacket, waitAwake } from 'wake-on-lan';
import type { Ipv4Network, WaitAwakeOptions, WolCallback } from 'wake-on-lan';
export const packet: Uint8Array = buildMagicPacket('02:01:02:03:04:05');
export function check(ip: string, options: WaitAwakeOptions): Promise<boolean> {
  return waitAwake(ip, 0, options);
}
export type WolTypes = [Ipv4Network, WolCallback];
TS
"$root/node_modules/.bin/tsc" --noEmit --strict --target ES2020 --module NodeNext consumer.mts
