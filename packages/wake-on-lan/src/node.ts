import { execFile } from 'node:child_process';
import * as dgram from 'node:dgram';
import { networkInterfaces } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';
import * as ping from 'ping';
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
    socket.once('error', finish);
    socket.bind(() => {
      socket.setBroadcast(true);
      socket.send(packet, port, broadcast, finish);
    });
  });
}

/** האם המכשיר עונה ברשת. */
export async function isAwake(ip: string, timeoutSeconds = 2): Promise<boolean> {
  return (await ping.promise.probe(ip, { timeout: timeoutSeconds })).alive;
}

/** Reads a MAC from the operating system's neighbor table. */
export function readMac(ip: string): Promise<string | undefined> {
  if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) return Promise.resolve(undefined);
  const [command, ...args] = process.platform === 'win32' ? ['arp', '-a', ip] : ['ip', 'neigh', 'show', ip];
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
  { signal, isAwake: probe = isAwake, sleep: delay = sleep }: WaitAwakeOptions = {}
): Promise<boolean> {
  const end = Date.now() + timeout;
  for (;;) {
    if (signal?.aborted) return false;
    if (await probe(ip)) return true;
    if (Date.now() >= end) return false;
    await delay(1000);
  }
}
