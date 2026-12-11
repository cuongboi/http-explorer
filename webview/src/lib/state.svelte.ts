import type { CodeMode, FileModel, HttpResponseModel, ResolvedRequest, ScriptResult, StreamEvent, SuggestionItem } from '@shared/protocol';
import { DEFAULT_TARGET } from '@core/codegen';
import { ask, onMessage, persisted, post } from './vscode';

export interface ResultState {
  request?: ResolvedRequest;
  response?: HttpResponseModel;
  error?: string;
  scripts?: ScriptResult;
  stream?: StreamEvent[];
  at: number;
}

interface Persisted {
  expanded: Record<number, boolean>;
  tabs: Record<number, string>;
  globalsOpen: boolean;
  scriptTabs?: Record<number, 'pre' | 'post'>;
  code?: { target: string; mode: CodeMode; redact: boolean };
  codeOpen?: Record<number, boolean>;
}

class AppState {
  model = $state<FileModel | null>(null);
  /** Large payloads: raw (not deeply reactive), replaced on each update. */
  results = $state.raw<Record<number, ResultState>>({});
  previews = $state.raw<Record<number, { request?: ResolvedRequest; error?: string }>>({});
  sending = $state<Record<number, boolean>>({});
  /** Live log of open streams (WS, SSE, gRPC, MQTT, AMQP), per request. */
  streams = $state.raw<Record<number, StreamEvent[]>>({});
  envNames = $state<string[]>([]);
  env = $state<string | undefined>(undefined);
  expanded = $state<Record<number, boolean>>({});
  tabs = $state<Record<number, string>>({});
  globalsOpen = $state(false);
  focusIndex = $state<number | null>(null);
  catalog = $state.raw<{ path: string; module: string; sample?: string }[] | null>(null);
  /** Runtime variables set by scripts. */
  vars = $state.raw<{ file: Record<string, string>; global: Record<string, string> }>({ file: {}, global: {} });
  scriptTabs = $state<Record<number, 'pre' | 'post'>>({});
  /** Code card open state per request (open by default). */
  codeOpen = $state<Record<number, boolean>>({});
  code = $state<{ target: string; mode: CodeMode; redact: boolean }>({ target: DEFAULT_TARGET, mode: 'resolved', redact: false });

  constructor() {
    const saved = persisted.get<Persisted>();
    if (saved) {
      this.expanded = saved.expanded ?? {};
      this.tabs = saved.tabs ?? {};
      this.globalsOpen = saved.globalsOpen ?? false;
      this.scriptTabs = saved.scriptTabs ?? {};
      if (saved.code) this.code = saved.code;
      this.codeOpen = saved.codeOpen ?? {};
    }
    onMessage((m) => {
      switch (m.type) {
        case 'model':
          this.model = m.model;
          break;
        case 'environments':
          this.envNames = m.names;
          this.env = m.selected;
          break;
        case 'sending':
          this.sending[m.index] = true;
          this.streams = { ...this.streams, [m.index]: [] };
          break;
        case 'streamEvent':
          this.streams = { ...this.streams, [m.index]: [...(this.streams[m.index] ?? []), m.event] };
          break;
        case 'response':
          this.sending[m.index] = false;
          if (m.stream) this.streams = { ...this.streams, [m.index]: m.stream };
          this.results = { ...this.results, [m.index]: { request: m.request, response: m.response, error: m.error, scripts: m.scripts, stream: m.stream, at: Date.now() } };
          break;
        case 'preview':
          this.previews = { ...this.previews, [m.index]: { request: m.request, error: m.error } };
          break;
        case 'focusRequest':
          this.expanded[m.index] = true;
          this.focusIndex = m.index;
          this.save();
          break;
        case 'fakeCatalog':
          this.catalog = m.entries;
          break;
        case 'vars':
          this.vars = { file: m.file, global: m.global };
          break;
      }
    });
    post({ type: 'ready' });
  }

  save() {
    persisted.set<Persisted>({
      expanded: $state.snapshot(this.expanded),
      tabs: $state.snapshot(this.tabs),
      globalsOpen: this.globalsOpen,
      scriptTabs: $state.snapshot(this.scriptTabs),
      code: $state.snapshot(this.code),
      codeOpen: $state.snapshot(this.codeOpen),
    });
  }

  toggle(index: number, open?: boolean) {
    this.expanded[index] = open ?? !this.expanded[index];
    this.save();
  }

  setAll(open: boolean) {
    const next: Record<number, boolean> = {};
    for (const r of this.model?.requests ?? []) next[r.index] = open;
    this.expanded = next;
    this.save();
  }

  setTab(index: number, tab: string) {
    this.tabs[index] = tab;
    this.save();
  }

  closePreview(index: number) {
    const next = { ...this.previews };
    delete next[index];
    this.previews = next;
  }

  loadCatalog() {
    if (!this.catalog) post({ type: 'fakeCatalog' });
  }

  suggest(index: number, field: 'url' | 'headerKey' | 'headerValue' | 'variable' | 'fake', prefix: string, headerKey?: string) {
    return ask<SuggestionItem[]>(
      (id) => ({ type: 'suggest', id, index, field, prefix, headerKey }),
      (m, id) => (m.type === 'suggestions' && m.id === id ? m.items : undefined),
    );
  }

  generateCode(index: number) {
    const { target, mode, redact } = this.code;
    return ask<{ code?: string; error?: string }>(
      (id) => ({ type: 'codegen', id, index, target, mode, redact }),
      (m, id) => (m.type === 'code' && m.id === id ? { code: m.code, error: m.error } : undefined),
    );
  }

  /** Opens the file dialog; resolves with a path relative to the .http file (undefined if cancelled). */
  pickFile() {
    return ask<{ path?: string; size?: number }>(
      (id) => ({ type: 'pickFile', id }),
      (m, id) => (m.type === 'file' && m.id === id ? { path: m.path, size: m.size } : undefined),
    );
  }

  statFile(path: string) {
    return ask<{ size?: number; missing?: boolean }>(
      (id) => ({ type: 'statFile', id, path }),
      (m, id) => (m.type === 'file' && m.id === id ? { size: m.size, missing: m.missing } : undefined),
    );
  }

  fakeSamples(path: string) {
    return ask<string[]>(
      (id) => ({ type: 'fakeSample', id, path }),
      (m, id) => (m.type === 'fakeSamples' && m.id === id ? m.samples : undefined),
    );
  }
}

export const app = new AppState();
