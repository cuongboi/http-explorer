import { fakeForField } from './faker';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Doc = Record<string, any>;

/** Parses a spec from JSON or YAML text (YAML via the optional `yaml` package). */
export async function parseSpec(text: string): Promise<Doc> {
  const t = text.trim();
  if (t.startsWith('{')) return JSON.parse(t);
  const yaml = await import('yaml');
  return yaml.parse(t);
}

function resolveRef(doc: Doc, obj: any, depth = 0): any {
  if (!obj || typeof obj !== 'object' || depth > 10) return obj;
  if (typeof obj.$ref === 'string' && obj.$ref.startsWith('#/')) {
    const target = obj.$ref.slice(2).split('/').reduce((o: any, k: string) => o?.[k.replace(/~1/g, '/').replace(/~0/g, '~')], doc);
    return resolveRef(doc, target, depth + 1);
  }
  return obj;
}

/** Builds an example JSON value with {{ fake.* }} placeholders, returned as text. */
function exampleFor(doc: Doc, schemaIn: any, name: string, depth: number, indent: string): string {
  const schema = resolveRef(doc, schemaIn) ?? {};
  if (depth > 6) return 'null';
  if (schema.example !== undefined) return JSON.stringify(schema.example);
  if (schema.enum?.length) return JSON.stringify(schema.enum[0]);
  const all = schema.allOf ?? schema.oneOf ?? schema.anyOf;
  if (all?.length) {
    const merged = { type: 'object', properties: {} as Record<string, any> };
    for (const s of schema.allOf ?? [all[0]]) Object.assign(merged.properties, resolveRef(doc, s)?.properties ?? {});
    return exampleFor(doc, merged, name, depth + 1, indent);
  }
  const type = schema.type ?? (schema.properties ? 'object' : undefined);
  if (type === 'object') {
    const props = Object.entries(schema.properties ?? {});
    if (!props.length) return '{}';
    const inner = indent + '  ';
    const lines = props.map(([k, v]) => `${inner}${JSON.stringify(k)}: ${exampleFor(doc, v, k, depth + 1, inner)}`);
    return `{\n${lines.join(',\n')}\n${indent}}`;
  }
  if (type === 'array') return `[\n${indent}  ${exampleFor(doc, schema.items, name, depth + 1, indent + '  ')}\n${indent}]`;
  const fake = fakeForField(name, schema);
  if (fake) {
    return ['integer', 'number', 'boolean'].includes(type) ? `{{ ${fake} }}` : `"{{ ${fake} }}"`;
  }
  return '""';
}

const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'];

/** Generates .http text with one request per operation. */
export function openApiToHttp(doc: Doc): string {
  const server = doc.servers?.[0]?.url ?? (doc.host ? `${(doc.schemes?.[0] ?? 'https')}://${doc.host}${doc.basePath ?? ''}` : 'http://localhost:3000');
  const out: string[] = [
    `# Generated from OpenAPI: ${doc.info?.title ?? 'API'} ${doc.info?.version ?? ''}`.trim(),
    `@baseUrl = ${server}`,
    '',
  ];
  for (const [p, item] of Object.entries<any>(doc.paths ?? {})) {
    for (const m of METHODS) {
      const op = item?.[m];
      if (!op) continue;
      const params = [...(item.parameters ?? []), ...(op.parameters ?? [])].map((x: any) => resolveRef(doc, x));
      const name = (op.operationId ?? `${m}_${p}`).replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '');
      const urlPath = p.replace(/\{([^}]+)\}/g, '{{$1}}');
      const query = params.filter((x: any) => x.in === 'query' && x.required).map((x: any) => `${x.name}={{${x.name}}}`);
      out.push('###');
      if (op.summary) out.push(`# ${op.summary}`);
      out.push(`# @name ${name}`);
      for (const pp of params.filter((x: any) => x.in === 'path')) {
        const fake = fakeForField(pp.name, resolveRef(doc, pp.schema) ?? {});
        out.push(`@${pp.name} = ${fake ? `{{ ${fake} }}` : 'value'}`);
      }
      for (const qp of params.filter((x: any) => x.in === 'query' && x.required)) out.push(`@${qp.name} = value`);
      out.push(`${m.toUpperCase()} {{baseUrl}}${urlPath}${query.length ? '?' + query.join('&') : ''}`);
      for (const hp of params.filter((x: any) => x.in === 'header')) out.push(`${hp.name}: {{${hp.name.replace(/\W/g, '_')}}}`);
      const content = resolveRef(doc, op.requestBody)?.content ?? {};
      const json = content['application/json'];
      if (json) {
        out.push('Content-Type: application/json', '', exampleFor(doc, json.schema, '', 0, ''));
      } else if (op.parameters?.some((x: any) => x.in === 'body')) {
        const b = op.parameters.find((x: any) => x.in === 'body');
        out.push('Content-Type: application/json', '', exampleFor(doc, b.schema, '', 0, ''));
      }
      out.push('');
    }
  }
  return out.join('\n');
}
