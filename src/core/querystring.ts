// Query-string helpers that keep {{ }} templates intact. Pure and browser-safe.

/** Splits a URL into base and query params, keeping {{ }} intact. */
export function splitQuery(url: string): { base: string; params: { key: string; value: string }[] } {
  const q = url.indexOf('?');
  if (q < 0) return { base: url, params: [] };
  const base = url.slice(0, q);
  const params = url.slice(q + 1).split('&').filter(Boolean).map((p) => {
    const eq = p.indexOf('=');
    return eq < 0 ? { key: p, value: '' } : { key: p.slice(0, eq), value: p.slice(eq + 1) };
  });
  return { base, params };
}

export function joinQuery(base: string, params: { key: string; value: string }[]): string {
  const qs = params.filter((p) => p.key !== '').map((p) => (p.value === '' ? p.key : `${p.key}=${p.value}`)).join('&');
  return qs ? `${base}?${qs}` : base;
}
