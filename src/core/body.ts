// Body types for the Body tab <-> plain .http body text. Pure and browser-safe.
//
//   form       key=value lines joined with & (the executor joins the lines when sending)
//   multipart  --boundary parts; file parts use `< ./path` (read when sending)
//   binary     a single `< ./path` line

export type BodyType = 'none' | 'multipart' | 'form' | 'binary' | 'json' | 'xml' | 'yaml' | 'edn' | 'graphql' | 'other';

export const BODY_TYPES: { type: BodyType; label: string }[] = [
  { type: 'multipart', label: 'Multipart Form' },
  { type: 'form', label: 'Form URL Encoded' },
  { type: 'binary', label: 'Binary File' },
  { type: 'json', label: 'JSON' },
  { type: 'xml', label: 'XML' },
  { type: 'yaml', label: 'YAML' },
  { type: 'edn', label: 'EDN' },
  { type: 'graphql', label: 'GraphQL' },
  { type: 'other', label: 'Other' },
  { type: 'none', label: 'None' },
];

export const DEFAULT_BOUNDARY = 'HttpExplorerBoundary';

/** Content-Type written when the type is chosen (undefined = remove the header). */
export function contentTypeFor(type: BodyType, current?: string): string | undefined {
  switch (type) {
    case 'none': return undefined;
    case 'multipart': return current?.toLowerCase().startsWith('multipart/form-data') ? current : `multipart/form-data; boundary=${DEFAULT_BOUNDARY}`;
    case 'form': return 'application/x-www-form-urlencoded';
    case 'binary': return current && !/json|xml|yaml|edn|form|text\/plain/i.test(current) ? current : 'application/octet-stream';
    case 'json': return 'application/json';
    case 'graphql': return 'application/json';
    case 'xml': return 'application/xml';
    case 'yaml': return 'application/yaml';
    case 'edn': return 'application/edn';
    case 'other': return current ?? 'text/plain';
  }
}

const FILE_LINE = /^<@?\w*\s+(\S.*)$/;
const GRAPHQL = /^\s*(query|mutation|subscription|fragment)\b|^\s*gql\s+\w+\s*</;

export function detectBodyType(contentType: string | undefined, body: string): BodyType {
  const ct = (contentType ?? '').toLowerCase();
  const text = body.trim();
  if (ct.startsWith('multipart/form-data')) return 'multipart';
  if (ct.startsWith('application/x-www-form-urlencoded')) return 'form';
  if (text && !text.includes('\n') && FILE_LINE.test(text) && !/json|xml|yaml|edn/.test(ct)) return 'binary';
  if ((!text || FILE_LINE.test(text)) && /octet-stream|^(image|audio|video|font)\/|application\/(pdf|zip|gzip|wasm)/.test(ct)) return 'binary';
  if (GRAPHQL.test(body)) return 'graphql';
  if (/[/+]json\b/.test(ct)) return 'json';
  if (/[/+]xml\b/.test(ct)) return 'xml';
  if (/[/+-]ya?ml\b/.test(ct)) return 'yaml';
  if (/edn\b/.test(ct)) return 'edn';
  if (!text && !ct) return 'none';
  if (!ct && /^[[{]/.test(text)) return 'json';
  return text || ct ? 'other' : 'none';
}

export function boundaryOf(contentType: string | undefined): string {
  return /boundary="?([^";]+)"?/i.exec(contentType ?? '')?.[1] ?? DEFAULT_BOUNDARY;
}

// ---------------------------------------------------------------- form

export interface FormRow { key: string; value: string; disabled?: boolean }

export function parseForm(body: string): FormRow[] {
  return body
    .split(/\r?\n/)
    .map((l) => l.trim())
    .join('')
    .split('&')
    .filter((p) => p !== '')
    .map((p) => {
      const eq = p.indexOf('=');
      return eq < 0 ? { key: p, value: '' } : { key: p.slice(0, eq), value: p.slice(eq + 1) };
    });
}

/** One field per line (`a=1`, `&b=2`) so diffs stay readable. Disabled rows are not written. */
export function serializeForm(rows: FormRow[]): string {
  return rows
    .filter((r) => !r.disabled && r.key !== '')
    .map((r, i) => `${i ? '&' : ''}${r.key}=${r.value}`)
    .join('\n');
}

// ---------------------------------------------------------------- multipart

export interface MultipartRow {
  key: string;
  kind: 'text' | 'file';
  /** Text value, or the file path for file parts. */
  value: string;
  /** Content-Type of the part, if any. */
  contentType?: string;
  /** A part the editor can't represent (kept verbatim). */
  raw?: string;
}

