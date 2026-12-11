import { Adapter } from './index';

export const openSse: Adapter = async (ctx) => {
  const ac = new AbortController();
  ctx.signal.addEventListener('abort', () => ac.abort(), { once: true });
  const headers: Record<string, string> = { Accept: 'text/event-stream' };
  for (const h of ctx.request.headers) headers[h.key] = h.value;
  const body = typeof ctx.request.body === 'string' && ctx.request.body.trim() ? ctx.request.body : undefined;
  const res = await fetch(ctx.request.url, { method: body ? 'POST' : 'GET', headers, body, signal: ac.signal });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} ${res.statusText}`);
  ctx.emit({ kind: 'open', data: `${res.status} ${res.headers.get('content-type') ?? ''}`.trim() });
  (async () => {
    const decoder = new TextDecoder();
    let buf = '';
    let ev: { event?: string; data: string[]; id?: string } = { data: [] };
    try {
      for await (const chunk of res.body as any as AsyncIterable<Uint8Array>) {
        buf += decoder.decode(chunk, { stream: true });
        let nl: number;
        while ((nl = buf.search(/\r?\n/)) >= 0) {
          const line = buf.slice(0, nl);
          buf = buf.slice(nl + (buf[nl] === '\r' ? 2 : 1));
          if (line === '') {
            if (ev.data.length) ctx.emit({ kind: 'message', dir: 'in', data: ev.data.join('\n'), meta: { event: ev.event ?? 'message', ...(ev.id ? { id: ev.id } : {}) } });
            ev = { data: [] };
          } else if (!line.startsWith(':')) {
            const i = line.indexOf(':');
            const field = i < 0 ? line : line.slice(0, i);
            const value = i < 0 ? '' : line.slice(i + 1).replace(/^ /, '');
            if (field === 'data') ev.data.push(value);
            else if (field === 'event') ev.event = value;
            else if (field === 'id') ev.id = value;
          }
        }
      }
    } catch (e: any) {
      if (!ac.signal.aborted) ctx.emit({ kind: 'error', data: e?.message ?? String(e) });
    }
    ctx.done();
  })();
  return { send: () => { throw new Error('SSE is receive-only'); }, close: () => ac.abort() };
};
