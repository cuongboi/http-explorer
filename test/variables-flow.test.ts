// Variables flowing between requests and between .http files:
// post-response scripts, named responses, setGlobal, @import, @ref, pre-request scripts.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as http from 'node:http';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { ResponseStore, runRequest, type RunOptions } from '../src/core/runner';
import { parseHttpFile } from '../src/core/parser';
import type { SendResult } from '../src/core/model';

let server: http.Server;
let base = '';
let dir = '';
let logins = 0;

before(async () => {
  server = http.createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    if (req.url === '/login') {
      logins++;
      res.writeHead(200, { 'Content-Type': 'application/json', 'X-Request-Id': 'r-1' });
      return res.end(JSON.stringify({ token: `tok-${logins}`, user: { id: 7, name: 'Ada' } }));
    }
    // Echo what we received, so tests can check the headers that were sent.
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ url: req.url, method: req.method, headers: req.headers, body }));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}`;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hx-vars-'));
});

after(() => server.close());

function write(name: string, text: string): string {
  const p = path.join(dir, name);
  fs.writeFileSync(p, text.replaceAll('BASE', base));
  return p;
}

/** Sends request `name` from `file` and returns the result. */
async function send(store: ResponseStore, file: string, name: string, extra: Partial<RunOptions> = {}): Promise<SendResult> {
  const text = fs.readFileSync(file, 'utf8');
  const index = parseHttpFile(text).requests.findIndex((r) => r.metaName === name);
  assert.ok(index >= 0, `request ${name} in ${path.basename(file)}`);
  return runRequest({ filePath: file, text, index, store, timeoutMs: 5000, ...extra });
}

const echoed = (r: SendResult) => r.response?.parsedBody as { headers: Record<string, string>; url: string; body: string };

test('1. post-response setVar in request A is used by request B in the same file', async () => {
  const file = write('same-file.http', `
# @name login
POST BASE/login

> {%
  setVar('token', response.json.token);
  test('got a token', () => assert.ok(response.json.token));
%}

###
# @name me
GET BASE/me
Authorization: Bearer {{token}}
`);
  const store = new ResponseStore();
  const login = await send(store, file, 'login');
  assert.equal(login.error, undefined);
  assert.deepEqual(login.scripts?.tests, [{ name: 'got a token', passed: true }]);
  assert.equal(store.vars(file).token, `tok-${logins}`);

  const me = await send(store, file, 'me');
  assert.equal(echoed(me).headers.authorization, `Bearer tok-${logins}`);
});

test('2. named response: {{login.token}} in a later request', async () => {
  const file = write('named.http', `
# @name login
POST BASE/login

###
# @name profile
GET BASE/users/{{login.user.id}}
Authorization: Bearer {{login.token}}
`);
  const store = new ResponseStore();
  await send(store, file, 'login');
  const r = await send(store, file, 'profile');
  assert.equal(echoed(r).url, '/users/7');
  assert.equal(echoed(r).headers.authorization, `Bearer tok-${logins}`);
});

test('3. setGlobal in auth.http is visible from users.http', async () => {
  const auth = write('auth.http', `
# @name signIn
POST BASE/login

> {%
  setGlobal('globalToken', response.json.token);
  client.global.set('tenant', 'acme');
%}
`);
  const users = write('users.http', `
# @name list
GET BASE/users?tenant={{tenant}}
Authorization: Bearer {{globalToken}}
`);
  const store = new ResponseStore();
  await send(store, auth, 'signIn');
  const r = await send(store, users, 'list');
  assert.equal(r.error, undefined);
  assert.equal(echoed(r).headers.authorization, `Bearer tok-${logins}`);
  assert.equal(echoed(r).url, '/users?tenant=acme');
});

test('4a. @import + @ref sends the imported login first, then reuses it', async () => {
  write('shared.http', `
@apiBase = BASE

###
# @name login
POST {{apiBase}}/login
`);
  const orders = write('orders.http', `
# @import ./shared.http

###
# @name orders
# @ref login
GET {{apiBase}}/orders
Authorization: Bearer {{login.token}}
`);
  const store = new ResponseStore();
  const sent: string[] = [];
  const before = logins;
  const r = await send(store, orders, 'orders', { onResult: (f, i) => sent.push(`${path.basename(f)}#${i}`) });
  assert.equal(r.error, undefined);
  assert.equal(logins, before + 1, 'login was sent once, automatically');
  assert.deepEqual(sent, ['shared.http#0']);
  assert.equal(echoed(r).headers.authorization, `Bearer tok-${logins}`);

  // @ref does not resend when a response exists; @forceRef would.
  await send(store, orders, 'orders');
  assert.equal(logins, before + 1);
});