export function parseMultipart(body: string, boundary: string): MultipartRow[] {
  const delim = `--${boundary}`;
  const lines = body.split(/\r?\n/);
  const parts: string[][] = [];
  let cur: string[] | undefined;
  for (const line of lines) {
    const t = line.trim();
    if (t === delim || t === `${delim}--`) {
      if (cur) parts.push(cur);
      cur = t === delim ? [] : undefined;
      continue;
    }
    cur?.push(line);
  }
  if (cur) parts.push(cur);

  return parts.map((p): MultipartRow => {
    const blank = p.findIndex((l) => l.trim() === '');
    const head = blank < 0 ? p : p.slice(0, blank);
    const content = blank < 0 ? [] : p.slice(blank + 1);
    while (content.length && content[content.length - 1].trim() === '') content.pop();
    const disp = head.find((l) => /^content-disposition:/i.test(l)) ?? '';
    const name = /\bname="([^"]*)"/i.exec(disp)?.[1];
    const ct = head.find((l) => /^content-type:/i.test(l))?.replace(/^content-type:\s*/i, '').trim();
    const extraHeaders = head.filter((l) => l.trim() && !/^content-(disposition|type):/i.test(l));
    const file = content.length === 1 ? FILE_LINE.exec(content[0].trim()) : null;
    if (name === undefined || extraHeaders.length) return { key: name ?? '', kind: 'text', value: '', raw: p.join('\n') };
    if (/\bfilename=/i.test(disp) && file) return { key: name, kind: 'file', value: file[1].trim(), ...(ct ? { contentType: ct } : {}) };
    if (/\bfilename=/i.test(disp)) return { key: name, kind: 'text', value: '', raw: p.join('\n') };
    return { key: name, kind: 'text', value: content.join('\n'), ...(ct ? { contentType: ct } : {}) };
  });
}

const basename = (p: string) => p.split(/[\\/]/).pop() || 'file';

export function serializeMultipart(rows: MultipartRow[], boundary: string): string {
  const out: string[] = [];
  for (const r of rows) {
    if (r.raw !== undefined) {
      out.push(`--${boundary}`, r.raw);
      continue;
    }
    if (!r.key) continue;
    out.push(`--${boundary}`);
    if (r.kind === 'file') {
      out.push(`Content-Disposition: form-data; name="${r.key}"; filename="${basename(r.value)}"`);
      if (r.contentType) out.push(`Content-Type: ${r.contentType}`);
      out.push('', `< ${r.value}`);
    } else {
      out.push(`Content-Disposition: form-data; name="${r.key}"`);
      if (r.contentType) out.push(`Content-Type: ${r.contentType}`);
      out.push('', r.value);
    }
  }
  if (!out.length) return '';
  out.push(`--${boundary}--`);
  return out.join('\n');
}

// ---------------------------------------------------------------- binary

export function binaryPath(body: string): string {
  return FILE_LINE.exec(body.trim())?.[1].trim() ?? '';
}

export function binaryBody(path: string): string {
  return path.trim() ? `< ${path.trim()}` : '';
}

// ---------------------------------------------------------------- conversion when switching type

/**
 * The body to keep when switching from one type to another. Returns undefined when the
 * current body can't be carried over (the UI then asks before replacing it).
 */
export function convertBody(from: BodyType, to: BodyType, body: string, fromCt: string | undefined, toCt: string | undefined): string | undefined {
  if (!body.trim() || from === to) return body;
  if (to === 'none') return '';
  const textual: BodyType[] = ['json', 'xml', 'yaml', 'edn', 'graphql', 'other'];
  if (textual.includes(from) && textual.includes(to)) return body;
  const fields = (): FormRow[] | undefined => {
    if (from === 'form') return parseForm(body);
    if (from === 'multipart') {
      const rows = parseMultipart(body, boundaryOf(fromCt));
      return rows.every((r) => r.kind === 'text' && r.raw === undefined) ? rows : undefined;
    }
    if (from === 'json') {
      try {
        const v = JSON.parse(body);
        if (v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every((x) => x === null || typeof x !== 'object')) {
          return Object.entries(v).map(([key, value]) => ({ key, value: value === null ? '' : String(value) }));
        }
      } catch { /* not plain JSON */ }
    }
    return undefined;
  };
  if (to === 'form') {
    const f = fields();
    return f ? serializeForm(f) : undefined;
  }
  if (to === 'multipart') {
    if (from === 'binary') return serializeMultipart([{ key: 'file', kind: 'file', value: binaryPath(body) }], boundaryOf(toCt));
    const f = fields();
    return f ? serializeMultipart(f.map((r) => ({ key: r.key, kind: 'text', value: r.value })), boundaryOf(toCt)) : undefined;
  }
  if (to === 'json') {
    const f = fields();
    return f ? JSON.stringify(Object.fromEntries(f.map((r) => [r.key, r.value])), null, 2) : undefined;
  }
  return undefined;
}
