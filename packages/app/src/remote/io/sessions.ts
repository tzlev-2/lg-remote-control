// הכניסה browser חושפת את אותו createRemote בלי ws. הכניסה הראשית טוענת את ws, ו־scriptc לא בונה אותו בלי libnode.
import { createRemote, PairingError, RefusedError, UnreachableError, WebOSError, type ClockPort, type Tv as Remote } from 'lg-webos-remote/browser';
import type { ConnectTv } from '../../runtime/ports.ts';
import type { Command } from '../core/command.ts';
import { systemClock, webosPort } from './webos-port.ts';

export const SESSION_IDLE_MS = 5 * 60_000;
export const MAX_SESSIONS_PER_TV = 4;
const REMEMBER_ENDED = 200;

export interface SessionTvs {
  /** המסך לפי המזהה שמופיע ב־`/api/tvs`. */
  find(id: string): { ip: string; key?: string } | undefined;
  saveKey(ip: string, key: string): Promise<void>;
}

export type SessionStatus = 404 | 409 | 410 | 429 | 502 | 504;

export class SessionError extends Error {
  constructor(message: string, readonly status: SessionStatus) {
    super(message);
  }
}

export interface SessionOptions {
  idleMs?: number;
  maxPerTv?: number;
  clock?: ClockPort;
  now?: () => number;
  newId?: () => string;
}

interface Entry {
  id: string;
  tv: string;
  remote: Remote;
  opened: number;
  used: number;
  cancelIdle: () => void;
}

export type Sessions = ReturnType<typeof createSessions>;

function translate(error: unknown, opening: boolean): SessionError {
  if (error instanceof SessionError) return error;
  if (error instanceof PairingError) return new SessionError('המסך לא קיבל את המפתח השמור. צמדו אותו מחדש מהשלט בדפדפן, ליד המסך.', 409);
  if (error instanceof RefusedError) return new SessionError(`המסך סירב: ${error.message}`, 502);
  if (error instanceof UnreachableError) return new SessionError(opening ? 'המסך לא ענה. ייתכן שהוא כבוי.' : 'המסך לא ענה.', 504);
  if (error instanceof WebOSError) return new SessionError(error.message, 502);
  throw error;
}

async function execute(remote: Remote, command: Command): Promise<Record<string, unknown>> {
  switch (command.kind) {
    case 'press': await remote.press(command.name); break;
    case 'volume': return { ok: true, ...(await remote.volume()) };
    case 'setVolume': await remote.setVolume(command.volume); break;
    case 'volumeUp': await remote.volumeUp(); break;
    case 'volumeDown': await remote.volumeDown(); break;
    case 'mute': await remote.setMute(command.mute); break;
    case 'media': await remote.media(command.action); break;
    case 'launch': await remote.launch(command.id, { contentId: command.contentId, params: command.params }); break;
    case 'closeApp': await remote.closeApp(command.id); break;
    case 'foregroundApp': return { ok: true, payload: await remote.foregroundApp() };
    case 'listApps': {
      const apps = await remote.listApps();
      return { ok: true, apps: apps.map(({ id, title }) => ({ id, title })) };
    }
    case 'text': await remote.sendText(command.text); break;
    case 'enter': await remote.sendEnter(); break;
    case 'delete': await remote.sendDelete(); break;
    case 'toast': await remote.toast(command.message); break;
    case 'screenshot': return { ok: true, imageUri: await remote.screenshot() };
    case 'turnOff': await remote.turnOff(); break;
    case 'call': return { ok: true, payload: await remote.call(command.uri, command.payload) };
    case 'move': await remote.move(command.dx, command.dy); break;
    case 'scroll': await remote.scroll(command.dx, command.dy); break;
    case 'click': await remote.click(); break;
  }
  return { ok: true };
}

