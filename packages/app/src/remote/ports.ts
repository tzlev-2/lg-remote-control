export interface RelayTvs<T> {
  isKnown(host: string): boolean;
  keyFor(host: string): string | undefined;
  saveKey(host: string, key: string): Promise<void>;
  addWithKey(tv: T, key: string): Promise<void>;
}

export interface RelayClient {
  send(text: string): void;
  close(code: number, reason: string): void;
}
