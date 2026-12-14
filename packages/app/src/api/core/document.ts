import type { ApiSection, OpenApiDocument, PathItem, Schema } from '../../contract/index.ts';

/** Version of the API description. Raise it when a route or a field changes. */
export const API_VERSION = '1.1.0';

const DESCRIPTION = `Control LG webOS TVs on the local network and play music from DLNA media servers on them.

**Start here:** the guides at [/llms.txt](/llms.txt) explain the workflows. This document is the exact reference.

- **No authentication.** Anyone who reaches the server can use it. When it is reachable from outside the local network, put an access gateway in front of it.
- **Browsers on other sites are refused.** A request that is not GET and carries \`Sec-Fetch-Site: cross-site\` gets 403. Scripts and agents that call the API directly are not affected.
- **Errors** are JSON \`{"error": "…"}\` with a matching status code, except where a route says otherwise. The messages are in Hebrew; decide by the status code.
- **Features can be turned off** on a server. The routes of a feature that is off are missing from this document and answer 404. \`GET /api/tvs\` says whether music (\`music\`) and remote control (\`remote\`) are on.
- **IDs:** a TV \`id\` comes from \`GET /api/tvs\`, a media server \`id\` from \`GET /api/media\`. Put them in paths URL-encoded.`;

const shared: Record<string, Schema> = {
  Error: {
    type: 'object',
    properties: { error: { type: 'string', description: 'What went wrong, in Hebrew.' } },
    required: ['error']
  },
  Ok: { type: 'object', properties: { ok: { const: true } }, required: ['ok'] }
};

/** Joins the sections of the active features into one OpenAPI document. */
export function buildDocument(sections: ApiSection[]): OpenApiDocument {
  const paths: Record<string, PathItem> = {};
  const schemas: Record<string, Schema> = { ...shared };
  for (const section of sections) {
    for (const [path, item] of Object.entries(section.paths)) {
      if (paths[path]) throw new Error(`Path ${path} is described twice.`);
      paths[path] = item;
    }
    for (const [name, schema] of Object.entries(section.schemas ?? {})) {
      if (schemas[name]) throw new Error(`Schema ${name} is described twice.`);
      schemas[name] = schema;
    }
  }
  return {
    openapi: '3.1.0',
    info: { title: 'LG Remote Control', version: API_VERSION, description: DESCRIPTION },
    tags: sections.map((section) => section.tag),
    paths,
    components: { schemas }
  };
}
