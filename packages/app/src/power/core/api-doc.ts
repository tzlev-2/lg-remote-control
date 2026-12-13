import { json, type ApiSection, type Schema } from '../../contract/index.ts';

const wakeFailure: Schema = {
  type: 'object',
  properties: { status: { const: 'error' }, message: { type: 'string' } },
  required: ['status', 'message']
};

export const powerApi: ApiSection = {
  tag: { name: 'Power', description: 'Turning TVs on with Wake-on-LAN.' },
  paths: {
    '/api/wake': {
      post: {
        operationId: 'wake',
        tags: ['Power'],
        summary: 'Turn a TV on and wait until it answers.',
        description:
          'Sends a Wake-on-LAN packet, waits `waitBeforePingSeconds`, then checks the TV until it answers or `pingTotalTimeoutSeconds` pass. The values come from `GET /api/tvs` (`mac-address`, `wol_broadcast`, `ip`). With `dryRun: true` it only checks whether the TV answers. Failures here carry `{"status": "error", "message": "…"}` instead of `{"error": "…"}`.',
        requestBody: {
          required: true,
          content: json(
            {
              type: 'object',
              properties: {
                ipAddress: { type: 'string', description: 'Private IPv4 address of the TV.' },
                macAddress: { type: 'string', pattern: '^([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}$', description: 'Required unless `dryRun`.' },
                broadcast: { type: 'string', description: 'Broadcast address for the packet: a private IPv4 address or `255.255.255.255`.' },
                waitBeforePingSeconds: { type: 'number', minimum: 0, maximum: 90, default: 5 },
                pingTotalTimeoutSeconds: { type: 'number', minimum: 0, maximum: 90, default: 45 },
                dryRun: { type: 'boolean', description: 'Only check whether the TV answers.' }
              },
              required: ['ipAddress']
            },
            { ipAddress: '192.168.1.41', macAddress: 'AA:BB:CC:DD:EE:FF', broadcast: '192.168.1.255' }
          )
        },
        responses: {
          200: {
            description: '`awake` when the TV answered in time, otherwise `offline`.',
            content: json({ type: 'object', properties: { status: { type: 'string', enum: ['awake', 'offline'] } }, required: ['status'] }, { status: 'awake' })
          },
          400: { description: 'Invalid IP, MAC or broadcast address.', content: json(wakeFailure) },
          500: { description: 'The packet could not be sent.', content: json(wakeFailure) }
        }
      }
    }
  }
};
