import { actionBody, failure, json, pathParam, type ActionDoc, type ApiSection, type Schema } from '../../contract/index.ts';
import type { PlayerActionName } from './actions.ts';

const key: Schema = { type: 'number', description: 'The `key` of a queue entry, from `entries` in the player events.' };
const expectedKeys: Schema = { type: 'array', items: { type: 'integer' }, description: 'Optional list of queue entry keys in order at confirmation. A changed queue returns 409.' };
const token: Schema = { type: 'string', description: 'One-time undo token for this queue edit.' };
const items: Schema = { type: 'array', items: { type: 'string' }, description: 'Restrict playback or addition to these item IDs in folder order. Empty, duplicate or missing selections are rejected.' };
const load: Record<string, Schema> = {
  server: { type: 'string', description: 'Media server id from `GET /api/media`.' },
  folder: { type: 'string', description: 'Folder id from `GET /api/media/{id}/items`; `0` is the root.' },
  item: { type: 'string', description: 'Id of one item in the folder.' }
};

/** Every action that `parseAction` accepts must be described here. */
export const PLAYER_ACTIONS: Record<PlayerActionName, ActionDoc> = {
  play: {
    summary: 'Play a folder on the TV, replacing the queue.',
    fields: { ...load, items, expectedKeys },
    required: ['server', 'folder'],
    notes:
      'With `item`, playback starts from that item and the rest of the folder follows. Answers at once; turning the TV on and starting can take a minute, so follow the progress in the player events. The server turns the TV on by itself when it can.',
    example: { action: 'play', server: 'uuid:4d696e69-444c-164e-9d41-001132e7a1f2', folder: '64$1' }
  },
  add: {
    summary: 'Add a folder, or one item, to the queue.',
    fields: { ...load, next: { type: 'boolean', description: '`true` puts it right after the current entry instead of at the end.' } },
    required: ['server', 'folder'],
    notes: 'With `item`, only that item is added. When nothing is playing, this starts playback like `play`.',
    example: { action: 'add', server: 'uuid:4d696e69-444c-164e-9d41-001132e7a1f2', folder: '64$1', item: '64$1$3', next: true }
  },
  enqueue: {
    summary: 'Append without waking the TV or starting playback, even with no renderer connected.',
    fields: { ...load, items },
    required: ['server', 'folder'],
    notes: 'Use item for a single entry or items for a filtered selection. The position is one-based. The queue lives in the server session.',
    result: { token, position: { type: 'integer' } },
    example: { action: 'enqueue', server: 'uuid:nas', folder: '0', item: 'i1' }
  },
  undo: {
    summary: 'Undo the latest enqueue or remove on this TV within 30 seconds. Restores queue order, without restarting playback.',
    fields: { token },
    required: ['token'],
    example: { action: 'undo', token: 'edit-id' }
  },
  cancel: {
    summary: 'Stop a start that is still in progress (turning on, finding the player).',
    example: { action: 'cancel' }
  },
  pause: { summary: 'Pause.', example: { action: 'pause' } },
  resume: { summary: 'Resume after pause.', example: { action: 'resume' } },
  stop: { summary: 'Stop playback. The queue stays.', example: { action: 'stop' } },
  next: { summary: 'Skip to the next entry.', example: { action: 'next' } },
  previous: { summary: 'Go back to the previous entry.', example: { action: 'previous' } },
  clear: { summary: 'Stop playback and empty the queue.', fields: { expectedKeys }, example: { action: 'clear' } },
  seek: {
    summary: 'Jump to a time in the current entry.',
    fields: { seconds: { type: 'number', minimum: 0, description: 'Position in seconds from the start.' } },
    required: ['seconds'],
    example: { action: 'seek', seconds: 90 }
  },
  jump: { summary: 'Play a queue entry now.', fields: { key }, required: ['key'], example: { action: 'jump', key: 3 } },
  remove: { summary: 'Remove an entry from the queue.', result: { token }, fields: { key }, required: ['key'], example: { action: 'remove', key: 3 } },
  move: {
    summary: 'Move a queue entry to another position.',
    fields: { key, to: { type: 'number', description: 'New position in the queue, counted from 0.' } },
    required: ['key', 'to'],
    example: { action: 'move', key: 3, to: 0 }
  }
};

