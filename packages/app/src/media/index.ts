import { plainId, type Device, type Watcher } from 'dlna.js';

export function findDevice(watcher: Watcher, id: string): Device | undefined {
  return [...watcher.devices.values()].find((device) => plainId(device.id) === plainId(id));
}
export { compareMediaNames } from './core/compare-names.ts';
