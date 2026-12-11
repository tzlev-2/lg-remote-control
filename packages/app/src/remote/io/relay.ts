import { addKey, takeKey } from 'lg-webos-remote/core';
import type { ConnectTv } from '../../runtime/ports.ts';
import { keyEffect } from '../core/registration.ts';
import type { RelayClient, RelayTvs } from '../ports.ts';

/** מעביר הודעות בין הדפדפן למסך. */
export function createRelay<T>(connectTv: ConnectTv, tvs: RelayTvs<T>, detected: (ip: string) => Promise<T | undefined>) {
  const open = new Map<string, number>();
  const count = (host: string, by: number) => open.set(host, Math.max(0, (open.get(host) ?? 0) + by));

  function connection(target: URL | null) {
    let tv: ReturnType<ConnectTv> | undefined;
    return {
      onOpen(client: RelayClient) {
        if (!target) return client.close(1008, 'target not allowed');
        const host = target.hostname;
        count(host, 1);
        tv = connectTv(target, {
          open: () => client.send('{"type":"proxy_connected"}'),
          async message(data) {
            const text = String(data);
            const taken = takeKey(text);
            if (!taken.key) return client.send(text);
            // מסך שזוהה נכנס לרשימה לפני שהדפדפן מקבל את אישור החיבור.
            const found = tvs.isKnown(host) ? undefined : await detected(host);
            const effect = keyEffect(!!found, !found && tvs.isKnown(host));
            if (effect === 'forward') return client.send(text);
            const saved = effect === 'add' ? tvs.addWithKey(found!, taken.key) : tvs.saveKey(host, taken.key);
            await saved.catch((error) => console.error('שמירת מפתח נכשלה', error));
            client.send(taken.text);
          },
          close: () => client.close(1000, 'tv closed'),
          error: () => client.close(1011, 'tv error')
        });
      },
      onMessage(data: unknown) {
        if (!target || tv?.readyState !== WebSocket.OPEN) return;
        tv.send(addKey(String(data), tvs.keyFor(target.hostname)));
      },
      onClose() {
        if (target) count(target.hostname, -1);
        tv?.close();
      }
    };
  }

  return { connection, isOpen: (host: string) => (open.get(host) ?? 0) > 0 };
}
