import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { acceptUpgrade, acceptedResponse, clientUpgrade, headerEnd, selectProtocol, serverUpgrade, websocketAccept } from '../src/runtime/core/websocket-handshake.ts';
import { closePayload, encodeText, readFrame, receiveFrame, WebSocketProtocolError, writeFrame } from '../src/runtime/core/websocket-frames.ts';

const mask = Uint8Array.of(0x37, 0xfa, 0x21, 0x3d);

test('the client and server implement the RFC 6455 handshake', () => {
  const key = 'dGhlIHNhbXBsZSBub25jZQ==';
  const accept = websocketAccept(key, (value) => createHash('sha1').update(value).digest('base64'));
  expect(accept).toBe('s3pPLMBiTxaQ9kYGzzhZRbK+xOo=');
  const target = new URL('wss://127.0.0.1:3001/control?name=tv');
  const request = clientUpgrade(target, key);
  expect(request.startsWith('GET /control?name=tv HTTP/1.1\r\nHost: 127.0.0.1:3001\r\n')).toBe(true);
  const headers = new Headers({
    upgrade: 'WebSocket', connection: 'keep-alive, Upgrade',
    'sec-websocket-key': key, 'sec-websocket-version': '13'
  });
  expect(acceptUpgrade('GET', headers)).toBe(key);
  expect(acceptUpgrade('POST', headers)).toBeNull();
  headers.set('sec-websocket-version', '12');
  expect(acceptUpgrade('GET', headers)).toBeNull();

  const response = serverUpgrade(accept, '');
  expect(acceptedResponse(response, accept)).toBe(true);
  expect(acceptedResponse(response, key)).toBe(false);
  expect(acceptedResponse(serverUpgrade(accept, 'chat'), accept)).toBe(false);
  expect(acceptedResponse(response.replace('101', '200'), accept)).toBe(false);
  expect(headerEnd(encodeText(response.slice(0, -1)))).toBe(-1);
  expect(headerEnd(encodeText(response + 'hello'))).toBe(response.length);
  expect(selectProtocol('chat, superchat')).toBe('chat');
  expect(() => selectProtocol('chat, chat')).toThrow();
});

test.each([0, 5, 125, 126, 256, 65535, 65536])('frame round trip for %i bytes', (size) => {
  const payload = new Uint8Array(size);
  if (size > 0) payload[size - 1] = 255;
  for (const key of [undefined, mask]) {
    const bytes = writeFrame(2, payload, key);
    expect(readFrame(bytes.subarray(0, 1), !!key)).toBeNull();
    expect(readFrame(bytes.subarray(0, -1), !!key)).toBeNull();
    expect(readFrame(bytes, !!key)).toEqual({ fin: true, opcode: 2, payload, length: bytes.length });
  }
});

test('masking matches the RFC example and is required only from clients', () => {
  const wire = writeFrame(1, encodeText('Hello'), mask);
  expect([...wire]).toEqual([0x81, 0x85, 0x37, 0xfa, 0x21, 0x3d, 0x7f, 0x9f, 0x4d, 0x51, 0x58]);
  expect(() => readFrame(wire, false)).toThrow(WebSocketProtocolError);
  expect(() => readFrame(writeFrame(1, encodeText('Hello')), true)).toThrow(WebSocketProtocolError);
});

test('a ping between text fragments preserves the message and yields a pong', () => {
  const payload = encodeText('אבג');
  const first = receiveFrame(readFrame(writeFrame(1, payload.subarray(0, 3), mask, false), true)!, null);
  const ping = receiveFrame(readFrame(writeFrame(9, encodeText('ping'), mask), true)!, first.fragments);
  expect(ping.effect).toEqual({ kind: 'pong', payload: encodeText('ping') });
  const last = receiveFrame(readFrame(writeFrame(0, payload.subarray(3), mask), true)!, ping.fragments);
  expect(last).toEqual({ fragments: null, effect: { kind: 'message', data: 'אבג' } });
});

test('close frames preserve code and reason and reject invalid encodings', () => {
  const payload = closePayload(1008, 'target not allowed');
  const closed = receiveFrame(readFrame(writeFrame(8, payload), false)!, null);
  expect(closed.effect).toEqual({ kind: 'close', code: 1008, reason: 'target not allowed', payload });
  expect(() => closePayload(1006)).toThrow();
  expect(() => closePayload(1000, 'א'.repeat(62))).toThrow();
  expect(() => receiveFrame(readFrame(writeFrame(8, Uint8Array.of(3)), false)!, null)).toThrow(WebSocketProtocolError);
  expect(() => receiveFrame(readFrame(writeFrame(1, Uint8Array.of(0xc0, 0xaf)), false)!, null)).toThrow(WebSocketProtocolError);
});

test('invalid control frames, lengths, and unexpected continuations are rejected', () => {
  const empty = new Uint8Array(0);
  expect(() => readFrame(writeFrame(9, empty, undefined, false), false)).toThrow(WebSocketProtocolError);
  expect(() => readFrame(Uint8Array.of(0x82, 126, 0, 5), false)).toThrow(WebSocketProtocolError);
  expect(() => readFrame(Uint8Array.of(0x82, 127, 0x80, 0, 0, 0, 0, 0, 0, 0), false)).toThrow(WebSocketProtocolError);
  expect(() => receiveFrame(readFrame(writeFrame(0, empty), false)!, null)).toThrow(WebSocketProtocolError);
});
