# 12. Architecture

![Architecture](images/architecture.svg)

## Modules

| Path | Responsibility |
|---|---|
| `src/core/` | The engine. It has **no `vscode` import**, so the MCP server reuses it unchanged |
| `src/core/parser.ts`, `serializer.ts` | `.http` text ⇄ request model, block by block |
| `src/core/variables.ts` | Interpolation, dynamic variables and the script runtime (`node:vm`) |
| `src/core/runner.ts` | `@import`, `@ref` / `@forceRef` and named-response chaining |
| `src/core/executor.ts` | Builds and sends HTTP requests (`fetch`): JSON, form, multipart, GraphQL |
| `src/core/streaming/` | WebSocket, SSE, gRPC, MQTT and AMQP sessions |
| `src/core/environments.ts`, `dotenv.ts` | Environment discovery and merging |
| `src/core/auth.ts`, `curl.ts`, `codegen.ts`, `openapi.ts` | Auth model, cURL, the 31 code generators, OpenAPI import |
| `src/core/faker.ts`, `suggest.ts`, `redact.ts` | Faker loading, suggestions, secret masking |
| `src/extension/` | Custom editor, commands, CodeLens, completion, hover, diagnostics, MCP registration and bridge |
| `src/mcp/server.ts` | Stand-alone MCP server (stdio) → `dist/mcp/server.js` |
| `src/shared/protocol.ts` | Typed messages between the extension and the webview |
| `webview/` | Svelte 5 UI built by Vite into `dist/webview/`, with a strict CSP and nonce |
| `skills/` | Agent Skills |
| `syntaxes/` | TextMate grammar |

## Request lifecycle

![Request lifecycle](images/request-lifecycle.svg)

1. **Parse:** the request's block is parsed into a model.
2. **Resolve references:** `@import` files are loaded, and `@ref` requests are sent first if needed.
3. **Pre-request scripts** run (global first, then the request's own).
4. **Interpolate:** environment, variables, named responses and `fake.*` are resolved. Missing names abort the send.
5. **Send:** an HTTP request via `fetch`, or a streaming session.
6. **Post-response script:** `test()`, `setVar`, `exports`. The response is stored under its `@name`.

## Round-trip editing

![Round-trip editing](images/editing-roundtrip.svg)

The webview never owns the file's state. A UI change is sent as a *patch* for a single request. The extension applies it to the parsed model, re-serializes **only that block** and applies a `WorkspaceEdit`. The document change event re-parses the file and pushes the fresh model to the webview.

This design gives:

- native undo/redo, dirty state, Save As and git diffs;
- preservation of comments, scripts, disabled headers and asserts;
- stable line counts under repeated edits (covered by `test/editing.test.ts`).

## Performance

- `RenderIfVisible` mounts heavy editors only near the viewport.
- Response bodies use `$state.raw` (no deep proxies); highlighting stops above 300 KB; previews are capped by `maxResponsePreviewBytes`.
- Faker is loaded lazily from a separate bundle.

## Testing

`npm test` runs `node:test` suites in `test/`. They cover the parser, the serializer, variables, scripts, cURL, OpenAPI, editing stability, and end-to-end requests against a local server. [`test/fixtures/sample.http`](../test/fixtures/sample.http) contains every request type.
