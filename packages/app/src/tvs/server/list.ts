import { Hono } from 'hono';
import { tvListView, type Target } from '../core/targets.ts';
import type { TvStore } from '../ports.ts';

export function listTvs(tvs: TvStore, others: () => Target[], music: boolean, remote: boolean) {
  return new Hono().get('/api/tvs', (c) => c.json(tvListView(tvs.all(), others(), music, remote)));
}
