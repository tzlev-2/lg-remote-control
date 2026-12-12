import { readMessage, registeredKey } from 'lg-webos-remote/core';

/** החלק הטהור של הממסר: המפתח נשמר בשרת ואינו עובר לדפדפן. */

/** מה שהדפדפן מקבל במקום מפתח החיבור שנשמר בשרת. */
export const STORED_KEY = 'stored';

/** פרוטוקול WebSocket ופורט של webOS. */
export function isWebosUrl(url: URL): boolean {
  return /^wss?:$/.test(url.protocol) && /^(3000|3001)$/.test(url.port);
}

/** בדרך למסך: מוסיף לבקשת הרישום את המפתח ששמור בשרת. */
export function addKey(text: string, key: string | undefined): string {
  const message = readMessage(text);
  if (!key || message?.type !== 'register') return text;
  return JSON.stringify({ ...JSON.parse(text), payload: { ...message.payload, 'client-key': key } });
}

/** בדרך לדפדפן: מוציא את המפתח שהמסך נתן. */
export function takeKey(text: string): { text: string; key?: string } {
  const message = readMessage(text);
  const key = message && registeredKey(message);
  if (!message || !key) return { text };
  return { text: JSON.stringify({ ...JSON.parse(text), payload: { ...message.payload, 'client-key': STORED_KEY } }), key };
}
