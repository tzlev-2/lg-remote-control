// Match the previous transport's default message limit.
const maxMessageBytes = 100 * 1024 * 1024;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

export class WebSocketProtocolError extends Error {
  constructor(readonly code: number, message: string) {
    super(message);
  }
}

interface Frame {
  fin: boolean;
  opcode: number;
  payload: Uint8Array;
  length: number;
}

export function readFrame(bytes: Uint8Array, expectMask: boolean): Frame | null {
  if (bytes.length < 2) return null;
  const first = bytes[0];
  const fin = (first & 128) !== 0;
  const opcode = first & 15;
  const masked = (bytes[1] & 128) !== 0;
  let size = bytes[1] & 127;
  if ((first & 112) !== 0 || ![0, 1, 2, 8, 9, 10].includes(opcode) || masked !== expectMask ||
      (opcode >= 8 && (!fin || size > 125))) {
    throw new WebSocketProtocolError(1002, 'Invalid frame header');
  }

  let start = 2;
  if (size === 126) {
    if (bytes.length < 4) return null;
    size = bytes[2] * 256 + bytes[3];
    if (size < 126) throw new WebSocketProtocolError(1002, 'Non-minimal frame length');
    start = 4;
  } else if (size === 127) {
    if (bytes.length < 10) return null;
    if (bytes[2] >= 128) throw new WebSocketProtocolError(1002, 'Invalid frame length');
    size = 0;
    for (let i = 2; i < 10; i++) size = size * 256 + bytes[i];
    if (size < 65536) throw new WebSocketProtocolError(1002, 'Non-minimal frame length');
    start = 10;
  }
  if (size > maxMessageBytes) throw new WebSocketProtocolError(1009, 'Frame too large');

  const offset = start + (masked ? 4 : 0);
  const length = offset + size;
  if (bytes.length < length) return null;
  const payload = new Uint8Array(size);
  if (masked) {
    for (let i = 0; i < size; i++) payload[i] = bytes[offset + i] ^ bytes[start + (i % 4)];
  } else {
    payload.set(bytes.subarray(offset, length));
  }
  return { fin, opcode, payload, length };
}

export function writeFrame(opcode: number, payload: Uint8Array, mask?: Uint8Array, fin = true): Uint8Array {
  const size = payload.length;
  const start = size < 126 ? 2 : size < 65536 ? 4 : 10;
  const offset = start + (mask ? 4 : 0);
  const bytes = new Uint8Array(offset + size);
  bytes[0] = (fin ? 128 : 0) | opcode;
  bytes[1] = (mask ? 128 : 0) | (start === 2 ? size : start === 4 ? 126 : 127);
  let length = size;
  for (let i = start - 1; i >= 2; i--) {
    bytes[i] = length % 256;
    length = Math.floor(length / 256);
  }
  if (mask) {
    bytes.set(mask, start);
    for (let i = 0; i < size; i++) bytes[offset + i] = payload[i] ^ mask[i % 4];
  } else {
    bytes.set(payload, offset);
  }
  return bytes;
}

export function encodeText(text: string): Uint8Array {
  return encoder.encode(text);
}

function decodeText(payload: Uint8Array): string {
  try {
    return decoder.decode(payload);
  } catch {
    throw new WebSocketProtocolError(1007, 'Invalid UTF-8');
  }
}

function validCloseCode(code: number): boolean {
  return (code >= 1000 && code <= 1014 && code !== 1004 && code !== 1005 && code !== 1006) ||
    (code >= 3000 && code <= 4999);
}

export function closePayload(code?: number, reason = ''): Uint8Array {
  if (code === undefined) return new Uint8Array(0);
  if (!Number.isInteger(code) || !validCloseCode(code)) throw new RangeError('Invalid WebSocket close code');
  const text = encodeText(reason);
  if (text.length > 123) throw new RangeError('WebSocket close reason exceeds 123 bytes');
  const payload = new Uint8Array(2 + text.length);
  payload[0] = code >> 8;
  payload[1] = code & 255;
  payload.set(text, 2);
  return payload;
}

export interface Fragments {
  opcode: number;
  payload: Uint8Array;
  size: number;
  previous: Fragments | null;
}

type FrameEffect =
  | { kind: 'close'; code: number; reason: string; payload: Uint8Array }
  | { kind: 'pong'; payload: Uint8Array }
  | { kind: 'message'; data: string | Uint8Array }
  | { kind: 'none' };

export function receiveFrame(frame: Frame, fragments: Fragments | null): { fragments: Fragments | null; effect: FrameEffect } {
  const { opcode, payload } = frame;
  if (opcode === 8) {
    if (payload.length === 0) return { fragments: null, effect: { kind: 'close', code: 1005, reason: '', payload } };
    const code = payload[0] * 256 + payload[1];
    if (payload.length < 2 || !validCloseCode(code)) throw new WebSocketProtocolError(1002, 'Invalid close code');
    return { fragments: null, effect: { kind: 'close', code, reason: decodeText(payload.subarray(2)), payload } };
  }
  if (opcode === 9) return { fragments, effect: { kind: 'pong', payload } };
  if (opcode === 10) return { fragments, effect: { kind: 'none' } };
  if ((opcode === 0) !== (fragments !== null)) throw new WebSocketProtocolError(1002, 'Unexpected continuation');

  const messageOpcode = fragments?.opcode ?? opcode;
  const size = (fragments?.size ?? 0) + payload.length;
  if (size > maxMessageBytes) throw new WebSocketProtocolError(1009, 'Message too large');
  if (!frame.fin) {
    // Empty continuations need no list entry once the message has started.
    const next = payload.length === 0 && fragments ? fragments : { opcode: messageOpcode, payload, size, previous: fragments };
    return { fragments: next, effect: { kind: 'none' } };
  }

  let message = payload;
  if (fragments) {
    message = new Uint8Array(size);
    message.set(payload, fragments.size);
    for (let part: Fragments | null = fragments; part; part = part.previous) {
      message.set(part.payload, part.size - part.payload.length);
    }
  }
  return { fragments: null, effect: { kind: 'message', data: messageOpcode === 1 ? decodeText(message) : message } };
}
