import { Hono } from 'hono';
import type { findNeighbor } from './neighbor.ts';
import { isPrivateIp, type TvStore } from './tvs.ts';
import { isMac } from './wol.ts';

const MAX_NAME = 40;

/** עריכת רשימת המסכים. */
export function settings(tvs: TvStore, neighbor: typeof findNeighbor) {
  const readName = (value: unknown) => (typeof value === 'string' && value.trim() && value.trim().length <= MAX_NAME ? value.trim() : undefined);
  const exists = (name: string) => tvs.all().some((tv) => tv.name === name);

  return new Hono()
    .post('/api/tvs', async (c) => {
      const { ip, mac, name } = await c.req.json().catch(() => ({}));
      if (typeof ip !== 'string' || !isPrivateIp(ip)) return c.json({ error: 'כתובת ה־IP אינה תקינה.' }, 400);
      if (mac !== undefined && !isMac(mac)) return c.json({ error: 'כתובת ה־MAC אינה תקינה.' }, 400);
      if (name !== undefined && !readName(name)) return c.json({ error: 'השם אינו תקין.' }, 400);
      if (tvs.all().some((tv) => tv.ip === ip)) return c.json({ error: 'המסך כבר ברשימה.' }, 409);
      const found = await neighbor(ip);
      await tvs.add({ name: readName(name) ?? ip, ip, ...found, ...(mac && { 'mac-address': mac }) });
      return c.json({ id: tvs.all().find((tv) => tv.ip === ip)?.name });
    })
    .patch('/api/tvs/:id', async (c) => {
      const id = c.req.param('id');
      if (!exists(id)) return c.json({ error: 'המסך לא נמצא.' }, 404);
      const { name, to } = await c.req.json().catch(() => ({}));
      const label = readName(name);
      if (name !== undefined && !label) return c.json({ error: 'השם אינו תקין.' }, 400);
      if (to !== undefined && !(Number.isInteger(to) && to >= 0)) return c.json({ error: 'המיקום אינו תקין.' }, 400);
      if (label) await tvs.rename(id, label);
      if (to !== undefined) await tvs.move(id, to);
      return c.json({ ok: true });
    })
    .delete('/api/tvs/:id', async (c) => {
      const id = c.req.param('id');
      if (!exists(id)) return c.json({ error: 'המסך לא נמצא.' }, 404);
      await tvs.remove(id);
      return c.json({ ok: true });
    });
}
