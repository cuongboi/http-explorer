import * as vm from 'node:vm';
import * as crypto from 'node:crypto';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { strict as nodeAssert } from 'node:assert';
import { inspect } from 'node:util';
import type { TestResult } from './model';

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Scope = Record<string, any>;

export class UnresolvedVariableError extends Error {
  constructor(public readonly names: string[]) {
    super(`Unresolved variable${names.length > 1 ? 's' : ''}: ${names.join(', ')}`);
  }
}

const IDENT_PATH = /^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*|\[\d+\])*$/;
const EXPR_TIMEOUT_MS = 2000;

/** Finds every {{ ... }} span, matching nested braces inside the expression. */
export function findTemplates(text: string): { start: number; end: number; expr: string }[] {
  const out: { start: number; end: number; expr: string }[] = [];
  let i = 0;
  while (i < text.length) {
    const s = text.indexOf('{{', i);
    if (s < 0) break;
    let depth = 0;
    let j = s + 2;
    let found = -1;
    for (; j < text.length - 1; j++) {
      const c = text[j];
      if (c === '{') depth++;
      else if (c === '}') {
        if (depth === 0 && text[j + 1] === '}') {
          found = j;
          break;
        }
        depth = Math.max(0, depth - 1);
      }
    }
    if (found < 0) break;
    out.push({ start: s, end: found + 2, expr: text.slice(s + 2, found).trim() });
    i = found + 2;
  }
  return out;
}

function lookupPath(scope: Scope, p: string): { found: boolean; value?: any } {
  const parts = p.replace(/\[(\d+)\]/g, '.$1').split('.');
  let cur: any = scope;
  for (const part of parts) {
    if (cur === null || cur === undefined || !(part in Object(cur))) return { found: false };
    cur = cur[part];
  }
  return { found: true, value: cur };
}

/** Built-in dynamic variables, compatible with common .http tools. */
function dynamicVariable(expr: string): { ok: boolean; value?: any } {
  const [name, ...args] = expr.split(/\s+/);
  switch (name) {
    case '$uuid':
    case '$guid':
    case '$random.uuid':
      return { ok: true, value: crypto.randomUUID() };
    case '$timestamp':
      return { ok: true, value: Math.floor(Date.now() / 1000) };
    case '$isoTimestamp':
      return { ok: true, value: new Date().toISOString() };
    case '$randomInt': {
      const min = Number(args[0] ?? 0);
      const max = Number(args[1] ?? 1000);
      return { ok: true, value: Math.floor(Math.random() * (max - min)) + min };
    }
    case '$processEnv':
      return { ok: true, value: process.env[args[0] ?? ''] ?? '' };
    default:
      return { ok: false };
  }
}

