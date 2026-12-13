import type { MediaItem, QueuePhase } from 'dlna.js/core';
import { isRunning, type PlayStage } from '../../contract/index.ts';

interface Load {
  kind: 'load';
  action: 'play' | 'add';
  server: string;
  folder: string;
  item: unknown;
  next: boolean;
}

type Action =
  | Load
  | { kind: 'error'; message: string; status: 400 | 409 }
  | { kind: 'cancel' | 'pause' | 'resume' | 'stop' | 'next' | 'previous' | 'clear' }
  | { kind: 'seek'; seconds: number }
  | { kind: 'jump' | 'remove'; key: number }
  | { kind: 'move'; key: number; to: number };

/** The values of `action` in `POST /api/players/{id}`. */
export type PlayerActionName = Load['action'] | Exclude<Action['kind'], 'load' | 'error'>;

const number = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

export function parseAction(body: unknown, hasPlayer: boolean): Action {
  const input = body as Record<string, unknown>;
  const action = input.action;
  if (action === 'play' || action === 'add') {
    return { kind: 'load', action, server: String(input.server), folder: String(input.folder), item: input.item, next: input.next === true };
  }
  if (action === 'cancel') return { kind: 'cancel' };
  if (!hasPlayer) return { kind: 'error', status: 409, message: 'לא מתנגן כלום.' };
  const invalid = (message: string): Action => ({ kind: 'error', status: 400, message });
  switch (action) {
    case 'pause':
    case 'resume':
    case 'stop':
    case 'next':
    case 'previous':
    case 'clear':
      return { kind: action };
    case 'seek':
      return number(input.seconds) ? { kind: action, seconds: input.seconds } : invalid('חסר זמן.');
    case 'jump':
    case 'remove':
      return number(input.key) ? { kind: action, key: input.key } : invalid('חסר שיר.');
    case 'move':
      return number(input.key) && number(input.to) ? { kind: action, key: input.key, to: input.to } : invalid('חסר מיקום.');
    default:
      return invalid('פעולה לא מוכרת.');
  }
}

type LoadDecision =
  | { kind: 'empty' }
  | { kind: 'queue'; items: MediaItem[]; next: boolean }
  | { kind: 'start'; items: MediaItem[]; first: number };

export function decideLoad(load: Load, items: MediaItem[], phase: QueuePhase | undefined, stage: PlayStage): LoadDecision {
  const index = load.item === undefined ? 0 : items.findIndex((item) => item.id === load.item);
  if (index < 0 || !items.length) return { kind: 'empty' };
  const chosen = load.action === 'add' && load.item !== undefined ? [items[index]!] : items;
  if (load.action === 'add' && phase !== undefined && (phase !== 'idle' || isRunning(stage))) {
    return { kind: 'queue', items: chosen, next: load.next };
  }
  return { kind: 'start', items: chosen, first: chosen.length === 1 ? 0 : index };
}
