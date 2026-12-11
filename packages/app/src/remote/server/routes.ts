import { Hono } from 'hono';
import type { UpgradeWebSocket, WSContext } from 'hono/ws';
import { isWebosUrl } from 'lg-webos-remote/core';
import { isPrivateIp } from '../../tvs/index.ts';
import type { createRelay } from '../io/relay.ts';

/** לאיזה מסך מותר לחבר: כתובת פנימית, בפורטים של webOS בלבד. */
export function tvTarget(value: string | undefined): URL | null {
  try {
    const url = new URL(value ?? '');
    return isWebosUrl(url) && isPrivateIp(url.hostname) ? url : null;
  } catch {
    return null;
  }
}

export function remoteRoutes(relay: ReturnType<typeof createRelay>, upgradeWebSocket: UpgradeWebSocket) {
  return new Hono().get('/ws', upgradeWebSocket((c) => {
    const connection = relay.connection(tvTarget(c.req.query('targetUrl')));
    return {
      onOpen: (_event: Event, client: WSContext) => connection.onOpen({
        send: (text) => client.send(text),
        close: (code, reason) => client.close(code, reason),
      }),
      onMessage: ({ data }) => connection.onMessage(data),
      onClose: () => connection.onClose()
    };
  }));
}
