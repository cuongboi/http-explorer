import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { Header, HttpRequestModel, HttpResponseModel, ResolvedRequest } from './model';
import { encodeBasicAuth } from './auth';
import { headerValue } from './parser';
import { interpolate, Scope } from './variables';

export interface ExecOptions {
  timeoutMs?: number;
  maxPreviewBytes?: number;
  signal?: AbortSignal;
}

const GRAPHQL_START = /^\s*(query|mutation|subscription|fragment)\b/;

/** Turns a parsed request + scope into a concrete request (variables, imports, GraphQL, multipart). */
export async function resolveRequest(req: HttpRequestModel, scope: Scope, baseDir: string): Promise<ResolvedRequest> {
  const url = (await interpolate(req.url, scope, baseDir)).replace(/\s+/g, '');
  const headers: Header[] = [];
  for (const h of req.headers) {
    if (h.disabled || h.raw !== undefined || !h.key) continue;
    if (h.key.startsWith('...')) {
      const spread = scope[h.key.slice(3)];
      if (spread && typeof spread === 'object') {
        for (const [k, v] of Object.entries(spread)) headers.push({ key: k, value: String(v) });
      }
      continue;
    }
    const key = await interpolate(h.key, scope, baseDir);
    let value = await interpolate(h.value, scope, baseDir);
    if (key.toLowerCase() === 'authorization') value = encodeBasicAuth(value, (s) => Buffer.from(s, 'utf8').toString('base64'));
    headers.push({ key, value });
  }

  const contentType = (headerValue(headers, 'content-type') ?? '').toLowerCase();
  const raw = req.body;
  let body: string | Uint8Array | undefined;
  let bodyPreview: string | undefined;

  if (raw.trim() === '') {
    body = undefined;
  } else if (req.protocol) {
    body = await interpolate(raw, scope, baseDir);
  } else if (contentType.startsWith('multipart/form-data')) {
    const r = await buildMultipart(raw, scope, baseDir);
    body = r.bytes;
    bodyPreview = r.preview;
  } else if (/^\s*<@?\w*\s+\S/.test(raw) && raw.trim().split(/\r?\n/).length === 1) {
    const r = await importFile(raw.trim(), scope, baseDir);
    body = r.content;
    bodyPreview = typeof r.content === 'string' ? r.content : `<binary file ${r.file}, ${r.content.length} bytes>`;
  } else if (GRAPHQL_START.test(raw) || /^\s*gql\s+\w+\s*</.test(raw)) {
    body = await buildGraphql(raw, scope, baseDir);
    if (!contentType) headers.push({ key: 'Content-Type', value: 'application/json' });
  } else if (contentType.startsWith('application/x-www-form-urlencoded')) {
    body = (await interpolate(raw, scope, baseDir)).split(/\r?\n/).map((l) => l.trim()).join('');
  } else {
    body = await interpolate(raw, scope, baseDir);
  }

  return { method: req.method, url, headers, body, bodyPreview: bodyPreview ?? (typeof body === 'string' ? body : undefined) };
}

async function importFile(line: string, scope: Scope, baseDir: string): Promise<{ file: string; content: string | Uint8Array }> {
  const m = /^<(@)?(\w*)\s+(.+)$/.exec(line)!;
  const withVars = !!m[1];
  const encoding = (m[2] || 'utf8') as BufferEncoding;
  const rel = await interpolate(m[3].trim(), scope, baseDir);
  const file = path.resolve(baseDir, rel);
  const buf = await fs.readFile(file);
  if (withVars) return { file, content: await interpolate(buf.toString(encoding), scope, baseDir) };
  const isText = /\.(json|txt|xml|csv|md|graphql|gql|html|yaml|yml)$/i.test(file);
  return { file, content: isText ? buf.toString(encoding) : new Uint8Array(buf) };
}

