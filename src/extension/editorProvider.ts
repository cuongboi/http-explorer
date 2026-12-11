import * as path from 'node:path';
import * as vscode from 'vscode';
import { readFakerCatalog, sampleFaker } from '../core/faker';
import { parseHttpFile } from '../core/parser';
import { COMMON_HEADERS, fakeSuggestions, HEADER_VALUES, variableSuggestions } from '../core/suggest';
import type { FileModel, HostToWebview, WebviewToHost } from '../shared/protocol';
import { addRequest, deleteRequest, duplicateRequest, patchRequest } from './editing';
import { Session } from './session';
import { openResponseDocument } from './responseView';

export class HttpEditorProvider implements vscode.CustomTextEditorProvider {
  static readonly viewType = 'httpExplorer.editor';
  private panels = new Map<string, Set<vscode.WebviewPanel>>();

  constructor(private readonly context: vscode.ExtensionContext, private readonly session: Session) {}

  /** Focus a request in an already open explorer panel for this file. */
  focus(uri: vscode.Uri, index: number) {
    for (const p of this.panels.get(uri.toString()) ?? []) {
      p.reveal();
      void p.webview.postMessage({ type: 'focusRequest', index } satisfies HostToWebview);
    }
  }

  async resolveCustomTextEditor(document: vscode.TextDocument, panel: vscode.WebviewPanel): Promise<void> {
    const key = document.uri.toString();
    if (!this.panels.has(key)) this.panels.set(key, new Set());
    this.panels.get(key)!.add(panel);

    const webview = panel.webview;
    webview.options = { enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview')] };
    webview.html = this.html(webview);

    const post = (msg: HostToWebview) => void webview.postMessage(msg);
    const fileName = document.uri.path.split('/').pop() ?? 'file.http';

    const postModel = () => {
      const parsed = parseHttpFile(document.getText());
      const model: FileModel = { fileName, version: document.version, requests: parsed.requests, globals: parsed.globals };
      post({ type: 'model', model });
    };
    const postEnvs = () => post({ type: 'environments', names: this.session.environmentNames(document.uri), selected: this.session.environment });
    const postVars = () => post({ type: 'vars', ...this.session.varsFor(document.uri.fsPath) });

    let timer: NodeJS.Timeout | undefined;
    const subs: vscode.Disposable[] = [
      vscode.workspace.onDidChangeTextDocument((e) => {
        if (e.document.uri.toString() !== key || e.contentChanges.length === 0) return;
        clearTimeout(timer);
        timer = setTimeout(postModel, 120);
      }),
      this.session.onDidChangeEnvironment(postEnvs),
      this.session.onDidChangeVars(postVars),
      this.session.onDidStartSending((e) => {
        if (e.file === document.uri.fsPath) post({ type: 'sending', index: e.index });
      }),
      this.session.onDidStreamEvent((e) => {
        if (e.file === document.uri.fsPath) post({ type: 'streamEvent', index: e.index, event: e.event });
      }),
      this.session.onDidRecordResult((e) => {
        if (e.file === document.uri.fsPath) post({ type: 'response', index: e.index, ...e.result });
      }),
      panel.onDidChangeViewState(() => this.session.showStatus(panel.active)),
    ];
    this.session.showStatus(panel.active);

    panel.onDidDispose(() => {
      clearTimeout(timer);
      subs.forEach((s) => s.dispose());
      this.panels.get(key)?.delete(panel);
      this.session.showStatus(false);
    });

    webview.onDidReceiveMessage(async (msg: WebviewToHost) => {
      try {
        await this.handle(msg, document, post, postModel, () => { postEnvs(); postVars(); });
      } catch (e: any) {
        void vscode.window.showErrorMessage(`HTTP Explorer: ${e?.message ?? e}`);
      }
    });
  }

  private async handle(
    msg: WebviewToHost,
    doc: vscode.TextDocument,
    post: (m: HostToWebview) => void,
    postModel: () => void,
    postEnvs: () => void,
  ) {
    switch (msg.type) {
      case 'ready': {
        postModel();
        postEnvs();
        for (const [index, result] of this.session.resultsFor(doc.uri.fsPath)) post({ type: 'response', index, ...result });
        break;
      }
      case 'edit':
        // Patches carry full field values, so applying the latest one is safe even if versions raced.
        await patchRequest(doc, msg.index, msg.patch);
        break;
      case 'send':
        // Streams stay open until disconnected, so don't block other messages on them.
        void this.session.send(doc, msg.index);
        break;
      case 'streamSend':
        try {
          await this.session.streamSend(doc, msg.index, msg.data);
        } catch (e: any) {
          post({ type: 'streamEvent', index: msg.index, event: { kind: 'error', data: e?.message ?? String(e), at: Date.now() } });
        }
        break;
      case 'sendAll': {
        // Streaming requests are skipped: they only end when disconnected.
        const reqs = parseHttpFile(doc.getText()).requests;
        for (const r of reqs) if (!r.protocol) await this.session.send(doc, r.index);
        break;
      }
      case 'cancel':
        this.session.cancel(doc, msg.index);
        break;
      case 'preview': {
        try {
          post({ type: 'preview', index: msg.index, request: await this.session.preview(doc, msg.index) });
        } catch (e: any) {
          post({ type: 'preview', index: msg.index, error: e?.message ?? String(e) });
        }
        break;
      }
      case 'addRequest':
        post({ type: 'focusRequest', index: await addRequest(doc, msg.afterIndex) });
        break;
      case 'duplicateRequest':
        post({ type: 'focusRequest', index: await duplicateRequest(doc, msg.index) });
        break;
      case 'deleteRequest': {
        const req = parseHttpFile(doc.getText()).requests[msg.index];
        const ok = await vscode.window.showWarningMessage(`Delete request "${req?.name}"?`, { modal: true }, 'Delete');
        if (ok === 'Delete') await deleteRequest(doc, msg.index);
        break;
      }
      case 'revealInText': {
        const req = parseHttpFile(doc.getText()).requests[msg.index];
        const pos = new vscode.Position(req?.requestLine ?? 0, 0);
        await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, selection: new vscode.Range(pos, pos) });
        break;
      }
      case 'openAsText':
        await vscode.commands.executeCommand('vscode.openWith', doc.uri, 'default');
        break;
      case 'openResponseInEditor': {
        const r = this.session.resultsFor(doc.uri.fsPath).get(msg.index);
        if (r?.response) await openResponseDocument(r.response);
        break;
      }
      case 'selectEnvironment':
        await this.session.setEnvironment(msg.name || undefined);
        break;
      case 'suggest':
        post({ type: 'suggestions', id: msg.id, items: this.suggest(doc, msg) });
        break;
      case 'fakeSample':
        post({ type: 'fakeSamples', id: msg.id, samples: await sampleFaker(msg.path, 3, this.session.config().fakerLocale) });
        break;
      case 'fakeCatalog':
        post({ type: 'fakeCatalog', entries: readFakerCatalog() });
        break;
      case 'codegen': {
        try {
          post({ type: 'code', id: msg.id, code: await this.session.code(doc, msg.index, msg.target, msg.mode, msg.redact) });
        } catch (e: any) {
          post({ type: 'code', id: msg.id, error: e?.message ?? String(e) });
        }
        break;
      }
      case 'openCode': {
        const d = await vscode.workspace.openTextDocument({ language: msg.languageId, content: msg.code });
        await vscode.window.showTextDocument(d, { viewColumn: vscode.ViewColumn.Beside, preview: true });
        break;
      }
      case 'pickFile': {
        const dir = vscode.Uri.joinPath(doc.uri, '..');
        const picked = await vscode.window.showOpenDialog({ defaultUri: dir, canSelectMany: false, openLabel: 'Use file' });
        if (!picked?.[0]) {
          post({ type: 'file', id: msg.id });
          break;
        }
        let rel = path.relative(path.dirname(doc.uri.fsPath), picked[0].fsPath).split(path.sep).join('/');
        if (!rel.startsWith('.') && !path.isAbsolute(rel)) rel = `./${rel}`;
        const stat = await vscode.workspace.fs.stat(picked[0]);
        post({ type: 'file', id: msg.id, path: rel, size: stat.size });
        break;
      }
      case 'statFile': {
        try {
          const abs = path.resolve(path.dirname(doc.uri.fsPath), msg.path);
          const stat = await vscode.workspace.fs.stat(vscode.Uri.file(abs));
          post({ type: 'file', id: msg.id, path: msg.path, size: stat.size });
        } catch {
          post({ type: 'file', id: msg.id, path: msg.path, missing: true });
        }
        break;
      }
      case 'clearVars':
        this.session.clearVars(msg.scope === 'file' ? doc.uri.fsPath : undefined);
        break;
    }
  }

  private suggest(doc: vscode.TextDocument, msg: Extract<WebviewToHost, { type: 'suggest' }>) {
    const prefix = msg.prefix.toLowerCase();
    const match = (s: string) => s.toLowerCase().includes(prefix);
    switch (msg.field) {
      case 'headerKey':
        return COMMON_HEADERS.filter(([k]) => match(k)).map(([k, d]) => ({ label: k, insert: k, detail: d, kind: 'header' }));
      case 'headerValue':
        return (HEADER_VALUES[(msg.headerKey ?? '').toLowerCase()] ?? []).filter(match).map((v) => ({ label: v, insert: v, kind: 'value' }));
      case 'fake':
        return fakeSuggestions(msg.prefix);
      case 'variable': {
        const file = parseHttpFile(doc.getText());
        return variableSuggestions(file, this.session.environmentVariables(doc.uri), this.session.responseBodies(doc.uri.fsPath), this.session.scriptVars(doc.uri.fsPath)).filter((s) => match(s.label)).slice(0, 100);
      }
      case 'url': {
        const urls = new Set<string>();
        for (const r of parseHttpFile(doc.getText()).requests) urls.add(r.url);
        return [...urls].filter(match).slice(0, 30).map((u) => ({ label: u, insert: u, kind: 'url' }));
      }
    }
  }

  private html(webview: vscode.Webview): string {
    const base = vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview');
    const script = webview.asWebviewUri(vscode.Uri.joinPath(base, 'index.js'));
    const style = webview.asWebviewUri(vscode.Uri.joinPath(base, 'index.css'));
    const nonce = Array.from({ length: 32 }, () => Math.random().toString(36)[2]).join('');
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; img-src ${webview.cspSource} data: https:; font-src ${webview.cspSource}; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="stylesheet" href="${style}">
<title>HTTP Explorer</title>
</head>
<body>
<div id="app"></div>
<script nonce="${nonce}" src="${script}"></script>
</body>
</html>`;
  }
}
