import { expect, test } from 'bun:test';
import { readConfig } from '../src/config.ts';
import { imageContentType } from '../src/images/core/image-type.ts';
import { parseWake } from '../src/power/core/wake.ts';
import { decideToggle, findPresetTarget } from '../src/presets/core/preset.ts';
import { keyEffect } from '../src/remote/core/registration.ts';
import { isPrivateIp } from '../src/tvs/core/tvs.ts';

test('wake parsing validates requests before effects and preserves timeout defaults and bounds', () => {
  const request = { ipAddress: '10.0.0.5', macAddress: 'aa-bb-cc-00-00-05' };
  expect(parseWake(request, isPrivateIp)).toEqual({
    kind: 'wake', ip: '10.0.0.5', mac: 'aa-bb-cc-00-00-05', broadcast: undefined, delay: 5000, timeout: 45000
  });
  expect(parseWake({ ...request, broadcast: '255.255.255.255', waitBeforePingSeconds: 100, pingTotalTimeoutSeconds: 0 }, isPrivateIp))
    .toMatchObject({ kind: 'wake', broadcast: '255.255.255.255', delay: 90000, timeout: 0 });
  expect(parseWake({ ipAddress: request.ipAddress, dryRun: 'yes', pingTotalTimeoutSeconds: -1 }, isPrivateIp))
    .toEqual({ kind: 'ping', ip: request.ipAddress, timeout: 45000 });
  for (const change of [{ ipAddress: '127.0.0.1' }, { macAddress: 'invalid' }, { broadcast: '0.0.0.0', dryRun: true }]) {
    expect(parseWake({ ...request, ...change }, isPrivateIp)).toMatchObject({ kind: 'invalid' });
  }
});

test('preset lookup prefers normalized MAC to IP and can fall back to IP', () => {
  const ipMatch = { tv: { ip: '10.0.0.4' } };
  const macMatch = { tv: { ip: '10.0.0.5', 'mac-address': 'AA:BB:CC:00:00:05' } };
  expect(findPresetTarget([ipMatch, macMatch], { ipAddress: ipMatch.tv.ip, macAddress: 'aa-bb-cc-00-00-05' })).toBe(macMatch);
  expect(findPresetTarget([ipMatch, macMatch], { ipAddress: ipMatch.tv.ip, macAddress: 'AA' })).toBe(ipMatch);
  expect(findPresetTarget([ipMatch, macMatch], {})).toBeUndefined();
});

test('preset toggle cancels startup, stops active playback, or starts a preset', () => {
  expect(decideToggle({ starting: true, rendererStatus: 'playing', playerActive: true })).toEqual({ kind: 'cancel' });
  expect(decideToggle({ starting: false, rendererStatus: 'loading', playerActive: true })).toEqual({ kind: 'stop', via: 'player' });
  expect(decideToggle({ starting: false, rendererStatus: 'playing', playerActive: false })).toEqual({ kind: 'stop', via: 'renderer' });
  expect(decideToggle({ starting: false, rendererStatus: 'paused', playerActive: true })).toEqual({ kind: 'play' });
  expect(decideToggle({ starting: false })).toEqual({ kind: 'play' });
});

test('relay registration prefers the discovered record and rejects unrecognized registrations', () => {
  expect(keyEffect(true, true)).toBe('add');
  expect(keyEffect(true, false)).toBe('add');
  expect(keyEffect(false, true)).toBe('save');
  expect(keyEffect(false, false)).toBe('reject');
});

test('image content type honors the device header and falls back to JPEG or PNG signatures', () => {
  const jpeg = Uint8Array.of(0xff, 0xd8, 0xff);
  expect(imageContentType(null, jpeg)).toBe('image/jpeg');
  expect(imageContentType('', Uint8Array.of(0x89, 0x50, 0x4e, 0x47))).toBe('image/png');
  expect(imageContentType('image/WebP', Uint8Array.of())).toBe('image/WebP');
  expect(imageContentType('text/html', jpeg)).toBeUndefined();
  expect(imageContentType(null, Uint8Array.of(0xff, 0xd8))).toBeUndefined();
});

test('configuration resolves supplied and default paths with an injected resolver', () => {
  const resolve = (root: string, path: string) => `${root}/${path}`;
  expect(readConfig({ MODULES: ' ui, wol, ', PORT: '0', DLNA_INTERFACES: '10.0.0.1, ', TVS_FILE: 'custom.json' }, 'root', resolve))
    .toEqual({
      modules: new Set(['ui', 'wol']), port: 0, interfaces: ['10.0.0.1'],
      tvsFile: 'root/custom.json', presetsFile: 'root/data/presets.json', pagesFile: 'root/data/pages.json',
      uiDir: 'root/packages/webos-remote-ui/build'
    });
  expect(readConfig({}, 'root', resolve).modules).toEqual(new Set(['ui', 'webos', 'wol', 'dlna', 'presets']));
  expect(() => readConfig({ MODULES: 'invalid' }, 'root', resolve)).toThrow();
  expect(() => readConfig({ PORT: '65536' }, 'root', resolve)).toThrow();
});
