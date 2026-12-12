import type { ConnectTv } from '../../runtime/ports.ts';
import { addKey, takeKey } from '../core/keys.ts';
import { keyEffect } from '../core/registration.ts';
import type { RelayClient, RelayTvs } from '../ports.ts';

/** מעביר הודעות בין הדפדפן למסך. מפתחות החיבור לא עוברים לדפדפן. */
export function createRelay<T>(connectTv: ConnectTv, tvs: RelayTvs<T>, detected: (ip: string) => Promise<T | undefined>) {
  const open = new Map<string, number>();
  const count = (host: string, by: number) => open.set(host, Math.max(0, (open.get(host) ?? 0) + by));

  function connection(target: URL | null) {
    let tv: ReturnType<ConnectTv> | undefined;
    let clientClosed = false;
    return {
      onOpen(client: RelayClient) {
        if (!target) return client.close(1008, 'target not allowed');
        const host = target.hostname;
        const send = (text: string) => clientClosed || client.send(text);
        const close = (code: number, reason: string) => clientClosed || client.close(code, reason);
        count(host, 1);
        tv = connectTv(target, {
          open: () => send('{"type":"proxy_connected"}'),
          async message(data) {
            const text = String(data);
            const taken = takeKey(text);
            if (!taken.key) return send(text);
            // קודם שומרים, כדי שהדפדפן ימצא את המסך ברשימה מיד אחרי החיבור.
            try {
              const found = tvs.isKnown(host) ? undefined : await detected(host);
              const effect = keyEffect(!!found, !found && tvs.isKnown(host));
              if (effect === 'reject') return close(1008, 'TV is not listed or discovered');
              await (effect === 'add' ? tvs.addWithKey(found!, taken.key) : tvs.saveKey(host, taken.key));
              send(taken.text);
            } catch (error) {
              console.error('שמירת מפתח נכשלה', error);
              close(1011, 'Could not save TV key');
            }
          },
          close: () => close(1000, 'tv closed'),
          error: () => close(1011, 'tv error')
        });
      },
      onMessage(data: unknown) {
        if (!target || tv?.readyState !== WebSocket.OPEN) return;
        tv.send(addKey(String(data), tvs.keyFor(target.hostname)));
      },
      onClose() {
        clientClosed = true;
        if (target) count(target.hostname, -1);
        tv?.close();
      }
    };
  }

  return { connection, isOpen: (host: string) => (open.get(host) ?? 0) > 0 };
}
