import type { PlayerView } from '../../contract/index.ts';
import type { PlayState } from './play-on-tv.ts';

type PlayerState = Pick<PlayerView, 'phase' | 'current' | 'position' | 'duration'> & {
  entries: { key: number; track: Omit<PlayerView['entries'][number], 'key'> }[];
};

export function playerView(play: PlayState, error?: string, state?: PlayerState): PlayerView {
  return {
    stage: play.stage,
    failure: play.failure,
    error,
    phase: state?.phase ?? 'idle',
    current: state?.current ?? null,
    position: state?.position ?? 0,
    duration: state?.duration,
    entries: state?.entries.map(({ key, track }) => ({ key, server: track.server, item: track.item, title: track.title, artist: track.artist, art: track.art, duration: track.duration })) ?? []
  };
}
