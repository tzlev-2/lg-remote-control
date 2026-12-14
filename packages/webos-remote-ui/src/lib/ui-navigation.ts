import { goto } from '$app/navigation';
import { base, resolve } from '$app/paths';
import { page } from '$app/state';
import type { RemoteActivity, TvTab } from 'app/contract';
import { encodeTvId } from './ui-paths';

export const homePath = resolve('/');
export const settingsPath = (tv?: string) =>
  resolve('/settings/[[tv]]', tv ? { tv: encodeTvId(tv) } : {});
export const tvPath = (id: string, tab: TvTab, activity?: RemoteActivity) => {
  const tv = encodeTvId(id);
  return tab === 'remote'
    ? resolve('/tv/[tv]/remote/[[activity=remoteActivity]]', { tv, activity })
    : resolve('/tv/[tv]/[tab=tvTab]', { tv, tab });
};

export function goToTv(id: string, tab: TvTab, replaceState = false) {
  return goto(tvPath(id, tab), { replaceState });
}

export function updateTvId(id: string) {
  const { pathname, search, hash } = page.url;
  const suffix = pathname.slice(`${base}/tv/`.length);
  const path = `${base}/tv/${encodeTvId(id)}${suffix.slice(suffix.indexOf('/'))}`;
  return goto(path + search + hash, { replaceState: true, noScroll: true });
}

export function openChild(path: string) {
  return goto(path, { keepFocus: true, noScroll: true, state: { returnTo: page.url.pathname } });
}

export function closeChild(parent: string) {
  if (page.state.returnTo === parent) history.back();
  else void goto(parent, { replaceState: true, keepFocus: true, noScroll: true });
}

export function openTvList(replaceState = false) {
  return goto(homePath, { replaceState, state: { chooseTv: true } });
}

export function goHome() {
  return goto(homePath, { replaceState: true });
}
