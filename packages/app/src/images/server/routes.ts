import { Hono } from 'hono';
import type { Runtime } from '../../runtime/ports.ts';

import { imageContentType } from '../core/image-type.ts';

/** תמונות ממכשירים ברשת: צילום מסך ועטיפות. רק ממכשירים מוכרים, ורק תמונות. */
export function images(fetchImage: Runtime['fetchImage'], isKnown: (host: string) => boolean) {
  return new Hono().get('/proxy', async (c) => {
    let url: URL;
    try {
      url = new URL(c.req.query('url') ?? '');
    } catch {
      return c.text('כתובת לא תקינה', 400);
    }
    if (!/^https?:$/.test(url.protocol) || !isKnown(url.hostname)) return c.text('המכשיר לא מוכר', 403);
    try {
      const response = await fetchImage(url, { redirect: 'manual', signal: AbortSignal.timeout(10_000) });
      if (!response.ok) return c.text('לא התקבלה תמונה', 500);
      const body = await response.arrayBuffer();
      const type = imageContentType(response.headers.get('content-type'), new Uint8Array(body));
      if (!type) return c.text('לא התקבלה תמונה', 500);
      return new Response(body, { headers: { 'content-type': type, 'cache-control': 'private, max-age=600', 'x-content-type-options': 'nosniff' } });
    } catch {
      return c.text('המכשיר לא ענה', 500);
    }
  });
}
