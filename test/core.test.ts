import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { parseHttpFile } from '../src/core/parser';
import { applyPatch, serializeRequest, splitQuery, joinQuery } from '../src/core/serializer';
import { interpolate, findTemplates, runScript } from '../src/core/variables';
import { curlToHttp, toCurl } from '../src/core/curl';
import { openApiToHttp } from '../src/core/openapi';
import { resolveRequest } from '../src/core/executor';
import { parseDotenv } from '../src/core/dotenv';

const sample = fs.readFileSync(path.join(__dirname, 'fixtures/sample.http'), 'utf8');

test('parses requests, globals, names, separators', () => {
  const f = parseHttpFile(sample);
  assert.equal(f.requests.length, 17);
  assert.deepEqual(f.requests.map((r) => r.method), ['POST', 'GET', 'GET', 'GET', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS', 'POST', 'POST', 'POST', 'GRPC', 'WS', 'SSE', 'MQTT', 'AMQP']);
  assert.deepEqual(f.globals.variables.map((v) => v.name), ['host', 'user']);
  const [login, profile, plain, third] = f.requests;
  assert.equal(login.name, 'login');
  assert.equal(login.method, 'POST');
  assert.equal(login.headers[0].key, 'Content-Type');
  assert.equal(login.headers[1].disabled, true);
  assert.match(login.body, /"user": "{{user}}"/);
  assert.deepEqual(login.trailer, ['?? status == 200']);
  assert.equal(profile.name, 'Get profile');
  assert.equal(profile.url, '{{host}}/anything?q=explorer&lang=en');
  assert.equal(profile.headers[1].key, '...defaultHeaders');
  assert.equal(plain.httpVersion, 'HTTP/1.1');
  assert.equal(third.name, 'third');
  assert.equal(third.metaName, 'third');
});

test('ranges cover blocks and do not overlap', () => {
  const f = parseHttpFile(sample);
  const lines = sample.split('\n');
  for (let i = 1; i < f.requests.length; i++) {
    assert.ok(f.requests[i].range.start > f.requests[i - 1].range.end);
  }
  assert.equal(lines[f.requests[0].requestLine], 'POST {{host}}/post');
  assert.equal(lines[f.requests[3].requestLine], 'GET https://httpbin.org/headers');
});

test('serialize keeps preamble, disabled headers and trailer', () => {
  const f = parseHttpFile(sample);
  const text = serializeRequest(f.requests[0]).join('\n');
  assert.match(text, /# @name login/);
  assert.match(text, /# X-Debug: 1/);
  assert.match(text, /\?\? status == 200/);
  const reparsed = parseHttpFile(text);
  assert.equal(reparsed.requests[0].body, f.requests[0].body);
});

test('patch name and url, then round-trip', () => {
  const f = parseHttpFile(sample);
  const next = applyPatch(f.requests[2], { name: 'plain', url: 'https://example.com/x?a=1' });
  const text = serializeRequest(next).join('\n');
  assert.doesNotMatch(text, /# @name/);
  assert.equal(next.separatorComment, 'plain');
  const r = parseHttpFile(`### ${next.separatorComment}\n${text}`).requests[0];
  assert.equal(r.metaName, 'plain');
  assert.equal(r.url, 'https://example.com/x?a=1');
});

test('query split/join', () => {
  const s = splitQuery('{{host}}/a?x=1&y={{v}}&flag');
  assert.deepEqual(s.params, [{ key: 'x', value: '1' }, { key: 'y', value: '{{v}}' }, { key: 'flag', value: '' }]);
  assert.equal(joinQuery(s.base, s.params), '{{host}}/a?x=1&y={{v}}&flag');
});

test('templates with nested braces and JS expressions', async () => {
  const t = findTemplates('a {{ fn({ a: { b: 1 } }) }} b {{x}}');
  assert.deepEqual(t.map((x) => x.expr), ['fn({ a: { b: 1 } })', 'x']);
  const fake = { person: { fullName: () => 'Jane Doe' }, number: { int: (o: { min: number }) => o.min } };
  const out = await interpolate('{{ fake.person.fullName() }} {{ fake.number.int({ min: 18, max: 65 }) }} {{obj.a}}', { fake, obj: { a: 'z' } }, __dirname);
  assert.equal(out, 'Jane Doe 18 z');
  await assert.rejects(interpolate('{{missing}} {{alsoMissing}}', {}, __dirname), /missing, alsoMissing/);
  assert.match(await interpolate('{{$uuid}}', {}, __dirname), /^[0-9a-f-]{36}$/);
});

test('scripts export variables', async () => {
  const scope: Record<string, unknown> = { a: 2 };
  await runScript('exports.b = a * 3; exports.h = { "X-A": "1" };', scope, __dirname);
  assert.equal(scope.b, 6);
});

test('resolve request: spread headers, graphql, form', async () => {
  const f = parseHttpFile(sample);
  const scope = { host: 'https://h', login: { json: { user: 'bob' } }, defaultHeaders: { 'X-A': '1' } };
  const r = await resolveRequest(f.requests[1], scope, __dirname);
  assert.equal(r.url, 'https://h/anything?q=explorer&lang=en');
  assert.deepEqual(r.headers, [{ key: 'Authorization', value: 'Bearer bob' }, { key: 'X-A', value: '1' }]);

  const g = parseHttpFile('POST https://g/graphql\nContent-Type: application/json\n\nquery Q($c: String!) {\n  a(c: $c) { b }\n}\n\n{\n  "c": "EU"\n}\n');
  const gr = await resolveRequest(g.requests[0], {}, __dirname);
  const body = JSON.parse(gr.body as string);
  assert.equal(body.operationName, 'Q');
  assert.deepEqual(body.variables, { c: 'EU' });

  const fm = parseHttpFile('POST https://x\nContent-Type: application/x-www-form-urlencoded\n\na=1\n&b={{v}}\n');
  assert.equal((await resolveRequest(fm.requests[0], { v: '2' }, __dirname)).body, 'a=1&b=2');
});

test('curl import/export', () => {
  const http = curlToHttp(`curl -X POST 'https://api.x/v1/items' -H 'Authorization: Bearer abc' --data-raw '{"a":1}'`);
  const r = parseHttpFile(http).requests[0];
  assert.equal(r.method, 'POST');
  assert.equal(r.headers[0].value, 'Bearer abc');
  assert.match(r.body, /"a": 1/);
  assert.match(toCurl({ method: 'GET', url: 'https://x', headers: [{ key: 'A', value: "it's" }] }), /'A: it'\\''s'/);
});

test('openapi generation uses faker placeholders', () => {
  const doc = {
    openapi: '3.0.0', info: { title: 'Pets', version: '1' }, servers: [{ url: 'https://pets.dev' }],
    paths: { '/users/{id}': { post: { operationId: 'createUser', parameters: [{ name: 'id', in: 'path', schema: { type: 'string', format: 'uuid' } }],
      requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/User' } } } } } } },
    components: { schemas: { User: { type: 'object', properties: { email: { type: 'string', format: 'email' }, age: { type: 'integer' }, name: { type: 'string' } } } } },
  };
  const http = openApiToHttp(doc);
  const f = parseHttpFile(http);
  assert.equal(f.requests.length, 1);
  assert.equal(f.requests[0].metaName, 'createUser');
  assert.equal(f.requests[0].url, '{{baseUrl}}/users/{{id}}');
  assert.match(f.requests[0].body, /"email": "\{\{ fake\.internet\.email\(\) \}\}"/);
  assert.match(f.requests[0].body, /"age": \{\{ fake\.number\.int/);
  assert.match(f.requests[0].body, /"name": "\{\{ fake\.person\.fullName\(\) \}\}"/);
});

test('dotenv', () => {
  assert.deepEqual(parseDotenv('A=1\n# c\nexport B="x\\ny"\nC=3 # note\n'), { A: '1', B: 'x\ny', C: '3' });
});
