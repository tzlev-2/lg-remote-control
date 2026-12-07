import { Hono } from 'hono';

function imageType(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  return '';
}

/** תמונות ממכשירים ברשת: צילום מסך ועטיפות. רק ממכשירים מוכרים, ורק תמונות. */
export function images(isKnown: (host: string) => boolean) {
  return new Hono().get('/proxy', async (c) => {
    let url: URL;
    try {
      url = new URL(c.req.query('url') ?? '');
    } catch {
      return c.text('כתובת לא תקינה', 400);
    }
    if (!/^https?:$/.test(url.protocol) || !isKnown(url.hostname)) return c.text('המכשיר לא מוכר', 403);
    try {
      // למסכים יש תעודה עצמית.
      const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(10_000), tls: { rejectUnauthorized: false } });
      if (!response.ok) return c.text('לא התקבלה תמונה', 500);
      const body = await response.arrayBuffer();
      // יש מסכים ששולחים צילום מסך בלי סוג קובץ, ואז מזהים לפי התוכן.
      const type = response.headers.get('content-type') || imageType(new Uint8Array(body));
      if (!/^image\/(jpeg|png|gif|webp|bmp)/i.test(type)) return c.text('לא התקבלה תמונה', 500);
      return new Response(body, { headers: { 'content-type': type, 'cache-control': 'private, max-age=600', 'x-content-type-options': 'nosniff' } });
    } catch {
      return c.text('המכשיר לא ענה', 500);
    }
  });
}
