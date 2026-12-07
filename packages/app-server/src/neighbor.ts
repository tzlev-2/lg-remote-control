import { createSocket } from 'node:dgram';
import { networkInterfaces } from 'node:os';

/** כתובת ה־MAC מתוך הפלט של arp או של ip neigh. */
export function parseMac(text: string, ip: string): string | undefined {
  const line = text.split('\n').find((item) => item.split(/[\s()]+/).includes(ip));
  return /\b([0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b/i.exec(line ?? '')?.[0].replaceAll('-', ':').toUpperCase();
}

interface Network {
  address: string;
  netmask: string;
}

const toNumber = (ip: string) => ip.split('.').reduce((sum, part) => sum * 256 + Number(part), 0);
const isSameNetwork = (ip: string, { address, netmask }: Network) => (toNumber(ip) & toNumber(netmask)) === (toNumber(address) & toNumber(netmask));

/** כתובת ה־MAC שהמסך עצמו מפרסם להדלקה מרחוק (DIAL). */
export function parseWakeup(text: string): string | undefined {
  return /^WAKEUP:.*\bMAC=((?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2})/im.exec(text)?.[1]!.replaceAll('-', ':').toUpperCase();
}

/** שואל את הרשת מי תומך ב־DIAL, ומחכה לתשובה של המסך. */
function askMac(ip: string, networks: Network[]): Promise<string | undefined> {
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
    const local = networks.find((network) => isSameNetwork(ip, network))?.address;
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

async function readMac(ip: string): Promise<string | undefined> {
  try {
    const command = process.platform === 'win32' ? ['arp', '-a', ip] : ['ip', 'neigh', 'show', ip];
    const run = Bun.spawn(command, { stdout: 'pipe', stderr: 'ignore', timeout: 3000, windowsHide: true });
    return parseMac(await new Response(run.stdout).text(), ip);
  } catch {
    // בלי כתובת MAC השלט עובד, ורק ההדלקה מרחוק חסרה.
  }
}

/** כתובת השידור של הרשת המקומית שבה נמצאת הכתובת. */
export function broadcastFor(ip: string, networks: Network[]): string | undefined {
  const network = networks.find((item) => isSameNetwork(ip, item));
  if (!network) return;
  const last = (toNumber(ip) | ~toNumber(network.netmask)) >>> 0;
  return [24, 16, 8, 0].map((shift) => (last >>> shift) & 255).join('.');
}

/** מה שצריך כדי להדליק מרחוק מכשיר שמחובר עכשיו. */
export async function findNeighbor(ip: string): Promise<{ 'mac-address'?: string; wol_broadcast?: string }> {
  const networks = Object.values(networkInterfaces()).flatMap((list) => (list ?? []).filter((item) => item.family === 'IPv4' && !item.internal));
  const mac = (await askMac(ip, networks)) ?? (await readMac(ip));
  return { 'mac-address': mac, wol_broadcast: broadcastFor(ip, networks) };
}
