import { randomBytes } from 'node:crypto';
import type { Socket } from 'node:net';
import type { WSReadyState } from 'hono/ws';
import {
  closePayload, encodeText, readFrame, receiveFrame, WebSocketProtocolError, writeFrame, type Fragments,
} from '../core/websocket-frames.ts';

interface ConnectionEvents {
  open(): void;
  message(data: string | Uint8Array): void;
  close(code: number, reason: string, clean: boolean): void;
  error(): void;
}

export function createConnection(socket: Socket, client: boolean, events: ConnectionEvents) {
  let state: WSReadyState = 0;
  let fragments: Fragments | null = null;
  let pending = new Uint8Array(0);
  let length = 0;
  let peerCode = 1006;
  let peerReason = '';
  let receivedClose = false;
  let failed = false;
  let closeTimer: ReturnType<typeof setTimeout> | undefined;

  const frame = (opcode: number, payload: Uint8Array) =>
    writeFrame(opcode, payload, client ? randomBytes(4) : undefined);

  function finish() {
    state = 2;
    socket.end();
    if (closeTimer === undefined) closeTimer = setTimeout(() => { socket.destroy(); }, 30_000);
  }

  socket.on('error', () => {
    if (!failed) events.error();
    failed = true;
    socket.destroy();
  });
  socket.on('close', () => {
    state = 3;
    if (closeTimer !== undefined) clearTimeout(closeTimer);
    pending = new Uint8Array(0);
    fragments = null;
    events.close(peerCode, peerReason, receivedClose && !failed);
  });

  function fail(error: unknown) {
    if (failed || state === 3) return;
    failed = true;
    if (state === 1 && error instanceof WebSocketProtocolError) {
      socket.write(frame(8, closePayload(error.code, error.message)));
      finish();
    } else {
      state = 2;
      socket.destroy();
    }
    events.error();
  }

  function receive(chunk: Uint8Array) {
    if (failed || receivedClose || state === 3 || chunk.length === 0) return;
    let bytes = chunk;
    if (length > 0) {
      if (pending.length < length + chunk.length) {
        const grown = new Uint8Array(Math.max(length + chunk.length, pending.length * 2));
        grown.set(pending.subarray(0, length));
        pending = grown;
      }
      pending.set(chunk, length);
      bytes = pending.subarray(0, length + chunk.length);
    }

    let offset = 0;
    try {
      while (offset < bytes.length) {
        const decoded = readFrame(bytes.subarray(offset), !client);
        if (!decoded) break;
        offset += decoded.length;
        const result = receiveFrame(decoded, fragments);
        fragments = result.fragments;
        const effect = result.effect;
        if (effect.kind === 'close') {
          peerCode = effect.code;
          peerReason = effect.reason;
          receivedClose = true;
          if (state === 1) socket.write(frame(8, effect.payload));
          finish();
          return;
        }
        if (state !== 1) continue;
        if (effect.kind === 'pong') socket.write(frame(10, effect.payload));
        if (effect.kind === 'message') events.message(effect.data);
      }
    } catch (error) {
      fail(error);
      return;
    }

    const remaining = bytes.subarray(offset);
    length = remaining.length;
    if (length === 0) pending = new Uint8Array(0);
    else if (pending.length < length) pending = remaining.slice();
    else pending.set(remaining);
  }

  return {
    get readyState() { return state; },
    open() {
      if (state !== 0) return;
      state = 1;
      events.open();
    },
    send(data: string | ArrayBufferLike | ArrayBufferView | Blob) {
      if (state === 0) throw new Error('WebSocket is connecting');
      if (state !== 1) return;
      if (typeof data === 'string') {
        socket.write(frame(1, encodeText(data)));
      } else if (ArrayBuffer.isView(data)) {
        socket.write(frame(2, new Uint8Array(data.buffer, data.byteOffset, data.byteLength)));
      } else if (data instanceof ArrayBuffer) {
        socket.write(frame(2, new Uint8Array(data)));
      } else {
        throw new TypeError('Expected text or byte data');
      }
    },
    close(code?: number, reason?: string) {
      if (state === 0) {
        state = 2;
        socket.destroy();
      } else if (state === 1) {
        socket.write(frame(8, closePayload(code, reason)));
        state = 2;
        closeTimer = setTimeout(() => { socket.destroy(); }, 30_000);
      }
    },
    receive,
    fail
  };
}
