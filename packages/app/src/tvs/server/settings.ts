import { Hono } from 'hono';
import { isMac } from '../../power/index.ts';
import { isPrivateIp, readName } from '../core/tvs.ts';
import type { FindNeighbor, TvStore } from '../ports.ts';
import { readJson } from '../../http/index.ts';

/** עריכת רשימת המסכים. */
export function settings(tvs: TvStore, neighbor: FindNeighbor) {
  const exists = (name: string) => tvs.all().some((tv) => tv.name === name);

  return new Hono()
    .post('/api/tvs', async (c) => {
      const { ip, mac, name } = ((await readJson(c.req.raw)) ?? {}) as Record<string, unknown>;
      if (typeof ip !== 'string' || !isPrivateIp(ip)) return c.json({ error: 'כתובת ה־IP אינה תקינה.' }, 400);
      if (mac !== undefined && !isMac(mac)) return c.json({ error: 'כתובת ה־MAC אינה תקינה.' }, 400);
      if (name !== undefined && !readName(name)) return c.json({ error: 'השם אינו תקין.' }, 400);
      if (tvs.all().some((tv) => tv.ip === ip)) return c.json({ error: 'המסך כבר ברשימה.' }, 409);
      const found = await neighbor(ip);
      await tvs.add({
        name: readName(name) ?? ip,
        label: undefined,
        ip,
        'mac-address': mac ?? found['mac-address'],
        wol_broadcast: found.wol_broadcast,
        'client-key': undefined,
        udn: undefined
      });
      return c.json({ id: tvs.all().find((tv) => tv.ip === ip)?.name });
    })
    .patch('/api/tvs/:id', async (c) => {
      const id = c.req.param('id');
      if (!exists(id)) return c.json({ error: 'המסך לא נמצא.' }, 404);
      const { name, to } = ((await readJson(c.req.raw)) ?? {}) as Record<string, unknown>;
      const label = readName(name);
      if (name !== undefined && !label) return c.json({ error: 'השם אינו תקין.' }, 400);
      if (to !== undefined && !(typeof to === 'number' && Number.isInteger(to) && to >= 0)) return c.json({ error: 'המיקום אינו תקין.' }, 400);
      if (label) await tvs.rename(id, label);
      if (typeof to === 'number') await tvs.move(id, to);
      return c.json({ ok: true });
    })
    .delete('/api/tvs/:id', async (c) => {
      const id = c.req.param('id');
      if (!exists(id)) return c.json({ error: 'המסך לא נמצא.' }, 404);
      await tvs.remove(id);
      return c.json({ ok: true });
    });
}
