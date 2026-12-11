import * as vscode from 'vscode';
import { HttpResponseModel } from '../core/model';

/** Opens a response body in a regular editor tab, with a language picked from the content type. */
export async function openResponseDocument(r: HttpResponseModel) {
  const ct = r.contentType;
  const language = /json/.test(ct) ? 'json' : /html/.test(ct) ? 'html' : /xml/.test(ct) ? 'xml' : /javascript/.test(ct) ? 'javascript' : 'plaintext';
  let content = r.body;
  if (language === 'json' && r.parsedBody !== undefined) content = JSON.stringify(r.parsedBody, null, 2);
  const doc = await vscode.workspace.openTextDocument({ language, content });
  await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preview: true });
}

/** Read-only virtual document used to show responses for requests sent from the text editor (CodeLens). */
export class ResponseContentProvider implements vscode.TextDocumentContentProvider {
  static readonly scheme = 'http-explorer-response';
  private contents = new Map<string, string>();
  private emitter = new vscode.EventEmitter<vscode.Uri>();
  readonly onDidChange = this.emitter.event;

  provideTextDocumentContent(uri: vscode.Uri): string {
    return this.contents.get(uri.toString()) ?? '';
  }

  async show(sourceFile: string, name: string, text: string) {
    const uri = vscode.Uri.from({ scheme: ResponseContentProvider.scheme, path: `/${name.replace(/[^\w.-]+/g, '_')}.http-response`, query: sourceFile });
    this.contents.set(uri.toString(), text);
    this.emitter.fire(uri);
    const doc = await vscode.workspace.openTextDocument(uri);
    await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true, preview: true });
  }
}

export function formatResponse(r: HttpResponseModel): string {
  const head = [`HTTP ${r.status} ${r.statusText}  ·  ${r.timeMs} ms  ·  ${formatBytes(r.size)}`];
  for (const h of r.headers) head.push(`${h.key}: ${h.value}`);
  let body = r.body;
  if (r.parsedBody !== undefined) body = JSON.stringify(r.parsedBody, null, 2);
  if (r.imageBase64) body = `<image ${r.contentType}, ${formatBytes(r.size)}>`;
  return `${head.join('\n')}\n\n${body}${r.truncated ? '\n\n… (truncated)' : ''}`;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
