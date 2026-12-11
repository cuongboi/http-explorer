# Contributing / building from source

## Build and run

Requirements: Node.js 20+ and VS Code 1.101+.

```bash
npm install
npm run build      # faker catalog + extension + MCP server + Svelte webview
npm test           # parser, serializer, variables, cURL, OpenAPI, end-to-end
```

- **Debug:** open this folder in VS Code and press **F5**. An Extension Development Host opens on `test/fixtures`; open `sample.http`.
- **Package:** `npm run package` produces `http-explorer-0.1.0.vsix`. Install it with *Extensions → … → Install from VSIX*.


## Architecture

```
src/core/       parser, serializer, auth, variables + script runtime (node:vm), runner (@import/@ref),
                executor (fetch), environments, faker, cURL, codegen, OpenAPI, suggestions —
                no `vscode` import, reused by the MCP server (auth, codegen, querystring also by the webview)
src/shared/     host ⇄ webview message protocol
src/extension/  custom editor, editing (WorkspaceEdit), CodeLens/completion/hover/diagnostics,
                commands, session state, MCP registration + bridge
src/mcp/        MCP stdio server
webview/        Svelte 5 UI (Vite → dist/webview/index.js + index.css, strict CSP with nonce)
skills/         Agent Skills
syntaxes/       TextMate grammar (highlights {{ }}, fake.*, metadata, asserts)
```

**Design choice:** HTTP Explorer uses its own parser and executor for the syntax listed above. Owning the parser makes block-level round-trip editing reliable and testable, and it keeps the engine importable by the standalone MCP server.

## Plan status

| Plan item | Status |
|---|---|
| Open and save `.http` (custom editor, Save As, undo, git) | Done |
| Accordion for multiple requests | Done |
| HTTP methods, headers, query, JSON / form / multipart / GraphQL, file imports | Done |
| WS, SSE, gRPC, MQTT, AMQP | Supported: connect, live message log, send, disconnect |
| VS Code-native UI and theming | Done |
| Svelte webview with `RenderIfVisible` | Done |
| Faker (`{{ fake.* }}`, locale/seed, picker, completion, hover, diagnostics) | Done |
| Auto-suggestions, OpenAPI import, cURL import/export | Done |
| MCP server, VS Code registration, bridge, safety rules | Done |
| Agent Skills + "Add to workspace" | Done |
| CodeMirror editor for bodies | Later (currently a textarea with tab indent and JSON formatting) |
| Web Worker for very large JSON | Later (large bodies are truncated instead) |

