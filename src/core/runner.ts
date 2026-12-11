import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { loadEnvironments } from './environments';
import { getFaker } from './faker';
import { HttpResponseModel, ParsedHttpFile, ResolvedRequest, ScriptResult, SendResult, StreamEvent } from './model';
import { openStream, StreamSession } from './streaming';
import { parseHttpFile, preambleScope } from './parser';
import { resolveRequest, sendRequest } from './executor';
import { interpolate, runPostScript, runScript, Scope, ScriptHost } from './variables';

export interface StoredResponse {
  response: HttpResponseModel;
  request: ResolvedRequest;
  at: number;
}

/**
 * In-memory state shared by runs:
 * - named responses per file, so `{{login.token}}` works across requests
 * - file variables (`setVar`, `exports` in post-scripts), per file
 * - global variables (`setGlobal`, `client.global.set`), shared by every file
 */
export class ResponseStore {
  private files = new Map<string, Map<string, StoredResponse>>();
  private last = new Map<string, StoredResponse>();
  private fileVars = new Map<string, Record<string, unknown>>();
  globalVars: Record<string, unknown> = {};

  get(file: string): Map<string, StoredResponse> {
    let m = this.files.get(file);
    if (!m) this.files.set(file, (m = new Map()));
    return m;
  }
  set(file: string, name: string | undefined, value: StoredResponse) {
    if (name) this.get(file).set(name, value);
    this.last.set(file, value);
  }
  lastFor(file: string) {
    return this.last.get(file);
  }
  vars(file: string): Record<string, unknown> {
    let v = this.fileVars.get(file);
    if (!v) this.fileVars.set(file, (v = {}));
    return v;
  }
  setVar(file: string, name: string, value: unknown) {
    if (value === undefined) delete this.vars(file)[name];
    else this.vars(file)[name] = value;
  }
  setGlobal(name: string, value: unknown) {
    if (value === undefined) delete this.globalVars[name];
    else this.globalVars[name] = value;
  }
  /** Clears variables (and named responses) of one file, or everything when no file is given. */
  clear(file?: string) {
    if (file === undefined) {
      this.files.clear();
      this.last.clear();
      this.fileVars.clear();
      this.globalVars = {};
      return;
    }
    this.files.delete(file);
    this.last.delete(file);
    this.fileVars.delete(file);
  }
}

export interface RunOptions {
  filePath: string;
  text: string;
  index: number;
  envName?: string;
  rootDir?: string;
  store: ResponseStore;
  fakerLocale?: string;
  fakerSeed?: number | null;
  timeoutMs?: number;
  maxPreviewBytes?: number;
  signal?: AbortSignal;
  /** Extra variables (e.g. from settings). */
  extraVariables?: Record<string, string>;
  /** Reads another .http file (imports, refs). Defaults to the file on disk; the extension passes unsaved editor text. */
  readText?: (absPath: string) => Promise<string>;
  /** Called for requests sent on the way (`@ref`), so the UI can show their results too. */
  onResult?: (filePath: string, index: number, result: SendResult) => void;
  /** Streaming requests: called for every stream event. */
  onStreamEvent?: (e: StreamEvent) => void;
  /** Streaming requests: called once connected, so the caller can send more messages. */
  onStreamSession?: (s: StreamSession) => void;
  /** Streaming requests: close the stream after this long (MCP / headless use). */
  streamDurationMs?: number;
  /** Internal: `file#name` keys of the @ref chain being resolved, for cycle detection. */
  chain?: string[];
}

const readDefault = (p: string) => fs.readFile(p, 'utf8');

function hostFor(o: RunOptions, file: string, logs: string[] = [], persist = true): ScriptHost {
  return {
    setVar: (n, v) => { if (persist) o.store.setVar(file, n, v); },
    setGlobal: (n, v) => { if (persist) o.store.setGlobal(n, v); },
    getGlobal: (n) => o.store.globalVars[n],
    logs,
    tests: [],
  };
}

interface Imported { file: string; parsed: ParsedHttpFile }

