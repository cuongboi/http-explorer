// Parser/serializer round-trips for scripts and auth, and the auth helpers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHttpFile } from '../src/core/parser';
import { applyPatch, serializeRequest } from '../src/core/serializer';
import { readAuth, writeAuth, managedHeaderKeys, encodeBasicAuth, type AuthConfig } from '../src/core/auth';
import { resolveRequest } from '../src/core/executor';

const roundTrip = (text: string) => parseHttpFile(serializeRequest(parseHttpFile(text).requests[0]).join('\n')).requests[0];

test('pre-request script: parsed from the preamble, kept on round-trip', () => {
  const text = `# @name a\n{{\n  exports.x = 1;\n  setVar('y', 2);\n}}\nGET https://x.test/a\n`;
  const r = parseHttpFile(text).requests[0];
  assert.equal(r.preScript, `exports.x = 1;\nsetVar('y', 2);`);
  assert.equal(r.metaName, 'a');
  assert.equal(roundTrip(text).preScript, r.preScript);
});

test('single-line pre-request script is recognised', () => {
  const r = parseHttpFile(`{{ exports.stamp = 'S'; }}\nGET https://x.test\n`).requests[0];
  assert.equal(r.preScript, `exports.stamp = 'S';`);
});

test('multi-line > {% %} handler stays out of the body and becomes postScript', () => {
  const text = [
    'POST https://x.test/login',
    'Content-Type: application/json',
    '',
    '{ "a": 1 }',
    '',
    '?? status == 200',
    '> {%',
    '  test("ok", () => {',
    '    assert.equal(response.status, 200);',
    '  });',
    '  setVar("token", response.json.token);',
    '%}',
  ].join('\n');
  const r = parseHttpFile(text).requests[0];
  assert.equal(r.body, '{ "a": 1 }');
  assert.equal(r.postScript, 'test("ok", () => {\n  assert.equal(response.status, 200);\n});\nsetVar("token", response.json.token);');
  assert.deepEqual(r.trailer.slice(0, 1), ['?? status == 200']);
  const again = roundTrip(text);
  assert.equal(again.body, r.body);
  assert.equal(again.postScript, r.postScript);
});

