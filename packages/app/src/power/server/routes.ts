import { setTimeout } from 'node:timers/promises';
import { Hono } from 'hono';
import { waitAwake } from 'wake-on-lan';
import { parseWake } from '../core/wake.ts';
import type { Power } from '../ports.ts';
import { readJson } from '../../http/index.ts';

export function wol(power: Power, isPrivateIp: (ip: string) => boolean) {
  return new Hono().post('/api/wake', async (c) => {
    const body = (await readJson(c.req.raw)) ?? {};
    const request = parseWake(body, isPrivateIp);
    if (request.kind === 'invalid') return c.json({ status: 'error', message: request.message }, 400);
    if (request.kind === 'wake') {
      try {
        await power.wake(request.mac, request.broadcast);
      } catch (error) {
        return c.json({ status: 'error', message: `פקודת ההדלקה לא נשלחה: ${error}` }, 500);
      }
      await setTimeout(request.delay);
    }
    const awake = await waitAwake(request.ip, request.timeout, { isAwake: (ip) => power.isAwake(ip) });
    return c.json({ status: awake ? 'awake' : 'offline' });
  });
}
