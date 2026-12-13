import type { UpgradeWebSocket } from 'hono/ws';

interface TvSocketEvents {
  open(): void;
  message(data: unknown): void;
  close(): void;
  error(): void;
}

export type ConnectTv = (target: URL, events: TvSocketEvents) => Pick<WebSocket, 'readyState' | 'send' | 'close'>;

export interface Runtime {
  upgradeWebSocket: UpgradeWebSocket;
  compareMediaNames(left: string, right: string): number;
  readStaticFile(path: string): Promise<Response | null>;
  readTextFile(path: string): Promise<string | null>;
  connectTv: ConnectTv;
  fetchImage(url: URL, init: RequestInit): Promise<Response>;
}
