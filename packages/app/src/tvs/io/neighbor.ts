import { createSocket } from 'node:dgram';
import { createDlna, nodePorts, type UdpPort } from 'dlna.js';
import { SSDP_ADDRESS, SSDP_PORT } from 'dlna.js/core';
import { broadcastFor, localNetworks, networkFor, readMac } from 'wake-on-lan';
import { DIAL_TARGET, findWakeup, matchDialDatagram } from '../core/dial.ts';
import type { FindNeighbor } from '../ports.ts';

const TIMEOUT = 3000;

// DIAL sends twice from the same socket, on the interface that reaches the TV.
function dialUdp(address: string | undefined, stop: AbortController, matched: (text: string) => boolean): UdpPort {
  return {
    open({ onMessage }) {
      return new Promise((resolve, reject) => {
        const socket = createSocket('udp4');
        const fail = (error: Error) => {
          socket.close();
          reject(error);
        };
        socket.once('error', fail);
        socket.on('message', (data) => {
          const text = data.toString();
          if (stop.signal.aborted || !matched(text)) return;
          onMessage(text);
          stop.abort();
        });
        socket.bind(0, address, () => {
          socket.off('error', fail);
          socket.on('error', () => stop.abort());
          resolve({
            async send(text) {
              if (address) socket.setMulticastInterface(address);
              const request = text.replace(/^MX:[^\r\n]*/im, 'MX: 1');
              for (let i = 0; i < 2; i++) socket.send(request, SSDP_PORT, SSDP_ADDRESS);
            },
            async close() {
              socket.close();
            }
          });
        });
      });
    }
  };
}

/** מה שצריך כדי להדליק מרחוק מכשיר שמחובר עכשיו. */
export const findNeighbor: FindNeighbor = async (ip) => {
  const networks = localNetworks();
  const address = networkFor(ip, networks)?.address;
  const stop = new AbortController();
  let legacyMac: string | undefined;
  const udp = dialUdp(address, stop, (text) => {
    const match = matchDialDatagram(ip, text);
    if (match?.kind === 'legacy') legacyMac = match.mac;
    return !!match;
  });
  const dlna = createDlna({ ...nodePorts, udp });
  const timer = setTimeout(() => stop.abort(), TIMEOUT);
  const responses = await dlna.search(DIAL_TARGET, { timeout: TIMEOUT, signal: stop.signal })
    .catch(() => [])
    .finally(() => clearTimeout(timer));
  const mac = legacyMac ?? findWakeup(ip, responses) ?? (await readMac(ip));
  return { 'mac-address': mac, wol_broadcast: broadcastFor(ip, networks) };
};