/** חיבורים פתוחים למסכים, לפי מזהה סשן. חיבור שלא השתמשו בו נסגר לבד. */
export function createSessions(connectTv: ConnectTv, tvs: SessionTvs, options: SessionOptions = {}) {
  const {
    idleMs = SESSION_IDLE_MS,
    maxPerTv = MAX_SESSIONS_PER_TV,
    clock = systemClock,
    now = Date.now,
    newId = () => crypto.randomUUID()
  } = options;
  const connect = createRemote({ webSocket: webosPort(connectTv), clock });
  const open = new Map<string, Entry>();
  const ended = new Map<string, string>();
  const connecting = new Map<string, number>();

  function end(entry: Entry, reason?: string) {
    if (open.get(entry.id) !== entry) return;
    entry.cancelIdle();
    open.delete(entry.id);
    if (!reason) return;
    ended.set(entry.id, reason);
    if (ended.size > REMEMBER_ENDED) ended.delete(ended.keys().next().value!);
  }

  function touch(entry: Entry) {
    entry.cancelIdle();
    entry.used = now();
    entry.cancelIdle = clock.after(idleMs, () => {
      end(entry, `הסשן נסגר אחרי ${Math.round(idleMs / 1000)} שניות בלי שימוש.`);
      entry.remote.close();
    });
  }

  function find(id: string): Entry {
    const entry = open.get(id);
    if (entry) return entry;
    const reason = ended.get(id);
    throw reason ? new SessionError(reason, 410) : new SessionError('הסשן לא נמצא.', 404);
  }

  return {
    async open(tvId: string) {
      const tv = tvs.find(tvId);
      if (!tv) throw new SessionError('המסך לא נמצא.', 404);
      if (!tv.key) throw new SessionError('המסך עוד לא צומד. צמדו אותו פעם אחת מהשלט בדפדפן, ליד המסך.', 409);
      const count = [...open.values()].filter((entry) => entry.tv === tvId).length + (connecting.get(tvId) ?? 0);
      if (count >= maxPerTv) throw new SessionError(`כבר פתוחים ${maxPerTv} חיבורים למסך הזה. סגרו אחד מהם.`, 429);
      connecting.set(tvId, (connecting.get(tvId) ?? 0) + 1);
      let remote: Remote;
      try {
        remote = await connect(tv.ip, {
          key: tv.key,
          // מפתח שלא התקבל מקפיץ בקשת צימוד על המסך. סוכן לא יכול לאשר אותה.
          onPrompt: () => { throw new PairingError('The TV asked for on-screen approval'); }
        });
      } catch (error) {
        throw translate(error, true);
      } finally {
        connecting.set(tvId, (connecting.get(tvId) ?? 1) - 1);
      }
      if (remote.key !== tv.key) await tvs.saveKey(tv.ip, remote.key).catch((error) => console.error('שמירת מפתח נכשלה', error));
      const entry: Entry = { id: newId(), tv: tvId, remote, opened: now(), used: now(), cancelIdle: () => {} };
      open.set(entry.id, entry);
      touch(entry);
      void remote.closed.then(() => end(entry, 'החיבור למסך נסגר. ייתכן שהמסך כובה.'));
      return { session: entry.id, tv: tvId, expiresIn: Math.round(idleMs / 1000) };
    },

    async run(id: string, command: Command) {
      const entry = find(id);
      touch(entry);
      try {
        const result = await execute(entry.remote, command);
        // מסך כבוי לא יענה לפקודות הבאות, גם אם החיבור עוד לא נסגר מצדו.
        if (command.kind === 'turnOff') {
          end(entry, 'המסך כובה בסשן הזה.');
          entry.remote.close();
        }
        return result;
      } catch (error) {
        const failure = translate(error, false);
        // החיבור נפל באמצע הפקודה.
        if (!open.has(id) && failure.status === 504) throw new SessionError(ended.get(id) ?? 'החיבור למסך נסגר.', 410);
        throw failure;
      }
    },

    close(id: string): boolean {
      const entry = open.get(id);
      if (!entry) return false;
      end(entry);
      entry.remote.close();
      return true;
    },

    list() {
      const at = now();
      return [...open.values()].map((entry) => ({
        session: entry.id,
        tv: entry.tv,
        openedAt: new Date(entry.opened).toISOString(),
        idleSeconds: Math.round((at - entry.used) / 1000)
      }));
    }
  };
}
