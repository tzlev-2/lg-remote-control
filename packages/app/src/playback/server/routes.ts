import { Hono } from 'hono';
import { DlnaError } from 'dlna.js';
import { isRunning } from '../../contract/index.ts';
import { decideLoad, parseAction } from '../core/actions.ts';
import { prepareTracks } from '../io/queue.ts';
import type { Players } from '../io/players.ts';
import { eventStream, readJson } from '../../http/index.ts';

export function playerRoutes(players: Players) {
  return new Hono()
    .get('/api/players/:id/events', (c) => {
      const session = players.session(c.req.param('id'));
      if (!session) return c.json({ error: 'המסך לא נמצא.' }, 404);
      return eventStream([session.view()], (send) => session.subscribe(() => send(session.view())), { latest: true });
    })
    .post('/api/players/:id', async (c) => {
      const session = players.session(c.req.param('id'));
      if (!session) return c.json({ error: 'המסך לא נמצא.' }, 404);
      const body = (await readJson(c.req.raw)) ?? {};
      const fail = (error: string, status: 400 | 404 | 409 | 500) => c.json({ error }, status);
      const conflict = () => fail('התור השתנה. בדקו אותו ונסו שוב.', 409);
      const { queue } = session;
      try {
        return await session.edit(async () => {
          const player = session.player;
          const expected = (body as { expectedKeys?: unknown }).expectedKeys;
          if (expected !== undefined) {
            const entries = queue.entries;
            if (!Array.isArray(expected) || expected.length !== entries.length ||
                entries.some(({ key }, i) => expected[i] !== key)) return conflict();
          }
          const action = parseAction(body, !!player || !!queue.entries.length);
          if (action.kind === 'error') return fail(action.message, action.status);
          if (action.kind === 'cancel') {
            session.cancel();
            return c.json({ ok: true });
          }
          // Don't acknowledge an edit that a pending start would overwrite.
          if (isRunning(session.play.stage) && (action.kind !== 'load' || expected !== undefined)) return conflict();
          switch (action.kind) {
            case 'load': {
              const items = await players.listPlayable(action.server, action.folder);
              const decision = decideLoad(action, items, player?.state.phase, session.play.stage);
              if (decision.kind === 'empty') return fail('אין כאן מה לנגן.', 404);
              if (action.action === 'enqueue') {
                if (isRunning(session.play.stage)) return conflict();
                const receipt = await queue.append(decision.items);
                return c.json({ ok: true, ...receipt });
              }
              if (decision.kind === 'queue') {
                queue.invalidate();
                if (!player) return conflict();
                await player.add(await prepareTracks(player, decision.items), { next: decision.next });
              } else void session.start(decision.items, decision.first);
              break;
            }
            case 'undo':
              if (!await queue.undo(action.token)) return conflict();
              break;
            case 'clear':
              await queue.clear();
              break;
            case 'remove': {
              const token = await queue.remove(action.key);
              if (!token) return conflict();
              return c.json({ ok: true, token });
            }
            case 'move':
              if (!await queue.move(action.key, action.to)) return conflict();
              break;
            case 'jump': {
              const entries = queue.entries;
              const index = entries.findIndex((entry) => entry.key === action.key);
              if (index < 0) return conflict();
              if (player && player.state.phase !== 'idle') await player.jump(action.key);
              else void session.start(entries.map((entry) => entry.track), index);
              break;
            }
            default:
              if (!player || player.state.phase === 'idle') return conflict();
              if (action.kind === 'seek') await player.seek(action.seconds);
              else await player[action.kind]();
          }
          return c.json({ ok: true });
        });
      } catch (error) {
        if (!(error instanceof DlnaError)) throw error;
        return fail(error.message, 500);
      }
    });
}
