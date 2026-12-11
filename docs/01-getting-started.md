# 1. Getting started

## Requirements

| Component | Version |
|---|---|
| Visual Studio Code | 1.101 or later |
| Node.js (to build from source) | 20 or later |
| Bun (optional; used by the `build` script) | latest |

## Install

### From a VSIX package

1. Build the package: `npm run package`. This produces `http-explorer-0.1.0.vsix`.
2. In VS Code, open **Extensions → ⋯ → Install from VSIX…** and select the file.

### From source (development)

```bash
npm install
npm run build      # Faker catalog + extension + MCP server + Svelte webview
npm test           # parser, serializer, variables, cURL, OpenAPI, end-to-end
```

Open the folder in VS Code and press **F5**. An Extension Development Host starts on `test/fixtures`; open `sample.http` there to try every request type.

| Script | Purpose |
|---|---|
| `npm run build` | Full production build into `dist/` |
| `npm run watch` | Rebuilds the extension and MCP server on change |
| `npm run build:webview` | Builds only the Svelte UI (Vite) |
| `npm run build:catalog` | Regenerates the Faker reference for Agent Skills |
| `npm run typecheck` | TypeScript check without emitting |
| `npm test` | Runs the test suite (`node:test` via `tsx`) |
| `npm run package` | Builds and packages a `.vsix` |

## Your first request

1. Run *HTTP Explorer: New .http File*, or create `api.http` yourself.
2. Paste:

   ```http
   @host = https://httpbin.org

   ### Echo
   # @name echo
   POST {{host}}/post
   Content-Type: application/json

   { "hello": "{{ fake.person.firstName() }}" }

   > {%
     test('status is 200', () => assert.equal(response.status, 200));
   %}
   ```

3. The file opens in the **Explorer UI**. Expand **Echo** and click **Send** (`Ctrl/Cmd+Enter` in the text editor).
4. The response panel shows the status, timing, the JSON body and a passing test.

![Request editor](images/ui-request-editor.svg)

## Switching between the UI and text

- In the UI toolbar, **{ } Text** opens the same file in the text editor.
- In the text editor, *Open in HTTP Explorer* (title-bar button) switches back.
- Both views edit the same document. Changes in one appear immediately in the other.

## Next steps

- Learn the full [`.http` syntax](03-http-syntax.md).
- Add an [environment file](04-variables-environments.md) so `{{host}}` changes per stage.
- Write [tests](05-scripts-and-tests.md) in post-response scripts.
