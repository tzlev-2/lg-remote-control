import type { PlayEffect } from './core/play-on-tv.ts';

export interface PlayActions {
  canWake: boolean;
  run(effect: PlayEffect, signal: AbortSignal): Promise<boolean>;
}
