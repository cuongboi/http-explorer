# Changelog

## 0.1.0 — first Marketplace release

- Streaming requests: WebSocket, SSE, gRPC (`# @proto`), MQTT and AMQP can be picked in the method dropdown and sent, with a live message log, Connect/Disconnect, and sending more messages while connected
- Renaming a request now writes `### <name>` on the separator line instead of `# @name`
- Removed the "Copy as cURL" and "Import cURL" buttons
- Request editor redesign: square, denser layout; `file › Name` title line with click-to-rename; joined method/URL/Send bar
- Authorization tab: Bearer, Basic (Base64-encoded on send), API key in header or query, custom value
- Scripts tab: pre-request (`{{ }}`) and post-response (`> {% %}`) JavaScript with snippets; `test()`, `assert`, `setVar`, `setGlobal`, JetBrains-style `client.global`; Tests and Console tabs in the response
- Variables across requests and files: script variables per file and global, `# @import`, `# @ref` / `# @forceRef` with cycle detection
- Code export for 31 clients in an inline, Scalar-style "Request" card with a searchable client picker; also as a command and as the `generate_code` MCP tool
- Fix: multi-line `> {% %}` handlers no longer leak into the request body
- Removed activation events that VS Code generates from contributions


- Explorer UI for .http files: accordion, request editor, response viewer, preview
- `.http` syntax: separators, globals, scripts, named responses, imports, multipart, GraphQL
- Faker.js integration with picker, completion, hover and diagnostics
- Suggestions, OpenAPI import, cURL import/export, CodeLens
- MCP server with VS Code auto-registration and safety rules
- Agent Skills: http-file-authoring, api-testing
