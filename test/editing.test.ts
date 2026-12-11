import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { parseHttpFile } from '../src/core/parser';
import { applyPatch, RequestPatch, serializeRequest } from '../src/core/serializer';

/** Mirrors src/extension/editing.ts patchRequest(): replace from (start, 0) to the end of line `end`. */
function simulatePatch(text: string, index: number, patch: RequestPatch): string {
  const lines = text.split('\n');
  const req = parseHttpFile(text).requests[index];
  const serialized = serializeRequest(applyPatch(req, patch)).join('\n');
  const isLast = req.range.end >= lines.length - 1;
  const replacement = isLast ? serialized.replace(/(\r?\n)+$/, '\n') : serialized.replace(/(\r?\n)$/, '');
  const offsetOfLine = (n: number) => lines.slice(0, n).reduce((acc, l) => acc + l.length + 1, 0);
  const startOffset = offsetOfLine(req.range.start);
  const endLine = Math.min(req.range.end, lines.length - 1);
  const endOffset = offsetOfLine(endLine) + lines[endLine].length;
  return text.slice(0, startOffset) + replacement + text.slice(endOffset);
}

const sample = fs.readFileSync(path.join(__dirname, 'fixtures/sample.http'), 'utf8');

test('repeated edits are stable and leave other requests untouched', () => {
  let text = sample;
  const original = parseHttpFile(sample);
  for (let i = 0; i < 5; i++) {
    text = simulatePatch(text, 1, { url: `{{host}}/anything?n=${i}`, headers: original.requests[1].headers });
  }
  const after = parseHttpFile(text);
  assert.equal(after.requests.length, original.requests.length);
  assert.equal(after.requests[1].url, '{{host}}/anything?n=4');
  assert.equal(after.requests[1].name, 'Get profile');
  assert.equal(after.lineCount, parseHttpFile(simulatePatch(sample, 1, { url: '{{host}}/anything?n=4', headers: original.requests[1].headers })).lineCount);
  for (const i of [0, 2, 3]) {
    assert.equal(after.requests[i].url, original.requests[i].url);
    assert.equal(after.requests[i].body, original.requests[i].body);
    assert.deepEqual(after.requests[i].trailer, original.requests[i].trailer);
  }
  // no runs of 3+ blank lines introduced
  assert.ok(!/\n\n\n\n/.test(text));
});

test('editing the body of the last request keeps one trailing newline', () => {
  let text = sample;
  for (let i = 0; i < 3; i++) text = simulatePatch(text, 16, { body: `{"i": ${i}}` });
  assert.ok(text.endsWith('}\n') && !text.endsWith('\n\n'));
  assert.equal(parseHttpFile(text).requests[16].body, '{"i": 2}');
});