async function loadImports(file: ParsedHttpFile, o: RunOptions): Promise<Imported[]> {
  const out: Imported[] = [];
  for (const rel of file.globals.imports) {
    const abs = path.resolve(path.dirname(o.filePath), rel);
    if (abs === o.filePath) continue;
    let text: string;
    try {
      text = await (o.readText ?? readDefault)(abs);
    } catch {
      throw new Error(`@import ${rel}: file not found (${abs})`);
    }
    out.push({ file: abs, parsed: parseHttpFile(text) });
  }
  return out;
}

/** Builds the full variable scope for one request. */
export async function buildScope(file: ParsedHttpFile, index: number, o: RunOptions, host: ScriptHost = hostFor(o, o.filePath, [], false)): Promise<Scope> {
  const baseDir = path.dirname(o.filePath);
  const envs = loadEnvironments(baseDir, o.rootDir);
  const scope: Scope = { ...envs.variables(o.envName), ...(o.extraVariables ?? {}) };

  // Per-file overrides: # @fakeLocale vi / # @fakeSeed 42
  const req = file.requests[index];
  const locale = req?.metadata['fakeLocale'] ?? file.globals.metadata['fakeLocale'] ?? o.fakerLocale;
  const seedMeta = req?.metadata['fakeSeed'] ?? file.globals.metadata['fakeSeed'];
  const seed = seedMeta !== undefined ? Number(seedMeta) : o.fakerSeed;
  const fake = await getFaker(locale, seed);
  if (fake) scope.fake = fake;

  Object.assign(scope, o.store.globalVars);

  // Imported files: their @variables and named responses.
  for (const imp of await loadImports(file, o)) {
    for (const v of imp.parsed.globals.variables) scope[v.name] = await interpolate(v.value, scope, path.dirname(imp.file));
    Object.assign(scope, o.store.vars(imp.file));
    for (const [name, stored] of o.store.get(imp.file)) scope[name] = stored.response.parsedBody ?? stored.response.body;
  }

  Object.assign(scope, o.store.vars(o.filePath));
  for (const [name, stored] of o.store.get(o.filePath)) {
    scope[name] = stored.response.parsedBody ?? stored.response.body;
  }
  const last = o.store.lastFor(o.filePath);
  if (last) scope.response = { ...last.response, parsedBody: last.response.parsedBody };

  for (const v of file.globals.variables) scope[v.name] = await interpolate(v.value, scope, baseDir);
  for (const s of file.globals.scripts) await runScript(s, scope, baseDir, host);

  if (req) {
    const local = preambleScope(req.preamble);
    for (const v of local.variables) scope[v.name] = await interpolate(v.value, scope, baseDir);
    for (const s of local.scripts) await runScript(s, scope, baseDir, host);
  }
  return scope;
}

export async function previewRequest(o: RunOptions): Promise<ResolvedRequest> {
  const file = parseHttpFile(o.text);
  const req = file.requests[o.index];
  if (!req) throw new Error(`No request at index ${o.index}`);
  const scope = await buildScope(file, o.index, o);
  return resolveRequest(req, scope, path.dirname(o.filePath));
}

const refNames = (meta: string | undefined) => (meta ?? '').split(/[\s,]+/).filter(Boolean);

/**
 * Sends the requests named in `# @ref a` / `# @forceRef a` first, looking in this
 * file and its `@import`s. `@ref` skips names that already have a response.
 */
async function resolveRefs(file: ParsedHttpFile, index: number, o: RunOptions, chain: string[]) {
  const req = file.requests[index];
  const refs = [
    ...refNames(req.metadata['ref']).map((name) => ({ name, force: false })),
    ...refNames(req.metadata['forceRef']).map((name) => ({ name, force: true })),
  ];
  if (!refs.length) return;
  const imports = await loadImports(file, o);
  for (const { name, force } of refs) {
    const candidates: { file: string; text?: string; parsed: ParsedHttpFile }[] = [
      { file: o.filePath, text: o.text, parsed: file },
      ...imports,
    ];
    const hit = candidates.map((c) => ({ ...c, i: c.parsed.requests.findIndex((r) => r.metaName === name) })).find((c) => c.i >= 0);
    if (!hit) throw new Error(`@ref ${name}: no request named "${name}" in this file or its @imports`);
    if (!force && o.store.get(hit.file).has(name)) continue;
    const key = `${hit.file}#${name}`;
    if (chain.includes(key)) {
      throw new Error(`Circular @ref: ${[...chain, key].map((k) => k.split('#')[1]).join(' → ')}`);
    }
    const text = hit.text ?? (await (o.readText ?? readDefault)(hit.file));
    const result = await runRequest({ ...o, filePath: hit.file, text, index: hit.i, chain });
    o.onResult?.(hit.file, hit.i, result);
    if (result.error) throw new Error(`@ref ${name} failed: ${result.error}`);
  }
}

