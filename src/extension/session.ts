import * as vscode from 'vscode';
import * as path from 'node:path';
import { loadEnvironments } from '../core/environments';
import { generateCode, resolvedCodeRequest, templateCodeRequest } from '../core/codegen';
import { SendResult, StreamEvent } from '../core/model';
import type { StreamSession } from '../core/streaming';
import { parseHttpFile } from '../core/parser';
import { redactHeaders } from '../core/redact';
import { ResponseStore, runRequest, previewRequest } from '../core/runner';

/** Extension-wide state shared by the custom editor, CodeLens, commands and the MCP bridge. */
export class Session implements vscode.Disposable {
  readonly store = new ResponseStore();
  /** Last result per file and request index, so reopened editors can show them again. */
  private results = new Map<string, Map<number, SendResult>>();
  private inflight = new Map<string, AbortController>();
  private streams = new Map<string, StreamSession>();
  private readonly streamEmitter = new vscode.EventEmitter<{ file: string; index: number; event: StreamEvent }>();
  /** Live events of open streaming requests (WS, SSE, gRPC, MQTT, AMQP). */
  readonly onDidStreamEvent = this.streamEmitter.event;
  private readonly envEmitter = new vscode.EventEmitter<string | undefined>();
  private readonly resultEmitter = new vscode.EventEmitter<{ file: string; index: number; result: SendResult }>();
  private readonly sendingEmitter = new vscode.EventEmitter<{ file: string; index: number }>();
  readonly onDidChangeEnvironment = this.envEmitter.event;
  readonly onDidRecordResult = this.resultEmitter.event;
  readonly onDidStartSending = this.sendingEmitter.event;
  private readonly varsEmitter = new vscode.EventEmitter<void>();
  /** Fires when script variables may have changed (after any run, or a clear). */
  readonly onDidChangeVars = this.varsEmitter.event;
  private status: vscode.StatusBarItem;

  constructor(private readonly context: vscode.ExtensionContext) {
    this.status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    this.status.command = 'httpExplorer.selectEnvironment';
    this.updateStatus();
  }

  get environment(): string | undefined {
    return this.context.workspaceState.get<string>('httpExplorer.env');
  }

  async setEnvironment(name: string | undefined) {
    await this.context.workspaceState.update('httpExplorer.env', name);
    this.updateStatus();
    this.envEmitter.fire(name);
  }

  showStatus(show: boolean) {
    if (show) this.status.show(); else this.status.hide();
  }

  private updateStatus() {
    this.status.text = `$(globe) ${this.environment ?? 'no env'}`;
    this.status.tooltip = 'HTTP Explorer: select environment';
  }

  rootFor(uri: vscode.Uri): string | undefined {
    return vscode.workspace.getWorkspaceFolder(uri)?.uri.fsPath;
  }

  environmentNames(uri: vscode.Uri): string[] {
    return loadEnvironments(path.dirname(uri.fsPath), this.rootFor(uri)).names;
  }

  environmentVariables(uri: vscode.Uri): Record<string, string> {
    return loadEnvironments(path.dirname(uri.fsPath), this.rootFor(uri)).variables(this.environment);
  }

  config() {
    const c = vscode.workspace.getConfiguration('httpExplorer');
    return {
      timeoutMs: c.get<number>('timeout', 30000),
      fakerLocale: c.get<string>('faker.locale', 'en'),
      fakerSeed: c.get<number | null>('faker.seed', null),
      maxPreviewBytes: c.get<number>('maxResponsePreviewBytes', 1024 * 1024),
      agentAllowRequests: c.get<boolean>('agent.allowRequests', true),
      agentBlockedEnvironments: c.get<string[]>('agent.blockedEnvironments', ['prod*']),
      agentAllowedHosts: c.get<string[]>('agent.allowedHosts', ['localhost', '127.0.0.1']),
    };
  }

