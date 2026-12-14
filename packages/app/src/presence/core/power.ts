import type { PowerState } from '../../contract/index.ts';

export function powerState(payload: { state?: unknown; processing?: unknown }): PowerState {
  const processing = typeof payload.processing === 'string' ? payload.processing : '';
  if (/^(Request Power Off|Request Active Standby|Request Suspend|Prepare)/.test(processing)) return 'standby';
  switch (payload.state) {
    case 'Active': return processing ? 'unknown' : 'on';
    case 'Active Standby':
    case 'Power Off':
    case 'Suspend': return 'standby';
    case 'Screen Off': return 'screenOff';
    default: return 'unknown';
  }
}
