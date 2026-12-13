import { failure, json, pathParam, ref, type ApiSection } from '../../contract/index.ts';

export const mediaApi: ApiSection = {
  tag: {
    name: 'Media',
    description: 'Browsing the DLNA media servers on the network, to choose what `POST /api/players/{id}` plays.'
  },
  paths: {
    '/api/media': {
      get: {
        operationId: 'listMediaServers',
        tags: ['Media'],
        summary: 'List the media servers.',
        description: 'Servers found on the network so far, sorted by name. A server that just came on may take a minute to appear.',
        responses: {
          200: {
            description: 'Media servers.',
            content: json(
              { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' } }, required: ['id', 'name'] } },
              [{ id: 'uuid:4d696e69-444c-164e-9d41-001132e7a1f2', name: 'NAS' }]
            )
          }
        }
      }
    },
    '/api/media/{id}/items': {
      get: {
        operationId: 'listMediaItems',
        tags: ['Media'],
        summary: 'List what is inside a folder.',
        description: 'Folders and items, in the order the server gives. Open a folder by passing its `id` as `folder`.',
        parameters: [
          pathParam('id', 'Media server id from `GET /api/media`.', 'uuid:4d696e69-444c-164e-9d41-001132e7a1f2'),
          { name: 'folder', in: 'query', description: 'Folder id. Without it, the root folder (`0`).', schema: { type: 'string', default: '0' }, example: '64$1' }
        ],
        responses: {
          200: {
            description: 'The folder contents.',
            content: json({ type: 'array', items: ref('MediaItem') }, [
              { id: '64$1$3', title: 'Album', kind: 'folder', count: 12, playable: false },
              { id: '64$1$3$0', title: 'Song', kind: 'audio', artist: 'Singer', duration: 215, playable: true }
            ])
          },
          404: failure('No media server with this id right now.'),
          500: failure('The media server did not answer.')
        }
      }
    }
  },
  schemas: {
    MediaItem: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Use as `folder` for a folder, or as `item` in `POST /api/players/{id}`.' },
        title: { type: 'string' },
        kind: { type: 'string', enum: ['folder', 'audio', 'video', 'image', 'other'] },
        artist: { type: 'string' },
        album: { type: 'string' },
        art: { type: 'string', description: 'Picture address. Fetch it through `/proxy?url=…`.' },
        duration: { type: 'number', description: 'Seconds.' },
        count: { type: 'number', description: 'Number of things in a folder, when the server says.' },
        subtitles: { type: 'string', description: 'Subtitles address.' },
        playable: { type: 'boolean', description: 'The item can be sent to a TV.' }
      },
      required: ['id', 'title', 'kind', 'playable']
    }
  }
};
