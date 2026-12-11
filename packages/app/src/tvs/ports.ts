import type { Tv } from './core/tvs.ts';

export interface TvStore {
  all(): Tv[];
  saveKey(ip: string, key: string): Promise<void>;
  /** מוסיף מסך. אם הוא כבר ברשימה וכתובת ה־IP שלו השתנתה, מעדכן אותו. */
  add(tv: Tv): Promise<void>;
  rename(name: string, label: string): Promise<void>;
  move(name: string, to: number): Promise<void>;
  remove(name: string): Promise<void>;
}

export type FindNeighbor = (ip: string) => Promise<{ 'mac-address'?: string; wol_broadcast?: string }>;
