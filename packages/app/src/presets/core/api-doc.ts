import { failure, json, pathParam, type ApiSection } from '../../contract/index.ts';

export const presetsApi: ApiSection = {
  tag: {
    name: 'Presets',
    description: 'Saved shortcuts: each one plays a fixed folder on a fixed TV. They are defined in the server file `presets.json`.'
  },
  paths: {
    '/api/presets': {
      get: {
        operationId: 'listPresets',
        tags: ['Presets'],
        summary: 'List the preset names.',
        description: 'Names to use in `GET /api/play-preset/{name}`.',
        responses: { 200: { description: 'Preset names.', content: json({ type: 'array', items: { type: 'string' } }, ['morning']) } }
      }
    },
    '/api/play-preset/{name}': {
      get: {
        operationId: 'playPreset',
        tags: ['Presets'],
        summary: 'Toggle a preset: play it, or stop what is playing on its TV.',
        description:
          'If the TV of the preset is playing or starting, this stops it and answers 409. Otherwise it plays the folder, turning the TV on when needed, and answers when playback started (up to about a minute). It is a GET so it can be a plain link or a button URL.',
        parameters: [pathParam('name', 'Preset name from `GET /api/presets`.', 'morning')],
        responses: {
          200: { description: 'Playback started.', content: json({ type: 'object', properties: { success: { const: true } }, required: ['success'] }, { success: true }) },
          404: failure('No such preset, the preset is incomplete, or its TV is not in the list.'),
          409: {
            description: 'Something was playing or starting, and it was stopped.',
            content: json(
              { type: 'object', properties: { stopped: { const: true }, message: { type: 'string' } }, required: ['stopped', 'message'] },
              { stopped: true, message: 'הניגון נעצר.' }
            )
          },
          500: failure('The media server is not available, the folder is empty, or the start failed (`error` names the failure).')
        }
      }
    }
  }
};
