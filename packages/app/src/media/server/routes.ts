import { Hono } from 'hono';
import { DlnaError, isPlayable, type MediaItem, type Watcher } from 'dlna.js';
import { compareNames } from '../core/compare-names.ts';
import { findDevice } from '../index.ts';

const byName = (a: { name: string }, b: { name: string }) => compareNames(a.name, b.name);

/** עיון בשרתי המדיה. */
export function media(watcher: Watcher) {
  return new Hono()
    .get('/api/media', (c) => c.json([...watcher.devices.values()].filter((device) => device.isServer).map(({ id, name }) => ({ id, name })).sort(byName)))
    .get('/api/media/:id/items', async (c) => {
      const server = findDevice(watcher, c.req.param('id'));
      if (!server?.isServer) return c.json({ error: 'שרת המדיה לא זמין כרגע.' }, 404);
      try {
        const items: MediaItem[] = [];
        for await (const item of server.browse(c.req.query('folder') || '0', { signal: c.req.raw.signal })) {
          items.push(item);
        }
        return c.json(items.map(({ resources, parentId, ...item }) => ({ ...item, playable: isPlayable({ kind: item.kind, resources }) })));
      } catch (error) {
        if (!(error instanceof DlnaError)) throw error;
        return c.json({ error: 'שרת המדיה לא ענה.' }, 500);
      }
    });
}
