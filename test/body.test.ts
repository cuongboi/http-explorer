// Body tab types <-> .http body text, and sending what the editors write.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as http from 'node:http';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  binaryBody, binaryPath, boundaryOf, contentTypeFor, convertBody, detectBodyType,
  parseForm, parseMultipart, serializeForm, serializeMultipart, type MultipartRow,
} from '../src/core/body';
import { ResponseStore, runRequest } from '../src/core/runner';

test('detectBodyType', () => {
  const cases: [string | undefined, string, string][] = [
    [undefined, '', 'none'],
    ['multipart/form-data; boundary=B', '', 'multipart'],
    ['application/x-www-form-urlencoded', 'a=1', 'form'],
    [undefined, '< ./photo.png', 'binary'],
    ['application/octet-stream', '', 'binary'],
    ['image/png', '< ./a.png', 'binary'],
    ['application/json', '{"a":1}', 'json'],
    ['application/vnd.api+json', '{}', 'json'],
    ['application/json', '< ./payload.json', 'json'],
    ['application/xml', '<a/>', 'xml'],
    ['text/xml', '<a/>', 'xml'],
    ['application/yaml', 'a: 1', 'yaml'],
    ['application/x-yaml', '', 'yaml'],
    ['application/edn', '{:a 1}', 'edn'],
    ['application/json', 'query X { a }', 'graphql'],
    ['text/csv', 'a,b', 'other'],
    [undefined, '{"a":1}', 'json'],
    [undefined, 'hello', 'other'],
  ];
  for (const [ct, body, want] of cases) assert.equal(detectBodyType(ct, body), want, `${ct} / ${body}`);
});

test('contentTypeFor keeps a usable current value', () => {
  assert.equal(contentTypeFor('none'), undefined);
  assert.equal(contentTypeFor('multipart', 'multipart/form-data; boundary=X'), 'multipart/form-data; boundary=X');
  assert.match(contentTypeFor('multipart')!, /^multipart\/form-data; boundary=/);
  assert.equal(contentTypeFor('binary', 'image/png'), 'image/png');
  assert.equal(contentTypeFor('binary', 'application/json'), 'application/octet-stream');
  assert.equal(contentTypeFor('other', 'text/csv'), 'text/csv');
});

test('form: parse, serialize, templates, disabled rows', () => {
  const rows = parseForm('a=1\n&b={{ fake.person.firstName() }}\n&flag');
  assert.deepEqual(rows, [{ key: 'a', value: '1' }, { key: 'b', value: '{{ fake.person.firstName() }}' }, { key: 'flag', value: '' }]);
  assert.equal(serializeForm(rows), 'a=1\n&b={{ fake.person.firstName() }}\n&flag=');
  assert.equal(serializeForm([{ key: 'x', value: '1', disabled: true }, { key: 'y', value: '2' }]), 'y=2');
  assert.deepEqual(parseForm('a=1&b=2'), [{ key: 'a', value: '1' }, { key: 'b', value: '2' }]);
});

test('multipart: round-trip text + file parts, unknown parts kept verbatim', () => {
  const rows: MultipartRow[] = [
    { key: 'title', kind: 'text', value: 'Hello {{user}}' },
    { key: 'note', kind: 'text', value: 'line1\nline2' },
    { key: 'avatar', kind: 'file', value: './img/a.png', contentType: 'image/png' },
  ];
  const body = serializeMultipart(rows, 'B');
  assert.equal(body, [
    '--B', 'Content-Disposition: form-data; name="title"', '', 'Hello {{user}}',
    '--B', 'Content-Disposition: form-data; name="note"', '', 'line1', 'line2',
    '--B', 'Content-Disposition: form-data; name="avatar"; filename="a.png"', 'Content-Type: image/png', '', '< ./img/a.png',
    '--B--',
  ].join('\n'));
  assert.deepEqual(parseMultipart(body, 'B'), rows);

  const odd = '--B\nContent-Disposition: form-data; name="x"\nContent-Transfer-Encoding: base64\n\nAAA=\n--B--';
  const parsed = parseMultipart(odd, 'B');
  assert.equal(parsed[0].raw !== undefined, true);
  assert.equal(serializeMultipart(parsed, 'B'), odd);
  assert.equal(serializeMultipart([], 'B'), '');
  assert.equal(boundaryOf('multipart/form-data; boundary="abc"'), 'abc');
});