async function buildGraphql(raw: string, scope: Scope, baseDir: string): Promise<string> {
  let text = raw;
  const gql = /^\s*gql\s+(\w+)\s*<\s*(.+)$/m.exec(text);
  if (gql) {
    const file = path.resolve(baseDir, await interpolate(gql[2].trim(), scope, baseDir));
    text = text.replace(gql[0], await fs.readFile(file, 'utf8'));
  }
  let query = text;
  let variables: unknown;
  // Variables are a trailing JSON object separated by a blank line.
  const parts = text.split(/\r?\n\s*\r?\n(?=\s*\{)/);
  if (parts.length > 1) {
    const candidate = parts[parts.length - 1];
    try {
      variables = JSON.parse(await interpolate(candidate, scope, baseDir));
      query = parts.slice(0, -1).join('\n\n');
    } catch { /* not variables */ }
  }
  query = await interpolate(query, scope, baseDir);
  const op = /^\s*(?:query|mutation|subscription)\s+(\w+)/m.exec(query)?.[1];
  return JSON.stringify({ query, operationName: op, variables });
}

async function buildMultipart(raw: string, scope: Scope, baseDir: string): Promise<{ bytes: Uint8Array; preview: string }> {
  const chunks: Buffer[] = [];
  const preview: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    if (/^<@?\w*\s+\S/.test(line.trim())) {
      const r = await importFile(line.trim(), scope, baseDir);
      chunks.push(Buffer.from(r.content as any));
      chunks.push(Buffer.from('\r\n'));
      preview.push(`<file ${path.basename(r.file)}>`);
    } else {
      const t = await interpolate(line, scope, baseDir);
      chunks.push(Buffer.from(t + '\r\n'));
      preview.push(t);
    }
  }
  return { bytes: new Uint8Array(Buffer.concat(chunks)), preview: preview.join('\n') };
}

/** Sends a resolved request with fetch (Node 18+ / VS Code's Electron). */
export async function sendRequest(r: ResolvedRequest, opts: ExecOptions = {}): Promise<HttpResponseModel> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(new Error(`Request timed out after ${opts.timeoutMs ?? 30000} ms`)), opts.timeoutMs ?? 30000);
  const onAbort = () => controller.abort(new Error('Request cancelled'));
  opts.signal?.addEventListener('abort', onAbort);

  const headers = new Headers();
  for (const h of r.headers) headers.append(h.key, h.value);
  const canHaveBody = !['GET', 'HEAD'].includes(r.method);
  const started = performance.now();
  try {
    const res = await fetch(r.url, {
      method: r.method,
      headers,
      body: canHaveBody && r.body !== undefined ? (r.body as any) : undefined,
      signal: controller.signal,
      redirect: 'follow',
    });
    const buf = Buffer.from(await res.arrayBuffer());
    const timeMs = Math.round(performance.now() - started);
    const contentType = res.headers.get('content-type') ?? '';
    const max = opts.maxPreviewBytes ?? 1024 * 1024;
    const truncated = buf.length > max;
    const text = (truncated ? buf.subarray(0, max) : buf).toString('utf8');
    let parsedBody: unknown;
    if (!truncated && (/json/.test(contentType) || /^\s*[[{]/.test(text))) {
      try { parsedBody = JSON.parse(text); } catch { /* not json */ }
    }
    const resHeaders: Header[] = [];
    res.headers.forEach((value, key) => resHeaders.push({ key, value }));
    return {
      status: res.status,
      statusText: res.statusText,
      headers: resHeaders,
      body: contentType.startsWith('image/') ? '' : text,
      truncated,
      imageBase64: contentType.startsWith('image/') && buf.length < 5 * 1024 * 1024 ? buf.toString('base64') : undefined,
      contentType,
      size: buf.length,
      timeMs,
      parsedBody,
    };
  } catch (e: any) {
    const reason = controller.signal.aborted ? controller.signal.reason?.message : undefined;
    const cause = e?.cause?.code ? ` (${e.cause.code})` : '';
    throw new Error(reason ?? `${e?.message ?? e}${cause}`);
  } finally {
    clearTimeout(timeout);
    opts.signal?.removeEventListener('abort', onAbort);
  }
}
