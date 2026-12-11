const magic = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const keyPattern = /^[A-Za-z0-9+/]{22}==$/;
const tokenPattern = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

export const maxUpgradeHeaders = 16 * 1024;

export function websocketAccept(key: string, sha1Base64: (value: string) => string): string {
  return sha1Base64(key + magic);
}

function containsToken(value: string | null, token: string): boolean {
  return value?.split(',').some((part) => part.trim().toLowerCase() === token) ?? false;
}

export function acceptUpgrade(method: string | undefined, headers: Headers): string | null {
  const key = headers.get('sec-websocket-key');
  if (method !== 'GET' || !containsToken(headers.get('upgrade'), 'websocket') ||
      !containsToken(headers.get('connection'), 'upgrade') ||
      headers.get('sec-websocket-version') !== '13' || !key || !keyPattern.test(key)) return null;
  return key;
}

export function selectProtocol(value: string | null): string {
  if (value === null) return '';
  const protocols = value.split(',').map((part) => part.trim());
  if (!protocols.every((protocol) => tokenPattern.test(protocol)) ||
      new Set(protocols).size !== protocols.length) throw new Error('Invalid WebSocket subprotocols');
  return protocols[0];
}

export function serverUpgrade(accept: string, protocol: string): string {
  return 'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
    'Sec-WebSocket-Accept: ' + accept + '\r\n' +
    (protocol ? 'Sec-WebSocket-Protocol: ' + protocol + '\r\n' : '') + '\r\n';
}

export function clientUpgrade(target: URL, key: string): string {
  return 'GET ' + target.pathname + target.search + ' HTTP/1.1\r\nHost: ' + target.host +
    '\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\n' +
    'Sec-WebSocket-Key: ' + key + '\r\n\r\n';
}

export function headerEnd(bytes: Uint8Array): number {
  for (let i = 3; i < bytes.length; i++) {
    if (bytes[i - 3] === 13 && bytes[i - 2] === 10 && bytes[i - 1] === 13 && bytes[i] === 10) return i + 1;
  }
  return -1;
}

export function acceptedResponse(text: string, accept: string): boolean {
  const lines = text.split('\r\n');
  if (!/^HTTP\/1\.1 101(?: |$)/.test(lines[0])) return false;
  const headers = new Headers();
  for (let i = 1; i < lines.length && lines[i] !== ''; i++) {
    const colon = lines[i].indexOf(':');
    if (colon < 1 || !tokenPattern.test(lines[i].slice(0, colon))) return false;
    headers.append(lines[i].slice(0, colon), lines[i].slice(colon + 1).trim());
  }
  return containsToken(headers.get('upgrade'), 'websocket') &&
    containsToken(headers.get('connection'), 'upgrade') &&
    headers.get('sec-websocket-accept') === accept &&
    !headers.has('sec-websocket-extensions') && !headers.has('sec-websocket-protocol');
}
