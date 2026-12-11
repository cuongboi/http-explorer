import { Header, ResolvedRequest } from './model';
import { newRequestText } from './serializer';

/** Shell-like tokenizer supporting quotes and line continuations. */
function tokenize(cmd: string): string[] {
  const s = cmd.replace(/\\\r?\n/g, ' ');
  const out: string[] = [];
  let cur = '';
  let quote: '"' | "'" | null = null;
  let has = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === quote) quote = null;
      else if (c === '\\' && quote === '"' && i + 1 < s.length) cur += s[++i];
      else cur += c;
      continue;
    }
    if (c === '"' || c === "'") { quote = c; has = true; continue; }
    if (/\s/.test(c)) {
      if (has || cur) { out.push(cur); cur = ''; has = false; }
      continue;
    }
    if (c === '\\' && i + 1 < s.length) { cur += s[++i]; continue; }
    cur += c;
  }
  if (has || cur) out.push(cur);
  return out;
}

/** Converts a cURL command into .http request text. */
export function curlToHttp(cmd: string): string {
  const t = tokenize(cmd.trim().replace(/^\$\s*/, ''));
  if (t[0] !== 'curl') throw new Error('Not a cURL command');
  let method: string | undefined;
  let url = '';
  const headers: Header[] = [];
  const data: string[] = [];
  const form: string[] = [];
  for (let i = 1; i < t.length; i++) {
    const a = t[i];
    const next = () => t[++i] ?? '';
    if (a === '-X' || a === '--request') method = next().toUpperCase();
    else if (a === '-H' || a === '--header') {
      const h = next();
      const idx = h.indexOf(':');
      if (idx > 0) headers.push({ key: h.slice(0, idx).trim(), value: h.slice(idx + 1).trim() });
    } else if (['-d', '--data', '--data-raw', '--data-binary', '--data-ascii'].includes(a)) data.push(next());
    else if (a === '--data-urlencode') data.push(next());
    else if (a === '-F' || a === '--form') form.push(next());
    else if (a === '-u' || a === '--user') headers.push({ key: 'Authorization', value: `Basic ${Buffer.from(next()).toString('base64')}` });
    else if (a === '-b' || a === '--cookie') headers.push({ key: 'Cookie', value: next() });
    else if (a === '-A' || a === '--user-agent') headers.push({ key: 'User-Agent', value: next() });
    else if (a === '--url') url = next();
    else if (a === '-G' || a === '--get') method = 'GET';
    else if (!a.startsWith('-') && !url) url = a;
  }
  let body = '';
  if (form.length) {
    const boundary = 'HttpExplorerBoundary';
    headers.push({ key: 'Content-Type', value: `multipart/form-data; boundary=${boundary}` });
    const parts = form.map((f) => {
      const eq = f.indexOf('=');
      const name = f.slice(0, eq);
      const val = f.slice(eq + 1);
      if (val.startsWith('@')) {
        return `--${boundary}\nContent-Disposition: form-data; name="${name}"; filename="${val.slice(1).split('/').pop()}"\n\n< ${val.slice(1)}`;
      }
      return `--${boundary}\nContent-Disposition: form-data; name="${name}"\n\n${val}`;
    });
    body = parts.join('\n') + `\n--${boundary}--`;
  } else if (data.length) {
    body = data.join('&');
    if (!headers.some((h) => h.key.toLowerCase() === 'content-type')) {
      headers.push({ key: 'Content-Type', value: /^\s*[[{]/.test(body) ? 'application/json' : 'application/x-www-form-urlencoded' });
    }
    if (/^\s*[[{]/.test(body)) {
      try { body = JSON.stringify(JSON.parse(body), null, 2); } catch { /* keep */ }
    }
  }
  return newRequestText({ method: method ?? (body ? 'POST' : 'GET'), url, headers, body });
}

const shQuote = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

export function toCurl(r: ResolvedRequest): string {
  const parts = ['curl', '-X', r.method, shQuote(r.url)];
  for (const h of r.headers) parts.push('-H', shQuote(`${h.key}: ${h.value}`));
  const body = typeof r.body === 'string' ? r.body : r.bodyPreview;
  if (body) parts.push('--data-raw', shQuote(body));
  return parts.join(' \\\n  ');
}
