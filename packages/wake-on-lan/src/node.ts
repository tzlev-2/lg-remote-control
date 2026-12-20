import { execFile } from 'node:child_process';
import * as dgram from 'node:dgram';
import { networkInterfaces } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';
import { buildMagicPacket, parseMac, type Ipv4Network } from './core';

/** שולח את הודעת ההדלקה. */
export function wake(mac: string, broadcast = '255.255.255.255', port = 9): Promise<void> {
  const packet = buildMagicPacket(mac);
  return new Promise((resolve, reject) => {
    const socket = dgram.createSocket('udp4');
    const finish = (error?: Error | null) => {
      socket.close();
      if (error) reject(error);
      else resolve();
    };
    socket.once('error', (err) => finish(err));
    socket.bind(0, () => {
      socket.setBroadcast(true);
      socket.send(packet, port, broadcast, finish);
    });
  });
}

/** האם המכשיר עונה ברשת. */
export function isAwake(ip: string, timeoutSeconds = 2): Promise<boolean> {
  const milliseconds = Math.ceil(timeoutSeconds * 1000);
  const args = process.platform === 'win32'
    ? ['-n', '1', '-w', String(milliseconds), ip]
    : ['-n', '-c', '1', '-W', String(process.platform === 'darwin' ? milliseconds : timeoutSeconds), ip];
  return new Promise((resolve) => {
    execFile('ping', args, { timeout: milliseconds + 1000, windowsHide: true }, (error) => resolve(error === null));
  });
}

/** Reads a MAC from the operating system's neighbor table. */
export function readMac(ip: string): Promise<string | undefined> {
  if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) return Promise.resolve(undefined);
  const windows = process.platform === 'win32';
  const command = windows ? 'arp' : 'ip';
  const args = windows ? ['-a', ip] : ['neigh', 'show', ip];
  return new Promise<string | undefined>((resolve) => {
    execFile(command, args, { timeout: 3000, windowsHide: true }, (_error, stdout) => {
      resolve(parseMac(stdout, ip));
    });
  }).catch(() => undefined);
}

/** Returns IPv4 interfaces that are available for communicating with neighbors. */
export function localNetworks(): Ipv4Network[] {
  return Object.values(networkInterfaces()).flatMap((list) =>
    (list ?? []).filter((item) => item.family === 'IPv4' && !item.internal)
  );
}

export interface WaitAwakeOptions {
  signal?: AbortSignal;
  isAwake?: (ip: string) => Promise<boolean>;
  sleep?: (milliseconds: number) => Promise<void>;
}

/** Polls until the device responds, the timeout elapses, or the wait is cancelled. */
export async function waitAwake(
  ip: string,
  timeout: number,
  { signal, isAwake: probe = isAwake, sleep: delay = (ms) => sleep(ms) }: WaitAwakeOptions = {}
): Promise<boolean> {
  const end = Date.now() + timeout;
  for (;;) {
    if (signal?.aborted) return false;
    const awake = await probe(ip);
    if (signal?.aborted) return false;
    if (awake) return true;
    if (Date.now() >= end) return false;
    await delay(1000);
  }
}
