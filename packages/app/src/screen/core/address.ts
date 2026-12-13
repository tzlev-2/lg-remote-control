import { pageUrl } from '../../contract/index.ts';

interface InterfaceAddress {
  family: string;
  internal: boolean;
  address: string;
  netmask: string;
}

function ipv4(value: string): number | undefined {
  const octets = value.split('.');
  if (octets.length !== 4) return undefined;
  let address = 0;
  for (const octet of octets) {
    if (!/^(0|[1-9]\d{0,2})$/.test(octet) || Number(octet) > 255) return undefined;
    address = (address << 8) | Number(octet);
  }
  return address;
}

export function matchingInterface(
  tvIp: string,
  interfaces: Record<string, InterfaceAddress[] | undefined>
): string | undefined {
  const target = ipv4(tvIp);
  if (target === undefined) return undefined;

  let best: string | undefined;
  let bestPrefix = -1;
  for (const name of Object.keys(interfaces)) {
    for (const entry of interfaces[name] ?? []) {
      if (entry.internal || entry.family !== 'IPv4') continue;
      const address = ipv4(entry.address);
      const mask = ipv4(entry.netmask);
      if (address === undefined || mask === undefined) continue;

      const hostBits = (~mask) >>> 0;
      if ((hostBits & (hostBits + 1)) !== 0 || (address & mask) !== (target & mask)) continue;
      if (address === target) return entry.address;

      const prefix = Math.clz32(hostBits);
      if (prefix > bestPrefix) {
        best = entry.address;
        bestPrefix = prefix;
      }
    }
  }
  return best;
}

export function configuredScreenBase(value: string): string | undefined {
  const address = pageUrl(value);
  if (!address) return undefined;
  const url = new URL(address);
  if (url.username || url.password || url.search || url.hash) return undefined;
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}
