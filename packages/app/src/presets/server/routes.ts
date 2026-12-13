import { Hono } from 'hono';
import { isRunning } from '../../contract/index.ts';
import type { Players } from '../../playback/index.ts';
import type { Target, Tv } from '../../tvs/index.ts';
import { decideToggle, findPresetTarget, type Preset } from '../core/preset.ts';

/** הפריסטים הקיימים: כתובת אחת שמנגנת תיקייה קבועה במסך קבוע, או עוצרת אם כבר מתנגן בו משהו. */
export function presets(load: () => Promise<Record<string, Preset>>, players: Players, targets: () => Target[], idOf: (tv: Tv) => string) {
  return new Hono()
    .get('/api/presets', async (c) => c.json(Object.keys(await load())))
    .get('/api/play-preset/:name', async (c) => {
      const all = await load();
      const name = c.req.param('name');
      const preset = Object.hasOwn(all, name) ? all[name] : undefined;
      const server = preset?.mediaServer?.udn;
      const folder = preset?.mediaServer?.folder?.objectId;
      if (!preset?.renderer || !server || !folder) return c.json({ error: 'הפריסט לא נמצא או לא שלם.' }, 404);
      const target = findPresetTarget(targets(), preset.renderer);
      const session = target && players.session(idOf(target.tv));
      if (!session) return c.json({ error: 'המסך של הפריסט לא נמצא ברשימת המסכים.' }, 404);
      const beforeStatus = decideToggle({ starting: isRunning(session.play.stage) });
      if (beforeStatus.kind === 'cancel') {
        session.cancel();
        return c.json({ stopped: true, message: 'ההפעלה בוטלה.' }, 409);
      }
      const renderer = session.renderer();
      const status = renderer ? await renderer.status().catch(() => undefined) : undefined;
      const decision = decideToggle({
        starting: false,
        rendererStatus: status?.status,
        playerActive: !!session.player && session.player.state.phase !== 'idle'
      });
      if (decision.kind === 'stop') {
        await (decision.via === 'player' ? session.player!.stop() : renderer!.stop());
        return c.json({ stopped: true, message: 'הניגון נעצר.' }, 409);
      }
      const items = await players.listPlayable(server, folder).catch(() => null);
      if (!items?.length) return c.json({ error: 'שרת המדיה לא זמין, או שהתיקייה ריקה.' }, 500);
      const result = await session.start(items, 0);
      return result.stage === 'done' ? c.json({ success: true }) : c.json({ error: result.failure ?? result.stage }, 500);
    });
}
