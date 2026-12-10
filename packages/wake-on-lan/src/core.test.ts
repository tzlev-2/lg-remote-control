import { expect, test } from 'bun:test';
import { broadcastFor, buildMagicPacket, networkFor, parseMac } from './core';

test('הודעת ההדלקה', () => {
  const packet = buildMagicPacket('01-02:03:04:05:aF');
  expect(packet).toHaveLength(102);
  expect([...packet.slice(0, 12)]).toEqual([255, 255, 255, 255, 255, 255, 1, 2, 3, 4, 5, 0xaf]);
  expect([...packet.slice(-6)]).toEqual([1, 2, 3, 4, 5, 0xaf]);
  expect(() => buildMagicPacket('xx')).toThrow();
});

test('parses Windows arp and Linux ip neigh output for the exact IP', () => {
  expect(parseMac('Interface: 10.0.0.50 --- 0x15\r\n  10.0.0.5     aa-bb-cc-00-00-05     dynamic\r\n', '10.0.0.5')).toBe('AA:BB:CC:00:00:05');
  expect(parseMac('10.0.0.5 dev eth0 lladdr aa:bb:cc:00:00:05 REACHABLE', '10.0.0.5')).toBe('AA:BB:CC:00:00:05');
  expect(parseMac('10.0.0.55 dev eth0 lladdr aa:bb:cc:00:00:05 REACHABLE', '10.0.0.5')).toBeUndefined();
  expect(parseMac('10.0.0.5 dev eth0 FAILED', '10.0.0.5')).toBeUndefined();
});

test('uses the first matching IPv4 network and its netmask', () => {
  const networks = [
    { address: '172.16.0.2', netmask: '255.255.0.0' },
    { address: '192.168.1.50', netmask: '255.255.255.128' },
    { address: '192.168.1.51', netmask: '255.255.255.0' }
  ];
  expect(networkFor('192.168.1.41', networks)).toBe(networks[1]);
  expect(broadcastFor('192.168.1.41', networks)).toBe('192.168.1.127');
  expect(networkFor('10.0.0.5', networks)).toBeUndefined();
  expect(broadcastFor('10.0.0.5', networks)).toBeUndefined();
});