test('patch scripts: insert, replace, remove; asserts survive', () => {
  const base = parseHttpFile('# @name a\nGET https://x.test\n\n?? status == 200\n').requests[0];
  let r = applyPatch(base, { preScript: 'exports.a = 1;', postScript: 'setVar("t", 1);' });
  let text = serializeRequest(r).join('\n');
  assert.match(text, /# @name a\n\{\{\nexports\.a = 1;\n\}\}\nGET https:\/\/x\.test/);
  assert.match(text, /\?\? status == 200\n> \{%\n {2}setVar\("t", 1\);\n%\}/);
  let parsed = parseHttpFile(text).requests[0];
  assert.equal(parsed.preScript, 'exports.a = 1;');
  assert.equal(parsed.postScript, 'setVar("t", 1);');

  r = applyPatch(parsed, { preScript: 'exports.a = 2;', postScript: 'console.log(1);' });
  parsed = parseHttpFile(serializeRequest(r).join('\n')).requests[0];
  assert.equal(parsed.preScript, 'exports.a = 2;');
  assert.equal(parsed.postScript, 'console.log(1);');

  r = applyPatch(parsed, { preScript: '', postScript: '' });
  text = serializeRequest(r).join('\n');
  assert.doesNotMatch(text, /\{\{|\{%/);
  assert.match(text, /\?\? status == 200/);
  assert.equal(parseHttpFile(text).requests[0].metaName, 'a');
});

const target = (headers: { key: string; value: string; disabled?: boolean }[], url = 'https://x.test/a', auth?: string) =>
  ({ url, headers, metadata: auth ? { auth } : {} });

test('readAuth detects each auth type', () => {
  assert.deepEqual(readAuth(target([])), { type: 'none' });
  assert.deepEqual(readAuth(target([{ key: 'Authorization', value: 'Bearer {{token}}' }])), { type: 'bearer', token: '{{token}}' });
  assert.deepEqual(readAuth(target([{ key: 'authorization', value: 'Basic {{u}}:{{p}}' }])), { type: 'basic', username: '{{u}}', password: '{{p}}' });
  assert.deepEqual(readAuth(target([{ key: 'Authorization', value: 'Basic alice secret' }])), { type: 'basic', username: 'alice', password: 'secret' });
  assert.deepEqual(readAuth(target([{ key: 'Authorization', value: `Basic ${Buffer.from('bob:pw').toString('base64')}` }])), { type: 'basic', username: 'bob', password: 'pw' });
  assert.deepEqual(readAuth(target([{ key: 'Authorization', value: 'Digest abc' }])), { type: 'custom', value: 'Digest abc' });
  assert.deepEqual(readAuth(target([{ key: 'Authorization', value: 'Bearer x', disabled: true }])), { type: 'none' });
  assert.deepEqual(readAuth(target([{ key: 'X-Key', value: '{{k}}' }], undefined, 'apikey header X-Key')), { type: 'apikey', in: 'header', key: 'X-Key', value: '{{k}}' });
  assert.deepEqual(readAuth(target([], 'https://x.test/a?api_key=123&b=2', 'apikey query api_key')), { type: 'apikey', in: 'query', key: 'api_key', value: '123' });
});

test('writeAuth switches types without leftovers and keeps header position', () => {
  const start = target([{ key: 'Accept', value: '*/*' }, { key: 'Authorization', value: 'Bearer a' }, { key: 'X-Trace', value: '1' }]);
  const basic = writeAuth(start, { type: 'basic', username: 'u', password: 'p' });
  assert.deepEqual(basic.headers.map((h) => h.key), ['Accept', 'Authorization', 'X-Trace']);
  assert.equal(basic.headers[1].value, 'Basic u:p');

  const key = writeAuth({ ...start, headers: basic.headers }, { type: 'apikey', in: 'header', key: 'X-API-Key', value: 'v' });
  assert.deepEqual(key.headers.map((h) => h.key), ['Accept', 'X-API-Key', 'X-Trace']);
  assert.equal(key.authMeta, 'apikey header X-API-Key');

  // Applying the same config to headers that already contain it is idempotent (no duplicates).
  const again = writeAuth({ url: start.url, headers: key.headers, metadata: {} }, { type: 'apikey', in: 'header', key: 'X-API-Key', value: 'v' });
  assert.deepEqual(again.headers.map((h) => h.key), ['Accept', 'X-API-Key', 'X-Trace']);

  const query = writeAuth({ url: start.url, headers: key.headers, metadata: { auth: key.authMeta! } }, { type: 'apikey', in: 'query', key: 'api_key', value: '{{k}}' });
  assert.deepEqual(query.headers.map((h) => h.key), ['Accept', 'X-Trace']);
  assert.equal(query.url, 'https://x.test/a?api_key={{k}}');

  const none = writeAuth({ url: query.url, headers: query.headers, metadata: { auth: query.authMeta! } }, { type: 'none' });
  assert.equal(none.url, 'https://x.test/a');
  assert.equal(none.authMeta, undefined);
});

test('auth patch writes # @auth and round-trips through the file', () => {
  const base = parseHttpFile('# @name a\nGET https://x.test/a\nAccept: */*\n').requests[0];
  const cfgs: AuthConfig[] = [
    { type: 'bearer', token: '{{token}}' },
    { type: 'basic', username: 'alice', password: '{{pw}}' },
    { type: 'apikey', in: 'header', key: 'X-API-Key', value: '{{k}}' },
    { type: 'apikey', in: 'query', key: 'key', value: 'abc' },
    { type: 'custom', value: 'Digest x' },
    { type: 'none' },
  ];
  let cur = base;
  for (const cfg of cfgs) {
    const text = serializeRequest(applyPatch(cur, { auth: cfg })).join('\n');
    cur = parseHttpFile(text).requests[0];
    assert.deepEqual(readAuth(cur), cfg, `round-trip ${cfg.type}:\n${text}`);
    assert.equal(cur.metaName, 'a');
    assert.equal(cur.headers.filter((h) => h.key === 'Accept').length, 1);
  }
  assert.doesNotMatch(serializeRequest(cur).join('\n'), /@auth|Authorization|key=/);
});

test('managedHeaderKeys reports what the Authorization tab owns', () => {
  assert.deepEqual([...managedHeaderKeys(target([{ key: 'Authorization', value: 'Bearer x' }]))], ['authorization']);
  assert.deepEqual([...managedHeaderKeys(target([{ key: 'X-Key', value: 'v' }], undefined, 'apikey header X-Key'))], ['x-key']);
  assert.deepEqual([...managedHeaderKeys(target([], undefined, 'apikey query k'))], []);
});

test('Basic auth is base64-encoded when sent', async () => {
  const b64 = (s: string) => Buffer.from(s).toString('base64');
  assert.equal(encodeBasicAuth('Basic alice:s3cr:et', b64), `Basic ${b64('alice:s3cr:et')}`);
  assert.equal(encodeBasicAuth('Basic alice s3cret', b64), `Basic ${b64('alice:s3cret')}`);
  assert.equal(encodeBasicAuth(`Basic ${b64('a:b')}`, b64), `Basic ${b64('a:b')}`);
  assert.equal(encodeBasicAuth('Bearer a:b', b64), 'Bearer a:b');

  const req = parseHttpFile('GET https://x.test\nAuthorization: Basic {{user}}:{{pw}}\n').requests[0];
  const r = await resolveRequest(req, { user: 'alice', pw: 'pä:ss' }, process.cwd());
  assert.equal(r.headers[0].value, `Basic ${b64('alice:pä:ss')}`);
});
