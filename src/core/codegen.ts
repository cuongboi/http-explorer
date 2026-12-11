import type { HttpRequestModel, ResolvedRequest } from './model';
import { STREAMING_METHODS } from './model';

// Request -> code snippet in many languages/clients. Pure and browser-safe (no Node APIs),
// shared by the extension, the webview and the MCP server.

export interface CodeRequest {
  method: string;
  url: string;
  headers: { key: string; value: string }[];
  /** Text body. A binary body is passed as `binary: true` and shown as a placeholder. */
  body?: string;
  binary?: boolean;
}

export interface CodeTarget {
  id: string;
  /** Group label in the UI. */
  language: string;
  /** Library / client name. */
  client: string;
  /** VS Code languageId for "Open in editor". */
  languageId: string;
}

export const CODE_TARGETS: CodeTarget[] = [
  { id: 'shell-curl', language: 'Shell', client: 'cURL', languageId: 'shellscript' },
  { id: 'shell-httpie', language: 'Shell', client: 'HTTPie', languageId: 'shellscript' },
  { id: 'shell-wget', language: 'Shell', client: 'Wget', languageId: 'shellscript' },
  { id: 'js-fetch', language: 'JavaScript', client: 'fetch', languageId: 'javascript' },
  { id: 'js-axios', language: 'JavaScript', client: 'Axios', languageId: 'javascript' },
  { id: 'node-fetch', language: 'Node.js', client: 'node-fetch', languageId: 'javascript' },
  { id: 'node-axios', language: 'Node.js', client: 'Axios', languageId: 'javascript' },
  { id: 'node-undici', language: 'Node.js', client: 'undici', languageId: 'javascript' },
  { id: 'node-http', language: 'Node.js', client: 'http / https', languageId: 'javascript' },
  { id: 'python-requests', language: 'Python', client: 'Requests', languageId: 'python' },
  { id: 'python-httpx', language: 'Python', client: 'HTTPX', languageId: 'python' },
  { id: 'python-http-client', language: 'Python', client: 'http.client', languageId: 'python' },
  { id: 'c-libcurl', language: 'C', client: 'libcurl', languageId: 'c' },
  { id: 'csharp-httpclient', language: 'C#', client: 'HttpClient', languageId: 'csharp' },
  { id: 'go-native', language: 'Go', client: 'net/http', languageId: 'go' },
  { id: 'java-httpclient', language: 'Java', client: 'HttpClient', languageId: 'java' },
  { id: 'java-okhttp', language: 'Java', client: 'OkHttp', languageId: 'java' },
  { id: 'kotlin-okhttp', language: 'Kotlin', client: 'OkHttp', languageId: 'kotlin' },
  { id: 'php-curl', language: 'PHP', client: 'cURL', languageId: 'php' },
  { id: 'php-guzzle', language: 'PHP', client: 'Guzzle', languageId: 'php' },
  { id: 'php-laravel', language: 'PHP', client: 'Laravel HTTP Client', languageId: 'php' },
  { id: 'ruby-nethttp', language: 'Ruby', client: 'Net::HTTP', languageId: 'ruby' },
  { id: 'rust-reqwest', language: 'Rust', client: 'reqwest', languageId: 'rust' },
  { id: 'swift-urlsession', language: 'Swift', client: 'URLSession', languageId: 'swift' },
  { id: 'powershell-irm', language: 'PowerShell', client: 'Invoke-RestMethod', languageId: 'powershell' },
  { id: 'powershell-iwr', language: 'PowerShell', client: 'Invoke-WebRequest', languageId: 'powershell' },
  { id: 'objc-nsurlsession', language: 'Objective-C', client: 'NSURLSession', languageId: 'objective-c' },
  { id: 'ocaml-cohttp', language: 'OCaml', client: 'Cohttp', languageId: 'ocaml' },
  { id: 'dart-http', language: 'Dart', client: 'http', languageId: 'dart' },
  { id: 'clojure-clj-http', language: 'Clojure', client: 'clj-http', languageId: 'clojure' },
  { id: 'r-httr', language: 'R', client: 'httr', languageId: 'r' },
];

export const DEFAULT_TARGET = 'shell-curl';

// ---------------------------------------------------------------- escaping

/** Double-quoted literal valid in JS, Python, Go, Java, C#. */
const dq = (s: string) => JSON.stringify(s);
const sq = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r')}'`;
const shq = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
/** Single-quoted PHP/Ruby literal (newlines may stay literal). */
const phpq = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const psq = (s: string) => `'${s.replace(/'/g, "''")}'`;

function escapeWith(s: string, ctrl: (code: number) => string): string {
  let out = '"';
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (ch === '"') out += '\\"';
    else if (ch === '\\') out += '\\\\';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else if (c < 0x20 || c === 0x7f) out += ctrl(c);
    else out += ch;
  }
  return out + '"';
}
const cq = (s: string) => escapeWith(s, (c) => `\\${c.toString(8).padStart(3, '0')}`);
const swiftq = (s: string) => escapeWith(s, (c) => `\\u{${c.toString(16)}}`);
const rustq = swiftq;
const kotlinq = (s: string) => escapeWith(s, (c) => `\\u${c.toString(16).padStart(4, '0')}`).replace(/\$/g, '\\$');

/** Go raw string when possible (readable JSON), else an interpreted literal. */
const goq = (s: string) => (!s.includes('`') && !/[\r\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s) ? `\`${s}\`` : dq(s));

