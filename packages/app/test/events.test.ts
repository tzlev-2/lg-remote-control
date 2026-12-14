import { expect, test } from 'bun:test';
import { eventStream } from '../src/http/events.ts';

test('a slow player stream sends the newest pending snapshot and unsubscribes on cancel', async () => {
  let update: ((value: number) => void) | undefined;
  const response = eventStream([0], (send) => {
    update = send;
    return () => { update = undefined; };
  }, { latest: true });
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  try {
    update?.(1);
    update?.(2);
    expect(decoder.decode((await reader.read()).value)).toBe('data: 0\n\n');
    expect(decoder.decode((await reader.read()).value)).toBe('data: 2\n\n');
  } finally {
    await reader.cancel();
  }
  expect(update).toBeUndefined();
});
