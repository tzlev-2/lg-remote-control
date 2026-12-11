import type { PublicTv } from '../../contract/index.ts';

/** רשומת מסך אחת, לשלט, להדלקה ול־DLNA. */
export interface Tv {
  /** מזהה קבוע. */
  name: string;
  /** השם שמוצג, אם שינו אותו. */
  label?: string;
  ip: string;
  'mac-address'?: string;
  wol_broadcast?: string;
  'client-key'?: string;
  udn?: string;
}

/** בלי מפתח החיבור, שנשאר בשרת. */
export function publicTv({ name, label, ip, 'mac-address': mac, wol_broadcast }: Tv): PublicTv {
  return { name, label, ip, 'mac-address': mac, wol_broadcast };
}

export function parseTvs(value: unknown): Tv[] {
  if (!Array.isArray(value)) throw new Error('קובץ המסכים צריך להכיל רשימה.');
  return value.map((item, index) => {
    if (typeof item?.name !== 'string' || typeof item?.ip !== 'string') throw new Error(`במסך מספר ${index + 1} חסר name או ip.`);
    // 'secert-key' הוא שם השדה ברשימות של השרת הישן.
    return { ...item, name: item.name.trim(), ip: item.ip.trim(), 'client-key': item['client-key'] ?? (item['secert-key'] || undefined) };
  });
}

/** כתובת IPv4 ברשת פנימית. */
export function isPrivateIp(value: string): boolean {
  const parts = value.split('.');
  if (parts.length !== 4 || !parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255)) return false;
  const [a, b] = parts.map(Number) as [number, number];
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

const plainMac = (tv: Tv) => tv['mac-address']?.replace(/[^0-9a-f]/gi, '').toUpperCase();

export function saveTvKey(tvs: Tv[], ip: string, key: string): Tv[] {
  const tv = tvs.find((item) => item.ip === ip);
  if (!tv || tv['client-key'] === key) return tvs;
  return tvs.map((item) => (item === tv ? { ...item, 'client-key': key } : item));
}

export function addTv(tvs: Tv[], tv: Tv): Tv[] {
  const mac = plainMac(tv);
  const moved = tvs.find((item) => item.ip === tv.ip || (mac && plainMac(item) === mac));
  if (moved) {
    return tvs.map((item) => (item === moved ? { ...item, ip: tv.ip, 'client-key': tv['client-key'] ?? item['client-key'] } : item));
  }
  const base = tv.name.trim();
  let name = base;
  for (let i = 2; tvs.some((item) => item.name === name); i++) name = `${base} ${i}`;
  return [...tvs, { ...tv, name }];
}

export function renameTv(tvs: Tv[], name: string, label: string): Tv[] {
  return tvs.map((item) => (item.name === name ? { ...item, label } : item));
}

export function moveTv(tvs: Tv[], name: string, to: number): Tv[] {
  const tv = tvs.find((item) => item.name === name);
  return tv ? tvs.filter((item) => item !== tv).toSpliced(to, 0, tv) : tvs;
}

export function removeTv(tvs: Tv[], name: string): Tv[] {
  return tvs.filter((item) => item.name !== name);
}

const MAX_NAME = 40;

export function readName(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const name = value.trim();
  return name && name.length <= MAX_NAME ? name : undefined;
}