// ---------------------------------------------------------------- body analysis

type Body =
  | { kind: 'none' }
  | { kind: 'json'; text: string; value: unknown }
  | { kind: 'form'; text: string; fields: [string, string][] }
  | { kind: 'text'; text: string }
  | { kind: 'binary' };

const BINARY_NOTE = '<binary file body: read it from disk>';

function headerOf(r: CodeRequest, key: string): string | undefined {
  return r.headers.find((h) => h.key.toLowerCase() === key)?.value;
}

function analyze(r: CodeRequest): Body {
  if (r.binary) return { kind: 'binary' };
  const text = r.body ?? '';
  if (!text.trim()) return { kind: 'none' };
  const ct = (headerOf(r, 'content-type') ?? '').toLowerCase();
  if (ct.includes('json') || (!ct && /^\s*[[{]/.test(text))) {
    try {
      return { kind: 'json', text, value: JSON.parse(text) };
    } catch { /* templates or invalid JSON: send as text */ }
  }
  if (ct.startsWith('application/x-www-form-urlencoded')) {
    const decode = (s: string) => {
      try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch { return s; }
    };
    const fields = text.split('&').filter(Boolean).map((p): [string, string] => {
      const eq = p.indexOf('=');
      return eq < 0 ? [decode(p), ''] : [decode(p.slice(0, eq)), decode(p.slice(eq + 1))];
    });
    return { kind: 'form', text, fields };
  }
  return { kind: 'text', text };
}

const bodyText = (b: Body) => (b.kind === 'json' || b.kind === 'form' || b.kind === 'text' ? b.text : b.kind === 'binary' ? BINARY_NOTE : '');
const hasBody = (b: Body) => b.kind !== 'none';

const indentLines = (s: string, pad: string) => s.split('\n').map((l, i) => (i === 0 ? l : pad + l)).join('\n');

/** Python literal for a JSON value. */
function pyLit(v: unknown, level = 0): string {
  const pad = '    '.repeat(level + 1);
  const end = '    '.repeat(level);
  if (v === null) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'string') return dq(v);
  if (Array.isArray(v)) {
    if (!v.length) return '[]';
    return `[\n${v.map((x) => pad + pyLit(x, level + 1)).join(',\n')}\n${end}]`;
  }
  const entries = Object.entries(v as Record<string, unknown>);
  if (!entries.length) return '{}';
  return `{\n${entries.map(([k, x]) => `${pad}${dq(k)}: ${pyLit(x, level + 1)}`).join(',\n')}\n${end}}`;
}

/** PHP array literal for a JSON value. */
function phpLit(v: unknown, level = 0): string {
  const pad = '  '.repeat(level + 1);
  const end = '  '.repeat(level);
  if (v === null) return 'null';
  if (typeof v === 'boolean' || typeof v === 'number') return String(v);
  if (typeof v === 'string') return phpq(v);
  if (Array.isArray(v)) return v.length ? `[\n${v.map((x) => pad + phpLit(x, level + 1)).join(',\n')}\n${end}]` : '[]';
  const entries = Object.entries(v as Record<string, unknown>);
  return entries.length ? `[\n${entries.map(([k, x]) => `${pad}${phpq(k)} => ${phpLit(x, level + 1)}`).join(',\n')}\n${end}]` : '[]';
}

function splitUrl(url: string): { secure: boolean; host: string; path: string } {
  const m = /^(?:(https?):\/\/)?([^/?#]*)(.*)$/i.exec(url)!;
  return { secure: (m[1] ?? 'https').toLowerCase() === 'https', host: m[2], path: m[3] || '/' };
}

const stdMethod = (m: string) => ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].includes(m);
const cap = (m: string) => m.charAt(0) + m.slice(1).toLowerCase();

function contentType(r: CodeRequest): string | undefined {
  return headerOf(r, 'content-type');
}
const withoutContentType = (r: CodeRequest) => r.headers.filter((h) => h.key.toLowerCase() !== 'content-type');

// ---------------------------------------------------------------- generators

type Gen = (r: CodeRequest, b: Body) => string;

const curl: Gen = (r, b) => {
  const parts = [`curl --request ${r.method}`, `--url ${shq(r.url)}`];
  for (const h of r.headers) parts.push(`--header ${shq(`${h.key}: ${h.value}`)}`);
  if (b.kind === 'binary') parts.push(`--data-binary '@path/to/file'`);
  else if (hasBody(b)) parts.push(`--data ${shq(bodyText(b))}`);
  return parts.join(' \\\n  ');
};

const httpie: Gen = (r, b) => {
  const parts = [`http`];
  if (b.kind === 'binary') parts.push(`${r.method} ${shq(r.url)}`);
  else if (hasBody(b)) parts.push(`--raw ${shq(bodyText(b))}`, `${r.method} ${shq(r.url)}`);
  else parts.push(`${r.method} ${shq(r.url)}`);
  for (const h of r.headers) parts.push(shq(`${h.key}:${h.value}`));
  const cmd = parts.join(' \\\n  ');
  return b.kind === 'binary' ? `${cmd} \\\n  < path/to/file` : cmd;
};

const wget: Gen = (r, b) => {
  const parts = ['wget --quiet', `--method ${r.method}`];
  for (const h of r.headers) parts.push(`--header ${shq(`${h.key}: ${h.value}`)}`);
  if (b.kind === 'binary') parts.push(`--body-file path/to/file`);
  else if (hasBody(b)) parts.push(`--body-data ${shq(bodyText(b))}`);
  parts.push('--output-document -', shq(r.url));
  return parts.join(' \\\n  ');
};

function jsHeaders(r: CodeRequest, pad: string): string {
  if (!r.headers.length) return '{}';
  return `{\n${r.headers.map((h) => `${pad}  ${sq(h.key)}: ${sq(h.value)}`).join(',\n')}\n${pad}}`;
}

function jsBody(b: Body, pad: string, style: 'fetch' | 'axios'): string | undefined {
  switch (b.kind) {
    case 'none': return undefined;
    case 'json': return style === 'axios' ? indentLines(JSON.stringify(b.value, null, 2), pad) : `JSON.stringify(${indentLines(JSON.stringify(b.value, null, 2), pad)})`;
    case 'form': return `new URLSearchParams({\n${b.fields.map(([k, v]) => `${pad}  ${sq(k)}: ${sq(v)}`).join(',\n')}\n${pad}})`;
    case 'text': return sq(b.text);
    case 'binary': return `await readFile('path/to/file') /* ${BINARY_NOTE} */`;
  }
}

const fetchGen = (importLine: string): Gen => (r, b) => {
  const opts = [`  method: ${sq(r.method)}`];
  if (r.headers.length) opts.push(`  headers: ${jsHeaders(r, '  ')}`);
  const body = jsBody(b, '  ', 'fetch');
  if (body) opts.push(`  body: ${body}`);
  const lines = [];
  if (importLine) lines.push(importLine, '');
  if (b.kind === 'binary') lines.push(`import { readFile } from 'node:fs/promises';`, '');
  lines.push(
    `const response = await fetch(${sq(r.url)}, {\n${opts.join(',\n')}\n});`,
    '',
    'console.log(response.status);',
    'console.log(await response.text());',
  );
  return lines.join('\n');
};

const axiosGen: Gen = (r, b) => {
  const opts = [`  method: ${sq(r.method)}`, `  url: ${sq(r.url)}`];
  if (r.headers.length) opts.push(`  headers: ${jsHeaders(r, '  ')}`);
  const body = jsBody(b, '  ', 'axios');
  if (body) opts.push(`  data: ${body}`);
  const lines = [`import axios from 'axios';`];
  if (b.kind === 'binary') lines.push(`import { readFile } from 'node:fs/promises';`);
  lines.push(
    '',
    `const { status, data } = await axios.request({\n${opts.join(',\n')}\n});`,
    '',
    'console.log(status);',
    'console.log(data);',
  );
  return lines.join('\n');
};

const undiciGen: Gen = (r, b) => {
  const opts = [`  method: ${sq(r.method)}`];
  if (r.headers.length) opts.push(`  headers: ${jsHeaders(r, '  ')}`);
  const body = jsBody(b, '  ', 'fetch');
  if (body) opts.push(`  body: ${b.kind === 'form' ? `${body}.toString()` : body}`);
  const lines = [`import { request } from 'undici';`];
  if (b.kind === 'binary') lines.push(`import { readFile } from 'node:fs/promises';`);
  lines.push(
    '',
    `const { statusCode, body } = await request(${sq(r.url)}, {\n${opts.join(',\n')}\n});`,
    '',
    'console.log(statusCode);',
    'console.log(await body.text());',
  );
  return lines.join('\n');
};

const nodeHttpGen: Gen = (r, b) => {
  const { secure } = splitUrl(r.url);
  const mod = secure ? 'https' : 'http';
  const lines = [`import ${mod} from 'node:${mod}';`];
  if (b.kind === 'binary') lines.push(`import { readFileSync } from 'node:fs';`);
  lines.push('');
  const opts = [`  method: ${sq(r.method)}`];
  if (r.headers.length) opts.push(`  headers: ${jsHeaders(r, '  ')}`);
  lines.push(
    `const req = ${mod}.request(${sq(r.url)}, {\n${opts.join(',\n')}\n}, (res) => {`,
    `  let data = '';`,
    `  res.setEncoding('utf8');`,
    `  res.on('data', (chunk) => (data += chunk));`,
    `  res.on('end', () => {`,
    `    console.log(res.statusCode);`,
    `    console.log(data);`,
    `  });`,
    `});`,
    '',
    `req.on('error', console.error);`,
  );
  if (b.kind === 'json') lines.push(`req.write(JSON.stringify(${JSON.stringify(b.value, null, 2)}));`);
  else if (b.kind === 'binary') lines.push(`req.write(readFileSync('path/to/file'));`);
  else if (hasBody(b)) lines.push(`req.write(${sq(bodyText(b))});`);
  lines.push('req.end();');
  return lines.join('\n');
};

function pyHeaders(r: CodeRequest): string {
  return r.headers.length ? `{\n${r.headers.map((h) => `    ${dq(h.key)}: ${dq(h.value)}`).join(',\n')}\n}` : '{}';
}

const pyGen = (lib: 'requests' | 'httpx'): Gen => (r, b) => {
  const lines = [`import ${lib}`, '', `url = ${dq(r.url)}`];
  const args = ['url'];
  if (b.kind === 'json') {
    lines.push(`payload = ${pyLit(b.value)}`);
    args.push('json=payload');
  } else if (b.kind === 'form') {
    lines.push(`payload = {\n${b.fields.map(([k, v]) => `    ${dq(k)}: ${dq(v)}`).join(',\n')}\n}`);
    args.push('data=payload');
  } else if (b.kind === 'text') {
    lines.push(`payload = ${dq(b.text)}`);
    args.push(lib === 'httpx' ? 'content=payload' : 'data=payload.encode("utf-8")');
  } else if (b.kind === 'binary') {
    lines.push(`payload = open("path/to/file", "rb").read()`);
    args.push(lib === 'httpx' ? 'content=payload' : 'data=payload');
  }
  if (r.headers.length) {
    lines.push(`headers = ${pyHeaders(r)}`);
    args.push('headers=headers');
  }
  const direct = stdMethod(r.method) && (lib === 'requests' || !hasBody(b) || !['GET', 'HEAD', 'OPTIONS', 'DELETE'].includes(r.method));
  const call = direct ? `${lib}.${r.method.toLowerCase()}(${args.join(', ')})` : `${lib}.request(${dq(r.method)}, ${args.join(', ')})`;
  lines.push('', `response = ${call}`, '', 'print(response.status_code)', 'print(response.text)');
  return lines.join('\n');
};

const pyHttpClient: Gen = (r, b) => {
  const u = splitUrl(r.url);
  const lines = ['import http.client'];
  if (b.kind === 'json') lines.push('import json');
  lines.push('', `conn = http.client.${u.secure ? 'HTTPSConnection' : 'HTTPConnection'}(${dq(u.host)})`);
  let payload = 'None';
  if (b.kind === 'json') { lines.push(`payload = json.dumps(${pyLit(b.value)})`); payload = 'payload'; }
  else if (b.kind === 'binary') { lines.push(`payload = open("path/to/file", "rb").read()`); payload = 'payload'; }
  else if (hasBody(b)) { lines.push(`payload = ${dq(bodyText(b))}`); payload = 'payload'; }
  lines.push(`headers = ${pyHeaders(r)}`);
  lines.push(
    '',
    `conn.request(${dq(r.method)}, ${dq(u.path)}, ${payload}, headers)`,
    'res = conn.getresponse()',
    '',
    'print(res.status)',
    'print(res.read().decode("utf-8"))',
  );
  return lines.join('\n');
};

const libcurl: Gen = (r, b) => {
  const lines = [
    '#include <stdio.h>',
    '#include <curl/curl.h>',
    '',
    'int main(void) {',
    '  CURL *curl = curl_easy_init();',
    '  if (!curl) return 1;',
    '',
    `  curl_easy_setopt(curl, CURLOPT_CUSTOMREQUEST, ${cq(r.method)});`,
    `  curl_easy_setopt(curl, CURLOPT_URL, ${cq(r.url)});`,
  ];
  if (r.method === 'HEAD') lines.push('  curl_easy_setopt(curl, CURLOPT_NOBODY, 1L);');
  lines.push('', '  struct curl_slist *headers = NULL;');
  for (const h of r.headers) lines.push(`  headers = curl_slist_append(headers, ${cq(`${h.key}: ${h.value}`)});`);
  lines.push('  curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headers);');
  if (b.kind === 'binary') lines.push(`  /* ${BINARY_NOTE}: set CURLOPT_POSTFIELDS / CURLOPT_POSTFIELDSIZE from the file */`);
  else if (hasBody(b)) lines.push('', `  curl_easy_setopt(curl, CURLOPT_POSTFIELDS, ${cq(bodyText(b))});`);
  lines.push(
    '',
    '  CURLcode res = curl_easy_perform(curl);',
    '  if (res != CURLE_OK) fprintf(stderr, "Request failed: %s\\n", curl_easy_strerror(res));',
    '',
    '  curl_slist_free_all(headers);',
    '  curl_easy_cleanup(curl);',
    '  return res == CURLE_OK ? 0 : 1;',
    '}',
  );
  return lines.join('\n');
};

const csharp: Gen = (r, b) => {
  const ct = contentType(r);
  const lines = [
    'using System.Net.Http.Headers;',
    '',
    'using var client = new HttpClient();',
    `using var request = new HttpRequestMessage(new HttpMethod(${dq(r.method)}), ${dq(r.url)});`,
  ];
  for (const h of withoutContentType(r)) lines.push(`request.Headers.TryAddWithoutValidation(${dq(h.key)}, ${dq(h.value)});`);
  if (b.kind === 'binary') lines.push(`request.Content = new ByteArrayContent(File.ReadAllBytes("path/to/file"));`);
  else if (hasBody(b)) lines.push(`request.Content = new StringContent(${dq(bodyText(b))});`);
  if (hasBody(b) && ct) lines.push(`request.Content.Headers.ContentType = MediaTypeHeaderValue.Parse(${dq(ct)});`);
  lines.push(
    '',
    'using var response = await client.SendAsync(request);',
    'Console.WriteLine((int)response.StatusCode);',
    'Console.WriteLine(await response.Content.ReadAsStringAsync());',
  );
  return lines.join('\n');
};

const goGen: Gen = (r, b) => {
  const imports = ['"fmt"', '"io"', '"net/http"'];
  if (b.kind === 'binary') imports.push('"os"');
  else if (hasBody(b)) imports.push('"strings"');
  const lines = ['package main', '', 'import (', ...imports.sort().map((i) => `\t${i}`), ')', '', 'func main() {'];
  let bodyVar = 'nil';
  if (b.kind === 'binary') {
    lines.push('\tbody, err := os.Open("path/to/file")', '\tif err != nil {', '\t\tpanic(err)', '\t}', '\tdefer body.Close()', '');
    bodyVar = 'body';
  } else if (hasBody(b)) {
    lines.push(`\tbody := strings.NewReader(${goq(bodyText(b))})`, '');
    bodyVar = 'body';
  }
  lines.push(`\treq, err := http.NewRequest(${dq(r.method)}, ${dq(r.url)}, ${bodyVar})`, '\tif err != nil {', '\t\tpanic(err)', '\t}');
  for (const h of r.headers) lines.push(`\treq.Header.Add(${dq(h.key)}, ${dq(h.value)})`);
  lines.push(
    '',
    '\tres, err := http.DefaultClient.Do(req)',
    '\tif err != nil {',
    '\t\tpanic(err)',
    '\t}',
    '\tdefer res.Body.Close()',
    '',
    '\tdata, _ := io.ReadAll(res.Body)',
    '\tfmt.Println(res.Status)',
    '\tfmt.Println(string(data))',
    '}',
  );
  return lines.join('\n');
};

const JAVA_RESTRICTED = new Set(['host', 'connection', 'content-length', 'expect', 'upgrade']);

const javaHttpClient: Gen = (r, b) => {
  const lines = [
    'import java.net.URI;',
    'import java.net.http.HttpClient;',
    'import java.net.http.HttpRequest;',
    'import java.net.http.HttpResponse;',
  ];
  if (b.kind === 'binary') lines.push('import java.nio.file.Path;');
  lines.push('', 'HttpRequest request = HttpRequest.newBuilder()', `    .uri(URI.create(${dq(r.url)}))`);
  for (const h of r.headers) if (!JAVA_RESTRICTED.has(h.key.toLowerCase())) lines.push(`    .header(${dq(h.key)}, ${dq(h.value)})`);
  const publisher = b.kind === 'binary'
    ? 'HttpRequest.BodyPublishers.ofFile(Path.of("path/to/file"))'
    : hasBody(b) ? `HttpRequest.BodyPublishers.ofString(${dq(bodyText(b))})` : 'HttpRequest.BodyPublishers.noBody()';
  lines.push(
    `    .method(${dq(r.method)}, ${publisher})`,
    '    .build();',
    '',
    'HttpResponse<String> response = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString());',
    'System.out.println(response.statusCode());',
    'System.out.println(response.body());',
  );
  return lines.join('\n');
};

const javaOkHttp: Gen = (r, b) => {
  const ct = contentType(r);
  const lines = ['OkHttpClient client = new OkHttpClient();', ''];
  let body = 'null';
  if (hasBody(b)) {
    lines.push(`MediaType mediaType = ${ct ? `MediaType.parse(${dq(ct)})` : 'null'};`);
    lines.push(b.kind === 'binary'
      ? 'RequestBody body = RequestBody.create(new java.io.File("path/to/file"), mediaType);'
      : `RequestBody body = RequestBody.create(${dq(bodyText(b))}, mediaType);`);
    body = 'body';
  } else if (!['GET', 'HEAD'].includes(r.method)) {
    lines.push('RequestBody body = RequestBody.create(new byte[0], null);');
    body = 'body';
  }
  lines.push('Request request = new Request.Builder()', `    .url(${dq(r.url)})`, `    .method(${dq(r.method)}, ${body})`);
  for (const h of r.headers) lines.push(`    .addHeader(${dq(h.key)}, ${dq(h.value)})`);
  lines.push(
    '    .build();',
    '',
    'try (Response response = client.newCall(request).execute()) {',
    '  System.out.println(response.code());',
    '  System.out.println(response.body().string());',
    '}',
  );
  return lines.join('\n');
};

const kotlinOkHttp: Gen = (r, b) => {
  const ct = contentType(r);
  const lines = [
    'import okhttp3.MediaType.Companion.toMediaTypeOrNull',
    'import okhttp3.OkHttpClient',
    'import okhttp3.Request',
    'import okhttp3.RequestBody.Companion.asRequestBody',
    'import okhttp3.RequestBody.Companion.toRequestBody',
    '',
    'val client = OkHttpClient()',
  ];
  const media = ct ? `${kotlinq(ct)}.toMediaTypeOrNull()` : 'null';
  let body = 'null';
  if (b.kind === 'binary') { lines.push(`val body = java.io.File("path/to/file").asRequestBody(${media})`); body = 'body'; }
  else if (hasBody(b)) { lines.push(`val body = ${kotlinq(bodyText(b))}.toRequestBody(${media})`); body = 'body'; }
  else if (!['GET', 'HEAD'].includes(r.method)) { lines.push('val body = ByteArray(0).toRequestBody(null)'); body = 'body'; }
  lines.push('val request = Request.Builder()', `    .url(${kotlinq(r.url)})`, `    .method(${kotlinq(r.method)}, ${body})`);
  for (const h of r.headers) lines.push(`    .addHeader(${kotlinq(h.key)}, ${kotlinq(h.value)})`);
  lines.push(
    '    .build()',
    '',
    'client.newCall(request).execute().use { response ->',
    '    println(response.code)',
    '    println(response.body?.string())',
    '}',
  );
  return lines.join('\n');
};

const phpCurl: Gen = (r, b) => {
  const opts = [
    `  CURLOPT_URL => ${phpq(r.url)},`,
    '  CURLOPT_RETURNTRANSFER => true,',
    `  CURLOPT_CUSTOMREQUEST => ${phpq(r.method)},`,
  ];
  if (b.kind === 'binary') opts.push(`  CURLOPT_POSTFIELDS => file_get_contents('path/to/file'),`);
  else if (hasBody(b)) opts.push(`  CURLOPT_POSTFIELDS => ${phpq(bodyText(b))},`);
  if (r.headers.length) opts.push(`  CURLOPT_HTTPHEADER => [\n${r.headers.map((h) => `    ${phpq(`${h.key}: ${h.value}`)},`).join('\n')}\n  ],`);
  return [
    '<?php',
    '',
    '$curl = curl_init();',
    `curl_setopt_array($curl, [\n${opts.join('\n')}\n]);`,
    '',
    '$response = curl_exec($curl);',
    '$status = curl_getinfo($curl, CURLINFO_RESPONSE_CODE);',
    '$error = curl_error($curl);',
    'curl_close($curl);',
    '',
    'echo $error ?: $status . PHP_EOL . $response;',
  ].join('\n');
};

const phpGuzzle: Gen = (r, b) => {
  const opts: string[] = [];
  if (r.headers.length) opts.push(`  'headers' => [\n${r.headers.map((h) => `    ${phpq(h.key)} => ${phpq(h.value)},`).join('\n')}\n  ],`);
  if (b.kind === 'json') opts.push(`  'json' => ${indentLines(phpLit(b.value), '  ')},`);
  else if (b.kind === 'form') opts.push(`  'form_params' => [\n${b.fields.map(([k, v]) => `    ${phpq(k)} => ${phpq(v)},`).join('\n')}\n  ],`);
  else if (b.kind === 'binary') opts.push(`  'body' => fopen('path/to/file', 'r'),`);
  else if (hasBody(b)) opts.push(`  'body' => ${phpq(bodyText(b))},`);
  return [
    '<?php',
    '',
    "require 'vendor/autoload.php';",
    '',
    '$client = new \\GuzzleHttp\\Client();',
    `$response = $client->request(${phpq(r.method)}, ${phpq(r.url)}${opts.length ? `, [\n${opts.join('\n')}\n]` : ''});`,
    '',
    'echo $response->getStatusCode(), PHP_EOL;',
    'echo $response->getBody();',
  ].join('\n');
};

const rubyGen: Gen = (r, b) => {
  const lines = ["require 'uri'", "require 'net/http'", '', `url = URI(${phpq(r.url)})`, '', 'http = Net::HTTP.new(url.host, url.port)', "http.use_ssl = url.scheme == 'https'", ''];
  if (stdMethod(r.method)) lines.push(`request = Net::HTTP::${cap(r.method)}.new(url)`);
  else lines.push(`request = Net::HTTPGenericRequest.new(${phpq(r.method)}, ${hasBody(b)}, true, url.request_uri)`);
  for (const h of r.headers) lines.push(`request[${phpq(h.key)}] = ${phpq(h.value)}`);
  if (b.kind === 'binary') lines.push(`request.body = File.binread('path/to/file')`);
  else if (hasBody(b)) lines.push(`request.body = ${phpq(bodyText(b))}`);
  lines.push('', 'response = http.request(request)', 'puts response.code', 'puts response.read_body');
  return lines.join('\n');
};

const rustGen: Gen = (r, b) => {
  const method = stdMethod(r.method) ? `reqwest::Method::${r.method}` : `reqwest::Method::from_bytes(${rustq(r.method)}.as_bytes())?`;
  const lines = [
    '#[tokio::main]',
    'async fn main() -> Result<(), Box<dyn std::error::Error>> {',
    '    let client = reqwest::Client::new();',
    '    let response = client',
    `        .request(${method}, ${rustq(r.url)})`,
  ];
  for (const h of r.headers) lines.push(`        .header(${rustq(h.key)}, ${rustq(h.value)})`);
  if (b.kind === 'binary') lines.push('        .body(std::fs::read("path/to/file")?)');
  else if (hasBody(b)) {
    const t = bodyText(b);
    lines.push(`        .body(${t.includes('"#') ? rustq(t) : `r#"${t}"#`})`);
  }
  lines.push(
    '        .send()',
    '        .await?;',
    '',
    '    println!("{}", response.status());',
    '    println!("{}", response.text().await?);',
    '    Ok(())',
    '}',
  );
  return lines.join('\n');
};

const swiftGen: Gen = (r, b) => {
  const lines = ['import Foundation', '', `var request = URLRequest(url: URL(string: ${swiftq(r.url)})!)`, `request.httpMethod = ${swiftq(r.method)}`];
  for (const h of r.headers) lines.push(`request.setValue(${swiftq(h.value)}, forHTTPHeaderField: ${swiftq(h.key)})`);
  if (b.kind === 'binary') lines.push('request.httpBody = try Data(contentsOf: URL(fileURLWithPath: "path/to/file"))');
  else if (hasBody(b)) lines.push(`request.httpBody = Data(${swiftq(bodyText(b))}.utf8)`);
  lines.push(
    '',
    'let (data, response) = try await URLSession.shared.data(for: request)',
    'print((response as! HTTPURLResponse).statusCode)',
    'print(String(decoding: data, as: UTF8.self))',
  );
  return lines.join('\n');
};

const powershell: Gen = (r, b) => {
  const ct = contentType(r);
  const headers = withoutContentType(r);
  const lines: string[] = [];
  const args = [`-Uri ${psq(r.url)}`, stdMethod(r.method) ? `-Method ${cap(r.method)}` : `-CustomMethod ${psq(r.method)}`];
  if (headers.length) {
    lines.push(`$headers = @{\n${headers.map((h) => `  ${psq(h.key)} = ${psq(h.value)}`).join('\n')}\n}`);
    args.push('-Headers $headers');
  }
  if (ct && hasBody(b)) args.push(`-ContentType ${psq(ct)}`);
  if (b.kind === 'binary') args.push(`-InFile 'path/to/file'`);
  else if (hasBody(b)) {
    lines.push(`$body = ${psq(bodyText(b))}`);
    args.push('-Body $body');
  }
  lines.push(`$response = Invoke-RestMethod ${args.join(' `\n  ')}`, '$response | ConvertTo-Json -Depth 10');
  return lines.join('\n');
};


const phpLaravel: Gen = (r, b) => {
  const lines = ['<?php', '', 'use Illuminate\\Support\\Facades\\Http;', ''];
  let chain = '$response = Http::';
  const parts: string[] = [];
  const headers = withoutContentType(r);
  if (headers.length) parts.push(`withHeaders([\n${headers.map((h) => `    ${phpq(h.key)} => ${phpq(h.value)},`).join('\n')}\n])`);
  const ct = contentType(r);
  const m = r.method.toLowerCase();
  if (b.kind === 'json') {
    if (stdMethod(r.method)) parts.push(`${m}(${phpq(r.url)}, ${phpLit(b.value)})`);
    else parts.push(`withBody(json_encode(${phpLit(b.value)}), 'application/json')`, `send(${phpq(r.method)}, ${phpq(r.url)})`);
  }
  else if (b.kind === 'form') parts.push(`asForm()`, `${m}(${phpq(r.url)}, [\n${b.fields.map(([k, v]) => `    ${phpq(k)} => ${phpq(v)},`).join('\n')}\n])`);
  else if (b.kind === 'binary') parts.push(`withBody(file_get_contents('path/to/file'), ${phpq(ct ?? 'application/octet-stream')})`, `send(${phpq(r.method)}, ${phpq(r.url)})`);
  else if (hasBody(b)) parts.push(`withBody(${phpq(bodyText(b))}, ${phpq(ct ?? 'text/plain')})`, `send(${phpq(r.method)}, ${phpq(r.url)})`);
  else parts.push(stdMethod(r.method) ? `${m}(${phpq(r.url)})` : `send(${phpq(r.method)}, ${phpq(r.url)})`);
  chain += parts.join('->');
  lines.push(chain + ';', '', 'echo $response->status(), PHP_EOL;', 'echo $response->body();');
  return lines.join('\n');
};

const powershellIwr: Gen = (r, b) => powershell(r, b)
  .replace('Invoke-RestMethod', 'Invoke-WebRequest')
  .replace('$response | ConvertTo-Json -Depth 10', '$response.StatusCode\n$response.Content');

const objc: Gen = (r, b) => {
  const lines = ['#import <Foundation/Foundation.h>', '', `NSURL *url = [NSURL URLWithString:@${cq(r.url)}];`,
    'NSMutableURLRequest *request = [NSMutableURLRequest requestWithURL:url];', `request.HTTPMethod = @${cq(r.method)};`];
  for (const h of r.headers) lines.push(`[request setValue:@${cq(h.value)} forHTTPHeaderField:@${cq(h.key)}];`);
  if (b.kind === 'binary') lines.push('request.HTTPBody = [NSData dataWithContentsOfFile:@"path/to/file"];');
  else if (hasBody(b)) lines.push(`request.HTTPBody = [@${cq(bodyText(b))} dataUsingEncoding:NSUTF8StringEncoding];`);
  lines.push('',
    'NSURLSessionDataTask *task = [[NSURLSession sharedSession] dataTaskWithRequest:request',
    '    completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {',
    '  if (error) { NSLog(@"%@", error); return; }',
    '  NSLog(@"%ld", (long)((NSHTTPURLResponse *)response).statusCode);',
    '  NSLog(@"%@", [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding]);',
    '}];',
    '[task resume];');
  return lines.join('\n');
};

const ocaml: Gen = (r, b) => {
  const lines = ['open Lwt.Syntax', 'open Cohttp_lwt_unix', '', 'let () =', `  let uri = Uri.of_string ${cq(r.url)} in`];
  lines.push(`  let headers = Cohttp.Header.of_list [${r.headers.map((h) => `(${cq(h.key)}, ${cq(h.value)})`).join('; ')}] in`);
  const body = b.kind === 'binary' ? '(* ' + BINARY_NOTE + ' *) Cohttp_lwt.Body.empty' : hasBody(b) ? `Cohttp_lwt.Body.of_string ${cq(bodyText(b))}` : 'Cohttp_lwt.Body.empty';
  lines.push(`  let body = ${body} in`,
    '  Lwt_main.run (',
    `    let* resp, body = Client.call ~headers ~body (Cohttp.Code.method_of_string ${cq(r.method)}) uri in`,
    '    let* text = Cohttp_lwt.Body.to_string body in',
    '    Printf.printf "%d\\n%s\\n" (Cohttp.Code.code_of_status (Response.status resp)) text;',
    '    Lwt.return_unit)');
  return lines.join('\n');
};

const dart: Gen = (r, b) => {
  const lines = ["import 'package:http/http.dart' as http;"];
  if (b.kind === 'binary') lines.push("import 'dart:io';");
  lines.push('', 'void main() async {', `  final request = http.Request(${sq(r.method)}, Uri.parse(${sq(r.url)}));`);
  if (r.headers.length) lines.push(`  request.headers.addAll({\n${r.headers.map((h) => `    ${sq(h.key)}: ${sq(h.value)},`).join('\n')}\n  });`);
  if (b.kind === 'binary') lines.push("  request.bodyBytes = await File('path/to/file').readAsBytes();");
  else if (hasBody(b)) lines.push(`  request.body = ${sq(bodyText(b)).replace(/\$/g, '\\$')};`);
  lines.push('', '  final response = await http.Response.fromStream(await request.send());', '  print(response.statusCode);', '  print(response.body);', '}');
  return lines.join('\n');
};

const clojure: Gen = (r, b) => {
  const opts: string[] = [];
  if (r.headers.length) opts.push(`:headers {${r.headers.map((h) => `${dq(h.key)} ${dq(h.value)}`).join(`\n${' '.repeat(41)}`)}}`);
  if (b.kind === 'binary') opts.push(':body (clojure.java.io/file "path/to/file")');
  else if (hasBody(b)) opts.push(`:body ${dq(bodyText(b))}`);
  return [
    "(require '[clj-http.client :as client])",
    '',
    `(def response (client/request {:method :${r.method.toLowerCase()}`,
    `                               :url ${dq(r.url)}${opts.length ? '\n                               ' + opts.join('\n                               ') : ''}}))`,
    '',
    '(println (:status response))',
    '(println (:body response))',
  ].join('\n');
};

const rHttr: Gen = (r, b) => {
  const args = [dq(r.url)];
  if (r.headers.length) args.push(`add_headers(${r.headers.map((h) => `${/^[A-Za-z.][\w.]*$/.test(h.key) ? h.key : '`' + h.key + '`'} = ${dq(h.value)}`).join(', ')})`);
  if (b.kind === 'binary') args.push('body = upload_file("path/to/file")');
  else if (hasBody(b)) args.push(`body = ${dq(bodyText(b))}`);
  return [
    'library(httr)',
    '',
    `response <- VERB(${dq(r.method)}, ${args.join(',\n  ')})`,
    '',
    'print(status_code(response))',
    'cat(content(response, "text", encoding = "UTF-8"))',
  ].join('\n');
};

const GENERATORS: Record<string, Gen> = {
  'shell-curl': curl,
  'shell-httpie': httpie,
  'shell-wget': wget,
  'js-fetch': fetchGen(''),
  'js-axios': axiosGen,
  'node-fetch': fetchGen(`import fetch from 'node-fetch';`),
  'node-axios': axiosGen,
  'node-undici': undiciGen,
  'node-http': nodeHttpGen,
  'python-requests': pyGen('requests'),
  'python-httpx': pyGen('httpx'),
  'python-http-client': pyHttpClient,
  'c-libcurl': libcurl,
  'csharp-httpclient': csharp,
  'go-native': goGen,
  'java-httpclient': javaHttpClient,
  'java-okhttp': javaOkHttp,
  'kotlin-okhttp': kotlinOkHttp,
  'php-curl': phpCurl,
  'php-guzzle': phpGuzzle,
  'php-laravel': phpLaravel,
  'ruby-nethttp': rubyGen,
  'rust-reqwest': rustGen,
  'swift-urlsession': swiftGen,
  'powershell-irm': powershell,
  'powershell-iwr': powershellIwr,
  'objc-nsurlsession': objc,
  'ocaml-cohttp': ocaml,
  'dart-http': dart,
  'clojure-clj-http': clojure,
  'r-httr': rHttr,
};

export function findTarget(id: string): CodeTarget | undefined {
  return CODE_TARGETS.find((t) => t.id === id);
}

/** Generates a code snippet for `r`. Throws for an unknown target id. */
export function generateCode(r: CodeRequest, target: string): string {
  if (STREAMING_METHODS.includes(r.method.toUpperCase())) throw new Error(`Code snippets are not available for ${r.method.toUpperCase()} requests`);
  const gen = GENERATORS[target];
  if (!gen) throw new Error(`Unknown code target "${target}". Available: ${CODE_TARGETS.map((t) => t.id).join(', ')}`);
  const req: CodeRequest = { ...r, method: r.method.toUpperCase(), headers: r.headers.filter((h) => h.key) };
  return gen(req, analyze(req)) + '\n';
}

/** The request as written in the file: `{{variables}}` stay as they are. */
export function templateCodeRequest(req: HttpRequestModel): CodeRequest {
  return {
    method: req.method,
    url: req.url,
    headers: req.headers.filter((h) => h.raw === undefined && !h.disabled && h.key && !h.key.startsWith('...')),
    body: req.body || undefined,
  };
}

/** The request after variables, scripts and fake data were resolved. */
export function resolvedCodeRequest(r: ResolvedRequest): CodeRequest {
  const binary = r.body instanceof Uint8Array;
  return {
    method: r.method,
    url: r.url,
    headers: r.headers,
    body: typeof r.body === 'string' ? r.body : binary ? undefined : r.bodyPreview,
    binary,
  };
}
