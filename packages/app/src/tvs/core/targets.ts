import type { Power } from '../../contract/index.ts';
import { plainId } from 'dlna.js/core';
import { publicTv, type Tv } from './tvs.ts';

interface DiscoveredDevice {
  id: string;
  name: string;
  address: string;
  isRenderer: boolean;
  info: { manufacturer?: string };
}

export interface Target {
  tv: Tv;
  dlnaOnly: boolean;
  lg?: boolean;
}

/** המסכים שברשימה, ואחריהם מכשירי DLNA שאינם ברשימה. */
export function tvTargets(listed: Tv[], devices: Iterable<DiscoveredDevice>): Target[] {
  const others = [...devices]
    .filter((device) => device.isRenderer && !listed.some((tv) => tv.ip === device.address || (tv.udn && plainId(tv.udn) === plainId(device.id))))
    .map((device) => ({
      tv: { name: device.name, ip: device.address, udn: device.id },
      dlnaOnly: true,
      lg: /^LG\b/i.test(device.info.manufacturer ?? '')
    }));
  return [...listed.map((tv) => ({ tv, dlnaOnly: false })), ...others];
}

export function tvId(listed: Tv[], tv: Tv): string {
  return listed.includes(tv) ? tv.name : (tv.udn ?? tv.name);
}

export function tvListView(listed: Tv[], others: Target[], music: boolean, remote: boolean, power?: (id: string) => Power | undefined) {
  const saved = listed.map((tv) => {
    const state = power?.(tv.name);
    return { id: tv.name, ...publicTv(tv), ...(state ? { power: state } : {}) };
  });
  const view = ({ tv }: Target) => ({ id: tvId(listed, tv), ...publicTv(tv) });
  // מסך LG שאינו ברשימה צריך חיבור. נגן אחר מוכן לניגון מיד.
  const isFound = (item: Target) => remote && !!item.lg;
  const ready = others.filter((item) => !isFound(item)).map((item) => ({ ...view(item), dlnaOnly: true }));
  return { tvs: [...saved, ...ready], found: others.filter(isFound).map(view), music, remote };
}
