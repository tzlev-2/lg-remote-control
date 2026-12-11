import { Hono } from 'hono';
import { createBunWebSocket } from 'hono/bun';
import { isWebosUrl } from 'lg-webos-remote';
import { isPrivateIp } from '../../tvs/index.ts';
import type { createRelay } from '../io/relay.ts';

const { upgradeWebSocket, websocket } = createBunWebSocket();
export { websocket };

/** לאיזה מסך מותר לחבר: כתובת פנימית, בפורטים של webOS בלבד. */
export function tvTarget(value: string | undefined): URL | null {
  try {
    const url = new URL(value ?? '');
    return isWebosUrl(url) && isPrivateIp(url.hostname) ? url : null;
  } catch {
    return null;
  }
}

export function remoteRoutes(relay: ReturnType<typeof createRelay>) {
  return new Hono().get('/ws', upgradeWebSocket((c) => {
    const connection = relay.connection(tvTarget(c.req.query('targetUrl')));
    return {
      onOpen: (_, client) => connection.onOpen(client),
      onMessage: ({ data }) => connection.onMessage(data),
      onClose: () => connection.onClose()
    };
  }));
}
