import { networkInterfaces } from 'node:os';

/** כתובת ה־MAC מתוך הפלט של arp או של ip neigh. */
export function parseMac(text: string, ip: string): string | undefined {
  const line = text.split('\n').find((item) => item.split(/[\s()]+/).includes(ip));
  return /\b([0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b/i.exec(line ?? '')?.[0].replaceAll('-', ':').toUpperCase();
}

const toNumber = (ip: string) => ip.split('.').reduce((sum, part) => sum * 256 + Number(part), 0);

/** כתובת השידור של הרשת המקומית שבה נמצאת הכתובת. */
export function broadcastFor(ip: string, networks: { address: string; netmask: string }[]): string | undefined {
  for (const { address, netmask } of networks) {
    const mask = toNumber(netmask) >>> 0;
    if ((toNumber(ip) & mask) !== (toNumber(address) & mask)) continue;
    const last = (toNumber(ip) | ~mask) >>> 0;
    return [24, 16, 8, 0].map((shift) => (last >>> shift) & 255).join('.');
  }
}

/** מה שצריך כדי להדליק מרחוק מכשיר שמחובר עכשיו. */
export async function findNeighbor(ip: string): Promise<{ 'mac-address'?: string; wol_broadcast?: string }> {
  const networks = Object.values(networkInterfaces()).flatMap((list) => (list ?? []).filter((item) => item.family === 'IPv4' && !item.internal));
  let mac: string | undefined;
  try {
    const command = process.platform === 'win32' ? ['arp', '-a', ip] : ['ip', 'neigh', 'show', ip];
    const run = Bun.spawn(command, { stdout: 'pipe', stderr: 'ignore', timeout: 3000, windowsHide: true });
    mac = parseMac(await new Response(run.stdout).text(), ip);
  } catch {
    // בלי כתובת MAC השלט עובד, ורק ההדלקה מרחוק חסרה.
  }
  return { 'mac-address': mac, wol_broadcast: broadcastFor(ip, networks) };
}