test('4b. @forceRef always resends; a missing ref name is a clear error', async () => {
  const file = write('force.http', `
# @name login
POST BASE/login

###
# @name again
# @forceRef login
GET BASE/x
Authorization: Bearer {{login.token}}

###
# @name broken
# @ref nope
GET BASE/x
`);
  const store = new ResponseStore();
  const before = logins;
  await send(store, file, 'again');
  await send(store, file, 'again');
  assert.equal(logins, before + 2);
  const broken = await send(store, file, 'broken');
  assert.match(broken.error ?? '', /@ref nope: no request named "nope"/);
});

test('4c. circular @ref across files is reported, not looped', async () => {
  write('cycle-a.http', `
# @import ./cycle-b.http

###
# @name a
# @ref b
GET BASE/a
`);
  write('cycle-b.http', `
# @import ./cycle-a.http

###
# @name b
# @ref a
GET BASE/b
`);
  const store = new ResponseStore();
  const r = await send(store, path.join(dir, 'cycle-a.http'), 'a');
  assert.match(r.error ?? '', /Circular @ref: a → b → a/);
});

test('5. pre-request setVar/exports are usable in the same request', async () => {
  const file = write('pre.http', `
# @name stamped
{{
  setVar('ts', 1700000000000);
  exports.sig = 'sig-' + getVar('ts');
  console.log('signing', getVar('ts'));
}}
GET BASE/stamp?ts={{ts}}
X-Signature: {{sig}}
`);
  const store = new ResponseStore();
  const r = await send(store, file, 'stamped');
  assert.equal(echoed(r).url, '/stamp?ts=1700000000000');
  assert.equal(echoed(r).headers['x-signature'], 'sig-1700000000000');
  assert.deepEqual(r.scripts?.logs, ['signing 1700000000000']);
  assert.equal(store.vars(file).ts, 1700000000000, 'setVar persists');
  assert.equal(store.vars(file).sig, undefined, 'exports in a pre-request script stay local');
});

test('6. unresolved {{token}} before anything was sent gives a clear error', async () => {
  const file = write('unresolved.http', `
# @name me
GET BASE/me
Authorization: Bearer {{token}}
`);
  const r = await send(new ResponseStore(), file, 'me');
  assert.match(r.error ?? '', /Unresolved variable: token/);
});

test('7. file vars do not leak between files, global vars do; clear() resets', async () => {
  const a = write('iso-a.http', `
# @name setA
GET BASE/a

> {%
  setVar('onlyA', 'a');
  setGlobal('everyone', 'g');
%}
`);
  const b = write('iso-b.http', `
# @name useOnlyA
GET BASE/b?v={{onlyA}}

###
# @name useGlobal
GET BASE/b?v={{everyone}}
`);
  const store = new ResponseStore();
  await send(store, a, 'setA');
  assert.match((await send(store, b, 'useOnlyA')).error ?? '', /Unresolved variable: onlyA/);
  assert.equal(echoed(await send(store, b, 'useGlobal')).url, '/b?v=g');

  store.clear(a);
  assert.deepEqual(store.vars(a), {});
  assert.equal(store.globalVars.everyone, 'g', 'clearing one file keeps globals');
  store.clear();
  assert.match((await send(store, b, 'useGlobal')).error ?? '', /Unresolved variable: everyone/);
});

test('post-response tests: failures, async tests and script errors keep the response', async () => {
  const file = write('tests.http', `
# @name checks
POST BASE/login

> {%
  test('status 200', () => assert.equal(response.status, 200));
  test('wrong status', () => assert.equal(response.status, 201));
  test('header', () => assert.equal(response.headers['x-request-id'], 'r-1'));
  test('async', async () => { await sleep(5); assert.ok(response.ok); });
  console.warn('done');
  undefinedFunction();
%}
`);
  const r = await send(new ResponseStore(), file, 'checks');
  assert.equal(r.response?.status, 200);
  assert.equal(r.error, undefined);
  const byName = Object.fromEntries((r.scripts?.tests ?? []).map((t) => [t.name, t.passed]));
  assert.deepEqual(byName, { 'status 200': true, 'wrong status': false, header: true, async: true });
  assert.match(r.scripts?.error ?? '', /undefinedFunction is not defined/);
  assert.deepEqual(r.scripts?.logs, ['[warn] done']);
});
