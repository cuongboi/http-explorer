import * as vscode from 'vscode';
import * as path from 'node:path';
import * as fs from 'node:fs/promises';
import { CODE_TARGETS, findTarget } from '../core/codegen';
import { curlToHttp } from '../core/curl';
import { openApiToHttp, parseSpec } from '../core/openapi';
import { parseHttpFile, requestAtLine } from '../core/parser';
import { insertRequest } from './editing';
import { HttpEditorProvider } from './editorProvider';
import { mcpConfigJson } from './mcp';
import { formatResponse, ResponseContentProvider } from './responseView';
import { Session } from './session';

const TEMPLATE = `# HTTP Explorer — requests are separated by ###
@host = https://httpbin.org

###
# @name getExample
GET {{host}}/get?source=http-explorer
Accept: application/json

###
# @name createUser
POST {{host}}/post
Content-Type: application/json

{
  "id": "{{ fake.string.uuid() }}",
  "name": "{{ fake.person.fullName() }}",
  "email": "{{ fake.internet.email() }}"
}
`;

export function registerCommands(context: vscode.ExtensionContext, session: Session, editor: HttpEditorProvider) {
  const responses = new ResponseContentProvider();
  const reg = (id: string, fn: (...args: any[]) => unknown) => context.subscriptions.push(vscode.commands.registerCommand(id, fn));
  context.subscriptions.push(vscode.workspace.registerTextDocumentContentProvider(ResponseContentProvider.scheme, responses));

  const activeHttpDoc = (): vscode.TextDocument | undefined => {
    const d = vscode.window.activeTextEditor?.document;
    return d && /\.(http|rest)$/.test(d.uri.fsPath) ? d : undefined;
  };

  const sendAndShow = async (doc: vscode.TextDocument, index: number) => {
    const req = parseHttpFile(doc.getText()).requests[index];
    if (req?.protocol) {
      // Streams need the live message log and a Disconnect button: run them in the explorer view.
      await vscode.commands.executeCommand('vscode.openWith', doc.uri, HttpEditorProvider.viewType);
      setTimeout(() => editor.focus(doc.uri, index), 300);
      void session.send(doc, index);
      return;
    }
    const result = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Window, title: `$(sync~spin) ${req?.name ?? 'request'}` },
      () => session.send(doc, index),
    );
    const text = result.response ? formatResponse(result.response) : `Error: ${result.error}`;
    await responses.show(doc.uri.fsPath, req?.name ?? `request-${index}`, text);
  };

  reg('httpExplorer.newFile', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]?.uri;
    const target = await vscode.window.showSaveDialog({
      defaultUri: folder ? vscode.Uri.joinPath(folder, 'requests.http') : undefined,
      filters: { 'HTTP files': ['http', 'rest'] },
    });
    if (!target) return;
    await vscode.workspace.fs.writeFile(target, Buffer.from(TEMPLATE, 'utf8'));
    await vscode.commands.executeCommand('vscode.openWith', target, HttpEditorProvider.viewType);
  });

  reg('httpExplorer.openAsText', async (uri?: vscode.Uri) => {
    const target = uri ?? activeHttpDoc()?.uri;
    if (target) await vscode.commands.executeCommand('vscode.openWith', target, 'default');
  });

  reg('httpExplorer.openInExplorer', async (uri?: vscode.Uri, index?: number) => {
    const target = uri ?? activeHttpDoc()?.uri;
    if (!target) return;
    await vscode.commands.executeCommand('vscode.openWith', target, HttpEditorProvider.viewType);
    if (index !== undefined) setTimeout(() => editor.focus(target, index), 300);
  });

  reg('httpExplorer.sendRequestAt', async (uri: vscode.Uri, index: number) => {
    const doc = await vscode.workspace.openTextDocument(uri);
    await sendAndShow(doc, index);
  });

  reg('httpExplorer.sendRequest', async () => {
    const ed = vscode.window.activeTextEditor;
    if (!ed || !activeHttpDoc()) return;
    const req = requestAtLine(parseHttpFile(ed.document.getText()), ed.selection.active.line);
    if (req) await sendAndShow(ed.document, req.index);
  });

  reg('httpExplorer.copyAsCode', async (uri?: vscode.Uri, index?: number) => {
    let doc: vscode.TextDocument | undefined;
    if (uri) doc = await vscode.workspace.openTextDocument(uri);
    else doc = activeHttpDoc();
    if (!doc) return void vscode.window.showWarningMessage('Open a .http file first.');
    if (index === undefined) {
      const ed = vscode.window.activeTextEditor;
      index = ed && ed.document === doc ? requestAtLine(parseHttpFile(doc.getText()), ed.selection.active.line)?.index : undefined;
    }
    if (index === undefined) return void vscode.window.showWarningMessage('Put the cursor inside a request.');
    const last = context.globalState.get<string>('httpExplorer.codeTarget');
    const items = CODE_TARGETS.map((t) => ({ label: `${t.language}: ${t.client}`, id: t.id, description: t.id === last ? 'last used' : '' }));
    items.sort((a, b) => (a.id === last ? -1 : b.id === last ? 1 : 0));
    const pick = await vscode.window.showQuickPick(items, { placeHolder: 'Copy request as…', matchOnDescription: true });
    if (!pick) return;
    await context.globalState.update('httpExplorer.codeTarget', pick.id);
    try {
      await vscode.env.clipboard.writeText(await session.code(doc, index, pick.id, 'resolved', false));
      void vscode.window.setStatusBarMessage(`$(check) ${findTarget(pick.id)?.client ?? pick.id} code copied`, 2500);
    } catch (e: any) {
      void vscode.window.showErrorMessage(`HTTP Explorer: ${e?.message ?? e}`);
    }
  });

  reg('httpExplorer.sendAll', async () => {
    const doc = activeHttpDoc();
    if (!doc) return;
    const count = parseHttpFile(doc.getText()).requests.length;
    for (let i = 0; i < count; i++) await sendAndShow(doc, i);
  });

  reg('httpExplorer.selectEnvironment', async () => {
    const uri = activeHttpDoc()?.uri ?? vscode.workspace.workspaceFolders?.[0]?.uri;
    if (!uri) return;
    const names = session.environmentNames(uri.scheme === 'file' && /\.(http|rest)$/.test(uri.fsPath) ? uri : vscode.Uri.joinPath(uri, 'x.http'));
    const pick = await vscode.window.showQuickPick(
      [{ label: '$(circle-slash) No environment', name: undefined as string | undefined }, ...names.map((n) => ({ label: n, name: n as string | undefined, description: n === session.environment ? 'current' : '' }))],
      { placeHolder: names.length ? 'Select environment' : 'No environments found (add http-client.env.json or .env.<name>)' },
    );
    if (pick) await session.setEnvironment(pick.name);
  });

  reg('httpExplorer.importCurl', async () => {
    const doc = activeHttpDoc();
    const text = curlToHttp(await vscode.env.clipboard.readText());
    if (doc) {
      await insertRequest(doc, text);
    } else {
      const d = await vscode.workspace.openTextDocument({ language: 'http', content: text + '\n' });
      await vscode.window.showTextDocument(d);
    }
  });

  reg('httpExplorer.generateFromOpenApi', async () => {
    const source = await vscode.window.showQuickPick(['From file…', 'From URL…'], { placeHolder: 'OpenAPI / Swagger source' });
    if (!source) return;
    let text: string | undefined;
    let base = 'api';
    if (source === 'From file…') {
      const files = await vscode.window.showOpenDialog({ filters: { OpenAPI: ['json', 'yaml', 'yml'] }, canSelectMany: false });
      if (!files?.[0]) return;
      text = await fs.readFile(files[0].fsPath, 'utf8');
      base = path.basename(files[0].fsPath).replace(/\.(json|ya?ml)$/, '');
    } else {
      const url = await vscode.window.showInputBox({ prompt: 'OpenAPI spec URL', placeHolder: 'https://petstore3.swagger.io/api/v3/openapi.json' });
      if (!url) return;
      text = await (await fetch(url)).text();
    }
    const http = openApiToHttp(await parseSpec(text));
    const folder = vscode.workspace.workspaceFolders?.[0]?.uri;
    const target = await vscode.window.showSaveDialog({ defaultUri: folder ? vscode.Uri.joinPath(folder, `${base}.http`) : undefined, filters: { 'HTTP files': ['http'] } });
    if (!target) return;
    await vscode.workspace.fs.writeFile(target, Buffer.from(http, 'utf8'));
    await vscode.commands.executeCommand('vscode.openWith', target, HttpEditorProvider.viewType);
  });

  reg('httpExplorer.copyMcpConfig', async () => {
    await vscode.env.clipboard.writeText(mcpConfigJson(context));
    void vscode.window.showInformationMessage('MCP config copied. Paste it into your MCP client config (Claude Code, Cursor, Claude Desktop…). Note: the path changes when the extension updates.');
  });

  reg('httpExplorer.addSkillsToWorkspace', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0]?.uri;
    if (!folder) return void vscode.window.showWarningMessage('Open a folder first.');
    const picks = await vscode.window.showQuickPick(
      [
        { label: '.github/skills', description: 'GitHub Copilot', picked: true },
        { label: '.claude/skills', description: 'Claude Code', picked: true },
        { label: '.agents/skills', description: 'Other Agent Skills clients' },
      ],
      { canPickMany: true, placeHolder: 'Where should the skills be added?' },
    );
    if (!picks?.length) return;
    const src = vscode.Uri.joinPath(context.extensionUri, 'skills');
    for (const p of picks) {
      for (const skill of ['http-file-authoring', 'api-testing']) {
        const dest = vscode.Uri.joinPath(folder, p.label, skill);
        await vscode.workspace.fs.copy(vscode.Uri.joinPath(src, skill), dest, { overwrite: true });
      }
    }
    void vscode.window.showInformationMessage(`HTTP skills added to ${picks.map((p) => p.label).join(', ')}. Commit them to share with your team.`);
  });
}
