import { expect, test } from 'bun:test';
import fc from 'fast-check';
import { buildMagicPacket } from '../src/core.ts';

test('a magic packet starts with six FF bytes and repeats the original six bytes sixteen times', () => {
  fc.assert(fc.property(
    fc.uint8Array({ minLength: 6, maxLength: 6 }),
    fc.constantFrom(':', '-', '', ' '),
    (bytes, separator) => {
      const mac = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(separator);
      const packet = buildMagicPacket(mac);
      expect(packet.length).toBe(102);
      for (let i = 0; i < packet.length; i++) {
        expect(packet[i]).toBe(i < 6 ? 0xff : bytes[(i - 6) % 6]);
      }
    }
  ), { examples: [[Uint8Array.of(0, 1, 15, 16, 128, 255), ':']] });
});
