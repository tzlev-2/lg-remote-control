import { failure, json, pathParam, type ApiSection } from '../../contract/index.ts';

const markdown = { 'text/markdown': { schema: { type: 'string' } } } as const;

export const docsApi: ApiSection = {
  tag: { name: 'Docs', description: 'This API description and the guides for agents.' },
  paths: {
    '/api/openapi.json': {
      get: {
        operationId: 'openApi',
        tags: ['Docs'],
        summary: 'The OpenAPI description of this API.',
        description: 'The OpenAPI 3.1 description of the routes that are on in this server.',
        responses: { 200: { description: 'The OpenAPI document.', content: json({ type: 'object' }) } }
      }
    },
    '/llms.txt': {
      get: {
        operationId: 'llmsTxt',
        tags: ['Docs'],
        summary: 'Index of the guides, for agents.',
        description: 'A short Markdown page that links the guides and this document. Read it first.',
        responses: { 200: { description: 'The index.', content: { 'text/plain': { schema: { type: 'string' } } } } }
      }
    },
    '/api/docs': {
      get: {
        operationId: 'listGuides',
        tags: ['Docs'],
        summary: 'List the guides.',
        description: 'Each guide explains one workflow, with examples.',
        responses: {
          200: {
            description: 'The guides.',
            content: json(
              {
                type: 'object',
                properties: {
                  guides: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: { name: { type: 'string' }, title: { type: 'string' }, summary: { type: 'string' }, url: { type: 'string' } },
                      required: ['name', 'title', 'summary', 'url']
                    }
                  }
                },
                required: ['guides']
              },
              { guides: [{ name: 'remote-sessions', title: 'Remote-control sessions', summary: 'Open a session to a TV, send commands, close it.', url: '/api/docs/remote-sessions' }] }
            )
          }
        }
      }
    },
    '/api/docs/{name}': {
      get: {
        operationId: 'readGuide',
        tags: ['Docs'],
        summary: 'Read one guide.',
        description: 'The guide as Markdown.',
        parameters: [pathParam('name', 'Guide name from `GET /api/docs`.', 'remote-sessions')],
        responses: { 200: { description: 'The guide.', content: markdown }, 404: failure('No such guide.') }
      }
    }
  }
};
