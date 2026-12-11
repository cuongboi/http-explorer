import { AuthConfig, writeAuth } from './auth';
import { Header, HttpRequestModel } from './model';
import { findPostScript, findScriptBlock } from './parser';

export interface RequestPatch {
  name?: string;
  method?: string;
  url?: string;
  headers?: Header[];
  body?: string;
  /** Pre-request script; empty string removes the block. */
  preScript?: string;
  /** Post-response script; empty string removes the block. */
  postScript?: string;
  /** Applied after `url`/`headers`, so it wins over stale auth values in those. */
  auth?: AuthConfig;
}

/** Applies a UI patch to a request model (pure). */
export function applyPatch(req: HttpRequestModel, patch: RequestPatch): HttpRequestModel {
  const next: HttpRequestModel = { ...req, metadata: { ...req.metadata }, preamble: [...req.preamble], trailer: [...req.trailer] };
  if (patch.method !== undefined) next.method = patch.method.toUpperCase();
  if (patch.url !== undefined) next.url = patch.url;
  if (patch.headers !== undefined) next.headers = patch.headers;
  if (patch.body !== undefined) next.body = patch.body;
  if (patch.name !== undefined) {
    const name = patch.name.trim();
    next.metaName = name || undefined;
    next.name = name || `${next.method} ${next.url}`;
    // The name lives on the `### <name>` separator line; drop any legacy `# @name` line.
    next.separatorComment = name || undefined;
    next.preamble = setMetaLine(next.preamble, 'name', undefined);
    delete next.metadata.name;
  }
  if (patch.auth !== undefined) {
    const r = writeAuth(next, patch.auth);
    next.url = r.url;
    next.headers = r.headers;
    next.preamble = setMetaLine(next.preamble, 'auth', r.authMeta);
    if (r.authMeta) next.metadata.auth = r.authMeta; else delete next.metadata.auth;
  }
  if (patch.preScript !== undefined) {
    next.preamble = setPreScript(next.preamble, patch.preScript);
    next.preScript = patch.preScript.trim() || undefined;
  }
  if (patch.postScript !== undefined) {
    next.trailer = setPostScript(next.trailer, patch.postScript);
    next.postScript = patch.postScript.trim() || undefined;
  }
  return next;
}

/** Replaces, inserts (just above the request line) or removes the `{{ ... }}` pre-request block. */
export function setPreScript(preamble: string[], code: string): string[] {
  const out = [...preamble];
  const found = findScriptBlock(out);
  const block = code.trim() ? ['{{', ...code.replace(/\s+$/, '').split(/\r?\n/), '}}'] : [];
  if (found) {
    out.splice(found.start, found.end - found.start + 1, ...block);
    return out;
  }
  if (!block.length) return out;
  let at = out.length;
  while (at > 0 && out[at - 1].trim() === '') at--;
  out.splice(at, 0, ...block);
  return out;
}

/** Replaces, appends or removes the `> {% ... %}` post-response block, keeping `??` asserts. */
export function setPostScript(trailer: string[], code: string): string[] {
  const out = [...trailer];
  const found = findPostScript(out);
  const block = code.trim() ? ['> {%', ...code.replace(/\s+$/, '').split(/\r?\n/).map((l) => (l ? `  ${l}` : l)), '%}'] : [];
  if (found) out.splice(found.start, found.end - found.start + 1, ...block);
  else out.push(...block);
  while (out.length && out[out.length - 1].trim() === '') out.pop();
  return out;
}

/** Inserts, updates or removes a `# @key value` line in a preamble. */
export function setMetaLine(preamble: string[], key: string, value: string | undefined): string[] {
  const re = new RegExp(`^\\s*(#|//)\\s*@${key}(\\s|$)`);
  const idx = preamble.findIndex((l) => re.test(l));
  const out = [...preamble];
  if (value === undefined) {
    if (idx >= 0) out.splice(idx, 1);
    return out;
  }
  const line = `# @${key} ${value}`;
  if (idx >= 0) out[idx] = line;
  else {
    // after leading blank lines, before scripts/variables
    let at = 0;
    while (at < out.length && out[at].trim() === '') at++;
    out.splice(at, 0, line);
  }
  return out;
}

/**
 * Serializes one request block (without the `###` separator line).
 * Preamble and trailer lines are written back verbatim, so comments,
 * scripts and asserts survive UI edits.
 */
export function serializeRequest(req: HttpRequestModel): string[] {
  const lines: string[] = [...req.preamble];
  const reqLine = `${req.method} ${req.url}${req.httpVersion ? ' ' + req.httpVersion : ''}`;
  lines.push(reqLine);
  for (const h of req.headers) {
    if (h.raw !== undefined) lines.push(h.raw);
    else if (h.key.startsWith('...')) lines.push(h.key);
    else if (h.key.trim() !== '') lines.push(`${h.disabled ? '# ' : ''}${h.key}: ${h.value}`);
  }
  if (req.body.trim() !== '') {
    lines.push('');
    lines.push(...req.body.split(/\r?\n/));
  }
  if (req.trailer.length) {
    lines.push('');
    lines.push(...req.trailer);
  }
  lines.push('');
  return lines;
}

/** Builds the text of a brand-new request block (used by "Add request", MCP create_request). */
export function newRequestText(opts: { name?: string; method?: string; url?: string; headers?: Header[]; body?: string }): string {
  const lines: string[] = [];
  if (opts.name) lines.push(`# @name ${opts.name}`);
  lines.push(`${(opts.method ?? 'GET').toUpperCase()} ${opts.url ?? 'https://httpbin.org/get'}`);
  for (const h of opts.headers ?? []) lines.push(`${h.key}: ${h.value}`);
  if (opts.body && opts.body.trim()) {
    lines.push('', ...opts.body.split(/\r?\n/));
  }
  return lines.join('\n');
}

export { joinQuery, splitQuery } from './querystring';
