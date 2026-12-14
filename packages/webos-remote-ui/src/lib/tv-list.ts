import { resolveProxyPath } from './env';
import { normalizeMac } from './network';

export interface Power { state: 'unknown' | 'on' | 'standby' | 'screenOff' | 'off'; since: string; paired: boolean }

export interface Tv {
  power?: Power;
  id: string;
  name: string;
  ip: string;
  mac?: string;
  /** הכתובת שאליה השרת שולח את פקודת ההדלקה. */
  wolBroadcast?: string;
  /** נגן DLNA שאינו מסך LG: אפשר לנגן בו, אבל אין לו שלט. */
  dlnaOnly?: boolean;
}

const LAST_TV = 'webos-remote-ui:last-tv';

function read<T>(name: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(name) ?? 'null') as T | null;
  } catch {
    return null;
  }
}

function write(name: string, value: unknown) {
  try {
    localStorage.setItem(name, JSON.stringify(value));
  } catch {
    // בלי אחסון מקומי השלט עובד, רק לא זוכר את הבחירה.
  }
}

export interface TvList {
  tvs: Tv[];
  /** מסכים שזוהו ברשת ועוד לא חוברו. */
  found: Tv[];
  /** האם השרת יודע לנגן ב־DLNA. */
  music: boolean;
}

export async function fetchTvList(signal?: AbortSignal): Promise<TvList> {
  const response = await fetch(resolveProxyPath('/api/tvs'), { cache: 'no-store', signal });
  if (!response.ok) throw new Error(`tvs ${response.status}`);
  type Item = Record<string, string> & { dlnaOnly?: boolean; power?: Power };
  const { tvs, found = [], music } = (await response.json()) as { tvs: Item[]; found?: Item[]; music: boolean };
  const read = (item: Item): Tv => ({
    id: item.id,
    name: item.label ?? item.name,
    ip: item.ip,
    mac: item['mac-address'] ? normalizeMac(item['mac-address']) : undefined,
    wolBroadcast: item.wol_broadcast?.trim() || undefined,
    power: item.power,
    dlnaOnly: item.dlnaOnly
  });
  return { music, tvs: tvs.map(read), found: found.map(read) };
}

export const loadLastTv = () => read<Pick<Tv, 'id'>>(LAST_TV);

/** נשמר המזהה בלבד, כדי ששינוי בשרת ייכנס לתוקף. */
export const saveLastTv = (tv: Tv) => write(LAST_TV, { id: tv.id });

export const clearLastTv = () => write(LAST_TV, null);

async function send(method: string, path: string, body?: object) {
  const response = await fetch(resolveProxyPath(path), { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const result = (await response.json().catch(() => ({}))) as { id?: string; error?: string };
  if (!response.ok) throw new Error(result.error ?? `${path} ${response.status}`);
  return result;
}

const pathOf = (tv: Tv) => `/api/tvs/${encodeURIComponent(tv.id)}`;

export const addTv = async (tv: { ip: string; mac?: string; name?: string }) => (await send('POST', '/api/tvs', tv)).id;
export const renameTv = (tv: Tv, name: string) => send('PATCH', pathOf(tv), { name });
export const moveTv = (tv: Tv, to: number) => send('PATCH', pathOf(tv), { to });
export const removeTv = (tv: Tv) => send('DELETE', pathOf(tv));