export async function runRequest(o: RunOptions): Promise<SendResult> {
  const file = parseHttpFile(o.text);
  const req = file.requests[o.index];
  if (!req) return { request: { method: '', url: '', headers: [] }, error: `No request at index ${o.index}` };
  let resolved: ResolvedRequest = { method: req.method, url: req.url, headers: req.headers.filter((h) => !h.raw && !h.disabled) };
  const logs: string[] = [];
  const host = hostFor(o, o.filePath, logs);
  const scripts = (): ScriptResult | undefined => (logs.length || host.tests.length ? { logs, tests: host.tests } : undefined);
  const self = `${o.filePath}#${req.metaName ?? `#${o.index}`}`;
  const chain = [...(o.chain ?? []), self];
  try {
    await resolveRefs(file, o.index, o, chain);
    const scope = await buildScope(file, o.index, o, host);
    const baseDir = path.dirname(o.filePath);
    resolved = await resolveRequest(req, scope, baseDir);
    let stream: StreamEvent[] | undefined;
    let response: HttpResponseModel;
    if (req.protocol) {
      const t0 = Date.now();
      const run = openStream(req.protocol, { request: resolved, baseDir, metadata: req.metadata, signal: o.signal, durationMs: o.streamDurationMs, onEvent: o.onStreamEvent });
      run.session.then((s) => o.onStreamSession?.(s), () => undefined);
      stream = await run.finished;
      response = streamResponse(stream, Date.now() - t0);
    } else {
      response = await sendRequest(resolved, { timeoutMs: o.timeoutMs, maxPreviewBytes: o.maxPreviewBytes, signal: o.signal });
    }
    o.store.set(o.filePath, req.metaName, { response, request: resolved, at: Date.now() });
    const result: SendResult = { request: stripBinary(resolved), response, stream };
    if (req.postScript) {
      try {
        const sent = stripBinary(resolved);
        await runPostScript(req.postScript, scope, baseDir, {
          request: { method: sent.method, url: sent.url, headers: sent.headers, body: typeof sent.body === 'string' ? sent.body : undefined },
          response,
        }, host);
      } catch (e: any) {
        result.scripts = { logs, tests: host.tests, error: e?.message ?? String(e) };
        return result;
      }
    }
    result.scripts = scripts();
    return result;
  } catch (e: any) {
    return { request: stripBinary(resolved), error: e?.message ?? String(e), scripts: scripts() };
  }
}

/** Sums up a finished stream as a response, so names, `response` and post-scripts work. Body: received messages (JSON-parsed when possible). */
function streamResponse(events: StreamEvent[], timeMs: number): HttpResponseModel {
  const received = events.filter((e) => e.kind === 'message' && e.dir === 'in' && !e.meta?.system).map((e) => e.data ?? '');
  const parsed = received.map((d) => { try { return JSON.parse(d); } catch { return d; } });
  const err = events.find((e) => e.kind === 'error');
  const body = JSON.stringify(parsed, null, 2);
  return {
    status: err ? 0 : 200,
    statusText: err ? err.data ?? 'error' : `${received.length} message${received.length === 1 ? '' : 's'}`,
    headers: [],
    body,
    truncated: false,
    contentType: 'application/json',
    size: Buffer.byteLength(body),
    timeMs,
    parsedBody: parsed,
  };
}

function stripBinary(r: ResolvedRequest): ResolvedRequest {
  return { ...r, body: typeof r.body === 'string' ? r.body : undefined };
}

export function findRequestIndex(file: ParsedHttpFile, nameOrIndex: string | number): number {
  if (typeof nameOrIndex === 'number') return nameOrIndex;
  const n = String(nameOrIndex);
  if (/^\d+$/.test(n)) return Number(n);
  return file.requests.findIndex((r) => r.metaName === n || r.name === n);
}
