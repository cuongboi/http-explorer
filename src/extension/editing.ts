import * as vscode from 'vscode';
import { parseHttpFile } from '../core/parser';
import { applyPatch, newRequestText, RequestPatch, serializeRequest } from '../core/serializer';

/** All UI edits go through WorkspaceEdit on the TextDocument: native undo, dirty state and save keep working. */

function lineEndPos(doc: vscode.TextDocument, line: number): vscode.Position {
  return doc.lineAt(Math.min(line, doc.lineCount - 1)).range.end;
}

function eolOf(doc: vscode.TextDocument): string {
  return doc.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';
}

export async function patchRequest(doc: vscode.TextDocument, index: number, patch: RequestPatch): Promise<boolean> {
  const file = parseHttpFile(doc.getText());
  const req = file.requests[index];
  if (!req) return false;
  const next = applyPatch(req, patch);
  const text = serializeRequest(next).join(eolOf(doc));
  let start = req.range.start;
  let replacement = req.range.end >= doc.lineCount - 1 ? text.replace(/(\r?\n)+$/, eolOf(doc)) : text.replace(/(\r?\n)$/, '');
  if (patch.name !== undefined) {
    // The name is written on the `### <name>` separator line above the request.
    const sepLine = next.separatorComment ? `### ${next.separatorComment}` : '###';
    const hasSep = start > 0 && /^###/.test(doc.lineAt(start - 1).text);
    if (hasSep) start -= 1;
    if (hasSep || next.separatorComment) replacement = `${sepLine}${eolOf(doc)}${replacement}`;
  }
  const range = new vscode.Range(new vscode.Position(start, 0), lineEndPos(doc, req.range.end));
  const current = doc.getText(range);
  if (current === replacement) return true;
  const edit = new vscode.WorkspaceEdit();
  edit.replace(doc.uri, range, replacement);
  return vscode.workspace.applyEdit(edit);
}

/** Inserts a request block after `afterIndex` (or at the end of the file). */
export async function insertRequest(doc: vscode.TextDocument, requestText: string, afterIndex?: number, name?: string): Promise<number> {
  const sepLine = name ? `### ${name}` : '###';
  const eol = eolOf(doc);
  const file = parseHttpFile(doc.getText());
  const block = requestText.replace(/\r?\n/g, eol);
  const edit = new vscode.WorkspaceEdit();
  let newIndex: number;
  const after = afterIndex !== undefined ? file.requests[afterIndex] : undefined;
  if (after && after.range.end + 1 < doc.lineCount) {
    edit.insert(doc.uri, new vscode.Position(after.range.end + 1, 0), `${sepLine}${eol}${block}${eol}${eol}`);
    newIndex = after.index + 1;
  } else {
    const text = doc.getText();
    const prefix = text.length === 0 ? '' : text.endsWith('\n') ? '' : eol;
    const sep = file.requests.length || text.trim().length ? `${eol}${sepLine}${eol}` : name ? `${sepLine}${eol}` : '';
    edit.insert(doc.uri, doc.lineAt(doc.lineCount - 1).range.end, `${prefix}${sep}${block}${eol}`);
    newIndex = file.requests.length;
  }
  await vscode.workspace.applyEdit(edit);
  return newIndex;
}

export async function addRequest(doc: vscode.TextDocument, afterIndex?: number): Promise<number> {
  return insertRequest(doc, newRequestText({ method: 'GET', url: 'https://httpbin.org/get' }), afterIndex);
}

export async function duplicateRequest(doc: vscode.TextDocument, index: number): Promise<number> {
  const file = parseHttpFile(doc.getText());
  const req = file.requests[index];
  if (!req) return index;
  const copy = req.metaName ? applyPatch(req, { name: `${req.metaName}_copy` }) : req;
  const lines = serializeRequest(copy);
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return insertRequest(doc, lines.join('\n'), index, copy.separatorComment);
}

export async function deleteRequest(doc: vscode.TextDocument, index: number): Promise<void> {
  const file = parseHttpFile(doc.getText());
  const req = file.requests[index];
  if (!req) return;
  let start = req.range.start;
  if (start > 0 && /^###/.test(doc.lineAt(start - 1).text)) start -= 1;
  const end = req.range.end + 1 < doc.lineCount ? new vscode.Position(req.range.end + 1, 0) : lineEndPos(doc, req.range.end);
  const edit = new vscode.WorkspaceEdit();
  edit.delete(doc.uri, new vscode.Range(new vscode.Position(start, 0), end));
  await vscode.workspace.applyEdit(edit);
}
