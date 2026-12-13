import type { Method, OpenApiDocument, Operation, Schema } from '../../contract/index.ts';

/** One agent guide, as the server serves it. */
export interface Guide {
  name: string;
  title: string;
  summary: string;
  body: string;
}

const METHODS: Method[] = ['get', 'post', 'patch', 'delete'];

export function operations(doc: OpenApiDocument): { method: Method; path: string; operation: Operation }[] {
  return Object.entries(doc.paths).flatMap(([path, item]) =>
    METHODS.flatMap((method) => (item[method] ? [{ method, path, operation: item[method]! }] : []))
  );
}

function resolve(doc: OpenApiDocument, schema: Schema): Schema {
  const name = schema.$ref?.replace('#/components/schemas/', '');
  if (!name) return schema;
  const target = doc.components.schemas[name];
  if (!target) throw new Error(`Unknown schema ${schema.$ref}`);
  return resolve(doc, target);
}

const code = (value: unknown) => `\`${typeof value === 'string' ? value : JSON.stringify(value)}\``;
const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');

/** A short type, such as `number, -64 to 64` or `one of \`play\`, \`pause\``. */
export function describeType(doc: OpenApiDocument, input: Schema): string {
  const schema = resolve(doc, input);
  if (schema.const !== undefined) return code(schema.const);
  if (schema.enum) return `one of ${schema.enum.map(code).join(', ')}`;
  const type = Array.isArray(schema.type) ? schema.type.join(' or ') : schema.type ?? 'any';
  const notes: string[] = [];
  if (schema.minimum !== undefined && schema.maximum !== undefined) notes.push(`${schema.minimum} to ${schema.maximum}`);
  else if (schema.minimum !== undefined) notes.push(`at least ${schema.minimum}`);
  if (schema.maxLength !== undefined) notes.push(`up to ${schema.maxLength} characters`);
  if (schema.pattern) notes.push(`matches ${code(schema.pattern)}`);
  if (schema.default !== undefined) notes.push(`default ${code(schema.default)}`);
  if (type === 'array' && schema.items) return `array of ${describeType(doc, schema.items)}`;
  return [type, ...notes].join(', ');
}

function fieldList(doc: OpenApiDocument, properties: Record<string, Schema>, required: string[] = []): string {
  const fields = Object.entries(properties).filter(([name]) => name !== 'action');
  if (!fields.length) return '';
  return fields
    .map(([name, schema]) => `${code(name)} (${describeType(doc, schema)}${required.includes(name) ? '' : ', optional'})`)
    .join('<br>');
}

function table(head: string[], rows: string[][]): string {
  return [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((row) => `| ${row.map(cell).join(' | ')} |`)].join('\n');
}

function find(doc: OpenApiDocument, operationId: string) {
  const found = operations(doc).find((item) => item.operation.operationId === operationId);
  if (!found) throw new Error(`Unknown operation ${operationId}`);
  return found;
}

function endpoints(doc: OpenApiDocument): string {
  return table(['Request', 'What it does'], operations(doc).map(({ method, path, operation }) => [`\`${method.toUpperCase()} ${path}\``, operation.summary]));
}

function actions(doc: OpenApiDocument, operationId: string): string {
  const body = find(doc, operationId).operation.requestBody?.content['application/json']?.schema;
  if (!body?.oneOf) throw new Error(`${operationId} has no action body`);
  return table(
    ['`action`', 'Fields', 'Answer adds', 'What it does'],
    body.oneOf.map((option) => {
      const schema = resolve(doc, option);
      return [
        code(schema.title),
        fieldList(doc, schema.properties ?? {}, schema.required),
        Object.keys(schema['x-answer'] ?? {}).map(code).join(', '),
        schema.description ?? ''
      ];
    })
  );
}

function errors(doc: OpenApiDocument, operationId: string): string {
  const { responses } = find(doc, operationId).operation;
  return table(['Status', 'When'], Object.entries(responses).map(([status, response]) => [status, response.description]));
}

function fields(doc: OpenApiDocument, name: string): string {
  const schema = doc.components.schemas[name];
  if (!schema?.properties) throw new Error(`Unknown object schema ${name}`);
  const required = schema.required ?? [];
  return table(
    ['Field', 'Type', 'Description'],
    Object.entries(schema.properties).map(([field, value]) => [
      code(field),
      describeType(doc, value) + (required.includes(field) ? '' : ', optional'),
      resolve(doc, value).description ?? ''
    ])
  );
}

/** Renders one generated block: `endpoints`, `actions:<operationId>`, `errors:<operationId>` or `fields:<Schema>`. */
export function renderBlock(doc: OpenApiDocument, spec: string): string {
  const [kind, name = ''] = spec.split(':');
  switch (kind) {
    case 'endpoints': return endpoints(doc);
    case 'actions': return actions(doc, name);
    case 'errors': return errors(doc, name);
    case 'fields': return fields(doc, name);
    default: throw new Error(`Unknown generated block ${spec}`);
  }
}

const BLOCK = /<!-- generated:([\w:.-]+) -->\n[\s\S]*?<!-- \/generated -->/g;

/** Fills every generated block of a Markdown file from the API document. */
export function fillBlocks(markdown: string, doc: OpenApiDocument): string {
  return markdown.replace(BLOCK, (_, spec: string) => `<!-- generated:${spec} -->\n${renderBlock(doc, spec)}\n<!-- /generated -->`);
}

/**
 * A guide as the server serves it: links to sibling guides point at `/api/docs/<name>`,
 * and the markers of the generated blocks are dropped.
 */
export function toGuide(name: string, markdown: string): Guide {
  const title = /^# (.+)$/m.exec(markdown)?.[1]?.trim();
  const summary = markdown.split(/\n\s*\n/).find((part) => part.trim() && !part.startsWith('#'))?.trim().replace(/\s*\n\s*/g, ' ');
  if (!title || !summary) throw new Error(`Guide ${name} needs a "# Title" and a first paragraph.`);
  const body = markdown
    .replace(/\]\((?:\.\/)?([a-z0-9-]+)\.md(#[\w-]+)?\)/g, (_, target: string, hash = '') => `](/api/docs/${target}${hash})`)
    .replace(/^<!-- \/?generated[^>]*-->\n/gm, '');
  return { name, title, summary, body };
}

/** The `/llms.txt` index. */
export function llmsTxt(guides: readonly Guide[], doc: OpenApiDocument): string {
  return [
    `# ${doc.info.title}`,
    '',
    '> HTTP API that controls LG webOS TVs on the local network and plays music from DLNA media servers on them.',
    '',
    'Guides are Markdown; read the first one before calling the API. The OpenAPI document is the exact reference for every route and field.',
    '',
    '## Guides',
    '',
    ...guides.map((guide) => `- [${guide.title}](/api/docs/${guide.name}): ${guide.summary}`),
    '',
    '## Reference',
    '',
    `- [OpenAPI ${doc.openapi} document](/api/openapi.json): only the routes that are on in this server.`,
    ''
  ].join('\n');
}
