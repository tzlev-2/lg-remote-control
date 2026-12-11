export interface Preset {
  renderer?: { ipAddress?: string; macAddress?: string } | null;
  mediaServer?: { udn?: string; folder?: { objectId?: string } } | null;
}

const plainMac = (mac: string | undefined) => (mac ?? '').replace(/[^0-9a-f]/gi, '').toLowerCase();

export function findPresetTarget<T extends { tv: { ip: string; 'mac-address'?: string } }>(
  targets: T[],
  { macAddress, ipAddress }: NonNullable<Preset['renderer']>
): T | undefined {
  if (!targets.length) return undefined;
  const mac = plainMac(macAddress);
  return targets.find(({ tv }) => mac && plainMac(tv['mac-address']) === mac) ??
    targets.find(({ tv }) => tv.ip === ipAddress);
}

type Toggle = { kind: 'cancel' } | { kind: 'stop'; via: 'player' | 'renderer' } | { kind: 'play' };

export function decideToggle(input: { starting: boolean; rendererStatus?: string; playerActive?: boolean }): Toggle {
  if (input.starting) return { kind: 'cancel' };
  if (input.rendererStatus === 'playing' || input.rendererStatus === 'loading') {
    return { kind: 'stop', via: input.playerActive ? 'player' : 'renderer' };
  }
  return { kind: 'play' };
}
