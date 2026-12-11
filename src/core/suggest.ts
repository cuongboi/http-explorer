import { readFakerCatalog } from './faker';
import { ParsedHttpFile } from './model';

export interface Suggestion {
  label: string;
  insert: string;
  detail?: string;
  kind: 'header' | 'value' | 'variable' | 'fake' | 'url' | 'method';
}

export const COMMON_HEADERS: [string, string][] = [
  ['Accept', 'Media types the client accepts'],
  ['Accept-Encoding', 'Accepted compressions'],
  ['Accept-Language', 'Preferred languages'],
  ['Authorization', 'Credentials, e.g. Bearer token'],
  ['Cache-Control', 'Caching directives'],
  ['Content-Type', 'Media type of the body'],
  ['Cookie', 'Cookies to send'],
  ['If-Match', 'Conditional ETag match'],
  ['If-None-Match', 'Conditional ETag mismatch'],
  ['Origin', 'Origin of the request'],
  ['Referer', 'Previous page'],
  ['User-Agent', 'Client identification'],
  ['X-Api-Key', 'API key'],
  ['X-Request-Id', 'Correlation id'],
];

export const HEADER_VALUES: Record<string, string[]> = {
  'content-type': ['application/json', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=Boundary', 'text/plain', 'application/xml', 'application/graphql'],
  accept: ['application/json', '*/*', 'text/html', 'application/xml'],
  authorization: ['Bearer {{token}}', 'Basic {{basicAuth}}'],
  'cache-control': ['no-cache', 'no-store', 'max-age=0'],
  'accept-encoding': ['gzip, deflate, br'],
};

/** Variable names visible to a request: env, file globals, named responses. */
export function variableSuggestions(
  file: ParsedHttpFile,
  envVars: Record<string, string>,
  responseNames: Record<string, unknown>,
  scriptVars: Record<string, unknown> = {},
): Suggestion[] {
  const out: Suggestion[] = [];
  for (const [k, v] of Object.entries(scriptVars)) {
    const text = typeof v === 'string' ? v : JSON.stringify(v) ?? '';
    out.push({ label: k, insert: k, detail: `script: ${text.slice(0, 40)}`, kind: 'variable' });
  }
  for (const [k, v] of Object.entries(envVars)) out.push({ label: k, insert: k, detail: `env: ${String(v).slice(0, 40)}`, kind: 'variable' });
  for (const v of file.globals.variables) out.push({ label: v.name, insert: v.name, detail: `file: ${v.value.slice(0, 40)}`, kind: 'variable' });
  for (const [name, body] of Object.entries(responseNames)) {
    out.push({ label: name, insert: name, detail: 'named response', kind: 'variable' });
    for (const p of jsonPaths(body, name, 2)) out.push({ label: p, insert: p, detail: 'response field', kind: 'variable' });
  }
  for (const d of ['$uuid', '$timestamp', '$isoTimestamp', '$randomInt 1 100', '$processEnv NAME']) {
    out.push({ label: d, insert: d, detail: 'dynamic', kind: 'variable' });
  }
  return out;
}

export function jsonPaths(value: unknown, prefix: string, depth: number): string[] {
  if (depth <= 0 || !value || typeof value !== 'object') return [];
  const out: string[] = [];
  const entries = Array.isArray(value) ? (value.length ? [['0', value[0]]] as [string, unknown][] : []) : Object.entries(value as object).slice(0, 50);
  for (const [k, v] of entries) {
    const p = Array.isArray(value) ? `${prefix}[${k}]` : /^[A-Za-z_$][\w$]*$/.test(k) ? `${prefix}.${k}` : '';
    if (!p) continue;
    out.push(p);
    out.push(...jsonPaths(v, p, depth - 1));
  }
  return out;
}

export function fakeSuggestions(prefix: string): Suggestion[] {
  const catalog = readFakerCatalog();
  const p = prefix.replace(/^fake\.?/, '');
  return catalog
    .filter((e) => e.path.startsWith(p))
    .slice(0, 200)
    .map((e) => ({ label: `fake.${e.path}()`, insert: `fake.${e.path}()`, detail: e.sample ? `e.g. ${e.sample}` : e.module, kind: 'fake' as const }));
}
