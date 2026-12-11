import * as vscode from 'vscode';
import { readFakerCatalog, sampleFaker } from '../core/faker';
import { parseHttpFile } from '../core/parser';
import { COMMON_HEADERS, fakeSuggestions, HEADER_VALUES, variableSuggestions } from '../core/suggest';
import { Session } from './session';

const SELECTOR: vscode.DocumentSelector = [{ language: 'http' }];

export function registerLanguageFeatures(context: vscode.ExtensionContext, session: Session) {
  context.subscriptions.push(
    vscode.languages.registerCodeLensProvider(SELECTOR, new SendCodeLens()),
    vscode.languages.registerCompletionItemProvider(SELECTOR, new HttpCompletion(session), '{', '.', ':', ' '),
    vscode.languages.registerHoverProvider(SELECTOR, new FakeHover(session)),
  );
  registerFakeDiagnostics(context);
}

class SendCodeLens implements vscode.CodeLensProvider {
  provideCodeLenses(doc: vscode.TextDocument): vscode.CodeLens[] {
    const file = parseHttpFile(doc.getText());
    const lenses: vscode.CodeLens[] = [];
    for (const r of file.requests) {
      const range = new vscode.Range(r.requestLine, 0, r.requestLine, 0);
      lenses.push(new vscode.CodeLens(range, { title: r.protocol ? '$(plug) Connect' : '$(play) Send', command: 'httpExplorer.sendRequestAt', arguments: [doc.uri, r.index] }));
      lenses.push(new vscode.CodeLens(range, { title: '$(preview) Open in Explorer', command: 'httpExplorer.openInExplorer', arguments: [doc.uri, r.index] }));
    }
    return lenses;
  }
}

/** Where in a request the cursor is: header area vs elsewhere. */
function inHeaderArea(doc: vscode.TextDocument, line: number): boolean {
  const file = parseHttpFile(doc.getText());
  const req = file.requests.find((r) => line > r.requestLine && line <= r.range.end);
  if (!req) return false;
  for (let i = req.requestLine + 1; i < line; i++) if (doc.lineAt(i).text.trim() === '') return false;
  return true;
}

class HttpCompletion implements vscode.CompletionItemProvider {
  constructor(private readonly session: Session) {}

  provideCompletionItems(doc: vscode.TextDocument, pos: vscode.Position): vscode.CompletionItem[] {
    const before = doc.lineAt(pos.line).text.slice(0, pos.character);
    const open = before.lastIndexOf('{{');
    const close = before.lastIndexOf('}}');

    // Inside {{ ... }}
    if (open >= 0 && open > close) {
      const expr = before.slice(open + 2).trimStart();
      const fakeMatch = /fake(\.[\w.]*)?$/.exec(expr);
      if (fakeMatch) {
        const typed = fakeMatch[0];
        const start = pos.translate(0, -typed.length);
        return fakeSuggestions(typed).map((s) => {
          const item = new vscode.CompletionItem(s.label, vscode.CompletionItemKind.Function);
          item.insertText = s.insert;
          item.detail = s.detail;
          item.range = new vscode.Range(start, pos);
          return item;
        });
      }
      const file = parseHttpFile(doc.getText());
      const items = variableSuggestions(file, this.session.environmentVariables(doc.uri), this.session.responseBodies(doc.uri.fsPath), this.session.scriptVars(doc.uri.fsPath)).map((s) => {
        const item = new vscode.CompletionItem(s.label, vscode.CompletionItemKind.Variable);
        item.insertText = s.insert;
        item.detail = s.detail;
        return item;
      });
      const fake = new vscode.CompletionItem('fake', vscode.CompletionItemKind.Module);
      fake.detail = 'Faker.js — fake data';
      fake.insertText = 'fake.';
      fake.command = { command: 'editor.action.triggerSuggest', title: '' };
      return [fake, ...items];
    }

    if (!inHeaderArea(doc, pos.line)) return [];

    const header = /^([\w-]+):\s*(.*)$/.exec(before);
    if (header) {
      return (HEADER_VALUES[header[1].toLowerCase()] ?? []).map((v) => new vscode.CompletionItem(v, vscode.CompletionItemKind.Value));
    }
    if (/^[\w-]*$/.test(before)) {
      return COMMON_HEADERS.map(([k, d]) => {
        const item = new vscode.CompletionItem(k, vscode.CompletionItemKind.Property);
        item.insertText = `${k}: `;
        item.detail = d;
        item.command = { command: 'editor.action.triggerSuggest', title: '' };
        return item;
      });
    }
    return [];
  }
}

class FakeHover implements vscode.HoverProvider {
  constructor(private readonly session: Session) {}
  async provideHover(doc: vscode.TextDocument, pos: vscode.Position) {
    const range = doc.getWordRangeAtPosition(pos, /fake\.[\w.]+(\([^)]*\))?/);
    if (!range) return undefined;
    const expr = doc.getText(range);
    const samples = await sampleFaker(expr, 3, this.session.config().fakerLocale);
    if (!samples.length) return undefined;
    const md = new vscode.MarkdownString(`**${expr}** — examples:\n\n${samples.map((s) => `- \`${s.replace(/`/g, "'")}\``).join('\n')}`);
    return new vscode.Hover(md, range);
  }
}

function registerFakeDiagnostics(context: vscode.ExtensionContext) {
  const collection = vscode.languages.createDiagnosticCollection('httpExplorer.fake');
  context.subscriptions.push(collection);
  let known: Set<string> | undefined;
  const check = (doc: vscode.TextDocument) => {
    if (doc.languageId !== 'http') return;
    known ??= new Set(readFakerCatalog().map((e) => e.path));
    if (!known.size) return; // catalog not built
    const diags: vscode.Diagnostic[] = [];
    const re = /fake\.([\w]+(?:\.[\w]+)+)\s*\(/g;
    const text = doc.getText();
    for (let m = re.exec(text); m; m = re.exec(text)) {
      if (!known.has(m[1])) {
        const start = doc.positionAt(m.index);
        const end = doc.positionAt(m.index + 5 + m[1].length);
        diags.push(new vscode.Diagnostic(new vscode.Range(start, end), `Unknown Faker method: fake.${m[1]}`, vscode.DiagnosticSeverity.Warning));
      }
    }
    collection.set(doc.uri, diags);
  };
  let timer: NodeJS.Timeout | undefined;
  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument(check),
    vscode.workspace.onDidChangeTextDocument((e) => {
      clearTimeout(timer);
      timer = setTimeout(() => check(e.document), 400);
    }),
    vscode.workspace.onDidCloseTextDocument((d) => collection.delete(d.uri)),
  );
  vscode.workspace.textDocuments.forEach(check);
}
