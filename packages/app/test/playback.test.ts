import { expect, test } from 'bun:test';
import fc from 'fast-check';
import type { MediaItem } from 'dlna.js/core';
import { isRunning, type PlayStage } from '../src/contract/index.ts';
import { decideLoad, parseAction } from '../src/playback/core/actions.ts';
import { initialPlay, stepPlay } from '../src/playback/core/play-on-tv.ts';
import { playerView } from '../src/playback/core/view.ts';

test('the shared contract reports only the intermediate play stages as running', () => {
  const stages: PlayStage[] = ['idle', 'checking', 'waking', 'finding', 'starting', 'done', 'failed', 'cancelled'];
  expect(stages.filter(isRunning)).toEqual(['checking', 'waking', 'finding', 'starting']);
  expect(isRunning('unknown')).toBe(false);
});

test('playback state transitions wake once, then either find a player or fail', () => {
  const start = stepPlay(initialPlay, { type: 'start' }, true);
  expect(start).toEqual({ state: { stage: 'checking', woke: false }, effect: 'check' });
  const find = stepPlay(start.state, { type: 'yes' }, true);
  const wake = stepPlay(find.state, { type: 'no' }, true);
  expect(wake).toEqual({ state: { stage: 'waking', woke: true }, effect: 'wake' });
  expect(stepPlay(wake.state, { type: 'cancel' }, true)).toEqual({ state: { stage: 'cancelled', woke: true } });
  const retry = stepPlay(wake.state, { type: 'yes' }, true);
  expect(retry).toEqual({ state: { stage: 'finding', woke: true }, effect: 'find' });
  expect(stepPlay(retry.state, { type: 'no' }, true)).toEqual({ state: { stage: 'failed', woke: true, failure: 'noPlayer' } });
  expect(stepPlay(start.state, { type: 'no' }, false)).toEqual({ state: { stage: 'failed', woke: false, failure: 'cannotWake' } });
});

test('player actions preserve the missing-player priority and numeric argument checks', () => {
  expect(parseAction({ action: 'cancel' }, false)).toEqual({ kind: 'cancel' });
  expect(parseAction({ action: 'unknown' }, false)).toMatchObject({ kind: 'error', status: 409 });
  expect(parseAction({ action: 'unknown' }, true)).toMatchObject({ kind: 'error', status: 400 });
  expect(parseAction({ action: 'seek', seconds: '3' }, true)).toMatchObject({ kind: 'error', status: 400 });
  expect(parseAction({ action: 'remove', key: Infinity }, true)).toMatchObject({ kind: 'error', status: 400 });
  expect(parseAction({ action: 'seek', seconds: -3 }, true)).toEqual({ kind: 'seek', seconds: -3 });
  expect(parseAction({ action: 'move', key: 3, to: 0 }, true)).toEqual({ kind: 'move', key: 3, to: 0 });
  expect(parseAction({ action: 'add', folder: 0, next: 'true' }, false)).toEqual({
    kind: 'load', action: 'add', server: 'undefined', folder: '0', item: undefined, next: false
  });
});

test('a selected track starts in its original folder or is enqueued alone', () => {
  const items = ['one', 'two'].map((id): MediaItem => ({ id, parentId: '0', title: id, kind: 'audio', resources: [] }));
  const load = { kind: 'load', action: 'add', server: 'nas', folder: '0', item: 'two', next: true } as const;
  expect(decideLoad({ ...load, action: 'play' }, items, 'paused', 'idle')).toEqual({ kind: 'start', items, first: 1 });
  expect(decideLoad(load, items, undefined, 'waking')).toEqual({ kind: 'start', items: [items[1]], first: 0 });
  expect(decideLoad(load, items, 'idle', 'finding')).toEqual({ kind: 'queue', items: [items[1]], next: true });
  expect(decideLoad({ ...load, item: undefined }, items, 'paused', 'idle')).toEqual({ kind: 'queue', items, next: true });
  expect(decideLoad({ ...load, item: 'missing' }, items, 'paused', 'idle')).toEqual({ kind: 'empty' });
  expect(decideLoad({ ...load, item: undefined }, [], undefined, 'idle')).toEqual({ kind: 'empty' });
});

test('player view projects queue metadata and supplies idle defaults', () => {
  expect(playerView(initialPlay)).toMatchObject({ stage: 'idle', phase: 'idle', current: null, position: 0, entries: [] });
  const track = { title: 'Track', artist: 'Artist', art: 'art.jpg', duration: 30, url: 'private' };
  expect(playerView({ stage: 'failed', woke: true, failure: 'refused' }, 'offline', {
    phase: 'paused', current: 4, position: 12, duration: 30, entries: [{ key: 4, track }]
  })).toEqual({
    stage: 'failed', failure: 'refused', error: 'offline', phase: 'paused', current: 4, position: 12, duration: 30,
    entries: [{ key: 4, title: 'Track', artist: 'Artist', art: 'art.jpg', duration: 30 }]
  });
});

test('playback follows the allowed stages and ignores late replies after any terminal outcome', () => {
  const success = { checking: 'finding', waking: 'finding', finding: 'starting', starting: 'done' } as const;
  const failure = { checking: 'cannotWake', waking: 'noWake', finding: 'noPlayer', starting: 'refused' } as const;
  fc.assert(fc.property(fc.boolean(), fc.array(fc.constantFrom('yes', 'no', 'cancel', 'start'), {
    minLength: 1, maxLength: 32
  }), (canWake, events) => {
    let state = initialPlay;
    for (const type of ['start' as const, ...events]) {
      const previous = state;
      const before = previous.stage;
      const result = stepPlay(previous, { type }, canWake);
      state = result.state;
      if (type === 'start') {
        expect(state).toEqual({ stage: 'checking', woke: false });
      } else if (before === 'idle' || before === 'done' || before === 'failed' || before === 'cancelled') {
        expect(result).toEqual({ state: previous });
      } else if (type === 'cancel') {
        expect(result).toEqual({ state: { stage: 'cancelled', woke: previous.woke } });
      } else if (type === 'yes') {
        expect(state).toEqual({ stage: success[before], woke: previous.woke });
      } else if (canWake && !previous.woke && (before === 'checking' || before === 'finding')) {
        expect(state).toEqual({ stage: 'waking', woke: true });
      } else {
        expect(state).toEqual({ stage: 'failed', failure: failure[before], woke: previous.woke });
      }
    }
  }));
});