test('binary path helpers', () => {
  assert.equal(binaryPath('< ./data/file.bin'), './data/file.bin');
  assert.equal(binaryPath('<@ ./tpl.txt'), './tpl.txt');
  assert.equal(binaryBody('./x.bin'), '< ./x.bin');
  assert.equal(binaryBody(' '), '');
});

test('convertBody when switching types', () => {
  assert.equal(convertBody('json', 'form', '{"a":1,"b":"x"}', 'application/json', undefined), 'a=1\n&b=x');
  assert.equal(convertBody('json', 'form', '{"a":{"nested":1}}', 'application/json', undefined), undefined);
  assert.equal(convertBody('form', 'json', 'a=1\n&b=2', undefined, undefined), '{\n  "a": "1",\n  "b": "2"\n}');
  assert.match(convertBody('form', 'multipart', 'a=1', undefined, 'multipart/form-data; boundary=Z')!, /^--Z\nContent-Disposition: form-data; name="a"\n\n1\n--Z--$/);
  assert.equal(convertBody('multipart', 'form', serializeMultipart([{ key: 'k', kind: 'text', value: 'v' }], 'B'), 'multipart/form-data; boundary=B', undefined), 'k=v');
  assert.equal(convertBody('multipart', 'form', serializeMultipart([{ key: 'f', kind: 'file', value: './a' }], 'B'), 'multipart/form-data; boundary=B', undefined), undefined);
  assert.equal(convertBody('json', 'xml', '{"a":1}', undefined, undefined), '{"a":1}');
  assert.equal(convertBody('xml', 'binary', '<a/>', undefined, undefined), undefined);
  assert.equal(convertBody('json', 'none', '{}', undefined, undefined), '');
  assert.equal(convertBody('none', 'form', '', undefined, undefined), '');
});

// ---------------------------------------------------------------- send what the editors write

let server: http.Server;
let base = '';
let last: { headers: http.IncomingHttpHeaders; body: Buffer } | undefined;
let dir = '';

before(async () => {
  server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    last = { headers: req.headers, body: Buffer.concat(chunks) };
    res.end('ok');
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}`;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hx-body-'));
  fs.mkdirSync(path.join(dir, 'files'));
  fs.writeFileSync(path.join(dir, 'files', 'pic.bin'), Buffer.from([0, 1, 2, 255]));
});
after(() => server.close());

async function sendBody(contentType: string, body: string) {
  const file = path.join(dir, 'b.http');
  const text = `POST ${base}/up\nContent-Type: ${contentType}\n\n${body}\n`;
  fs.writeFileSync(file, text);
  const r = await runRequest({ filePath: file, text, index: 0, store: new ResponseStore(), timeoutMs: 5000 });
  assert.equal(r.error, undefined);
  return last!;
}

test('sends a multipart body built by the editor (text + file bytes)', async () => {
  const ct = contentTypeFor('multipart')!;
  const body = serializeMultipart([
    { key: 'title', kind: 'text', value: 'Hi {{ 1 + 1 }}' },
    { key: 'pic', kind: 'file', value: './files/pic.bin', contentType: 'application/octet-stream' },
  ], boundaryOf(ct));
  const got = await sendBody(ct, body);
  const raw = got.body.toString('latin1');
  assert.match(raw, /name="title"\r\n\r\nHi 2\r\n/);
  assert.match(raw, /name="pic"; filename="pic.bin"\r\nContent-Type: application\/octet-stream\r\n\r\n\x00\x01\x02\xff\r\n/);
  assert.match(raw, new RegExp(`--${boundaryOf(ct)}--`));
});

test('sends a form body built by the editor', async () => {
  const got = await sendBody('application/x-www-form-urlencoded', serializeForm([{ key: 'a', value: '1' }, { key: 'b', value: 'x%20y' }]));
  assert.equal(got.body.toString(), 'a=1&b=x%20y');
});

test('sends a binary file body', async () => {
  const got = await sendBody('application/octet-stream', binaryBody('./files/pic.bin'));
  assert.deepEqual([...got.body], [0, 1, 2, 255]);
});