const body = actionBody(PLAYER_ACTIONS, 'PlayerAction');
const id = pathParam('id', 'TV id from `GET /api/tvs`. DLNA players that are not saved work too.', 'Basement');

export const playbackApi: ApiSection = {
  tag: {
    name: 'Playback',
    description: 'Music from the media servers on a TV, with a queue. Every action answers at once; the state comes from the event stream.'
  },
  paths: {
    '/api/players/{id}': {
      post: {
        operationId: 'playerAction',
        tags: ['Playback'],
        summary: 'Play, queue or control music on a TV.',
        description: 'The body chooses the action with `action`. Use `enqueue` for queue-only changes. Use `jump` to start a saved queue.',
        parameters: [id],
        requestBody: { required: true, content: body.content },
        responses: {
          200: {
            description: 'Accepted. Follow the events for playback progress.',
            content: json({ type: 'object', properties: { ok: { const: true }, ...body.results }, required: ['ok'] })
          },
          400: failure('Unknown action or a missing field.'),
          404: failure('No TV with this id, or nothing playable in the folder or item.'),
          409: failure('No applicable player, playback is starting, or the queue or undo token is stale.'),
          500: failure('The media server or the player on the TV failed.')
        }
      }
    },
    '/api/players/{id}/events': {
      get: {
        operationId: 'playerEvents',
        tags: ['Playback'],
        summary: 'Follow the player state as Server-Sent Events.',
        description:
          'Each event is a `data:` line with the whole `PlayerView` as JSON: once on connecting, then on every change. When nothing changes, a comment line (`:`) is sent every 20 seconds to keep the connection open. Read the first event to get the current state, and close the stream when done.',
        parameters: [id],
        responses: {
          200: {
            description: 'An endless stream of events.',
            content: {
              'text/event-stream': {
                schema: { type: 'string' },
                example: 'data: {"stage":"done","phase":"playing","current":0,"position":12,"duration":215,"entries":[{"key":0,"title":"Song","duration":215}]}\n\n'
              }
            }
          },
          404: failure('No TV with this id.')
        }
      }
    }
  },
  schemas: {
    ...body.schemas,
    PlayerView: {
      type: 'object',
      description: 'The state of playing on one TV: how the start went (`stage`), and what the player is doing (`phase`, `entries`).',
      properties: {
        stage: {
          type: 'string',
          enum: ['idle', 'checking', 'waking', 'finding', 'starting', 'done', 'failed', 'cancelled'],
          description: 'Progress of the last `play` or `add` that started playback. `checking`, `waking`, `finding` and `starting` mean it is still going.'
        },
        failure: {
          type: 'string',
          enum: ['cannotWake', 'noWake', 'noPlayer', 'refused'],
          description:
            'Why the start failed: `cannotWake` the TV is off and the server cannot turn it on (no MAC address saved, or Wake-on-LAN is off); `noWake` it did not come on; `noPlayer` the DLNA player was not found; `refused` the player refused to play.'
        },
        error: { type: 'string', description: 'Message of the last player error.' },
        phase: { type: 'string', enum: ['idle', 'starting', 'playing', 'paused'] },
        current: { type: ['number', 'null'], description: 'The `key` of the entry that is playing.' },
        position: { type: 'number', description: 'Seconds into the current entry.' },
        duration: { type: 'number', description: 'Length of the current entry in seconds.' },
        entries: {
          type: 'array',
          description: 'The queue, in order.',
          items: {
            type: 'object',
            properties: {
              key: { type: 'number', description: 'Stable id of the entry in this queue.' },
              server: { type: 'string', description: 'Media server id.' },
              item: { type: 'string', description: 'Object id on that media server.' },
              title: { type: 'string' },
              artist: { type: 'string' },
              art: { type: 'string', description: 'Picture address. Fetch it through `/proxy?url=…`.' },
              duration: { type: 'number' }
            },
            required: ['key']
          }
        }
      },
      required: ['stage', 'phase', 'current', 'position', 'entries']
    }
  }
};
