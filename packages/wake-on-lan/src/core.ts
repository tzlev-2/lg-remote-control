/** החלק הטהור: בניית ההודעה שמדליקה מכשיר. */
export function buildMagicPacket(mac: string): Uint8Array {
  const hex = mac.replace(/[:\-\s]/g, '');
  if (!/^[0-9a-f]{12}$/i.test(hex)) throw new Error('פורמט כתובת MAC אינו תקין. הכתובת צריכה להכיל 12 תווים הקסדצימליים.');
  const address = hex.match(/../g)!.map((pair) => parseInt(pair, 16));
  const packet = new Uint8Array(6 + 16 * 6).fill(0xff, 0, 6);
  for (let i = 0; i < 16; i++) packet.set(address, 6 + i * 6);
  return packet;
}

export interface Ipv4Network {
  address: string;
  netmask: string;
}

/** Reads the MAC for an exact IPv4 address from arp or ip neigh output. */
export function parseMac(text: string, ip: string): string | undefined {
  const line = text.split('\n').find((item) => item.split(/[\s()]+/).includes(ip));
  return /\b([0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b/i.exec(line ?? '')?.[0].replace(/-/g, ':').toUpperCase();
}

const toNumber = (ip: string) => ip.split('.').reduce((sum, part) => sum * 256 + Number(part), 0);

/** Finds the first local IPv4 network containing the address. */
export function networkFor(ip: string, networks: readonly Ipv4Network[]): Ipv4Network | undefined {
  const address = toNumber(ip);
  return networks.find((network) => {
    const mask = toNumber(network.netmask);
    return (address & mask) === (toNumber(network.address) & mask);
  });
}

/** Returns the broadcast address on the matching local IPv4 network. */
export function broadcastFor(ip: string, networks: readonly Ipv4Network[]): string | undefined {
  const network = networkFor(ip, networks);
  if (!network) return;
  const broadcast = (toNumber(ip) | ~toNumber(network.netmask)) >>> 0;
  return [24, 16, 8, 0].map((shift) => (broadcast >>> shift) & 255).join('.');
}
