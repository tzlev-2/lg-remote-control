import { failure, json, ok, pathParam, ref, type ApiSection } from '../../contract/index.ts';

const id = pathParam('id', 'TV id from `GET /api/tvs`.', 'Basement');
const name = { type: 'string', minLength: 1, maxLength: 40 } as const;

export const tvsApi: ApiSection = {
  tag: {
    name: 'TVs',
    description: 'The list of TVs. Every other route takes a TV `id` from here.'
  },
  paths: {
    '/api/tvs': {
      get: {
        operationId: 'listTvs',
        tags: ['TVs'],
        summary: 'List the TVs.',
        description:
          'Saved TVs first, then other DLNA players found on the network (`dlnaOnly: true`), which can play music but have no remote control. LG TVs that were found but not saved are in `found`; they need pairing from the web remote before they appear in `tvs`. Pairing keys are never returned.',
        responses: {
          200: {
            description: 'The TVs, and which features the server has.',
            content: json(ref('TvList'), {
              tvs: [{ id: 'Basement', name: 'Basement', label: 'Basement TV', ip: '192.168.1.41', 'mac-address': 'AA:BB:CC:DD:EE:FF', wol_broadcast: '192.168.1.255' }],
              found: [],
              music: true,
              remote: true
            })
          }
        }
      },
      post: {
        operationId: 'addTv',
        tags: ['TVs'],
        summary: 'Add a TV by its IP address.',
        description:
          'Saves a TV. When `mac` is missing, the server looks the TV up on the local network to fill in the MAC address and the broadcast address for turning it on. Remote control still needs pairing from the web remote.',
        requestBody: {
          required: true,
          content: json(
            {
              type: 'object',
              properties: {
                ip: { type: 'string', description: 'Private IPv4 address (10.x, 172.16–31.x or 192.168.x).' },
                mac: { type: 'string', pattern: '^([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}$', description: 'MAC address, for turning the TV on.' },
                name: { ...name, description: 'Fixed id of the TV. Defaults to the IP address.' }
              },
              required: ['ip']
            },
            { ip: '192.168.1.41', name: 'Basement' }
          )
        },
        responses: {
          200: { description: 'Added.', content: json({ type: 'object', properties: { id: { type: 'string' } }, required: ['id'] }, { id: 'Basement' }) },
          400: failure('Invalid IP address, MAC address or name.'),
          409: failure('A TV with this IP address is already in the list.')
        }
      }
    },
    '/api/tvs/events': {
      get: {
        operationId: 'tvPowerEvents', tags: ['TVs'], summary: 'Follow TV power as Server-Sent Events.',
        description: 'Sends a power event for each saved TV initially and on change. Each event contains id, state, since and paired.',
        responses: { 200: { description: 'Power events.', content: { 'text/event-stream': { schema: { type: 'string' } } } } }
      }
    },
    '/api/tvs/{id}': {
      patch: {
        operationId: 'updateTv',
        tags: ['TVs'],
        summary: 'Rename a TV or move it in the list.',
        description: '`name` changes the displayed `label`; the `id` stays the same. `to` is the new position, counted from 0.',
        parameters: [id],
        requestBody: {
          required: true,
          content: json(
            {
              type: 'object',
              properties: { name: { ...name, description: 'New displayed name.' }, to: { type: 'integer', minimum: 0, description: 'New position in the list.' } }
            },
            { name: 'Living room' }
          )
        },
        responses: { 200: ok('Updated.'), 400: failure('Invalid name or position.'), 404: failure('No TV with this id.') }
      },
      delete: {
        operationId: 'removeTv',
        tags: ['TVs'],
        summary: 'Remove a TV from the list.',
        description: 'Also forgets its pairing key.',
        parameters: [id],
        responses: { 200: ok('Removed.'), 404: failure('No TV with this id.') }
      }
    }
  },
  schemas: {
    Tv: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Use this in the other routes. For a saved TV it is `name`; for another DLNA player it is its UDN.' },
        name: { type: 'string', description: 'Fixed name of a saved TV, or the name the player announces.' },
        label: { type: 'string', description: 'Displayed name, when it was changed.' },
        ip: { type: 'string' },
        'mac-address': { type: 'string', description: 'For `POST /api/wake` (`macAddress`).' },
        wol_broadcast: { type: 'string', description: 'For `POST /api/wake` (`broadcast`).' },
        power: ref('TvPower'),
        dlnaOnly: { type: 'boolean', description: '`true` for a DLNA player that is not saved: music only, no remote control.' }
      },
      required: ['id', 'name', 'ip']
    },
    TvPower: {
      type: 'object', properties: {
        state: { type: 'string', enum: ['unknown', 'on', 'standby', 'screenOff', 'off'] },
        since: { type: 'string', format: 'date-time' }, paired: { type: 'boolean' }
      }, required: ['state', 'since', 'paired']
    },
    TvList: {
      type: 'object',
      properties: {
        tvs: { type: 'array', items: ref('Tv') },
        found: { type: 'array', items: ref('Tv'), description: 'LG TVs found on the network that need pairing from the web remote.' },
        music: { type: 'boolean', description: 'The server can play music (DLNA is on).' },
        remote: { type: 'boolean', description: 'The server has remote control (webOS is on).' }
      },
      required: ['tvs', 'found', 'music', 'remote']
    }
  }
};
