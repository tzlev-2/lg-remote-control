export { eventStream } from './events.ts';

/**
 * קורא גוף JSON של בקשה, ומחזיר `undefined` כשהגוף חסר או אינו JSON.
 *
 * עוקף את `c.req.json()` של Hono: בבינארי של scriptc הוא נשבר, כי
 * `Object.keys(bodyCache)[0]` מחזיר `undefined` במקום מחרוזת. הקריאה ישירות
 * מ־`Request` עובדת בכל סביבות ההרצה.
 */
export async function readJson(request: Request): Promise<unknown> {
  return request.json().catch(() => undefined);
}
