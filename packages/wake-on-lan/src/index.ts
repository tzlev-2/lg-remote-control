export { broadcastFor, buildMagicPacket, networkFor, parseMac, type Ipv4Network } from './core';
export { isAwake, localNetworks, readMac, waitAwake, wake, type WaitAwakeOptions } from './node';

// הממשק הישן, עד שהשרתים הישנים יוחלפו.
export {
  sendWakeOnLan,
  checkPing,
  checkPingWithRetries,
  wakeDeviceAndVerify
} from './wol_script';

export type { WolCallback } from './wol_script';
