import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as http from 'node:http';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { ResponseStore, runRequest, previewRequest } from '../src/core/runner';
import { parseHttpFile } from '../src/core/parser';

let server: http.Server;
let base = '';
let dir = '';

before(async () => {
  server = http.createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    if (req.url === '/login') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': 'sid=1' });
      return res.end(JSON.stringify({ token: 'tok-123', user: { id: 7 } }));
    }
    if (req.url === '/slow') return setTimeout(() => res.end('late'), 2000);
    res.writeHead(201, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ method: req.method, url: req.url, headers: req.headers, body }));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}`;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hx-'));
  fs.writeFileSync(path.join(dir, 'http-client.env.json'), JSON.stringify({ $shared: { base }, dev: { tenant: 'acme' } }));
  fs.writeFileSync(path.join(dir, '.env.dev'), 'API_KEY=secret-key-42\n');
  fs.writeFileSync(path.join(dir, 'payload.json'), '{ "tenant": "{{tenant}}" }');
  fs.writeFileSync(path.join(dir, 'hello.txt'), 'hello file');
});

after(() => server.close());

const FILE = `@prefix = /api

###
# @name login
POST {{base}}/login
Content-Type: application/json

{ "user": "a" }

###
# @name items
{{ exports.stamp = 'S-' + (2 * 21); }}
GET {{base}}{{prefix}}/items?tenant={{tenant}}&stamp={{stamp}}
Authorization: Bearer {{login.token}}
X-Key: {{API_KEY}}
# X-Disabled: nope

###
# @name importBody
POST {{base}}/import
Content-Type: application/json

<@ ./payload.json

###
# @name upload
POST {{base}}/upload
Content-Type: multipart/form-data; boundary=B

--B
Content-Disposition: form-data; name="f"; filename="hello.txt"

< ./hello.txt
--B--

###
# @name slow
GET {{base}}/slow
`;

test('end-to-end: env, named responses, scripts, imports, multipart, timeout', async () => {
  const filePath = path.join(dir, 'api.http');
  fs.writeFileSync(filePath, FILE);
  const store = new ResponseStore();
  const opts = { filePath, text: FILE, envName: 'dev', rootDir: dir, store };
  const f = parseHttpFile(FILE);
  assert.equal(f.requests.length, 5);

  // Using a named response before it exists reports the missing variable clearly
  await assert.rejects(previewRequest({ ...opts, index: 1 }), /Unresolved variable: login\.token/);

  const login = await runRequest({ ...opts, index: 0 });
  assert.equal(login.error, undefined);
  assert.equal(login.response!.status, 200);

  const items = await runRequest({ ...opts, index: 1 });
  const echo = items.response!.parsedBody as any;
  assert.equal(echo.url, '/api/items?tenant=acme&stamp=S-42');
  assert.equal(echo.headers.authorization, 'Bearer tok-123');
  assert.equal(echo.headers['x-key'], 'secret-key-42');
  assert.equal(echo.headers['x-disabled'], undefined);

  const imp = await runRequest({ ...opts, index: 2 });
  assert.deepEqual(JSON.parse((imp.response!.parsedBody as any).body), { tenant: 'acme' });

  const up = await runRequest({ ...opts, index: 3 });
  assert.match((up.response!.parsedBody as any).body, /hello file/);

  const slow = await runRequest({ ...opts, index: 4, timeoutMs: 300 });
  assert.match(slow.error!, /timed out after 300 ms/);
});