function toText(v: any): string {
  if (v === undefined || v === null) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

/** Receives what scripts produce: persisted variables, console output and test results. */
export interface ScriptHost {
  /** Persists a variable for later requests of the same file. */
  setVar(name: string, value: unknown): void;
  /** Persists a variable for every .http file in the workspace. */
  setGlobal(name: string, value: unknown): void;
  getGlobal?(name: string): unknown;
  logs: string[];
  tests: TestResult[];
}

/** A host that keeps nothing (previews, standalone evaluation). */
export function scratchHost(): ScriptHost {
  return { setVar() {}, setGlobal() {}, logs: [], tests: [] };
}

function captureConsole(logs: string[]) {
  const fmt = (level: string) => (...args: unknown[]) => {
    const text = args.map((a) => (typeof a === 'string' ? a : inspect(a, { depth: 4, breakLength: 100 }))).join(' ');
    logs.push(level === 'log' ? text : `[${level}] ${text}`);
  };
  return { log: fmt('log'), info: fmt('info'), warn: fmt('warn'), error: fmt('error'), debug: fmt('debug') };
}

function makeContext(scope: Scope, baseDir: string, extra: Record<string, unknown> = {}): vm.Context {
  return vm.createContext({
    ...scope,
    console,
    ...extra,
    JSON, Math, Date, Buffer, URL, URLSearchParams, TextEncoder, TextDecoder,
    crypto: globalThis.crypto ?? crypto.webcrypto,
    setTimeout, clearTimeout,
    sleep: (ms: number) => new Promise((r) => setTimeout(r, ms)),
    require: createRequire(path.join(baseDir, 'noop.js')),
    __dirname: baseDir,
  });
}

/** Evaluates one expression (identifier path, $dynamic, or JavaScript). */
export async function evaluate(expr: string, scope: Scope, baseDir: string): Promise<any> {
  if (expr.startsWith('$')) {
    const d = dynamicVariable(expr);
    if (d.ok) return d.value;
  }
  if (IDENT_PATH.test(expr)) {
    const r = lookupPath(scope, expr);
    if (r.found) return r.value;
    throw new UnresolvedVariableError([expr]);
  }
  const ctx = makeContext(scope, baseDir);
  try {
    const result = vm.runInContext(`(async () => (${expr}))()`, ctx, { timeout: EXPR_TIMEOUT_MS });
    return await withTimeout(result, EXPR_TIMEOUT_MS * 5);
  } catch (e: any) {
    if (e instanceof ReferenceError || e?.name === 'ReferenceError') {
      const m = /(\w+) is not defined/.exec(e.message);
      throw new UnresolvedVariableError([m?.[1] ?? expr]);
    }
    throw new Error(`Error in {{ ${expr} }}: ${e?.message ?? e}`);
  }
}

/** Replaces every {{ }} in a text. Collects all unresolved names before failing. */
export async function interpolate(text: string, scope: Scope, baseDir: string): Promise<string> {
  const spans = findTemplates(text);
  if (!spans.length) return text;
  const missing: string[] = [];
  let out = '';
  let last = 0;
  for (const s of spans) {
    out += text.slice(last, s.start);
    try {
      out += toText(await evaluate(s.expr, scope, baseDir));
    } catch (e) {
      if (e instanceof UnresolvedVariableError) missing.push(...e.names);
      else throw e;
    }
    last = s.end;
  }
  out += text.slice(last);
  if (missing.length) throw new UnresolvedVariableError([...new Set(missing)]);
  return out;
}

/** Script globals shared by pre-request and post-response scripts. */
function scriptApi(scope: Scope, host: ScriptHost, pending: Promise<void>[]) {
  const setVar = (name: string, value: unknown) => {
    scope[name] = value;
    host.setVar(name, value);
  };
  const setGlobal = (name: string, value: unknown) => {
    scope[name] = value;
    host.setGlobal(name, value);
  };
  const test = (name: string, fn: () => unknown) => {
    const record = (error?: unknown) => {
      host.tests.push(error === undefined ? { name, passed: true } : { name, passed: false, error: (error as any)?.message ?? String(error) });
    };
    try {
      const r = fn();
      if (r && typeof (r as Promise<unknown>).then === 'function') pending.push((r as Promise<unknown>).then(() => record(), record));
      else record();
    } catch (e) {
      record(e ?? 'failed');
    }
  };
  const log = captureConsole(host.logs);
  // JetBrains HTTP Client compatible subset.
  const client = {
    global: {
      set: setGlobal,
      get: (name: string) => (name in scope ? scope[name] : host.getGlobal?.(name)),
      clear: (name: string) => setGlobal(name, undefined),
    },
    test,
    assert: (cond: unknown, message?: string) => nodeAssert.ok(cond, message),
    log: log.log,
  };
  return { setVar, setGlobal, getVar: (name: string) => scope[name], test, assert: nodeAssert, console: log, client };
}

async function execute(code: string, scope: Scope, baseDir: string, extra: Record<string, unknown>, pending: Promise<void>[]) {
  let failure: unknown;
  try {
    const result = vm.runInContext(`(async () => { ${code}\n})()`, makeContext(scope, baseDir, extra), { timeout: EXPR_TIMEOUT_MS });
    await withTimeout(result, 30000);
  } catch (e) {
    failure = e;
  }
  // Async tests started before an error still report their result.
  try {
    await withTimeout(Promise.all(pending), 30000);
  } catch (e) {
    failure ??= e;
  }
  if (failure !== undefined) throw new Error(`Script error: ${(failure as any)?.message ?? failure}`);
}

/**
 * Runs a pre-request (or file-level) script block. Values assigned to `exports`
 * are merged into this request's scope; `setVar` / `setGlobal` also persist them.
 */
export async function runScript(code: string, scope: Scope, baseDir: string, host: ScriptHost = scratchHost()): Promise<void> {
  const exportsObj: Record<string, any> = {};
  const pending: Promise<void>[] = [];
  await execute(code, scope, baseDir, { exports: exportsObj, ...scriptApi(scope, host, pending) }, pending);
  if (exportsObj.waitPromise) await exportsObj.waitPromise;
  for (const [k, v] of Object.entries(exportsObj)) if (k !== 'waitPromise') scope[k] = v;
}

export interface PostScriptInput {
  request: { method: string; url: string; headers: { key: string; value: string }[]; body?: string };
  response: {
    status: number; statusText: string; headers: { key: string; value: string }[];
    body: string; parsedBody?: unknown; contentType: string; timeMs: number; size: number;
  };
}

function headerObject(list: { key: string; value: string }[]) {
  const obj: Record<string, string> = {};
  for (const h of list) {
    const k = h.key.toLowerCase();
    obj[k] = k in obj ? `${obj[k]}, ${h.value}` : h.value;
  }
  // JetBrains style: response.headers.valueOf('Content-Type')
  Object.defineProperty(obj, 'valueOf', { enumerable: false, value: (name: string) => obj[name.toLowerCase()] });
  return obj;
}

/**
 * Runs a post-response script. `response.json` / `response.body` hold the parsed
 * JSON (or text), `exports.x` and `setVar` persist variables, `test()` records results.
 */
export async function runPostScript(code: string, scope: Scope, baseDir: string, input: PostScriptInput, host: ScriptHost): Promise<void> {
  const res = input.response;
  const response = {
    status: res.status,
    statusText: res.statusText,
    ok: res.status >= 200 && res.status < 300,
    headers: headerObject(res.headers),
    contentType: res.contentType,
    timeMs: res.timeMs,
    size: res.size,
    text: res.body,
    json: res.parsedBody,
    body: res.parsedBody ?? res.body,
  };
  const request = { ...input.request, headers: headerObject(input.request.headers) };
  const exportsObj: Record<string, any> = {};
  const pending: Promise<void>[] = [];
  await execute(code, scope, baseDir, { exports: exportsObj, response, request, ...scriptApi(scope, host, pending) }, pending);
  if (exportsObj.waitPromise) await exportsObj.waitPromise;
  for (const [k, v] of Object.entries(exportsObj)) if (k !== 'waitPromise') { scope[k] = v; host.setVar(k, v); }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`Timed out after ${ms} ms`)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}
