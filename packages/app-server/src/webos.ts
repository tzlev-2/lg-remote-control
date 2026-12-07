import { Hono } from 'hono';
import { createBunWebSocket } from 'hono/bun';
import { readMessage, registeredKey } from 'lg-webos-remote/core';
import { isPrivateIp, type Tv, type TvStore } from './tvs.ts';

export const { upgradeWebSocket, websocket } = createBunWebSocket();

/** A browser receives this marker in place of its TV's saved key. */
export const STORED_KEY = 'stored';

export function addKey(text: string, key: string | undefined): string {
  const message = readMessage(text);
  if (!key || message?.type !== 'register') return text;
  return JSON.stringify({ ...JSON.parse(text), payload: { ...message.payload, 'client-key': key } });
}

export function takeKey(text: string): { text: string; key?: string } {
  const message = readMessage(text);
  const key = message && registeredKey(message);
  if (!message || !key) return { text };
  return { text: JSON.stringify({ ...JSON.parse(text), payload: { ...message.payload, 'client-key': STORED_KEY } }), key };
}


/** לאיזה מסך מותר לחבר: כתובת פנימית, בפורטים של webOS בלבד. */
export function tvTarget(value: string | undefined): URL | null {
  try {
    const url = new URL(value ?? '');
    return /^wss?:$/.test(url.protocol) && /^(3000|3001)$/.test(url.port) && isPrivateIp(url.hostname) ? url : null;
  } catch {
    return null;
  }
}

/** מעביר הודעות בין הדפדפן למסך. מפתחות החיבור לא עוברים לדפדפן. */
export function webos(
  tvs: TvStore,
  detected: (ip: string) => Promise<Tv | undefined> = async () => undefined,
  openTvSocket = (target: URL) => new WebSocket(target, { tls: { rejectUnauthorized: false } } as any)
) {
  const open = new Map<string, number>();
  const count = (host: string, by: number) => open.set(host, Math.max(0, (open.get(host) ?? 0) + by));

  const routes = new Hono().get(
    '/ws',
    upgradeWebSocket((c) => {
      const target = tvTarget(c.req.query('targetUrl'));
      let tv: WebSocket | undefined;
      let clientClosed = false;
      return {
        onOpen(_, client) {
          if (!target) return client.close(1008, 'target not allowed');
          const host = target.hostname;
          count(host, 1);
          const socket = openTvSocket(target);
          tv = socket;
          const known = () => tvs.all().some((item) => item.ip === host);
          socket.onopen = () => client.send('{"type":"proxy_connected"}');
          socket.onmessage = async ({ data }) => {
            const text = String(data);
            const taken = takeKey(text);
            if (!taken.key) return client.send(text);
            // מסך שזוהה ברשת נכנס לרשימה ברגע שמאשרים עליו את החיבור.
            // קודם שומרים, כדי שהדפדפן ימצא אותו ברשימה מיד אחרי החיבור.
            try {
              const found = known() ? undefined : await detected(host);
              if (found) await tvs.add({ ...found, 'client-key': taken.key });
              else if (known()) await tvs.saveKey(host, taken.key);
              else {
                if (!clientClosed) client.close(1008, 'TV is not listed or discovered');
                return;
              }
              if (!clientClosed) client.send(taken.text);
            } catch (error) {
              console.error('שמירת מפתח נכשלה', error);
              if (!clientClosed) client.close(1011, 'Could not save TV key');
            }
          };
          socket.onclose = () => client.close(1000, 'tv closed');
          socket.onerror = () => client.close(1011, 'tv error');
        },
        onMessage({ data }) {
          if (!target || tv?.readyState !== WebSocket.OPEN) return;
          tv.send(addKey(String(data), tvs.all().find((item) => item.ip === target.hostname)?.['client-key']));
        },
        onClose() {
          clientClosed = true;
          if (target) count(target.hostname, -1);
          tv?.close();
        }
      };
    })
  );
  return { routes, isOpen: (host: string) => (open.get(host) ?? 0) > 0 };
}
