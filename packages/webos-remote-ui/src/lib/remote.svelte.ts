import { pageUrl } from 'app/contract';
import { browserWebSocket, connect, RefusedError, UnreachableError, type Tv as TvConnection } from 'lg-webos-remote/browser';
import { readMessage, type Payload } from 'lg-webos-remote/core';
import { resolveProxyPath, resolveWebSocketUrl } from './env';
import { isValidMac } from './network';
import { t } from './texts';
import { clearLastTv, fetchTvList, saveLastTv, type Tv } from './tv-list';
import { wakeService } from './wake-service';

/** צעד גדול מזה נבלע במסך. מה שמעבר לו נשלח בתמונה הבאה של הדפדפן, צעד אחד בכל פעם. */
const MAX_POINTER_STEP = 64;
const BROWSER_APP_ID = 'com.webos.app.browser';

export type Phase = keyof typeof t.status;

export interface TvApp {
  id: string;
  title: string;
  icon: string | null;
}

function appIcon(icon: unknown, ip: string): string | null {
  if (typeof icon !== 'string' || !icon.trim()) return null;
  try {
    const url = new URL(icon, `http://${ip}`);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return `${resolveProxyPath('/proxy')}?url=${encodeURIComponent(url.href)}`;
  } catch {
    return null;
  }
}

function appTiles(apps: Payload[], ip: string, preferLargeIcon = false): TvApp[] {
  const byId = new Map<string, TvApp>();
  for (const app of apps) {
    if (typeof app?.id !== 'string' || !app.id.trim() || byId.has(app.id)) continue;
    const { id, title, icon, largeIcon } = app;
    byId.set(id, {
      id,
      title: typeof title === 'string' && title.trim() ? title : id,
      icon: (preferLargeIcon ? appIcon(largeIcon, ip) : null) ?? appIcon(icon, ip)
    });
  }
  return [...byId.values()];
}

/** Cloudflare סוגר WebSocket שקט אחרי כ־100 שניות. */
const KEEP_ALIVE = 30_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const proxySocket = browserWebSocket({
  create(target) {
    const url = new URL(resolveWebSocketUrl('/ws'));
    url.searchParams.set('targetUrl', target);
    return new WebSocket(url);
  },
  readyMessage: (text) => readMessage(text)?.type === 'proxy_connected'
});

class RemoteState {
  tvs = $state<Tv[]>([]);
  found = $state<Tv[]>([]);
  music = $state(false);
  listFailed = $state(false);
  listReady = $state(false);
  #aliases = new Map<string, string>();
  selected = $state<Tv | null>(null);
  phase = $state<Phase>('idle');
  errorText = $state('');
  volume = $state<number | null>(null);
  muted = $state(false);
  notice = $state('');

  #remote: TvConnection | null = null;
  #connecting: AbortController | null = null;
  #poweringOff: TvConnection | null = null;
  #pending = { dx: 0, dy: 0, sx: 0, sy: 0 };
  #pointerFrame = 0;
  /** עולה בכל התחלה חדשה; תוצאה של ניסיון ישן נזרקת. */
  #run = $state(0);
  #keepAlive: ReturnType<typeof setInterval> | undefined;
  #noticeTimer: ReturnType<typeof setTimeout> | undefined;
  #volumeTimer: ReturnType<typeof setTimeout> | undefined;

  get connectionId() {
    return this.phase === 'connected' ? this.#run : null;
  }

  async loadList() {
    this.listFailed = false;
    try {
      await this.refreshList();
    } catch {
      this.listFailed = true;
    }
  }

  findTv(id: string) {
    const listedId = this.#aliases.get(id) ?? id;
    return this.tvs.find((tv) => tv.id === listedId) ?? this.found.find((tv) => tv.id === id);
  }

