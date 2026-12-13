import { actionBody, failure, json, ok, pathParam, ref, type ActionDoc, type ApiSection, type Schema } from '../../contract/index.ts';
import { MAX_STEP, MEDIA_ACTIONS, type Command } from './command.ts';

const step = (axis: string): Schema => ({
  type: 'number',
  minimum: -MAX_STEP,
  maximum: MAX_STEP,
  description: `Relative step on the ${axis} axis, rounded to a whole number. ${axis === 'x' ? 'Positive is right' : 'Positive is down'}.`
});

const appId: Schema = { type: 'string', minLength: 1, maxLength: 200, description: 'The webOS app id, as returned by `listApps`.' };

/** Every command kind must be described here; a new kind without a description does not compile. */
export const SESSION_ACTIONS: Record<Command['kind'], ActionDoc> = {
  press: {
    summary: 'Press one remote-control button.',
    fields: { name: { type: 'string', minLength: 1, maxLength: 40, description: 'Button name, in capitals.' } },
    required: ['name'],
    notes:
      'The web remote uses `HOME`, `BACK`, `ENTER`, `UP`, `DOWN`, `LEFT` and `RIGHT`. Other webOS button names, such as `EXIT`, `MENU`, `INFO`, `RED`, `GREEN`, `YELLOW`, `BLUE` or the digits `0`–`9`, are sent the same way. The server does not check the name. According to LG, an arrow key switches the TV from pointer mode to focus navigation, which hides the pointer.',
    example: { action: 'press', name: 'HOME' }
  },
  move: {
    summary: 'Move the pointer by one relative step.',
    fields: { dx: step('x'), dy: step('y') },
    required: ['dx', 'dy'],
    notes: `The TV silently ignores a step larger than ${MAX_STEP} on either axis, so the server rejects it with 400. Split a long move into several requests. One unit is roughly one screen pixel on a 1920-wide screen (measured once). After a few seconds without movement the TV hides the pointer, and the next move seems to start again from the centre of the screen. A move also turns the picture back on when the TV screen is off. The pointer shows on the TV but never in screenshots.`,
    example: { action: 'move', dx: 40, dy: -12 }
  },
  scroll: {
    summary: 'Scroll under the pointer, like a mouse wheel.',
    fields: { dx: step('x'), dy: step('y') },
    required: ['dx', 'dy'],
    notes: `Same limit as \`move\`: at most ${MAX_STEP} on each axis per request.`,
    example: { action: 'scroll', dx: 0, dy: 20 }
  },
  click: {
    summary: 'Click where the pointer is.',
    notes: 'Send the `move` steps first, and wait for each answer before sending `click`.',
    example: { action: 'click' }
  },
  volume: {
    summary: 'Read the volume.',
    result: {
      volume: { type: ['number', 'null'], description: 'Volume 0–100, or `null` when the TV does not say (for example, on external speakers).' },
      muted: { type: 'boolean' }
    },
    example: { action: 'volume' }
  },
  setVolume: {
    summary: 'Set the volume.',
    fields: { volume: { type: 'number', minimum: 0, maximum: 100 } },
    required: ['volume'],
    example: { action: 'setVolume', volume: 15 }
  },
  volumeUp: { summary: 'Raise the volume by one step.', example: { action: 'volumeUp' } },
  volumeDown: { summary: 'Lower the volume by one step.', example: { action: 'volumeDown' } },
  mute: {
    summary: 'Mute or unmute.',
    fields: { mute: { type: 'boolean', description: '`true` mutes, `false` unmutes.' } },
    required: ['mute'],
    example: { action: 'mute', mute: true }
  },
  media: {
    summary: 'Control the media playing on the TV.',
    fields: { media: { type: 'string', enum: [...MEDIA_ACTIONS] } },
    required: ['media'],
    notes: 'This controls the app on the TV. For music sent by this server, use `POST /api/players/{id}`.',
    example: { action: 'media', media: 'pause' }
  },
  launch: {
    summary: 'Open an app.',
    fields: {
      id: appId,
      contentId: { type: 'string', description: 'Content to open inside the app, when the app supports it.' },
      params: { type: 'object', additionalProperties: true, description: 'Launch parameters, passed to the app as they are.' }
    },
    required: ['id'],
    example: { action: 'launch', id: 'youtube.leanback.v4' }
  },
  closeApp: {
    summary: 'Close an app.',
    fields: { id: appId },
    required: ['id'],
    example: { action: 'closeApp', id: 'youtube.leanback.v4' }
  },
  foregroundApp: {
    summary: 'Find out which app is open.',
    result: { payload: { type: 'object', additionalProperties: true, description: "The TV's answer as it is. `payload.appId` is the open app." } },
    example: { action: 'foregroundApp' }
  },
  listApps: {
    summary: 'List the installed apps.',
    result: {
      apps: {
        type: 'array',
        items: { type: 'object', properties: { id: { type: 'string' }, title: { type: 'string' } }, required: ['id', 'title'] }
      }
    },
    example: { action: 'listApps' }
  },
  text: {
    summary: 'Type text into the text field that is open on the TV.',
    fields: { text: { type: 'string', minLength: 1, maxLength: 1000 } },
    required: ['text'],
    example: { action: 'text', text: 'news' }
  },
  enter: { summary: 'Press Enter in the open text field.', example: { action: 'enter' } },
  delete: { summary: 'Delete one character in the open text field.', example: { action: 'delete' } },
  toast: {
    summary: 'Show a short message on the screen.',
    fields: { message: { type: 'string', minLength: 1, maxLength: 500 } },
    required: ['message'],
    example: { action: 'toast', message: 'Dinner is ready' }
  },
  screenshot: {
    summary: 'Capture the screen.',
    result: {
      imageUri: { type: 'string', description: 'Address of the image on the TV.' },
      url: { type: 'string', description: 'Server path that fetches the image: `/proxy?url=…`.' }
    },
    notes: 'The image does not show the pointer that `move` controls, even while the pointer is on the screen. On webOS 7 a camera pointed at the TV saw the pointer move, while screenshots taken at the same moments did not show it. Research on other LG models found that the pointer is drawn on a layer that screen capture leaves out.',
    example: { action: 'screenshot' }
  },
  turnOff: {
    summary: 'Turn the TV off. The session closes.',
    notes: 'To turn the TV on again, use `POST /api/wake`, then open a new session.',
    example: { action: 'turnOff' }
  },
  call: {
    summary: 'Send any SSAP request to the TV.',
    fields: {
      uri: { type: 'string', pattern: '^ssap://', maxLength: 300, description: 'The SSAP address, starting with `ssap://`.' },
      payload: { type: 'object', additionalProperties: true, description: 'Request payload.' }
    },
    required: ['uri'],
    result: { payload: { type: 'object', additionalProperties: true, description: "The TV's answer as it is." } },
    notes: 'A low-level escape hatch for requests that have no action of their own. The TV may refuse (502).',
    example: { action: 'call', uri: 'ssap://system/getSystemInfo' }
  }
};

