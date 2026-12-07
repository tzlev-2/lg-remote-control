import { rename } from 'node:fs/promises';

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

export type PublicTv = Pick<Tv, 'name' | 'label' | 'ip' | 'mac-address' | 'wol_broadcast'> & { dlnaOnly?: boolean };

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

export interface TvStore {
  all(): Tv[];
  saveKey(ip: string, key: string): Promise<void>;
  /** מוסיף מסך. אם הוא כבר ברשימה וכתובת ה־IP שלו השתנתה, מעדכן אותו. */
  add(tv: Tv): Promise<void>;
  rename(name: string, label: string): Promise<void>;
  move(name: string, to: number): Promise<void>;
  remove(name: string): Promise<void>;
}

export async function openTvs(path: string): Promise<TvStore> {
  const file = Bun.file(path);
  let tvs = (await file.exists()) ? parseTvs(await file.json()) : [];
  if (!tvs.length) console.warn(`אין מסכים בקובץ ${path}`);
  let writing: Promise<void> = Promise.resolve();
  const save = () => {
    const text = JSON.stringify(tvs, null, 2);
    return (writing = writing.catch(() => {}).then(async () => {
      await Bun.write(`${path}.new`, text);
      await rename(`${path}.new`, path);
    }));
  };
  const plainMac = (tv: Tv) => tv['mac-address']?.replace(/[^0-9a-f]/gi, '').toUpperCase();
  return {
    all: () => tvs,
    saveKey(ip, key) {
      const tv = tvs.find((item) => item.ip === ip);
      if (!tv || tv['client-key'] === key) return writing;
      tvs = tvs.map((item) => (item === tv ? { ...item, 'client-key': key } : item));
      return save();
    },
    add(tv) {
      const mac = plainMac(tv);
      const moved = tvs.find((item) => item.ip === tv.ip || (mac && plainMac(item) === mac));
      if (moved) tvs = tvs.map((item) => (item === moved ? { ...item, ip: tv.ip, 'client-key': tv['client-key'] ?? item['client-key'] } : item));
      else {
        let name = tv.name.trim();
        for (let i = 2; tvs.some((item) => item.name === name); i++) name = `${tv.name.trim()} ${i}`;
        tvs = [...tvs, { ...tv, name }];
      }
      return save();
    },
    rename(name, label) {
      tvs = tvs.map((item) => (item.name === name ? { ...item, label } : item));
      return save();
    },
    move(name, to) {
      const tv = tvs.find((item) => item.name === name);
      if (tv) tvs = tvs.filter((item) => item !== tv).toSpliced(to, 0, tv);
      return save();
    },
    remove(name) {
      tvs = tvs.filter((item) => item.name !== name);
      return save();
    }
  };
}
