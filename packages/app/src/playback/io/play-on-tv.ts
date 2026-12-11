import { initialPlay, stepPlay, type PlayState } from '../core/play-on-tv.ts';
import type { PlayActions } from '../ports.ts';

/** מריץ את התרחיש עד הסוף. */
export async function playOnTv(actions: PlayActions, signal: AbortSignal, onChange: (state: PlayState) => void): Promise<PlayState> {
  let step = stepPlay(initialPlay, { type: 'start' }, actions.canWake);
  for (;;) {
    onChange(step.state);
    if (!step.effect) return step.state;
    const ok = signal.aborted ? false : await actions.run(step.effect, signal).catch(() => false);
    step = stepPlay(step.state, { type: signal.aborted ? 'cancel' : ok ? 'yes' : 'no' }, actions.canWake);
  }
}
