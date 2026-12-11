// Authorization tab <-> plain .http syntax. Pure and browser-safe (used by the webview too).
//
//   Bearer   ->  Authorization: Bearer <token>
//   Basic    ->  Authorization: Basic <user>:<password>   (base64-encoded when sent)
//   API key  ->  # @auth apikey header|query <name>   +   the header row or query param
//   Custom   ->  any other Authorization header value (Digest, AWS4-HMAC-SHA256, ...)
import type { Header } from './model';
import { joinQuery, splitQuery } from './querystring';

export type AuthConfig =
  | { type: 'none' }
  | { type: 'bearer'; token: string }
  | { type: 'basic'; username: string; password: string }
  | { type: 'apikey'; in: 'header' | 'query'; key: string; value: string }
  | { type: 'custom'; value: string };

export type AuthType = AuthConfig['type'];

/** The part of a request that auth reads and writes. */
export interface AuthTarget {
  url: string;
  headers: Header[];
  metadata: Record<string, string>;
}

const AUTH_META = /^apikey\s+(header|query)\s+(\S+)\s*$/i;

const isAuthHeader = (h: Header) => h.raw === undefined && !h.disabled && h.key.toLowerCase() === 'authorization';

export function parseApiKeyMeta(meta: string | undefined): { in: 'header' | 'query'; key: string } | undefined {
  const m = meta ? AUTH_META.exec(meta.trim()) : null;
  return m ? { in: m[1].toLowerCase() as 'header' | 'query', key: m[2] } : undefined;
}

function decodeBase64(s: string): string | undefined {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(s)) return undefined;
  try {
    const bin = atob(s);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return /^[^\x00-\x1f]*$/.test(text) && text.includes(':') ? text : undefined;
  } catch {
    return undefined;
  }
}

/** Splits the value after `Basic ` into user and password (`user:pass`, `user pass` or base64). */
export function parseBasic(value: string): { username: string; password: string } | undefined {
  const v = value.trim();
  const decoded = decodeBase64(v);
  const plain = decoded ?? v;
  const colon = plain.indexOf(':');
  if (colon >= 0 && !/\s/.test(plain.slice(0, colon))) return { username: plain.slice(0, colon), password: plain.slice(colon + 1) };
  const parts = /^(\S+)\s+(\S+)$/.exec(v);
  if (parts) return { username: parts[1], password: parts[2] };
  return undefined;
}

export function readAuth(t: AuthTarget): AuthConfig {
  const apikey = parseApiKeyMeta(t.metadata['auth']);
  if (apikey) {
    if (apikey.in === 'header') {
      const h = t.headers.find((x) => x.raw === undefined && !x.disabled && x.key.toLowerCase() === apikey.key.toLowerCase());
      return { type: 'apikey', in: 'header', key: apikey.key, value: h?.value ?? '' };
    }
    const p = splitQuery(t.url).params.find((x) => x.key === apikey.key);
    return { type: 'apikey', in: 'query', key: apikey.key, value: p?.value ?? '' };
  }
  const h = t.headers.find(isAuthHeader);
  if (!h) return { type: 'none' };
  const m = /^(\S+)\s*(.*)$/s.exec(h.value.trim());
  const scheme = m?.[1].toLowerCase();
  const rest = m?.[2] ?? '';
  if (scheme === 'bearer') return { type: 'bearer', token: rest };
  if (scheme === 'basic') {
    const b = parseBasic(rest);
    if (b) return { type: 'basic', ...b };
  }
  return { type: 'custom', value: h.value };
}

/**
 * Returns the request fields with `cfg` applied. Idempotent: it first removes
 * whatever the current auth wrote (Authorization header, API key header/param),
 * then writes the new one, keeping the header's position when it existed.
 * `authMeta` is the new `# @auth` value (undefined = remove the line).
 */
export function writeAuth(t: AuthTarget, cfg: AuthConfig): { url: string; headers: Header[]; authMeta: string | undefined } {
  const old = parseApiKeyMeta(t.metadata['auth']);
  let headers = [...t.headers];
  let url = t.url;
  let at = -1;
  const take = (match: (h: Header) => boolean) => {
    const i = headers.findIndex(match);
    if (i < 0) return;
    headers.splice(i, 1);
    at = at < 0 ? i : Math.min(at, i);
  };

  if (old?.in === 'header') take((h) => h.raw === undefined && !h.disabled && h.key.toLowerCase() === old.key.toLowerCase());
  else if (old?.in === 'query') {
    const q = splitQuery(url);
    url = joinQuery(q.base, q.params.filter((p) => p.key !== old.key));
  }
  take(isAuthHeader);
  if (at < 0 || at > headers.length) at = headers.length;

  const put = (key: string, value: string) => {
    headers = [...headers.slice(0, at), { key, value }, ...headers.slice(at)];
  };

  switch (cfg.type) {
    case 'none':
      return { url, headers, authMeta: undefined };
    case 'bearer':
      put('Authorization', `Bearer ${cfg.token}`.trimEnd());
      return { url, headers, authMeta: undefined };
    case 'basic':
      put('Authorization', `Basic ${cfg.username}:${cfg.password}`);
      return { url, headers, authMeta: undefined };
    case 'custom':
      put('Authorization', cfg.value);
      return { url, headers, authMeta: undefined };
    case 'apikey': {
      const key = cfg.key.trim() || (cfg.in === 'header' ? 'X-API-Key' : 'api_key');
      if (cfg.in === 'header') {
        // The caller may already have written this header (webview draft): never duplicate it.
        take((h) => h.raw === undefined && !h.disabled && h.key.toLowerCase() === key.toLowerCase());
        if (at < 0 || at > headers.length) at = headers.length;
        put(key, cfg.value);
      }
      else {
        const q = splitQuery(url);
        url = joinQuery(q.base, [...q.params.filter((p) => p.key !== key), { key, value: cfg.value }]);
      }
      return { url, headers, authMeta: `apikey ${cfg.in} ${key}` };
    }
  }
}

/** Header keys (lowercase) that the Authorization tab manages, so the Headers tab can show them read-only. */
export function managedHeaderKeys(t: AuthTarget): Set<string> {
  const out = new Set<string>();
  const apikey = parseApiKeyMeta(t.metadata['auth']);
  if (apikey?.in === 'header') out.add(apikey.key.toLowerCase());
  else if (!apikey && t.headers.some(isAuthHeader)) out.add('authorization');
  return out;
}

/** `Basic user:pass` / `Basic user pass` -> `Basic base64(user:pass)`; leaves base64 values as they are. */
export function encodeBasicAuth(value: string, toBase64: (s: string) => string): string {
  const m = /^Basic\s+(.+)$/i.exec(value.trim());
  if (!m) return value;
  const rest = m[1].trim();
  if (rest.includes(':')) return `Basic ${toBase64(rest)}`;
  const parts = /^(\S+)\s+(\S+)$/.exec(rest);
  if (parts) return `Basic ${toBase64(`${parts[1]}:${parts[2]}`)}`;
  return value;
}
