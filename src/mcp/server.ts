#!/usr/bin/env node
/**
 * HTTP Explorer MCP server (stdio).
 * Lets AI agents list, preview, run, create and update requests in .http files.
 * Runs standalone (`node dist/mcp/server.js --root <dir>`) or launched by the
 * VS Code extension, which adds a local bridge for safe writes and settings.
 */
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { loadEnvironments, matchesPattern } from '../core/environments';
import { parseHttpFile } from '../core/parser';
import { newRequestText } from '../core/serializer';
import { findRequestIndex, previewRequest, ResponseStore, runRequest } from '../core/runner';
import { openApiToHttp, parseSpec } from '../core/openapi';
import { redactHeaders, redactText } from '../core/redact';
import { listHttpFiles, safeResolve } from '../core/workspace';
import { CODE_TARGETS, generateCode, resolvedCodeRequest, templateCodeRequest } from '../core/codegen';
import type { ResolvedRequest, SendResult } from '../core/model';

const args = process.argv.slice(2);
const rootArg = args.indexOf('--root');
const ROOT = path.resolve(rootArg >= 0 ? args[rootArg + 1] : process.cwd());
const BRIDGE = process.env.HTTP_EXPLORER_BRIDGE;
const TOKEN = process.env.HTTP_EXPLORER_TOKEN ?? '';
const MAX_BODY = 20_000;
const store = new ResponseStore();

interface AgentConfig {
  environment?: string;
  config: {
    timeoutMs: number; fakerLocale: string; fakerSeed: number | null;
    agentAllowRequests: boolean; agentBlockedEnvironments: string[]; agentAllowedHosts: string[];
  };
}

const DEFAULTS: AgentConfig = {
  environment: process.env.HTTP_EXPLORER_ENV,
  config: {
    timeoutMs: 30000, fakerLocale: 'en', fakerSeed: null,
    agentAllowRequests: true, agentBlockedEnvironments: ['prod*'], agentAllowedHosts: ['localhost', '127.0.0.1'],
  },
};

async function bridge<T>(method: 'GET' | 'POST', route: string, body?: unknown): Promise<{ status: number; data: T } | undefined> {
  if (!BRIDGE) return undefined;
  try {
    const res = await fetch(BRIDGE + route, {
      method,
      headers: { 'Content-Type': 'application/json', 'x-bridge-token': TOKEN },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, data: (await res.json()) as T };
  } catch {
    return undefined; // extension not running: fall back to standalone behaviour
  }
}

async function state(): Promise<AgentConfig> {
  const r = await bridge<AgentConfig>('GET', '/state');
  return r?.status === 200 ? r.data : DEFAULTS;
}

async function writeFile(abs: string, text: string): Promise<void> {
  const r = await bridge<{ error?: string }>('POST', '/write', { file: abs, text });
  if (r) {
    if (r.status !== 200) throw new Error(r.data.error ?? `Write failed (${r.status})`);
    return;
  }
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, text, 'utf8');
}

const text = (t: string) => ({ content: [{ type: 'text' as const, text: t }] });
const fail = (t: string) => ({ content: [{ type: 'text' as const, text: t }], isError: true });

function secretsFor(abs: string, env?: string): string[] {
  const envs = loadEnvironments(path.dirname(abs), ROOT);
  const vars = envs.variables(env);
  return [...envs.secretKeys].map((k) => vars[k]).filter(Boolean);
}

function describeRequest(r: ResolvedRequest, secrets: string[]): string {
  const lines = [`${r.method} ${r.url}`, ...redactHeaders(r.headers).map((h) => `${h.key}: ${h.value}`)];
  const body = typeof r.body === 'string' ? r.body : r.bodyPreview;
  if (body) lines.push('', body.length > MAX_BODY ? body.slice(0, MAX_BODY) + '\n… (truncated)' : body);
  return redactText(lines.join('\n'), secrets);
}

function describeScripts(res: SendResult): string {
  const s = res.scripts;
  if (!s) return '';
  const lines: string[] = [];
  if (s.tests.length) {
    lines.push(`Tests: ${s.tests.filter((t) => t.passed).length}/${s.tests.length} passed`);
    for (const t of s.tests) lines.push(`  ${t.passed ? '✓' : '✗'} ${t.name}${t.error ? ` — ${t.error}` : ''}`);
  }
  if (s.error) lines.push(`Post-response script error: ${s.error}`);
  if (s.logs.length) lines.push('Console:', ...s.logs.slice(0, 50).map((l) => `  ${l}`));
  return lines.length ? `\n\n${lines.join('\n')}` : '';
}

