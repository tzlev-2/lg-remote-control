import { failure, json, type ApiSection } from '../../contract/index.ts';

export const pagesApi: ApiSection = {
  tag: { name: 'Pages', description: 'Saved web pages for the web remote.' },
  paths: {
    '/api/pages': {
      get: {
        operationId: 'listSavedPages',
        tags: ['Pages'],
        summary: 'List the saved pages available in the web remote.',
        description: 'Reads `PAGES_FILE` (default `data/pages.json`). A missing file returns an empty list. Available with the `ui` module.',
        responses: {
          200: {
            description: 'Saved pages.',
            content: json({
              type: 'array',
              items: {
                type: 'object',
                properties: { name: { type: 'string' }, url: { type: 'string', format: 'uri', pattern: '^[Hh][Tt][Tt][Pp][Ss]?://' } },
                required: ['name', 'url']
              }
            }, [{ name: 'Example', url: 'https://example.com' }])
          },
          500: failure('The saved pages file could not be read or contains invalid data.')
        }
      }
    }
  }
};
