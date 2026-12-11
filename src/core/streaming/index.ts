// Streaming protocols (WS, SSE, gRPC, MQTT, AMQP). No 'vscode' imports here.
import type { Header, ResolvedRequest, StreamEvent, StreamProtocol } from '../model';

export interface StreamSession {
  /** Sends one message (WS text, MQTT/AMQP publish, gRPC client-stream message). */
  send(data: string): Promise<void> | void;
  close(): void;
}

export interface StreamContext {
  request: ResolvedRequest;
  baseDir: string;
  metadata: Record<string, string>;
  signal: AbortSignal;
  emit(ev: Omit<StreamEvent, 'at'>): void;
  /** Resolves when the stream has ended (closed by either side). */
  done: () => void;
}

export { protocolOf } from './protocol';

export type Adapter = (ctx: StreamContext) => Promise<StreamSession>;

export const header = (hs: Header[], name: string) => hs.find((h) => h.key.toLowerCase() === name.toLowerCase())?.value;

/** Body split into messages: chunks separated by a blank line. */
export function bodyMessages(body: ResolvedRequest['body']): string[] {
  if (typeof body !== 'string' || !body.trim()) return [];
  return body.split(/\r?\n\s*\r?\n/).map((s) => s.trim()).filter(Boolean);
}

async function adapterFor(p: StreamProtocol): Promise<Adapter> {
  switch (p) {
    case 'ws': return (await import('./ws')).openWs;
    case 'sse': return (await import('./sse')).openSse;
    case 'grpc': return (await import('./grpc')).openGrpc;
    case 'mqtt': return (await import('./mqtt')).openMqtt;
    case 'amqp': return (await import('./amqp')).openAmqp;
  }
}

export interface StreamRun {
  session: Promise<StreamSession>;
  /** Resolves with every event when the stream ends. */
  finished: Promise<StreamEvent[]>;
}

/** Opens a stream; it runs until the server closes it, `signal` aborts, or `durationMs` passes. */
export function openStream(
  protocol: StreamProtocol,
  o: { request: ResolvedRequest; baseDir: string; metadata: Record<string, string>; signal?: AbortSignal; durationMs?: number; onEvent?: (e: StreamEvent) => void },
): StreamRun {
  const events: StreamEvent[] = [];
  const ctrl = new AbortController();
  o.signal?.addEventListener('abort', () => ctrl.abort(), { once: true });
  if (o.signal?.aborted) ctrl.abort();
  let finish!: () => void;
  const finished = new Promise<StreamEvent[]>((res) => { finish = () => res(events); });
  let ended = false;
  const emit = (e: Omit<StreamEvent, 'at'>) => {
    if (ended) return;
    const ev = { ...e, at: Date.now() } as StreamEvent;
    events.push(ev);
    o.onEvent?.(ev);
  };
  const done = () => {
    if (ended) return;
    emit({ kind: 'close' });
    ended = true;
    finish();
  };
  const session = (async () => {
    const adapter = await adapterFor(protocol);
    const s = await adapter({ request: o.request, baseDir: o.baseDir, metadata: o.metadata, signal: ctrl.signal, emit, done });
    const stop = () => { try { s.close(); } catch { /* ignore */ } done(); };
    ctrl.signal.addEventListener('abort', stop, { once: true });
    if (ctrl.signal.aborted) stop();
    if (o.durationMs) setTimeout(() => ctrl.abort(), o.durationMs).unref?.();
    return {
      send: async (data: string) => {
        if (ended) throw new Error('Stream is closed');
        await s.send(data);
        emit({ kind: 'message', dir: 'out', data });
      },
      close: () => ctrl.abort(),
    };
  })();
  session.catch((e) => { emit({ kind: 'error', data: e?.message ?? String(e) }); done(); });
  return { session, finished };
}
