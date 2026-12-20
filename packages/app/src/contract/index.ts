export type PowerState = 'unknown' | 'on' | 'standby' | 'screenOff' | 'off';
export interface Power { state: PowerState; since: string; paired: boolean }

export interface PublicTv {
  name: string;
  label?: string;
  ip: string;
  'mac-address'?: string;
  wol_broadcast?: string;
  dlnaOnly?: boolean;
}

export type PlayStage = 'idle' | 'checking' | 'waking' | 'finding' | 'starting' | 'done' | 'failed' | 'cancelled';
export type PlayFailure = 'cannotWake' | 'noWake' | 'noPlayer' | 'refused';

export function isRunning(stage: string): boolean {
  return stage === 'checking' || stage === 'waking' || stage === 'finding' || stage === 'starting';
}

export interface PlayerView {
  stage: PlayStage;
  failure?: PlayFailure;
  error?: string;
  phase: 'idle' | 'starting' | 'playing' | 'paused';
  current: number | null;
  position: number;
  duration?: number;
  entries: { key: number; server?: string; item?: string; title?: string; artist?: string; art?: string; duration?: number }[];
}

export * from './openapi.ts';
export * from './pages.ts';
export * from './screen.ts';
export * from './ui-navigation.ts';
