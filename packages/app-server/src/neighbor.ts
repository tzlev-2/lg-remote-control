import { createSocket } from 'node:dgram';
import { broadcastFor, localNetworks, networkFor, readMac, type Ipv4Network } from 'wake-on-lan';

/** כתובת ה־MAC שהמסך עצמו מפרסם להדלקה מרחוק (DIAL). */
export function parseWakeup(text: string): string | undefined {
  return /^WAKEUP:.*\bMAC=((?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2})/im.exec(text)?.[1]!.replaceAll('-', ':').toUpperCase();
}

/** שואל את הרשת מי תומך ב־DIAL, ומחכה לתשובה של המסך. */
function askMac(ip: string, networks: readonly Ipv4Network[]): Promise<string | undefined> {
  return new Promise((resolve) => {
    const socket = createSocket('udp4');
    const done = (mac?: string) => {
      clearTimeout(timer);
      socket.removeAllListeners('message');
      try {
        socket.close();
      } catch {
        // כבר נסגר.
      }
      resolve(mac);
    };
    const timer = setTimeout(done, 3000);
    socket.on('error', () => done());
    socket.on('message', (data, from) => {
      const mac = from.address === ip ? parseWakeup(data.toString()) : undefined;
      if (mac) done(mac);
    });
    const local = networkFor(ip, networks)?.address;
    socket.bind(0, local, () => {
      try {
        if (local) socket.setMulticastInterface(local);
        const search = ['M-SEARCH * HTTP/1.1', 'HOST: 239.255.255.250:1900', 'MAN: "ssdp:discover"', 'MX: 1', 'ST: urn:dial-multiscreen-org:service:dial:1', '', ''].join('\r\n');
        // פעמיים, כי הודעות UDP הולכות לאיבוד.
        for (let i = 0; i < 2; i++) socket.send(search, 1900, '239.255.255.250');
      } catch {
        done();
      }
    });
  });
}

/** מה שצריך כדי להדליק מרחוק מכשיר שמחובר עכשיו. */
export async function findNeighbor(ip: string): Promise<{ 'mac-address'?: string; wol_broadcast?: string }> {
  const networks = localNetworks();
  const mac = (await askMac(ip, networks)) ?? (await readMac(ip));
  return { 'mac-address': mac, wol_broadcast: broadcastFor(ip, networks) };
}
