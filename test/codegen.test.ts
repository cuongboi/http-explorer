// Code export: every target renders for common request shapes, escaping is safe,
// and the snippets that can run on this machine actually reach a local server intact.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as http from 'node:http';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { CODE_TARGETS, generateCode, templateCodeRequest, resolvedCodeRequest, type CodeRequest } from '../src/core/codegen';
import { parseHttpFile } from '../src/core/parser';

const TRICKY = 'O\'Brien "quoted" \\ back $HOME `tick` #{x} ${y} – ünïcode ✓\nline2\ttab';

const json: CodeRequest = {
  method: 'POST',
  url: 'https://api.example.com/users?x=1&y=two',
  headers: [{ key: 'Content-Type', value: 'application/json' }, { key: 'Authorization', value: 'Bearer abc.def' }],
  body: JSON.stringify({ name: TRICKY, ok: true, n: null, tags: ['a', 1.5] }, null, 2),
};
const get: CodeRequest = { method: 'GET', url: '{{host}}/users/{{id}}', headers: [{ key: 'Accept', value: 'application/json' }] };
const form: CodeRequest = { method: 'PUT', url: 'http://localhost:3000/form', headers: [{ key: 'Content-Type', value: 'application/x-www-form-urlencoded' }], body: 'a=1&b=x%20y' };
const custom: CodeRequest = { method: 'PROPFIND', url: 'https://dav.example.com/', headers: [], body: '<x/>' };
const binary: CodeRequest = { method: 'POST', url: 'https://x.test/upload', headers: [{ key: 'Content-Type', value: 'image/png' }], binary: true };

