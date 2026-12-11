const MAC = /^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i;
export const isMac = (value: unknown): value is string => typeof value === 'string' && MAC.test(value);
const seconds = (value: unknown, fallback: number) => (typeof value === 'number' && value >= 0 ? Math.min(value, 90) : fallback);

type Request =
  | { kind: 'invalid'; message: string }
  | { kind: 'ping'; ip: string; timeout: number }
  | { kind: 'wake'; ip: string; mac: string; broadcast?: string; delay: number; timeout: number };

export function parseWake(input: unknown, isPrivateIp: (ip: string) => boolean): Request {
  const body = input as Record<string, unknown>;
  const { ipAddress, macAddress, broadcast, dryRun } = body;
  if (typeof ipAddress !== 'string' || !isPrivateIp(ipAddress)) return { kind: 'invalid', message: 'כתובת ה־IP אינה תקינה.' };
  if (broadcast !== undefined && broadcast !== '255.255.255.255' && !isPrivateIp(String(broadcast))) {
    return { kind: 'invalid', message: 'כתובת השידור אינה תקינה.' };
  }
  const timeout = seconds(body.pingTotalTimeoutSeconds, 45) * 1000;
  if (dryRun) return { kind: 'ping', ip: ipAddress, timeout };
  if (!isMac(macAddress)) return { kind: 'invalid', message: 'כתובת ה־MAC אינה תקינה.' };
  return {
    kind: 'wake',
    ip: ipAddress,
    mac: macAddress,
    broadcast: broadcast as string | undefined,
    delay: seconds(body.waitBeforePingSeconds, 5) * 1000,
    timeout
  };
}
