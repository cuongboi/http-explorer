import type { HostToWebview, WebviewToHost } from '@shared/protocol';

interface VsCodeApi {
  postMessage(msg: unknown): void;
  getState<T>(): T | undefined;
  setState<T>(s: T): void;
}
declare function acquireVsCodeApi(): VsCodeApi;

const api: VsCodeApi = typeof acquireVsCodeApi === 'function'
  ? acquireVsCodeApi()
  : { postMessage: (m) => console.log('[post]', m), getState: () => undefined, setState: () => {} };

export function post(msg: WebviewToHost) {
  api.postMessage(msg);
}

export const persisted = {
  get<T>(): T | undefined { return api.getState<T>(); },
  set<T>(s: T) { api.setState(s); },
};

type Listener = (msg: HostToWebview) => void;
const listeners = new Set<Listener>();
window.addEventListener('message', (e: MessageEvent<HostToWebview>) => {
  for (const l of listeners) l(e.data);
});

export function onMessage(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

let nextId = 1;
/** Request/response over postMessage, matched by id (suggestions, fake samples). */
export function ask<T>(build: (id: number) => WebviewToHost, pick: (m: HostToWebview, id: number) => T | undefined): Promise<T> {
  const id = nextId++;
  return new Promise((resolve) => {
    const off = onMessage((m) => {
      const v = pick(m, id);
      if (v !== undefined) {
        off();
        resolve(v);
      }
    });
    post(build(id));
  });
}