test('every target renders every request shape', () => {
  for (const t of CODE_TARGETS) {
    for (const r of [json, get, form, custom, binary]) {
      const code = generateCode(r, t.id);
      assert.ok(code.trim().length > 20, `${t.id} ${r.method}`);
      assert.ok(code.includes(r.url.split('?')[0].replace(/^https?:\/\//, '').split('/')[0]) || t.id === 'python-http-client', `${t.id} mentions host`);
    }
  }
  assert.throws(() => generateCode(get, 'cobol'), /Unknown code target "cobol"/);
});

test('idiomatic output for common clients', () => {
  const py = generateCode(json, 'python-requests');
  assert.match(py, /requests\.post\(url, json=payload, headers=headers\)/);
  assert.match(py, /"ok": True,\n {4}"n": None/);
  assert.match(generateCode(custom, 'python-requests'), /requests\.request\("PROPFIND", url/);
  assert.match(generateCode(form, 'python-requests'), /"b": "x y"/);

  const axios = generateCode(json, 'node-axios');
  assert.match(axios, /import axios from 'axios';/);
  assert.match(axios, /data: \{\n {4}"name":/);

  assert.match(generateCode(json, 'js-fetch'), /body: JSON\.stringify\(\{/);
  assert.match(generateCode(form, 'js-fetch'), /new URLSearchParams\(\{\n {4}'a': '1',\n {4}'b': 'x y'\n {2}\}\)/);
  assert.match(generateCode(json, 'node-fetch'), /^import fetch from 'node-fetch';/);
  assert.match(generateCode(json, 'c-libcurl'), /curl_slist_append\(headers, "Authorization: Bearer abc\.def"\)/);
  assert.match(generateCode(json, 'csharp-httpclient'), /MediaTypeHeaderValue\.Parse\("application\/json"\)/);
  assert.doesNotMatch(generateCode(json, 'csharp-httpclient'), /TryAddWithoutValidation\("Content-Type"/);
  assert.match(generateCode(json, 'powershell-irm'), /-ContentType 'application\/json'/);
  assert.match(generateCode(custom, 'powershell-irm'), /-CustomMethod 'PROPFIND'/);
  assert.match(generateCode(json, 'php-guzzle'), /'json' => \[/);
  assert.match(generateCode(get, 'go-native'), /http\.NewRequest\("GET", "\{\{host\}\}\/users\/\{\{id\}\}", nil\)/);
  assert.match(generateCode(binary, 'shell-curl'), /--data-binary '@path\/to\/file'/);
  assert.match(generateCode(json, 'php-laravel'), /Http::withHeaders\(\[\n {4}'Authorization' => 'Bearer abc\.def',\n\]\)->post\('https:\/\/api\.example\.com\/users\?x=1&y=two', \[/);
  assert.match(generateCode(form, 'php-laravel'), /asForm\(\)->put\(/);
  assert.match(generateCode(json, 'powershell-iwr'), /Invoke-WebRequest -Uri/);
  assert.match(generateCode(json, 'powershell-iwr'), /\$response\.Content/);
  assert.match(generateCode(json, 'dart-http'), /http\.Request\('POST', Uri\.parse\('https:\/\/api\.example\.com\/users\?x=1&y=two'\)\)/);
  assert.ok(generateCode({ ...get, body: 'cost $5' , method: 'POST' }, 'dart-http').includes("'cost \\$5'"), 'Dart escapes $');
  assert.match(generateCode(json, 'r-httr'), /add_headers\(`Content-Type` = "application\/json"/);
  assert.match(generateCode(custom, 'clojure-clj-http'), /:method :propfind/);
  assert.match(generateCode(json, 'objc-nsurlsession'), /request\.HTTPMethod = @"POST";/);
  assert.match(generateCode(json, 'ocaml-cohttp'), /Cohttp\.Code\.method_of_string "POST"/);
});

test('string escaping per language', () => {
  const t: CodeRequest = { method: 'POST', url: 'https://x.test', headers: [{ key: 'X-Note', value: TRICKY }], body: TRICKY };
  // Shell single quotes: ' becomes '\''
  assert.ok(generateCode(t, 'shell-curl').includes(`O'\\''Brien`));
  // PowerShell: ' doubled
  assert.ok(generateCode(t, 'powershell-irm').includes(`O''Brien`));
  // Kotlin: $ must be escaped inside "..."
  assert.ok(generateCode(t, 'kotlin-okhttp').includes('\\$HOME'));
  // Swift / Rust: \u{...} style is only used for control chars; newline is \n
  assert.ok(generateCode({ ...t, body: 'a\u0001b' }, 'swift-urlsession').includes('a\\u{1}b'));
  // C: control chars become octal escapes
  assert.ok(generateCode({ ...t, body: 'a\u0001b' }, 'c-libcurl').includes('a\\001b'));
  // Go: raw string unless it contains a backtick
  assert.match(generateCode({ ...t, body: '{"a":"b"}' }, 'go-native'), /strings\.NewReader\(`\{"a":"b"\}`\)/);
  assert.ok(generateCode(t, 'go-native').includes('strings.NewReader("O\'Brien \\"quoted\\" \\\\ back $HOME `tick`'));
  // Rust raw string
  assert.match(generateCode({ ...t, body: '{"a":1}' }, 'rust-reqwest'), /\.body\(r#"\{"a":1\}"#\)/);
  // Ruby/PHP single quotes do not interpolate #{x} / $HOME
  assert.ok(generateCode(t, 'ruby-nethttp').includes(`'O\\'Brien "quoted" \\\\ back $HOME \`tick\` #{x}`));
});

test('template vs resolved request builders', () => {
  const req = parseHttpFile('POST {{host}}/a\nContent-Type: application/json\n# X-Off: 1\n...spread\n\n{"id": "{{id}}"}\n').requests[0];
  const t = templateCodeRequest(req);
  assert.deepEqual(t.headers.map((h) => h.key), ['Content-Type']);
  assert.equal(t.url, '{{host}}/a');
  assert.equal(t.body, '{"id": "{{id}}"}');
  const r = resolvedCodeRequest({ method: 'POST', url: 'u', headers: [], body: new Uint8Array([1]), bodyPreview: '<binary>' });
  assert.equal(r.binary, true);
  assert.equal(r.body, undefined);
});

// ---------------------------------------------------------------- run real snippets

let server: http.Server;
let base = '';
const received: { method?: string; url?: string; headers: http.IncomingHttpHeaders; body: string }[] = [];
let dir = '';

before(async () => {
  server = http.createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    received.push({ method: req.method, url: req.url, headers: req.headers, body });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end('{"ok":true}');
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}`;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hx-codegen-'));
});
after(() => server.close());

const has = (cmd: string, args: string[] = ['--version']) => spawnSync(cmd, args, { stdio: 'ignore' }).status === 0;

function live(): CodeRequest {
  return {
    method: 'POST',
    url: `${base}/echo?q=1`,
    headers: [{ key: 'Content-Type', value: 'application/json' }, { key: 'X-Note', value: `it's "fine"` }],
    body: JSON.stringify({ name: TRICKY, n: 1 }),
  };
}

// Snippets run in a child process asynchronously: a blocking spawnSync would stop the server from answering.
function execAsync(cmd: string, args: (f: string) => string[]) {
  return (file: string) => new Promise<void>((resolve, reject) => {
    const p = spawn(cmd, args(file), { stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    const t = setTimeout(() => { p.kill(); reject(new Error(`${cmd} timed out`)); }, 20000);
    p.on('close', (code) => { clearTimeout(t); code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}: ${err}`)); });
  });
}

async function runLive(target: string, ext: string, cmd: string, args: (f: string) => string[]) {
  received.length = 0;
  const file = path.join(dir, `${target.replace(/\W/g, '_')}.${ext}`);
  fs.writeFileSync(file, generateCode(live(), target));
  await execAsync(cmd, args)(file);
  const got = received[0];
  assert.ok(got, `${target}: server received nothing`);
  assert.equal(got.method, 'POST');
  assert.equal(got.url, '/echo?q=1');
  assert.equal(got.headers['x-note'], `it's "fine"`);
  assert.deepEqual(JSON.parse(got.body), { name: TRICKY, n: 1 }, `${target}: body survives escaping`);
}

test('live: cURL snippet', { skip: !has('curl') }, async () => {
  await runLive('shell-curl', 'sh', 'sh', (f) => [f]);
});

test('live: Node fetch snippet', async () => {
  await runLive('js-fetch', 'mjs', process.execPath, (f) => [f]);
});

test('live: Node http/https snippet', async () => {
  await runLive('node-http', 'mjs', process.execPath, (f) => [f]);
});

test('live: Python http.client snippet', { skip: !has('python3') }, async () => {
  await runLive('python-http-client', 'py', 'python3', (f) => [f]);
});

test('live: Python requests snippet', { skip: !has('python3', ['-c', 'import requests']) }, async () => {
  await runLive('python-requests', 'py', 'python3', (f) => [f]);
});

test('live: Python HTTPX snippet', { skip: !has('python3', ['-c', 'import httpx']) }, async () => {
  await runLive('python-httpx', 'py', 'python3', (f) => [f]);
});

test('live: wget snippet', { skip: !has('wget') }, async () => {
  await runLive('shell-wget', 'sh', 'sh', (f) => [f]);
});

test('live: Go snippet', { skip: !has('go', ['version']) }, async () => {
  await runLive('go-native', 'go', 'go', (f) => ['run', f]);
});

test('live: PHP cURL snippet', { skip: !has('php', ['-m']) || !execFileSync('php', ['-m']).toString().includes('curl') }, async () => {
  await runLive('php-curl', 'php', 'php', (f) => [f]);
});

test('live: Ruby snippet', { skip: !has('ruby') }, async () => {
  await runLive('ruby-nethttp', 'rb', 'ruby', (f) => [f]);
});

test('live: C libcurl snippet compiles and runs', { skip: !has('cc') || !has('curl-config') }, async () => {
  received.length = 0;
  const src = path.join(dir, 'snippet.c');
  const bin = path.join(dir, 'snippet');
  fs.writeFileSync(src, generateCode(live(), 'c-libcurl'));
  const libs = execFileSync('curl-config', ['--libs']).toString().trim().split(/\s+/);
  const cflags = execFileSync('curl-config', ['--cflags']).toString().trim().split(/\s+/).filter(Boolean);
  await execAsync('cc', () => [...cflags, src, '-o', bin, ...libs])(src);
  await execAsync(bin, () => [])(bin);
  assert.deepEqual(JSON.parse(received[0].body), { name: TRICKY, n: 1 });
  assert.equal(received[0].headers['x-note'], `it's "fine"`);
});
