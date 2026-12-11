import { addKey, takeKey } from 'lg-webos-remote';
import { keyEffect } from '../core/registration.ts';
import type { RelayClient, RelayTvs } from '../ports.ts';

/** מעביר הודעות בין הדפדפן למסך. */
export function createRelay<T>(tvs: RelayTvs<T>, detected: (ip: string) => Promise<T | undefined>) {
  const open = new Map<string, number>();
  const count = (host: string, by: number) => open.set(host, Math.max(0, (open.get(host) ?? 0) + by));

  function connection(target: URL | null) {
    let tv: WebSocket | undefined;
    return {
      onOpen(client: RelayClient) {
        if (!target) return client.close(1008, 'target not allowed');
        const host = target.hostname;
        count(host, 1);
        const socket = new WebSocket(target, { tls: { rejectUnauthorized: false } } as any);
        tv = socket;
        socket.onopen = () => client.send('{"type":"proxy_connected"}');
        socket.onmessage = async ({ data }) => {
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
        };
        socket.onclose = () => client.close(1000, 'tv closed');
        socket.onerror = () => client.close(1011, 'tv error');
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
