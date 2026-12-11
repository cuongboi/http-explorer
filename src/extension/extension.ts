import * as vscode from 'vscode';
import { registerCommands } from './commands';
import { HttpEditorProvider } from './editorProvider';
import { registerLanguageFeatures } from './languageFeatures';
import { registerMcp } from './mcp';
import { Session } from './session';

export async function activate(context: vscode.ExtensionContext) {
  const session = new Session(context);
  context.subscriptions.push(session);

  const editor = new HttpEditorProvider(context, session);
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(HttpEditorProvider.viewType, editor, {
      webviewOptions: { retainContextWhenHidden: false },
      supportsMultipleEditorsPerDocument: true,
    }),
  );

  registerCommands(context, session, editor);
  registerLanguageFeatures(context, session);

  try {
    await registerMcp(context, session);
  } catch (e) {
    console.warn('HTTP Explorer: MCP registration failed', e);
  }
}

export function deactivate() {}
