import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { DlnaError } from 'dlna.js';
import { decideLoad, parseAction } from '../core/actions.ts';
import type { Players } from '../io/players.ts';
import { readJson } from '../../http/index.ts';

export function playerRoutes(players: Players) {
  return new Hono()
    .get('/api/players/:id/events', (c) => {
      const session = players.session(c.req.param('id'));
      if (!session) return c.json({ error: 'המסך לא נמצא.' }, 404);
      c.header('X-Accel-Buffering', 'no');
      return streamSSE(c, async (stream) => {
        let wake = () => {};
        let dirty = true;
        const off = session.subscribe(() => {
          dirty = true;
          wake();
        });
        stream.onAbort(() => {
          off();
          wake();
        });
        while (!stream.aborted) {
          // שורה ריקה מדי פעם, כדי שהחיבור לא ייסגר בדרך.
          if (dirty) {
            dirty = false;
            await stream.writeSSE({ data: JSON.stringify(session.view()) });
          } else await stream.write(': \n\n');
          if (dirty) continue;
          let timer: ReturnType<typeof setTimeout> | undefined;
          await new Promise<void>((resolve) => {
            wake = resolve;
            timer = setTimeout(resolve, 20_000);
          });
          clearTimeout(timer);
        }
        off();
      });
    })
    .post('/api/players/:id', async (c) => {
      const session = players.session(c.req.param('id'));
      if (!session) return c.json({ error: 'המסך לא נמצא.' }, 404);
      const body = (await readJson(c.req.raw)) ?? {};
      const { player } = session;
      const fail = (error: string, status: 400 | 404 | 409 | 500 = 400) => c.json({ error }, status);
      try {
        const action = parseAction(body, !!player);
        switch (action.kind) {
          case 'error':
            return fail(action.message, action.status);
          case 'load': {
            const items = await players.listPlayable(action.server, action.folder);
            const decision = decideLoad(action, items, player?.state.phase, session.play.stage);
            if (decision.kind === 'empty') return fail('אין כאן מה לנגן.', 404);
            if (decision.kind === 'queue') await player!.add(decision.items, { next: decision.next });
            // ההתקדמות נשלחת באירועים, כי הדלקה יכולה לקחת דקה.
            else void session.start(decision.items, decision.first);
            break;
          }
          case 'cancel':
            session.cancel();
            break;
          case 'pause':
          case 'resume':
          case 'stop':
          case 'next':
          case 'previous':
          case 'clear':
            await player![action.kind]();
            break;
          case 'seek':
            await player!.seek(action.seconds);
            break;
          case 'jump':
          case 'remove':
            await player![action.kind](action.key);
            break;
          case 'move':
            await player!.move(action.key, action.to);
            break;
        }
        return c.json({ ok: true });
      } catch (error) {
        if (!(error instanceof DlnaError)) throw error;
        return fail(error.message, 500);
      }
    });
}
