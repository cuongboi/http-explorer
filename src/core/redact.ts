import { Header } from './model';

const SENSITIVE = /^(authorization|proxy-authorization|cookie|set-cookie|x-api-key|api-key|x-auth-token)$/i;

export function redactHeaders(headers: Header[]): Header[] {
  return headers.map((h) => (SENSITIVE.test(h.key) ? { ...h, value: mask(h.value) } : h));
}

export function mask(v: string): string {
  if (v.length <= 8) return '••••';
  return `${v.slice(0, 4)}••••${v.slice(-2)}`;
}

/** Replaces secret values anywhere in a text. */
export function redactText(text: string, secrets: string[]): string {
  let out = text;
  for (const s of secrets) if (s && s.length >= 4) out = out.split(s).join(mask(s));
  return out;
}
