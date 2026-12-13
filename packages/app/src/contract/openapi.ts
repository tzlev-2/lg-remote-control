/**
 * The small part of OpenAPI 3.1 that the server's API description uses.
 * Each feature describes its own routes as an `ApiSection`, next to the code that handles them.
 * The server joins the active sections into `/api/openapi.json`, and the agent guides are generated from the same sections.
 */

export interface Schema {
  type?: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean' | 'null' | ('string' | 'number' | 'integer' | 'boolean' | 'null')[];
  title?: string;
  description?: string;
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: boolean | Schema;
  items?: Schema;
  enum?: unknown[];
  const?: unknown;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  format?: string;
  default?: unknown;
  examples?: unknown[];
  oneOf?: Schema[];
  discriminator?: { propertyName: string; mapping?: Record<string, string> };
  $ref?: string;
  /** For an action schema: the fields that its answer adds besides `ok`. */
  'x-answer'?: Record<string, Schema>;
}

export interface Example {
  summary: string;
  description?: string;
  value: unknown;
}

export interface Parameter {
  name: string;
  in: 'path' | 'query';
  required?: boolean;
  description: string;
  schema: Schema;
  example?: unknown;
}

export interface Content {
  schema?: Schema;
  example?: unknown;
  examples?: Record<string, Example>;
}

export interface Response {
  description: string;
  content?: Record<string, Content>;
}

export interface Operation {
  operationId: string;
  tags: string[];
  summary: string;
  description: string;
  parameters?: Parameter[];
  requestBody?: { required?: boolean; description?: string; content: Record<string, Content> };
  responses: Record<string, Response>;
}

export type Method = 'get' | 'post' | 'patch' | 'delete';
export type PathItem = Partial<Record<Method, Operation>>;

/** The routes of one feature. */
export interface ApiSection {
  tag: { name: string; description: string };
  paths: Record<string, PathItem>;
  schemas?: Record<string, Schema>;
}

export interface OpenApiDocument {
  openapi: '3.1.0';
  info: { title: string; version: string; description: string };
  tags: { name: string; description: string }[];
  paths: Record<string, PathItem>;
  components: { schemas: Record<string, Schema> };
}

/** How one value of a body's `action` field is described in the API and in the agent guides. */
export interface ActionDoc {
  summary: string;
  /** Request fields besides `action`. */
  fields?: Record<string, Schema>;
  required?: string[];
  /** Answer fields besides `ok`. */
  result?: Record<string, Schema>;
  notes?: string;
  /** A full request body, including `action`. */
  example: Record<string, unknown>;
}

export const ref = (name: string): Schema => ({ $ref: `#/components/schemas/${name}` });

export const json = (schema: Schema, example?: unknown): Record<string, Content> => ({
  'application/json': example === undefined ? { schema } : { schema, example }
});

/** A failure answer. All `/api` failures carry `{"error": "..."}`, except `/api/wake`. */
export const failure = (description: string): Response => ({ description, content: json(ref('Error')) });

export const ok = (description: string): Response => ({ description, content: json(ref('Ok'), { ok: true }) });

export const pathParam = (name: string, description: string, example: string): Parameter => ({
  name,
  in: 'path',
  required: true,
  description,
  schema: { type: 'string' },
  example
});

const capital = (text: string) => `${text[0]!.toUpperCase()}${text.slice(1)}`;

/**
 * A body chosen by its `action` field: one schema per action, joined with `oneOf` and a discriminator.
 * Schema names end with `suffix`, for example `SetVolumeCommand`.
 */
export function actionBody(actions: Record<string, ActionDoc>, suffix: string) {
  const entries = Object.entries(actions);
  const name = (action: string) => `${capital(action)}${suffix}`;
  const schemas: Record<string, Schema> = Object.fromEntries(entries.map(([action, doc]) => [name(action), {
    type: 'object',
    title: action,
    description: doc.notes ? `${doc.summary} ${doc.notes}` : doc.summary,
    properties: { action: { const: action }, ...doc.fields },
    required: ['action', ...(doc.required ?? [])],
    examples: [doc.example],
    ...(doc.result ? { 'x-answer': doc.result } : {})
  } satisfies Schema]));
  const content: Record<string, Content> = {
    'application/json': {
      schema: {
        oneOf: entries.map(([action]) => ref(name(action))),
        discriminator: { propertyName: 'action', mapping: Object.fromEntries(entries.map(([action]) => [action, `#/components/schemas/${name(action)}`])) }
      },
      examples: Object.fromEntries(entries.map(([action, doc]) => [action, { summary: doc.summary, value: doc.example }]))
    }
  };
  /** Every answer field that some action adds. */
  const results: Record<string, Schema> = Object.assign({}, ...entries.map(([, doc]) => doc.result ?? {}));
  return { content, schemas, results };
}
