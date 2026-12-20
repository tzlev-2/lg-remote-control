import { expect, test } from 'bun:test';
import { buildMagicPacket } from '../src/core.ts';

// The expected bytes come from the packet contract, independently of the builder.
function matchesContract(packet: Uint8Array, address: readonly number[]): boolean {
  return address.length === 6 && packet.length === 102 &&
    Array.from(packet).every((byte, i) => byte === (i < 6 ? 255 : address[(i - 6) % 6]));
}

function mac(bytes: readonly number[], separator: string, upper = false): string {
  const value = bytes.map((byte) => byte.toString(16).padStart(2, '0')).join(separator);
  return upper ? value.toUpperCase() : value;
}

test('each byte position covers all byte values and supported representations', () => {
  for (let position = 0; position < 6; position++) {
    for (let value = 0; value < 256; value++) {
      const address = [0, 1, 15, 16, 128, 255];
      address[position] = value;
      expect(matchesContract(buildMagicPacket(mac(address, ':')), address)).toBe(true);
    }
  }
  for (const address of [[0, 0, 0, 0, 0, 0], [255, 255, 255, 255, 255, 255], [0, 1, 15, 16, 128, 255]]) {
    for (const separator of ['', ':', '-', ' ', '\t', '\n']) {
      for (const upper of [false, true]) {
        expect(matchesContract(buildMagicPacket(mac(address, separator, upper)), address)).toBe(true);
      }
    }
  }
});

test('seeded vectors satisfy the independent byte formula', () => {
  let state = 0x71a39e51;
  for (let vector = 0; vector < 1000; vector++) {
    const address = Array.from({ length: 6 }, () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state >>> 24;
    });
    expect(matchesContract(buildMagicPacket(mac(address, ':')), address)).toBe(true);
  }
});

test('invalid lengths and non-hex characters are rejected', () => {
  for (const value of ['', '0011223344', '00112233445566', '00112233445g', '00.11.22.33.44.55']) {
    expect(() => buildMagicPacket(value)).toThrow();
  }
});

test('contract detects a bad prefix, truncated repeat and displaced byte', () => {
  const address = [0, 1, 15, 16, 128, 255];
  const valid = buildMagicPacket(mac(address, ':'));
  expect(matchesContract(valid, address)).toBe(true);
  const prefix = valid.slice(); prefix[0] = 254;
  const shifted = valid.slice(); shifted[6] = address[1]!;
  for (const bad of [prefix, valid.slice(0, 96), shifted]) {
    expect(matchesContract(bad, address)).toBe(false);
  }
});