function describeResult(res: SendResult, secrets: string[]): string {
  if (res.error) return `Request failed: ${res.error}\n\nSent:\n${describeRequest(res.request, secrets)}${redactText(describeScripts(res), secrets)}`;
  const r = res.response!;
  if (res.stream) {
    const log = res.stream.map((e) => `${new Date(e.at).toISOString().slice(11, 23)} ${e.kind === 'message' ? (e.dir === 'out' ? '→' : '←') : e.kind}${e.meta && !e.meta.system ? ' ' + JSON.stringify(e.meta) : ''} ${e.data ?? ''}`);
    let body = log.join('\n');
    if (body.length > MAX_BODY) body = body.slice(0, MAX_BODY) + `\n… (truncated)`;
    return redactText(`Stream closed · ${r.statusText} · ${r.timeMs} ms\n\n${body}${describeScripts(res)}`, secrets);
  }
  const head = [`HTTP ${r.status} ${r.statusText} · ${r.timeMs} ms · ${r.size} bytes`, ...redactHeaders(r.headers).map((h) => `${h.key}: ${h.value}`)];
  let body = r.parsedBody !== undefined ? JSON.stringify(r.parsedBody, null, 2) : r.body;
  if (r.imageBase64) body = `<image ${r.contentType}>`;
  if (body.length > MAX_BODY) body = body.slice(0, MAX_BODY) + `\n… (truncated, ${body.length} chars total)`;
  return redactText(`${head.join('\n')}\n\n${body}${describeScripts(res)}`, secrets);
}

async function load(file: string) {
  const abs = safeResolve(ROOT, file);
  const content = await fs.readFile(abs, 'utf8');
  return { abs, content, parsed: parseHttpFile(content) };
}

