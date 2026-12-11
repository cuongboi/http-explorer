import * as vscode from 'vscode';
import * as http from 'node:http';
import * as crypto from 'node:crypto';
import * as path from 'node:path';
import { SendResult } from '../core/model';
import { parseHttpFile } from '../core/parser';
import { Session } from './session';

/**
 * Local bridge between the MCP server process and the running extension:
 * - lets agent writes go through WorkspaceEdit (undo history, no clobbering of unsaved edits)
 * - shares the selected environment and agent safety settings
 * - shows agent-sent responses in the open explorer UI
 * Bound to 127.0.0.1 with a random token.
 */
export class McpBridge implements vscode.Disposable {
  private server?: http.Server;
  readonly token = crypto.randomBytes(24).toString('hex');
  port = 0;

  constructor(private readonly session: Session) {}

  async start(): Promise<void> {
    this.server = http.createServer((req, res) => void this.handle(req, res));
    await new Promise<void>((resolve) => this.server!.listen(0, '127.0.0.1', resolve));
    this.port = (this.server.address() as import('node:net').AddressInfo).port;
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse) {
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.headers['x-bridge-token'] !== this.token) return send(401, { error: 'unauthorized' });
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    try {
      if (req.method === 'GET' && req.url === '/state') {
        return send(200, { environment: this.session.environment, config: this.session.config() });
      }
      if (req.method === 'POST' && req.url === '/write') {
        const uri = vscode.Uri.file(body.file);
        const open = vscode.workspace.textDocuments.find((d) => d.uri.fsPath === uri.fsPath);
        if (open?.isDirty) return send(409, { error: `${path.basename(body.file)} has unsaved changes in the editor. Ask the user to save it first.` });
        const doc = open ?? (await vscode.workspace.openTextDocument(uri).then((d) => d, () => undefined));
        if (!doc) {
          await vscode.workspace.fs.writeFile(uri, Buffer.from(body.text, 'utf8'));
          return send(200, { ok: true, created: true });
        }
        const edit = new vscode.WorkspaceEdit();
        edit.replace(doc.uri, new vscode.Range(0, 0, doc.lineCount, 0), body.text);
        await vscode.workspace.applyEdit(edit);
        await doc.save();
        return send(200, { ok: true });
      }
      if (req.method === 'POST' && req.url === '/result') {
        const result = body.result as SendResult;
        this.session.record(body.file, body.index, result);
        return send(200, { ok: true });
      }
      send(404, { error: 'not found' });
    } catch (e: any) {
      send(500, { error: e?.message ?? String(e) });
    }
  }

  dispose() {
    this.server?.close();
  }
}

export function mcpServerPath(context: vscode.ExtensionContext): string {
  return vscode.Uri.joinPath(context.extensionUri, 'dist', 'mcp', 'server.js').fsPath;
}

/** Registers the MCP server with VS Code (1.101+) so agent mode finds it without any mcp.json. */
export async function registerMcp(context: vscode.ExtensionContext, session: Session): Promise<void> {
  const lm = vscode.lm as unknown as { registerMcpServerDefinitionProvider?: Function };
  if (typeof lm?.registerMcpServerDefinitionProvider !== 'function' || !('McpStdioServerDefinition' in vscode)) {
    return; // VS Code-derived editors without the API: use "Copy MCP Server Config" instead
  }
  const bridge = new McpBridge(session);
  await bridge.start();
  context.subscriptions.push(bridge);

  const changed = new vscode.EventEmitter<void>();
  context.subscriptions.push(changed, vscode.workspace.onDidChangeWorkspaceFolders(() => changed.fire()));

  context.subscriptions.push(
    vscode.lm.registerMcpServerDefinitionProvider('httpExplorer.mcp', {
      onDidChangeMcpServerDefinitions: changed.event,
      provideMcpServerDefinitions: async () => {
        const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        if (!root) return [];
        return [
          new vscode.McpStdioServerDefinition(
            'HTTP Explorer',
            process.execPath,
            [mcpServerPath(context), '--root', root],
            {
              ELECTRON_RUN_AS_NODE: '1',
              HTTP_EXPLORER_BRIDGE: `http://127.0.0.1:${bridge.port}`,
              HTTP_EXPLORER_TOKEN: bridge.token,
            },
            String(context.extension.packageJSON.version ?? '0.0.0'),
          ),
        ];
      },
    }),
  );
}

/** Config snippet for Claude Code, Cursor, Claude Desktop and other MCP clients. */
export function mcpConfigJson(context: vscode.ExtensionContext): string {
  const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '/path/to/project';
  return JSON.stringify({ mcpServers: { 'http-explorer': { command: 'node', args: [mcpServerPath(context), '--root', root] } } }, null, 2);
}

export function countRequests(text: string): number {
  return parseHttpFile(text).requests.length;
}