const body = actionBody(SESSION_ACTIONS, 'Command');
const sid = pathParam('sid', 'Session id from `POST /api/tvs/{id}/sessions`.', '5f0c2e1a-7d4b-4a52-9a3e-0c6f1b2d3e4f');

const sessionError = {
  400: failure('The body is not a valid command. `error` says what is wrong.'),
  404: failure('No such session.'),
  410: failure('The session is closed: it was idle for 5 minutes, the TV closed the connection, or `turnOff` was sent. Open a new one.'),
  502: failure('The TV refused the command.'),
  504: failure('The TV did not answer.')
};

export const remoteApi: ApiSection = {
  tag: {
    name: 'Remote',
    description: `Remote-control sessions: one connection to one TV per session. Open a session, send commands with its id, and close it. A session that is not used for 5 minutes closes by itself. Up to 4 sessions per TV. The TV must have been paired once from the web remote, next to the TV; an agent cannot approve the pairing prompt.`
  },
  paths: {
    '/api/sessions': {
      get: {
        operationId: 'listSessions',
        tags: ['Remote'],
        summary: 'List open sessions.',
        description: 'Sessions opened through this API that are still open, with how long each has been idle.',
        responses: {
          200: {
            description: 'Open sessions.',
            content: json(
              { type: 'object', properties: { sessions: { type: 'array', items: ref('SessionInfo') } }, required: ['sessions'] },
              { sessions: [{ session: '5f0c2e1a-7d4b-4a52-9a3e-0c6f1b2d3e4f', tv: 'Basement', openedAt: '2026-12-13T09:30:00.000Z', idleSeconds: 12 }] }
            )
          }
        }
      }
    },
    '/api/tvs/{id}/sessions': {
      post: {
        operationId: 'openSession',
        tags: ['Remote'],
        summary: 'Open a remote-control session to a TV.',
        description: 'Connects to the TV with the key saved at pairing. Takes a few seconds. No body.',
        parameters: [pathParam('id', 'TV id from `GET /api/tvs`.', 'Basement')],
        responses: {
          201: {
            description: 'Session opened.',
            content: json(ref('Session'), { session: '5f0c2e1a-7d4b-4a52-9a3e-0c6f1b2d3e4f', tv: 'Basement', expiresIn: 300 })
          },
          404: failure('No TV with this id.'),
          409: failure('The TV is not paired, or it did not accept the saved key and asked for approval on screen. Pair it once from the web remote, next to the TV.'),
          429: failure('4 sessions are already open for this TV. Close one.'),
          502: failure('The TV refused the connection.'),
          504: failure('The TV did not answer. It is usually off: turn it on with `POST /api/wake` and try again.')
        }
      }
    },
    '/api/sessions/{sid}': {
      post: {
        operationId: 'runCommand',
        tags: ['Remote'],
        summary: 'Send one command to the TV.',
        description:
          'The body chooses the command with `action`. Each command resets the 5-minute idle timer. Send commands one at a time and wait for each answer: the order of the requests is the order on the TV.',
        parameters: [sid],
        requestBody: { required: true, content: body.content },
        responses: {
          200: {
            description: 'The command was carried out. Some commands add fields; see `CommandResult`.',
            content: json(ref('CommandResult'), { ok: true })
          },
          ...sessionError
        }
      },
      delete: {
        operationId: 'closeSession',
        tags: ['Remote'],
        summary: 'Close a session.',
        description: 'Closes the connection to the TV. The TV itself stays as it is.',
        parameters: [sid],
        responses: { 200: ok('Closed.'), 404: failure('No open session with this id.') }
      }
    }
  },
  schemas: {
    Session: {
      type: 'object',
      properties: {
        session: { type: 'string', description: 'Session id, used in `/api/sessions/{sid}`.' },
        tv: { type: 'string', description: 'The TV id.' },
        expiresIn: { type: 'integer', description: 'Seconds without commands before the session closes.' }
      },
      required: ['session', 'tv', 'expiresIn']
    },
    SessionInfo: {
      type: 'object',
      properties: {
        session: { type: 'string' },
        tv: { type: 'string' },
        openedAt: { type: 'string', format: 'date-time' },
        idleSeconds: { type: 'integer', description: 'Seconds since the last command.' }
      },
      required: ['session', 'tv', 'openedAt', 'idleSeconds']
    },
    CommandResult: {
      type: 'object',
      description: 'Always has `ok: true`. Commands that read something add their fields.',
      properties: {
        ok: { const: true },
        ...body.results
      },
      required: ['ok']
    },
    ...body.schemas
  }
};
