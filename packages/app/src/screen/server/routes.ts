import { Hono } from 'hono';
import { decodeScreenMessage, SCREEN_MESSAGE_PARAMETER } from '../../contract/index.ts';
import type { Runtime } from '../../runtime/ports.ts';
import { configuredScreenBase, matchingInterface } from '../core/address.ts';
import { renderScreenMessage, validScreenMessage } from '../core/message.ts';

interface Options {
  baseUrl?: string;
  port: number;
  findTvIp(id: string): string | undefined;
  networkInterfaces: Runtime['networkInterfaces'];
}

export function screen({ baseUrl, port, findTvIp, networkInterfaces }: Options) {
  const app = new Hono();

  app.get('/screen', (c) => {
    c.header('Cache-Control', 'no-store');
    const query = new URL(c.req.url).searchParams;
    const encoded = query.get(SCREEN_MESSAGE_PARAMETER);
    const message = encoded === null
      ? { text: query.get('text') ?? '', title: query.get('title') ?? undefined }
      : decodeScreenMessage(encoded);
    if (!message) return c.json({ error: 'קידוד ההודעה אינו תקין.' }, 400);
    if (!validScreenMessage(message)) return c.json({ error: 'טקסט ההודעה חסר, או שהטקסט או הכותרת ארוכים מדי.' }, 400);
    c.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'");
    c.header('Referrer-Policy', 'no-referrer');
    return c.html(renderScreenMessage(message));
  });

  app.get('/api/screen', (c) => {
    c.header('Cache-Control', 'no-store');
    if (baseUrl) {
      const base = configuredScreenBase(baseUrl);
      return base ? c.json({ base }) : c.json({ error: 'הכתובת שהוגדרה ב־SCREEN_BASE_URL אינה תקינה.' }, 503);
    }

    const id = new URL(c.req.url).searchParams.get('tv');
    if (!id) return c.json({ error: 'חסר מזהה מסך.' }, 400);
    const ip = findTvIp(id);
    if (!ip) return c.json({ error: 'המסך לא נמצא.' }, 404);
    try {
      const address = matchingInterface(ip, networkInterfaces());
      if (address && port) return c.json({ base: `http://${address}:${port}` });
    } catch {
      return c.json({ error: 'לא ניתן לקרוא את ממשקי הרשת של השרת.' }, 503);
    }
    return c.json({ error: 'אין לשרת כתובת IPv4 ופורט זמינים ברשת של המסך. יש להגדיר SCREEN_BASE_URL.' }, 503);
  });

  return app;
}