function locate(parsed: ReturnType<typeof parseHttpFile>, request: string): number {
  const idx = findRequestIndex(parsed, request);
  if (idx < 0 || idx >= parsed.requests.length) {
    throw new Error(`Request "${request}" not found. Available: ${parsed.requests.map((r) => r.metaName ?? `#${r.index}`).join(', ')}`);
  }
  return idx;
}

const server = new McpServer({ name: 'http-explorer', version: '0.1.0' });

server.registerTool('list_http_files', {
  title: 'List .http files',
  description: 'List .http/.rest request files in the workspace.',
  inputSchema: {},
  annotations: { readOnlyHint: true },
}, async () => {
  const files = await listHttpFiles(ROOT);
  return text(files.length ? files.join('\n') : 'No .http files found. Use create_request to make one.');
});

server.registerTool('list_requests', {
  title: 'List requests in a file',
  description: 'List requests (index, name, method, URL) in a .http file. Use the name or index with other tools.',
  inputSchema: { file: z.string().describe('Path relative to the workspace root') },
  annotations: { readOnlyHint: true },
}, async ({ file }) => {
  try {
    const { parsed } = await load(file);
    const rows = parsed.requests.map((r) => `#${r.index}\t${r.metaName ?? '(unnamed)'}\t${r.method} ${r.url}${r.protocol ? `\t[${r.protocol} stream]` : ''}`);
    const globals = parsed.globals.variables.map((v) => `@${v.name} = ${v.value}`);
    return text([...(globals.length ? ['File variables:', ...globals, ''] : []), 'Requests:', ...rows].join('\n'));
  } catch (e: any) { return fail(e.message); }
});

server.registerTool('get_request', {
  title: 'Get request source',
  description: 'Return the raw .http text of one request (by name or index).',
  inputSchema: { file: z.string(), request: z.string().describe('Request name (# @name) or index') },
  annotations: { readOnlyHint: true },
}, async ({ file, request }) => {
  try {
    const { content, parsed } = await load(file);
    const r = parsed.requests[locate(parsed, request)];
    return text(content.split(/\r?\n/).slice(r.range.start, r.range.end + 1).join('\n'));
  } catch (e: any) { return fail(e.message); }
});

server.registerTool('list_environments', {
  title: 'List environments',
  description: 'List environment names and their variable keys (values are not shown).',
  inputSchema: { file: z.string().optional().describe('A .http file, to include environments next to it') },
  annotations: { readOnlyHint: true },
}, async ({ file }) => {
  const dir = file ? path.dirname(safeResolve(ROOT, file)) : ROOT;
  const envs = loadEnvironments(dir, ROOT);
  const s = await state();
  const lines = envs.names.map((n) => `${n}${n === s.environment ? ' (selected)' : ''}: ${Object.keys(envs.variables(n)).join(', ')}`);
  return text(lines.length ? lines.join('\n') : 'No environments. Add http-client.env.json or .env.<name> files.');
});

server.registerTool('preview_request', {
  title: 'Preview resolved request',
  description: 'Resolve variables, scripts and {{ fake.* }} for a request without sending it. Secrets are redacted.',
  inputSchema: { file: z.string(), request: z.string(), environment: z.string().optional() },
  annotations: { readOnlyHint: true },
}, async ({ file, request, environment }) => {
  try {
    const { abs, content, parsed } = await load(file);
    const s = await state();
    const env = environment ?? s.environment;
    const r = await previewRequest({ filePath: abs, text: content, index: locate(parsed, request), envName: env, rootDir: ROOT, store, fakerLocale: s.config.fakerLocale, fakerSeed: s.config.fakerSeed });
    return text(describeRequest(r, secretsFor(abs, env)));
  } catch (e: any) { return fail(e.message); }
});

server.registerTool('generate_code', {
  title: 'Generate client code for a request',
  description:
    'Turn a request into a code snippet. Targets: ' + CODE_TARGETS.map((t) => `${t.id} (${t.language} ${t.client})`).join(', ') + '. ' +
    'mode "template" keeps {{variables}} as written; "resolved" substitutes them (secrets are always redacted).',
  inputSchema: {
    file: z.string(),
    request: z.string(),
    target: z.string().describe('Target id, e.g. python-requests, node-axios, c-libcurl'),
    mode: z.enum(['template', 'resolved']).optional(),
    environment: z.string().optional(),
  },
  annotations: { readOnlyHint: true },
}, async ({ file, request, target, mode, environment }) => {
  try {
    const { abs, content, parsed } = await load(file);
    const index = locate(parsed, request);
    if ((mode ?? 'template') === 'template') return text(generateCode(templateCodeRequest(parsed.requests[index]), target));
    const s = await state();
    const env = environment ?? s.environment;
    const r = await previewRequest({ filePath: abs, text: content, index, envName: env, rootDir: ROOT, store, fakerLocale: s.config.fakerLocale, fakerSeed: s.config.fakerSeed });
    const code = resolvedCodeRequest(r);
    return text(redactText(generateCode({ ...code, headers: redactHeaders(code.headers) }, target), secretsFor(abs, env)));
  } catch (e: any) { return fail(e.message); }
});

server.registerTool('run_request', {
  title: 'Send a request',
  description:
    'Send one request from a .http file and return status, headers and body (truncated, secrets redacted). ' +
    'Named responses are kept, so later requests can use {{name.field}}. ' +
    'Non-GET requests to hosts outside the allowlist need confirm=true, which you may only set after the user agreed.',
  inputSchema: {
    file: z.string(),
    request: z.string(),
    environment: z.string().optional(),
    confirm: z.boolean().optional().describe('Set true only after the user explicitly approved sending this request'),
    durationMs: z.number().int().min(100).max(60000).optional().describe('Streaming requests (WS, SSE, GRPC, MQTT, AMQP): how long to listen before closing. Default 5000.'),
  },
  annotations: { readOnlyHint: false, openWorldHint: true },
}, async ({ file, request, environment, confirm, durationMs }) => {
  try {
    const { abs, content, parsed } = await load(file);
    const s = await state();
    const env = environment ?? s.environment;
    if (!s.config.agentAllowRequests) return fail('Sending requests from agents is disabled (httpExplorer.agent.allowRequests).');
    if (env && s.config.agentBlockedEnvironments.some((p) => matchesPattern(env, p))) {
      return fail(`Environment "${env}" is blocked for agents (httpExplorer.agent.blockedEnvironments). Ask the user to send it from the UI.`);
    }
    const index = locate(parsed, request);
    const opts = { filePath: abs, text: content, index, envName: env, rootDir: ROOT, store, fakerLocale: s.config.fakerLocale, fakerSeed: s.config.fakerSeed, timeoutMs: s.config.timeoutMs };
    const preview = await previewRequest(opts);
    const host = (() => { try { return new URL(preview.url).hostname; } catch { return ''; } })();
    const safeMethod = ['GET', 'HEAD', 'OPTIONS', 'SSE'].includes(preview.method);
    if (!safeMethod && !s.config.agentAllowedHosts.includes(host) && !confirm) {
      return text(`Confirmation needed: this ${preview.method} request goes to ${host}, which is not in the allowlist.\n` +
        `Show this to the user and call run_request again with confirm=true only if they agree.\n\n${describeRequest(preview, secretsFor(abs, env))}`);
    }
    const result = await runRequest({ ...opts, streamDurationMs: parsed.requests[index].protocol ? durationMs ?? 5000 : undefined });
    await bridge('POST', '/result', { file: abs, index, result });
    return text(describeResult(result, secretsFor(abs, env)));
  } catch (e: any) { return fail(e.message); }
});

server.registerTool('create_request', {
  title: 'Create a request',
  description:
    'Append a request to a .http file (the file is created if missing). Provide either `http` (raw request text in .http syntax) ' +
    'or method/url/headers/body. Use {{variables}} and {{ fake.* }} instead of hard-coded secrets or test data.',
  inputSchema: {
    file: z.string(),
    http: z.string().optional().describe('Raw request block, e.g. "# @name login\\nPOST {{host}}/login\\nContent-Type: application/json\\n\\n{...}"'),
    name: z.string().optional(),
    method: z.string().optional(),
    url: z.string().optional(),
    headers: z.record(z.string()).optional(),
    body: z.string().optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false },
}, async ({ file, http, name, method, url, headers, body }) => {
  try {
    const abs = safeResolve(ROOT, file);
    if (!/\.(http|rest)$/.test(abs)) return fail('File must end with .http or .rest');
    let existing = '';
    try { existing = await fs.readFile(abs, 'utf8'); } catch { /* new file */ }
    const block = (http ?? newRequestText({ name, method, url, headers: Object.entries(headers ?? {}).map(([key, value]) => ({ key, value: String(value) })), body })).trim();
    if (!parseHttpFile(block).requests.length) return fail('The request text has no request line (e.g. "GET https://…").');
    const sep = existing.trim() ? `${existing.endsWith('\n') ? '' : '\n'}\n###\n` : '';
    const next = `${existing}${sep}${block}\n`;
    await writeFile(abs, next);
    const count = parseHttpFile(next).requests.length;
    return text(`Added request #${count - 1} to ${file}.`);
  } catch (e: any) { return fail(e.message); }
});

server.registerTool('update_request', {
  title: 'Update a request',
  description: 'Replace one request block (by name or index) with new raw .http text. Get the current text with get_request first.',
  inputSchema: { file: z.string(), request: z.string(), http: z.string().describe('The complete new request block') },
  annotations: { readOnlyHint: false, destructiveHint: true },
}, async ({ file, request, http }) => {
  try {
    const { abs, content, parsed } = await load(file);
    const r = parsed.requests[locate(parsed, request)];
    if (!parseHttpFile(http).requests.length) return fail('The new text has no request line.');
    const lines = content.split(/\r?\n/);
    const block = http.trim().split(/\r?\n/);
    const trailingBlank = r.range.end + 1 < lines.length ? [''] : [];
    lines.splice(r.range.start, r.range.end - r.range.start + 1, ...block, ...trailingBlank);
    await writeFile(abs, lines.join(content.includes('\r\n') ? '\r\n' : '\n'));
    return text(`Updated request "${request}" in ${file}.`);
  } catch (e: any) { return fail(e.message); }
});

server.registerTool('generate_from_openapi', {
  title: 'Generate .http from OpenAPI',
  description: 'Create a .http file with one request per operation from an OpenAPI/Swagger spec (JSON or YAML file in the workspace). Bodies use {{ fake.* }} placeholders.',
  inputSchema: { spec: z.string().describe('Spec path relative to the workspace root'), out: z.string().describe('Output .http path') },
  annotations: { readOnlyHint: false, destructiveHint: false },
}, async ({ spec, out }) => {
  try {
    const src = await fs.readFile(safeResolve(ROOT, spec), 'utf8');
    const http = openApiToHttp(await parseSpec(src));
    await writeFile(safeResolve(ROOT, out), http);
    return text(`Wrote ${parseHttpFile(http).requests.length} requests to ${out}.`);
  } catch (e: any) { return fail(e.message); }
});

async function main() {
  await server.connect(new StdioServerTransport());
}

main().catch((e) => {
  console.error('http-explorer MCP server failed:', e);
  process.exit(1);
});