  private runOptions(doc: vscode.TextDocument, index: number) {
    const c = this.config();
    return {
      filePath: doc.uri.fsPath,
      text: doc.getText(),
      index,
      envName: this.environment,
      rootDir: this.rootFor(doc.uri),
      store: this.store,
      fakerLocale: c.fakerLocale,
      fakerSeed: c.fakerSeed,
      timeoutMs: c.timeoutMs,
      maxPreviewBytes: c.maxPreviewBytes,
      // Imports and @refs read unsaved editor text when the file is open.
      readText: async (abs: string) => {
        const open = vscode.workspace.textDocuments.find((d) => d.uri.scheme === 'file' && d.uri.fsPath === abs);
        return open ? open.getText() : new TextDecoder().decode(await vscode.workspace.fs.readFile(vscode.Uri.file(abs)));
      },
      onResult: (file: string, i: number, result: SendResult) => this.record(file, i, result),
    };
  }

  async send(doc: vscode.TextDocument, index: number): Promise<SendResult> {
    const key = `${doc.uri.toString()}#${index}`;
    this.inflight.get(key)?.abort();
    const controller = new AbortController();
    this.inflight.set(key, controller);
    this.sendingEmitter.fire({ file: doc.uri.fsPath, index });
    try {
      const result = await runRequest({
        ...this.runOptions(doc, index),
        signal: controller.signal,
        onStreamEvent: (event) => this.streamEmitter.fire({ file: doc.uri.fsPath, index, event }),
        onStreamSession: (s) => this.streams.set(key, s),
      });
      this.record(doc.uri.fsPath, index, result);
      return result;
    } finally {
      if (this.inflight.get(key) === controller) {
        this.inflight.delete(key);
        this.streams.delete(key);
      }
    }
  }

  cancel(doc: vscode.TextDocument, index: number) {
    this.inflight.get(`${doc.uri.toString()}#${index}`)?.abort();
  }

  /** Sends one more message on an open stream. */
  async streamSend(doc: vscode.TextDocument, index: number, data: string) {
    const s = this.streams.get(`${doc.uri.toString()}#${index}`);
    if (!s) throw new Error('Not connected');
    await s.send(data);
  }

  preview(doc: vscode.TextDocument, index: number) {
    return previewRequest(this.runOptions(doc, index));
  }

  /** Also called by the MCP bridge so agent-sent requests appear in the UI. */
  record(file: string, index: number, result: SendResult) {
    let m = this.results.get(file);
    if (!m) this.results.set(file, (m = new Map()));
    m.set(index, result);
    this.resultEmitter.fire({ file, index, result });
    this.varsEmitter.fire();
  }

  resultsFor(file: string): Map<number, SendResult> {
    return this.results.get(file) ?? new Map();
  }

  /** Code snippet for a request: resolved (variables substituted) or as written in the file. */
  async code(doc: vscode.TextDocument, index: number, target: string, mode: 'resolved' | 'template', redact: boolean): Promise<string> {
    let r;
    if (mode === 'template') {
      const req = parseHttpFile(doc.getText()).requests[index];
      if (!req) throw new Error(`No request at index ${index}`);
      r = templateCodeRequest(req);
    } else {
      r = resolvedCodeRequest(await this.preview(doc, index));
    }
    if (redact) r = { ...r, headers: redactHeaders(r.headers) };
    return generateCode(r, target);
  }

  /** Script variables for display: file vars of `file` and global vars. */
  varsFor(file: string): { file: Record<string, string>; global: Record<string, string> } {
    const show = (o: Record<string, unknown>) => {
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(o)) {
        const t = typeof v === 'string' ? v : JSON.stringify(v) ?? String(v);
        out[k] = t.length > 200 ? `${t.slice(0, 200)}…` : t;
      }
      return out;
    };
    return { file: show(this.store.vars(file)), global: show(this.store.globalVars) };
  }

  clearVars(file: string | undefined) {
    this.store.clear(file);
    this.varsEmitter.fire();
  }

  /** Variables set by scripts (global, then this file's), for variable suggestions. */
  scriptVars(file: string): Record<string, unknown> {
    return { ...this.store.globalVars, ...this.store.vars(file) };
  }

  /** Named response bodies, for variable suggestions. */
  responseBodies(file: string): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [name, s] of this.store.get(file)) out[name] = s.response.parsedBody ?? s.response.body;
    return out;
  }

  dispose() {
    for (const c of this.inflight.values()) c.abort();
    this.status.dispose();
    this.envEmitter.dispose();
    this.resultEmitter.dispose();
    this.sendingEmitter.dispose();
    this.streamEmitter.dispose();
    this.varsEmitter.dispose();
  }
}
