import {
  GlobalBlock, Header, HTTP_METHODS, HttpRequestModel, ParsedHttpFile, STREAMING_METHODS,
} from './model';

import { protocolOf } from './streaming/protocol';

const ALL_METHODS = [...HTTP_METHODS, ...STREAMING_METHODS];
const METHOD_RE = new RegExp(
  `^(${ALL_METHODS.map((m) => m.replace('-', '\\-')).join('|')})\\s+(\\S.*?)(?:\\s+(HTTP\\/[\\d.]+))?\\s*$`,
);
const URL_ONLY_RE = /^((?:https?|wss?):\/\/\S+|\{\{\s*[\w.$-]+\s*\}\}\S*)(?:\s+(HTTP\/[\d.]+))?\s*$/i;
const SEPARATOR_RE = /^###(.*)$/;
const META_RE = /^(?:#|\/\/)\s*@([\w-]+)\s*(.*)$/;
const VAR_RE = /^@([\w.-]+)\s*=\s*(.*)$/;
const HEADER_RE = /^([\w!#$%&'*+.^`|~-]+)\s*:\s?(.*)$/;
const CONTINUATION_RE = /^\s+(\/|\?|&)\S*/;
const COMMENT_RE = /^\s*(#|\/\/)/;

export function matchRequestLine(line: string): { method: string; url: string; version?: string } | undefined {
  const m = METHOD_RE.exec(line);
  if (m) return { method: m[1], url: m[2].trim(), version: m[3] };
  const u = URL_ONLY_RE.exec(line);
  if (u) return { method: 'GET', url: u[1], version: u[2] };
  return undefined;
}

interface RawBlock {
  start: number;
  end: number;
  separatorComment?: string;
}

/** Splits the file into blocks on `###` lines. The separator line belongs to no block. */
function splitBlocks(lines: string[]): RawBlock[] {
  const blocks: RawBlock[] = [];
  let start = 0;
  let comment: string | undefined;
  for (let i = 0; i < lines.length; i++) {
    const sep = SEPARATOR_RE.exec(lines[i]);
    if (sep) {
      blocks.push({ start, end: i - 1, separatorComment: comment });
      start = i + 1;
      comment = sep[1].trim() || undefined;
    }
  }
  blocks.push({ start, end: lines.length - 1, separatorComment: comment });
  return blocks.filter((b) => b.end >= b.start);
}

/**
 * Parses a .http file in the JetBrains / REST Client style:
 * - `###` separates blocks; blocks without a request line are global regions
 * - a full request line after a blank line also starts a new request
 * - `# @key value` metadata, `@var = value` variables, `{{ ... }}` script blocks
 */
export function parseHttpFile(text: string): ParsedHttpFile {
  const eol: '\n' | '\r\n' = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const globals: GlobalBlock = { variables: [], metadata: {}, scripts: [], imports: [] };
  const requests: HttpRequestModel[] = [];

  for (const block of splitBlocks(lines)) {
    parseBlock(lines, block, requests, globals);
  }
  requests.forEach((r, i) => (r.index = i));
  return { requests, globals, lineCount: lines.length, eol };
}

type State = 'preamble' | 'headers' | 'body';

function parseBlock(lines: string[], block: RawBlock, out: HttpRequestModel[], globals: GlobalBlock) {
  let current: HttpRequestModel | undefined;
  let state: State = 'preamble';
  let preamble: string[] = [];
  let preambleStart = block.start;
  let bodyLines: string[] = [];
  let firstInBlock = true;

  const finish = (endLine: number) => {
    if (!current) return;
    const { body, trailer } = splitTrailer(bodyLines);
    current.body = body;
    current.trailer = trailer;
    current.postScript = findPostScript(trailer)?.code;
    current.range.end = endLine;
    out.push(current);
    current = undefined;
    bodyLines = [];
  };

  for (let i = block.start; i <= block.end; i++) {
    const line = lines[i];

    if (state === 'preamble') {
      // Multi-line script block {{ ... }}
      if (/^\{\{(@[\w]+)?\s*$/.test(line.trim()) || (line.trim().startsWith('{{') && !line.trim().endsWith('}}') && !matchRequestLine(line))) {
        const scriptLines = [line];
        let j = i + 1;
        while (j <= block.end && !lines[j].trim().endsWith('}}')) scriptLines.push(lines[j++]);
        if (j <= block.end) scriptLines.push(lines[j]);
        preamble.push(...scriptLines);
        i = j;
        continue;
      }
      const req = matchRequestLine(line);
      if (req) {
        current = newRequest(req, i, preamble, preambleStart, firstInBlock ? block.separatorComment : undefined);
        firstInBlock = false;
        preamble = [];
        state = 'headers';
        continue;
      }
      preamble.push(line);
      continue;
    }

    if (state === 'headers' && current) {
      if (CONTINUATION_RE.test(line) && current.headers.length === 0) {
        current.url += line.trim();
        continue;
      }
      if (line.trim() === '') {
        state = 'body';
        continue;
      }
      if (COMMENT_RE.test(line)) {
        const disabled = HEADER_RE.exec(line.replace(/^\s*(#|\/\/)\s*/, ''));
        if (disabled && !META_RE.test(line.trim())) {
          current.headers.push({ key: disabled[1], value: disabled[2].trim(), disabled: true });
        } else {
          current.headers.push({ key: '', value: '', raw: line });
        }
        continue;
      }
      const h = HEADER_RE.exec(line);
      if (h) {
        current.headers.push({ key: h[1], value: h[2].trim() });
        continue;
      }
      if (/^\.\.\.\w+/.test(line.trim())) {
        current.headers.push({ key: line.trim(), value: '' }); // header spread, e.g. ...defaultHeaders
        continue;
      }
      // Anything else starts the body
      state = 'body';
    }

    if (state === 'body' && current) {
      // A new request line after a blank line starts a new request in the same block
      const req = looksLikeRequestStart(line) ? matchRequestLine(line) : undefined;
      if (req) {
        // Trailing comment/metadata lines directly above belong to the new request.
        let k = bodyLines.length;
        while (k > 0 && COMMENT_RE.test(bodyLines[k - 1]) && !bodyLines[k - 1].trim().startsWith('??')) k--;
        const blankBefore = k === 0 || bodyLines[k - 1].trim() === '';
        if (blankBefore) {
          const carried = bodyLines.splice(k);
          const startLine = i - carried.length;
          finish(startLine - 1);
          current = newRequest(req, i, carried, startLine, undefined);
          state = 'headers';
          continue;
        }
      }
      bodyLines.push(line);
    }
  }

  if (current) {
    finish(block.end);
  } else {
    // Global region: collect variables, metadata, scripts
    collectGlobals(preamble, globals);
    globals.range ??= { start: block.start, end: block.end };
  }
}

/** Only explicit "METHOD url" lines split inside a body (bare URLs inside JSON would be too risky). */
function looksLikeRequestStart(line: string): boolean {
  return METHOD_RE.test(line);
}

function newRequest(
  req: { method: string; url: string; version?: string },
  line: number,
  preamble: string[],
  preambleStart: number,
  separatorComment: string | undefined,
): HttpRequestModel {
  const metadata: Record<string, string> = {};
  for (const p of preamble) {
    const m = META_RE.exec(p.trim());
    if (m) metadata[m[1]] = m[2].trim();
  }
  const metaName = metadata['name'] || separatorComment || undefined;
  return {
    index: 0,
    name: metaName || separatorComment || `${req.method} ${req.url}`,
    metaName,
    method: req.method,
    url: req.url,
    httpVersion: req.version,
    headers: [],
    body: '',
    metadata,
    preamble,
    trailer: [],
    range: { start: preambleStart, end: line },
    requestLine: line,
    separatorComment,
    protocol: protocolOf(req.method),
    preScript: findScriptBlock(preamble)?.code,
  };
}

/** Location of the first plain `{{ ... }}` script block in a preamble (hooks like `{{@response` are skipped). */
export function findScriptBlock(preamble: string[]): { start: number; end: number; code: string } | undefined {
  for (let i = 0; i < preamble.length; i++) {
    const t = preamble[i].trim();
    if (!t.startsWith('{{') || /^\{\{@/.test(t)) continue;
    let j = i;
    if (!(t.endsWith('}}') && t.length > 4)) {
      j = i + 1;
      while (j < preamble.length && !preamble[j].trim().endsWith('}}')) j++;
      if (j >= preamble.length) return undefined;
    }
    const src = preamble.slice(i, j + 1).join('\n').trim().replace(/^\{\{/, '').replace(/\}\}$/, '');
    return { start: i, end: j, code: dedent(src.replace(/^[ \t]*\r?\n/, '').replace(/\s+$/, '')) };
  }
  return undefined;
}

/** Location of the `> {% ... %}` response handler block in a trailer. */
export function findPostScript(trailer: string[]): { start: number; end: number; code: string } | undefined {
  const i = trailer.findIndex((l) => /^>\s*\{%/.test(l.trim()));
  if (i < 0) return undefined;
  let j = i;
  while (j < trailer.length && !trailer[j].trim().endsWith('%}')) j++;
  if (j >= trailer.length) return undefined;
  const src = trailer.slice(i, j + 1).join('\n').trim().replace(/^>\s*\{%/, '').replace(/%\}$/, '');
  return { start: i, end: j, code: dedent(src.replace(/^[ \t]*\r?\n/, '').replace(/\s+$/, '')) };
}

/** Removes the common leading indentation of all non-blank lines. */
export function dedent(code: string): string {
  const lines = code.split('\n');
  const indents = lines.filter((l) => l.trim()).map((l) => /^[ \t]*/.exec(l)![0].length);
  const min = indents.length ? Math.min(...indents) : 0;
  return lines.map((l) => l.slice(Math.min(min, /^[ \t]*/.exec(l)![0].length))).join('\n').trim();
}

/** Moves trailing `??` asserts and `> ...` response handlers out of the body; trims blank edges. */
function splitTrailer(bodyLines: string[]): { body: string; trailer: string[] } {
  let end = bodyLines.length;
  while (end > 0 && bodyLines[end - 1].trim() === '') end--;
  let cut = end;
  for (let i = end - 1; i >= 0; i--) {
    const t = bodyLines[i].trim();
    if (t.endsWith('%}')) {
      // End of a (possibly multi-line) `> {% ... %}` handler: jump to its start.
      let j = i;
      while (j >= 0 && !/^>\s*\{%/.test(bodyLines[j].trim())) j--;
      if (j >= 0) {
        cut = j;
        i = j;
        continue;
      }
    }
    if (t.startsWith('??') || t.startsWith('>') || t === '' || COMMENT_RE.test(t)) {
      if (t !== '') cut = i;
      continue;
    }
    break;
  }
  // only treat as trailer if it really contains assert/handler lines
  const tail = bodyLines.slice(cut, end);
  const hasTrailer = tail.some((l) => l.trim().startsWith('??') || l.trim().startsWith('>'));
  const bodyEnd = hasTrailer ? cut : end;
  let start = 0;
  while (start < bodyEnd && bodyLines[start].trim() === '') start++;
  const body = bodyLines.slice(start, bodyEnd);
  while (body.length && body[body.length - 1].trim() === '') body.pop();
  return { body: body.join('\n'), trailer: hasTrailer ? tail : [] };
}

function collectGlobals(lines: string[], globals: GlobalBlock) {
  let script: string[] | undefined;
  for (const line of lines) {
    const t = line.trim();
    if (script) {
      script.push(line);
      if (t.endsWith('}}')) {
        globals.scripts.push(stripScript(script.join('\n')));
        script = undefined;
      }
      continue;
    }
    if (t.startsWith('{{')) {
      if (t.endsWith('}}') && t.length > 4) globals.scripts.push(stripScript(t));
      else script = [line];
      continue;
    }
    const v = VAR_RE.exec(t);
    if (v) {
      globals.variables.push({ name: v[1], value: v[2].trim() });
      continue;
    }
    const m = META_RE.exec(t);
    if (m && m[1] === 'import') globals.imports.push(m[2].trim());
    else if (m) globals.metadata[m[1]] = m[2].trim();
  }
}

/** Extracts request-scoped variables and scripts from a request preamble. */
export function preambleScope(preamble: string[]): { variables: { name: string; value: string }[]; scripts: string[] } {
  const g: GlobalBlock = { variables: [], metadata: {}, scripts: [], imports: [] };
  collectGlobals(preamble, g);
  return { variables: g.variables, scripts: g.scripts };
}

export function stripScript(src: string): string {
  return src.trim().replace(/^\{\{(@\w+)?/, '').replace(/\}\}$/, '').trim();
}

export function headerValue(headers: Header[], key: string): string | undefined {
  const k = key.toLowerCase();
  return headers.find((h) => h.key.toLowerCase() === k)?.value;
}

/** Finds the request whose range contains the given 0-based line. */
export function requestAtLine(file: ParsedHttpFile, line: number): HttpRequestModel | undefined {
  return file.requests.find((r) => line >= r.range.start && line <= r.range.end)
    ?? [...file.requests].reverse().find((r) => r.requestLine <= line);
}
