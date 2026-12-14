import type { Power } from '../../contract/index.ts';
import { Hono } from 'hono';
import { tvListView, type Target } from '../core/targets.ts';
import type { TvStore } from '../ports.ts';

export function listTvs(tvs: TvStore, others: () => Target[], music: boolean, remote: boolean, power?: (id: string) => Power | undefined) {
  return new Hono().get('/api/tvs', (c) => c.json(tvListView(tvs.all(), others(), music, remote, power)));
}
