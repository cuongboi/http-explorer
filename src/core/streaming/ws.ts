import WebSocket from 'ws';
import { Adapter, bodyMessages } from './index';

export const openWs: Adapter = (ctx) => new Promise((resolve, reject) => {
  const headers: Record<string, string> = {};
  for (const h of ctx.request.headers) headers[h.key] = h.value;
  const ws = new WebSocket(ctx.request.url, { headers, handshakeTimeout: 10_000 });
  // Say which address was tried: `localhost` may resolve to IPv4 or IPv6, and another server can hold the other one.
  let target = ctx.request.url;
  (ws as any)._req?.on?.('socket', (sock: any) => sock.on('connect', () => { target = `${sock.remoteAddress}:${sock.remotePort}`; }));
  const describe = (e: Error) => {
    const code = (e as any).code ?? (e as any).errors?.[0]?.code;
    let msg = e.message || code || 'connection failed';
    if (/socket hang up/i.test(msg) || code === 'ECONNRESET') msg = `The server at ${target} closed the connection without a WebSocket handshake (it may be a TLS server: try wss://, or another server answers on this address)`;
    else if (/timed out/i.test(msg)) msg = `No WebSocket handshake reply from ${target} within 10 s (is this a TLS server? try wss://, or a different server answers on this address)`;
    else if (code === 'ECONNREFUSED') msg = `Connection refused at ${ctx.request.url} (${(e as any).errors?.map((x: any) => `${x.address}:${x.port}`).join(', ') || 'no server listening'})`;
    if (/localhost/.test(ctx.request.url)) msg += '. Note: localhost may resolve to 127.0.0.1 or ::1; try ws://127.0.0.1:… or ws://[::1]:… explicitly.';
    return Object.assign(new Error(msg), { code });
  };
  let opened = false;
  ws.on('open', () => {
    opened = true;
    ctx.emit({ kind: 'open', data: ctx.request.url });
    const session = { send: (d: string) => new Promise<void>((res, rej) => ws.send(d, (e) => (e ? rej(e) : res()))), close: () => ws.close() };
    resolve(session);
    for (const m of bodyMessages(ctx.request.body)) {
      ws.send(m);
      ctx.emit({ kind: 'message', dir: 'out', data: m });
    }
  });
  ws.on('message', (d, isBinary) => ctx.emit({ kind: 'message', dir: 'in', data: isBinary ? `<binary ${(d as Buffer).length} bytes>` : d.toString() }));
  ws.on('error', (e) => { if (!opened) reject(describe(e)); else ctx.emit({ kind: 'error', data: e.message }); });
  ws.on('close', (code, reason) => { if (opened) ctx.emit({ kind: 'message', dir: 'in', data: `closed ${code}${reason.length ? ` ${reason}` : ''}`, meta: { system: true } }); if (opened) ctx.done(); });
});
