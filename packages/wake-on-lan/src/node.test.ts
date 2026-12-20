import { expect, test } from 'bun:test';
import { waitAwake } from './node';

const ip = '192.0.2.5';

test('retries the injected probe after the polling delay', async () => {
  const probes: string[] = [];
  const delays: number[] = [];
  const awake = await waitAwake(ip, 5000, {
    async isAwake(address) {
      probes.push(address);
      return probes.length === 2;
    },
    async sleep(milliseconds) {
      delays.push(milliseconds);
    }
  });
  expect(awake).toBe(true);
  expect(probes).toEqual([ip, ip]);
  expect(delays).toEqual([1000]);
});

test('probes once at zero timeout without sleeping', async () => {
  let probes = 0;
  const awake = await waitAwake(ip, 0, {
    async isAwake() {
      probes++;
      return false;
    },
    async sleep() {
      throw new Error('Unexpected delay');
    }
  });
  expect(awake).toBe(false);
  expect(probes).toBe(1);
});

test('does not probe again after cancellation between attempts', async () => {
  const controller = new AbortController();
  let probes = 0;
  const awake = await waitAwake(ip, 5000, {
    signal: controller.signal,
    async isAwake() {
      probes++;
      return false;
    },
    async sleep() {
      controller.abort();
    }
  });
  expect(awake).toBe(false);
  expect(probes).toBe(1);
});

test('does not dispatch a probe when already cancelled', async () => {
  expect(await waitAwake(ip, 0, {
    signal: AbortSignal.abort(),
    async isAwake() { throw new Error('Unexpected probe'); }
  })).toBe(false);
});

for (const awake of [false, true]) {
  test(`ignores a late ${awake} probe reply after cancellation`, async () => {
    const controller = new AbortController();
    const reply = Promise.withResolvers<boolean>();
    let probes = 0;
    let delays = 0;
    const pending = waitAwake(ip, 5000, {
      signal: controller.signal,
      isAwake() {
        probes++;
        return reply.promise;
      },
      async sleep() { delays++; }
    });
    expect(probes).toBe(1);
    controller.abort();
    reply.resolve(awake);
    expect({ awake: await pending, probes, delays }).toEqual({ awake: false, probes: 1, delays: 0 });
  });
}
