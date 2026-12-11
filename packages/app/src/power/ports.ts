export interface Power {
  wake(mac: string, broadcast?: string): Promise<void>;
  isAwake(ip: string): Promise<boolean>;
}
