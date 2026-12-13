import { failure, json, SCREEN_TEXT_LIMIT, SCREEN_TITLE_LIMIT, type ApiSection } from '../../contract/index.ts';

export const screenApi: ApiSection = {
  tag: { name: 'Screen messages', description: 'Full-screen messages for the TV browser.' },
  paths: {
    '/api/screen': {
      get: {
        operationId: 'getScreenBase',
        tags: ['Screen messages'],
        summary: 'Get the base URL the TV can use to load a message page.',
        description: 'Available with the `ui` module. Uses `SCREEN_BASE_URL` when configured. Otherwise selects an external IPv4 interface of the server on the same subnet as the given TV and uses the configured server port.',
        parameters: [{
          name: 'tv', in: 'query',
          description: 'TV ID from GET /api/tvs. Required for automatic address selection.',
          schema: { type: 'string' },
          example: 'Example TV'
        }],
        responses: {
          200: {
            description: 'Base URL for the TV browser. Append /screen.',
            content: json({
              type: 'object',
              properties: { base: { type: 'string', format: 'uri' } },
              required: ['base']
            }, { base: 'http://192.0.2.10:3006' })
          },
          400: failure('The TV ID is missing and automatic address selection is in use.'),
          404: failure('The specified TV is unknown.'),
          503: failure('The server could not determine a suitable address or SCREEN_BASE_URL is invalid.')
        }
      }
    },
    '/screen': {
      get: {
        operationId: 'renderScreenMessage',
        tags: ['Screen messages'],
        summary: 'Render a standalone HTML message page.',
        description: 'Available with the `ui` module. Text and title are treated as plain text with a limit measured in UTF-16 code units. The server renders the page from the URL on each request.',
        parameters: [
          { name: 'text', in: 'query', required: true, description: 'Non-blank message text.', schema: { type: 'string', minLength: 1, maxLength: SCREEN_TEXT_LIMIT } },
          { name: 'title', in: 'query', description: 'Optional heading and page title.', schema: { type: 'string', maxLength: SCREEN_TITLE_LIMIT } }
        ],
        responses: {
          200: { description: 'Message page.', content: { 'text/html': { schema: { type: 'string' } } } },
          400: failure('The message text is blank or missing, or the text or title exceeds its length limit.')
        }
      }
    }
  }
};
