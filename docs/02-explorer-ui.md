# 2. Explorer UI

HTTP Explorer registers a custom editor for `.http` and `.rest` files. It renders each request in the file as an accordion item.

![Explorer overview](images/ui-explorer.svg)

## Toolbar

| Control | What it does |
|---|---|
| **Environment picker** | Selects the active environment (see [environments](04-variables-environments.md)) |
| **Filter** | Shows only the requests whose name, method or URL matches |
| **Expand / Collapse all** | Opens or closes every item |
| **Send all** | Sends every HTTP request in order (streaming requests are skipped) |
| **+ Request** | Appends a new request block |
| **Import cURL** | Converts a cURL command into a request |
| **{ } Text** | Opens the file in the text editor |

## Request items

A **collapsed** item shows the method, name, URL, last status and test results.

An **expanded** item contains:

1. **Breadcrumb** `file.http › Name`. Click the name to rename the request; it is saved on the separator line as `### <name>`.
2. **URL bar** with a method picker (HTTP methods plus a *Streaming* group), the URL with variable suggestions, and **Send** (or **Connect** for streaming).
3. **Tabs:**

| Tab | Contents |
|---|---|
| **Params** | Query parameters as a key/value table, kept in sync with the URL |
| **Authorization** | Bearer, Basic, API key (header or query) or a custom value, written as plain `.http` syntax |
| **Headers** | Key/value table. Unchecking a header keeps it in the file as `# Header: value` without sending it |
| **Body** | JSON, text, form, multipart or GraphQL editor with formatting and a 🎲 fake-data picker |
| **Scripts** | Pre-request and post-response JavaScript with snippets ([details](05-scripts-and-tests.md)) |

![Request editor](images/ui-request-editor.svg)

## Response panel

![Response panel](images/ui-response.svg)

- **Status line:** status code, time and size.
- **Body:** pretty-printed, highlighted JSON, image previews, or plain text. Bodies above `httpExplorer.maxResponsePreviewBytes` are truncated, with **Open in editor**.
- **Headers:** all response headers.
- **Tests:** the results of `test()` calls in the post-response script.
- **Console:** output of `console.log` from scripts.
- **Sent request:** the fully resolved method, URL, headers and body that were actually sent.

**Preview** resolves variables and fake data without sending anything. Use it to check a request before it goes out.

## Request code card

Each open request shows a ready-to-copy snippet. Pick from 31 clients with a searchable list. An **Auth Required** badge appears when the request has authorization. Options switch between resolved values and `{{variables}}` as written, and can hide secrets. Your chosen client applies to every request.

![Request code card](images/ui-code-card.svg)

## Editing model

Every change in the UI is written to the `.http` text through a `WorkspaceEdit`:

- Undo/redo, the dirty indicator, **Save / Save As** and git diff behave exactly as in a text file.
- Only the edited request block is rewritten. Comments, scripts, metadata and `??` asserts are preserved.

See [Architecture → Round-trip editing](12-architecture.md#round-trip-editing).

## Theming and performance

- The UI uses only `--vscode-*` theme variables, so light, dark and high-contrast themes work.
- Expanded items render only near the viewport (`RenderIfVisible`). The item you are editing stays mounted so the cursor is never lost.
- Large responses are not deeply reactive, and JSON highlighting is skipped above 300 KB.
