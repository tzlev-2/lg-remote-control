import { Hono, type Context } from 'hono';
import { parseCommand } from '../core/command.ts';
import { SessionError, type Sessions } from '../io/sessions.ts';

/** API לסוכנים: פותחים חיבור למסך, שולחים פקודות עם מזהה הסשן, וסוגרים. */
export function sessionRoutes(sessions: Sessions) {
  const fail = (c: Context, error: unknown) => {
    if (error instanceof SessionError) return c.json({ error: error.message }, error.status);
    throw error;
  };

  return new Hono()
    .get('/api/sessions', (c) => c.json({ sessions: sessions.list() }))
    .post('/api/tvs/:id/sessions', async (c) => {
      try {
        return c.json(await sessions.open(c.req.param('id')), 201);
      } catch (error) {
        return fail(c, error);
      }
    })
    .post('/api/sessions/:sid', async (c) => {
      // c.req.json() של Hono נשבר בבינארי של scriptc: Object.keys({})[0] מחזיר undefined במקום שמוצהר כמחרוזת.
      const command = parseCommand(await c.req.raw.json().catch(() => undefined));
      if (command.kind === 'error') return c.json({ error: command.message }, 400);
      try {
        const result = await sessions.run(c.req.param('sid'), command);
        // צילום המסך נשמר במסך עצמו. השרת מגיש אותו דרך נתיב התמונות.
        if (typeof result.imageUri === 'string') result.url = `/proxy?url=${encodeURIComponent(result.imageUri)}`;
        return c.json(result);
      } catch (error) {
        return fail(c, error);
      }
    })
    .delete('/api/sessions/:sid', (c) =>
      sessions.close(c.req.param('sid')) ? c.json({ ok: true }) : c.json({ error: 'הסשן לא נמצא.' }, 404)
    );
}
