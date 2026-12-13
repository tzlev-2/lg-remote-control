import { Hono } from 'hono';
import { parsePages } from '../core/pages.ts';

export function pages(readText: () => Promise<string | null>) {
  const app = new Hono();
  app.get('/api/pages', async (c) => {
    c.header('Cache-Control', 'no-store');
    try {
      const source = await readText();
      return c.json(source === null ? [] : parsePages(JSON.parse(source)));
    } catch {
      return c.json({ error: 'רשימת הדפים השמורים לא נטענה.' }, 500);
    }
  });
  return app;
}
