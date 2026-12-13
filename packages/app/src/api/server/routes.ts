import { Hono } from 'hono';
import type { OpenApiDocument } from '../../contract/index.ts';
import { GUIDES } from '../core/guides.generated.ts';
import { llmsTxt } from '../core/reference.ts';

/** The API description and the agent guides. */
export function apiDocs(doc: OpenApiDocument) {
  const index = llmsTxt(GUIDES, doc);
  return new Hono()
    .get('/api/openapi.json', (c) => c.json(doc))
    .get('/llms.txt', (c) => c.text(index))
    .get('/api/docs', (c) => c.json({ guides: GUIDES.map(({ name, title, summary }) => ({ name, title, summary, url: `/api/docs/${name}` })) }))
    .get('/api/docs/:name', (c) => {
      const guide = GUIDES.find((item) => item.name === c.req.param('name'));
      if (!guide) return c.json({ error: 'המדריך לא נמצא.' }, 404);
      return c.body(guide.body, 200, { 'content-type': 'text/markdown; charset=utf-8' });
    });
}
