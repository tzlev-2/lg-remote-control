/** פקודה לחיבור פתוח למסך, כפי שהיא מגיעה מ־`POST /api/sessions/:sid`. */
export type MediaAction = 'play' | 'pause' | 'stop' | 'rewind' | 'fastForward';

export type Command =
  | { kind: 'press'; name: string }
  | { kind: 'volume' | 'volumeUp' | 'volumeDown' | 'foregroundApp' | 'listApps' | 'enter' | 'delete' | 'screenshot' | 'turnOff' }
  | { kind: 'setVolume'; volume: number }
  | { kind: 'mute'; mute: boolean }
  | { kind: 'media'; action: MediaAction }
  | { kind: 'launch'; id: string; contentId?: string; params?: Record<string, unknown> }
  | { kind: 'closeApp'; id: string }
  | { kind: 'text'; text: string }
  | { kind: 'toast'; message: string }
  | { kind: 'call'; uri: string; payload?: Record<string, unknown> }
  | { kind: 'move' | 'scroll'; dx: number; dy: number }
  | { kind: 'click' };

export type Parsed = Command | { kind: 'error'; message: string };

export const MEDIA_ACTIONS: readonly MediaAction[] = ['play', 'pause', 'stop', 'rewind', 'fastForward'];
const SIMPLE = ['volume', 'volumeUp', 'volumeDown', 'foregroundApp', 'listApps', 'enter', 'delete', 'screenshot', 'turnOff', 'click'] as const;
/** צעד גדול מזה נבלע במסך בלי שגיאה (נמדד על webOS 7). */
export const MAX_STEP = 64;

const text = (value: unknown, max: number): value is string => typeof value === 'string' && value.length > 0 && value.length <= max;
const step = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= MAX_STEP;
const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

export function parseCommand(body: unknown): Parsed {
  if (!record(body)) return { kind: 'error', message: 'גוף הבקשה צריך להיות אובייקט JSON עם action.' };
  const action = body.action;
  const invalid = (message: string): Parsed => ({ kind: 'error', message });
  if ((SIMPLE as readonly unknown[]).includes(action)) return { kind: action as (typeof SIMPLE)[number] };
  switch (action) {
    case 'press':
      return text(body.name, 40) ? { kind: 'press', name: body.name } : invalid('חסר שם מקש, למשל "HOME".');
    case 'setVolume':
      return typeof body.volume === 'number' && body.volume >= 0 && body.volume <= 100 ? { kind: 'setVolume', volume: body.volume } : invalid('חסרה עוצמה בין 0 ל־100.');
    case 'mute':
      return typeof body.mute === 'boolean' ? { kind: 'mute', mute: body.mute } : invalid('חסר mute: true או false.');
    case 'media':
      return (MEDIA_ACTIONS as readonly unknown[]).includes(body.media) ? { kind: 'media', action: body.media as MediaAction } : invalid(`media צריך להיות אחד מ: ${MEDIA_ACTIONS.join(', ')}.`);
    case 'launch':
      if (!text(body.id, 200)) return invalid('חסר מזהה אפליקציה.');
      if (body.contentId !== undefined && typeof body.contentId !== 'string') return invalid('contentId צריך להיות מחרוזת.');
      if (body.params !== undefined && !record(body.params)) return invalid('params צריך להיות אובייקט.');
      return { kind: 'launch', id: body.id, contentId: body.contentId, params: body.params };
    case 'closeApp':
      return text(body.id, 200) ? { kind: 'closeApp', id: body.id } : invalid('חסר מזהה אפליקציה.');
    case 'text':
      return text(body.text, 1000) ? { kind: 'text', text: body.text } : invalid('חסר טקסט.');
    case 'toast':
      return text(body.message, 500) ? { kind: 'toast', message: body.message } : invalid('חסרה הודעה.');
    case 'call':
      if (!text(body.uri, 300) || !body.uri.startsWith('ssap://')) return invalid('uri צריך להתחיל ב־ssap://.');
      if (body.payload !== undefined && !record(body.payload)) return invalid('payload צריך להיות אובייקט.');
      return { kind: 'call', uri: body.uri, payload: body.payload };
    case 'move':
    case 'scroll':
      return step(body.dx) && step(body.dy)
        ? { kind: action, dx: Math.round(body.dx), dy: Math.round(body.dy) }
        : invalid(`dx ו־dy צריכים להיות מספרים בין -${MAX_STEP} ל־${MAX_STEP}.`);
    default:
      return invalid('פעולה לא מוכרת.');
  }
}
