import type { ApiSection } from '../../contract/index.ts';

export const imagesApi: ApiSection = {
  tag: { name: 'Images', description: 'Pictures from devices on the network: screenshots and album art.' },
  paths: {
    '/proxy': {
      get: {
        operationId: 'proxyImage',
        tags: ['Images'],
        summary: 'Fetch a picture from a known device.',
        description:
          'Fetches an image from a TV or media server that the server knows, and returns it. Use the `url` that the `screenshot` command returns, or `/proxy?url=` followed by an `art` address. Other hosts and non-image answers are refused. Failures are plain text, not JSON.',
        parameters: [
          { name: 'url', in: 'query', required: true, description: 'The picture address on the device, URL-encoded.', schema: { type: 'string' }, example: 'http://192.168.1.41:3000/resources/screenshot.jpg' }
        ],
        responses: {
          200: { description: 'The picture.', content: { 'image/*': { schema: { type: 'string', format: 'binary' } } } },
          400: { description: 'The address is not valid.', content: { 'text/plain': { schema: { type: 'string' } } } },
          403: { description: 'The address is not on a known device.', content: { 'text/plain': { schema: { type: 'string' } } } },
          500: { description: 'The device did not answer, or did not send an image.', content: { 'text/plain': { schema: { type: 'string' } } } }
        }
      }
    }
  }
};
