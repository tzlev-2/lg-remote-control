import { parseSearchResponse, type SearchResponse } from 'dlna.js/core';

export const DIAL_TARGET = 'urn:dial-multiscreen-org:service:dial:1';

/** כתובת ה־MAC שהמסך עצמו מפרסם להדלקה מרחוק (DIAL). */
export function parseWakeup(text: string): string | undefined {
  return /^WAKEUP:.*\bMAC=((?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2})/im.exec(text)?.[1]!.replaceAll('-', ':').toUpperCase();
}

function matchesHost(ip: string, location: string): boolean {
  return URL.canParse(location) && new URL(location).hostname === ip;
}

function wakeupFromDatagram(ip: string, text: string): string | undefined {
  const location = /^LOCATION:[ \t]*([^\r\n]+)/im.exec(text)?.[1]?.trim();
  return location && matchesHost(ip, location) ? parseWakeup(text) : undefined;
}

export function findWakeup(ip: string, responses: readonly SearchResponse[]): string | undefined {
  for (const { location, headers } of responses) {
    if (!matchesHost(ip, location) || !headers.WAKEUP) continue;
    const mac = parseWakeup(`WAKEUP: ${headers.WAKEUP}`);
    if (mac) return mac;
  }
}

type DialMatch = { kind: 'standard' } | { kind: 'legacy'; mac: string };

export function matchDialDatagram(ip: string, text: string): DialMatch | undefined {
  const mac = wakeupFromDatagram(ip, text);
  if (!mac) return undefined;
  const response = parseSearchResponse(text, DIAL_TARGET);
  if (response && findWakeup(ip, [response]) === mac) return { kind: 'standard' };
  // Older replies can carry WAKEUP without all the headers required by SSDP search.
  return { kind: 'legacy', mac };
}
