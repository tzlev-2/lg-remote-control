import { Hono } from 'hono';
import type { Power } from '../../contract/index.ts';
import { eventStream } from '../../http/events.ts';

type Event = Power & { id: string };
type Subscribe = (listener: (event: Event) => void) => () => void;

export function presenceRoutes(all: () => Event[] = () => [], subscribe: Subscribe = () => () => {}) {
  return new Hono().get('/api/tvs/events', () => eventStream(all(), subscribe, { event: 'power' }));
}