  /** נגני DLNA מצטרפים לרשימה ויוצאים ממנה תוך כדי. */
  async refreshList() {
    const list = await fetchTvList();
    const selected = this.selected;
    // Pairing can promote a discovered target to a configured TV during a refresh.
    if (selected && this.found.some((tv) => tv.id === selected.id) && !list.tvs.some((tv) => tv.id === selected.id)) {
      const listed = list.tvs.find((tv) => !tv.dlnaOnly && tv.ip === selected.ip);
      if (listed) {
        this.#aliases.set(selected.id, listed.id);
        this.selected = listed;
        saveLastTv(listed);
      }
    }
    this.music = list.music;
    if (JSON.stringify(list.tvs) !== JSON.stringify(this.tvs)) this.tvs = list.tvs;
    if (JSON.stringify(list.found) !== JSON.stringify(this.found)) this.found = list.found;
    this.listReady = true;
    this.listFailed = false;
  }

  select(tv: Tv) {
    if (this.selected?.id === tv.id && this.selected.ip === tv.ip && (this.phase === 'connected' || this.phase === 'waking')) return;
    this.selected = tv;
    saveLastTv(tv);
    void this.start();
  }

  /** בודק אם המסך דולק, ואם כן מתחבר. */
  async start() {
    const tv = this.selected;
    if (!tv) return;
    if (tv.dlnaOnly) {
      this.#reset('idle');
      return;
    }
    const run = this.#reset('checking');
    if (isValidMac(tv.mac)) {
      const power = await wakeService.checkPower(tv.ip, tv.mac);
      if (run !== this.#run) return;
      if (power.status === 'offline') {
        this.phase = 'off';
        return;
      }
    }
    await this.#connect(tv, run, 1);
  }

  async wake() {
    const tv = this.selected;
    if (!tv) return;
    if (!isValidMac(tv.mac)) {
      this.notify(t.noMac);
      return;
    }
    const run = this.#reset('waking');
    const result = await wakeService.wake(tv.ip, tv.mac, tv.wolBroadcast);
    if (run !== this.#run) return;
    if (result.status !== 'awake') {
      this.phase = 'off';
      this.notify(t.wakeFailed);
      return;
    }
    // המסך עונה לרשת כמה שניות לפני שהוא מקבל חיבורים.
    await this.#connect(tv, run, 5);
  }

  async turnOff() {
    const remote = this.#remote;
    if (!remote || this.#poweringOff === remote) return;
    this.#poweringOff = remote;
    try {
      await remote.turnOff();
      if (remote === this.#remote) this.#reset('off');
    } catch (error) {
      if (remote !== this.#remote) return;
      this.notify(t.actionFailed);
      if (error instanceof UnreachableError) void this.start();
    } finally {
      if (this.#poweringOff === remote) this.#poweringOff = null;
    }
  }

  press(name: string) {
    return this.#act((remote) => remote.press(name));
  }

  media(action: 'play' | 'pause' | 'rewind' | 'fastForward') {
    return this.#act((remote) => remote.media(action));
  }

  async changeVolume(direction: 'up' | 'down') {
    const ok = await this.#act((remote) => direction === 'up' ? remote.volumeUp() : remote.volumeDown());
    if (!ok) return;
    clearTimeout(this.#volumeTimer);
    this.#volumeTimer = setTimeout(() => void this.#refreshVolume(), 250);
  }

  async toggleMute() {
    const next = !this.muted;
    if (await this.#act((remote) => remote.setMute(next))) this.muted = next;
  }

  sendText(text: string) {
    return this.#act((remote) => remote.sendText(text));
  }

  sendDelete() {
    return this.#act((remote) => remote.sendDelete());
  }

  sendEnter() {
    return this.#act((remote) => remote.sendEnter());
  }

  async showMessage(message: string) {
    const ok = await this.#act((remote) => remote.toast(message));
    if (ok) this.notify(t.messageSent);
    return ok;
  }

  async apps(): Promise<TvApp[]> {
    const remote = this.#remote;
    const ip = this.selected?.ip;
    if (!remote || !ip) throw new Error('not connected');
    const home = await remote.call('ssap://com.webos.applicationManager/listLaunchPoints').catch(() => null);
    if (remote !== this.#remote) throw new Error('connection changed');
    if (Array.isArray(home?.launchPoints)) {
      const defaults = home.launchPoints.filter((point: Payload) => point?.lptype === 'default');
      const tiles = appTiles(defaults, ip, true);
      if (tiles.length) return tiles;
    }

    const apps = await remote.listApps();
    if (remote !== this.#remote) throw new Error('connection changed');
    return appTiles(apps, ip);
  }

  launch(id: string, params?: Payload) {
    return this.#act((remote) => remote.launch(id, params === undefined ? undefined : { params }));
  }

  async openPage(url: string, signal?: AbortSignal): Promise<'opened' | 'invalid' | 'unavailable' | 'failed' | 'disconnected' | 'cancelled'> {
    if (signal?.aborted) return 'cancelled';
    const target = pageUrl(url);
    if (!target) return 'invalid';
    const remote = this.#remote;
    if (!remote || this.phase !== 'connected') return 'disconnected';
    try {
      const apps = await remote.listApps();
      if (signal?.aborted) return 'cancelled';
      if (remote !== this.#remote) return 'disconnected';
      if (!apps.some((app) => app?.id === BROWSER_APP_ID)) return 'unavailable';
      await remote.launch(BROWSER_APP_ID, { params: { target } });
      return remote === this.#remote ? 'opened' : 'disconnected';
    } catch {
      return remote === this.#remote ? 'failed' : 'disconnected';
    }
  }

  closePage() {
    return this.#act((remote) => remote.closeApp(BROWSER_APP_ID));
  }

  async foregroundAppId(): Promise<string | null> {
    const remote = this.#remote;
    if (!remote) return null;
    const { appId } = await remote.foregroundApp();
    return remote === this.#remote && typeof appId === 'string' && appId ? appId : null;
  }

  /** מזיז את הסמן. הזזות שמגיעות באותה תמונה של הדפדפן נשלחות בהודעה אחת. */
  move(dx: number, dy: number) {
    this.#pending.dx += dx;
    this.#pending.dy += dy;
    this.#schedulePointer();
  }

  scroll(dx: number, dy: number) {
    this.#pending.sx += dx;
    this.#pending.sy += dy;
    this.#schedulePointer();
  }

  /** לוחץ במקום שבו הסמן נמצא, אחרי כל ההזזות שעוד לא נשלחו: צעד בכל תמונה, כמו בגרירה. */
  async click() {
    cancelAnimationFrame(this.#pointerFrame);
    this.#pointerFrame = 0;
    while (this.#flushPointer()) await new Promise((resolve) => requestAnimationFrame(resolve));
    return this.#act((remote) => remote.click());
  }

  /** כתובת של צילום מסך עדכני. נזרקת שגיאה אם המסך לא החזיר תמונה. */
  async screenshot(): Promise<string> {
    if (!this.#remote) throw new Error('not connected');
    const url = await this.#remote.screenshot();
    return `${resolveProxyPath('/proxy')}?url=${encodeURIComponent(url)}&t=${Date.now()}`;
  }

  /** כשחוזרים לדף, הטלפון אולי כבר סגר את החיבור. */
  resume() {
    if (this.phase === 'connected') void this.#refreshVolume();
    else if (this.phase === 'error') void this.start();
  }

  /** מתנתק ושוכח את המסך, כדי שרענון לא יתחבר אליו שוב. המסך נשאר דולק. */
  disconnect() {
    clearLastTv();
    this.deselect();
  }

  deselect() {
    this.selected = null;
    this.#reset('idle');
  }

  stop() {
    this.#reset('idle');
  }

  notify(text: string) {
    this.notice = text;
    clearTimeout(this.#noticeTimer);
    this.#noticeTimer = setTimeout(() => (this.notice = ''), 4000);
  }

  #reset(phase: Phase): number {
    clearInterval(this.#keepAlive);
    clearTimeout(this.#volumeTimer);
    this.#clearPointer();
    this.#dispose();
    this.volume = null;
    this.muted = false;
    this.errorText = '';
    this.phase = phase;
    return ++this.#run;
  }

  #dispose() {
    this.#connecting?.abort();
    this.#connecting = null;
    const remote = this.#remote;
    this.#remote = null;
    this.#poweringOff = null;
    remote?.close();
  }

  async #connect(tv: Tv, run: number, attempts: number) {
    for (let attempt = 1; ; attempt++) {
      this.phase = 'connecting';
      const controller = new AbortController();
      this.#connecting = controller;
      try {
        const remote = await connect(tv.ip, {
          signal: controller.signal,
          ports: { webSocket: proxySocket },
          onPrompt: () => { if (run === this.#run) this.phase = 'prompt'; }
        });
        if (run !== this.#run) {
          remote.close();
          return;
        }
        this.#remote = remote;
        this.phase = 'connected';
        if (!this.tvs.some((item) => item.id === tv.id)) void this.refreshList().catch(() => {});
        void remote.closed.then(() => {
          if (this.#remote === remote && this.#poweringOff !== remote) void this.start();
        });
        this.#keepAlive = setInterval(() => void this.#refreshVolume(), KEEP_ALIVE);
        void this.#refreshVolume();
        return;
      } catch (error) {
        if (run !== this.#run) return;
        if (error instanceof RefusedError || attempt >= attempts) {
          this.errorText = error instanceof RefusedError ? t.rejected : t.errorHint;
          this.phase = 'error';
          return;
        }
      } finally {
        if (this.#connecting === controller) this.#connecting = null;
      }
      await sleep(2500);
      if (run !== this.#run) return;
    }
  }

  #schedulePointer() {
    this.#pointerFrame ||= requestAnimationFrame(() => {
      this.#pointerFrame = 0;
      if (this.#flushPointer()) this.#schedulePointer();
    });
  }

  /** שולח צעד אחד ממה שהצטבר, ומחזיר אם נשאר צעד שלם לתמונה הבאה. השבר נשמר להזזה הבאה. */
  #flushPointer(): boolean {
    const pending = this.#pending;
    const take = (value: number) => Math.max(-MAX_POINTER_STEP, Math.min(MAX_POINTER_STEP, Math.trunc(value)));
    const [dx, dy, sx, sy] = [take(pending.dx), take(pending.dy), take(pending.sx), take(pending.sy)];
    pending.dx -= dx;
    pending.dy -= dy;
    pending.sx -= sx;
    pending.sy -= sy;
    if (dx || dy) void this.#act((remote) => remote.move(dx, dy));
    if (sx || sy) void this.#act((remote) => remote.scroll(sx, sy));
    return [pending.dx, pending.dy, pending.sx, pending.sy].some((value) => Math.abs(value) >= 1);
  }

  #clearPointer() {
    cancelAnimationFrame(this.#pointerFrame);
    this.#pointerFrame = 0;
    this.#pending = { dx: 0, dy: 0, sx: 0, sy: 0 };
  }

  async #act(action: (remote: TvConnection) => Promise<unknown>): Promise<boolean> {
    const remote = this.#remote;
    if (!remote || this.phase !== 'connected') return false;
    try {
      await action(remote);
      return remote === this.#remote;
    } catch {
      if (remote === this.#remote) this.notify(t.actionFailed);
      return false;
    }
  }

  /** משמש גם כבדיקת חיים: בלי תשובה מתחברים מחדש. */
  async #refreshVolume() {
    const remote = this.#remote;
    if (!remote) return;
    try {
      const { volume, muted } = await remote.volume();
      if (remote !== this.#remote) return;
      this.volume = volume;
      this.muted = muted;
    } catch (error) {
      if (remote === this.#remote && this.#poweringOff !== remote && error instanceof UnreachableError) void this.start();
    }
  }
}

export const remote = new RemoteState();
