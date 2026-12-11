# HTTP Explorer: documentation

HTTP Explorer is a Visual Studio Code extension that turns plain `.http` / `.rest` files into a Postman-style API workbench. You edit requests in a visual editor or as text. Either way the file on disk stays the single source of truth, so it diffs cleanly in git and works with other `.http` tools.

![HTTP Explorer showing a .http file as a list of requests](images/ui-explorer.svg)

## Who this is for

| You want to… | Start with |
|---|---|
| Install the extension and send your first request | [Getting started](01-getting-started.md) |
| Learn the visual editor | [Explorer UI](02-explorer-ui.md) |
| Write `.http` files by hand | [`.http` syntax reference](03-http-syntax.md) |
| Use environments, secrets and chained requests | [Variables and environments](04-variables-environments.md) |
| Add tests and automation | [Scripts and tests](05-scripts-and-tests.md) |
| Talk to WebSocket, SSE, gRPC, MQTT or AMQP | [Streaming protocols](06-streaming.md) |
| Generate realistic test data | [Fake data with Faker.js](07-faker.md) |
| Import from cURL/OpenAPI or export code | [Import and export](08-import-export.md) |
| Let an AI agent use your requests | [MCP server](09-mcp-server.md) and [Agent Skills](10-agent-skills.md) |
| Tune settings and shortcuts | [Configuration reference](11-configuration.md) |
| Understand or extend the code | [Architecture](12-architecture.md) |
| Review the security model | [Security](13-security.md) |
| Fix a problem | [Troubleshooting and FAQ](14-troubleshooting-faq.md) |

## Feature summary

- **Visual editor** for `.http` files: one item per request, with Params, Authorization, Headers, Body and Scripts tabs and a full response viewer.
- **Lossless round-trip editing.** Comments, scripts and asserts are preserved, and undo, Save As and git all work normally.
- **Every request type:** all HTTP methods, JSON, form, multipart, file bodies and GraphQL, plus WebSocket, SSE, gRPC, MQTT and AMQP streaming.
- **Variables and environments**, named responses, cross-file chaining with `@import` / `@ref`, and pre-request and post-response JavaScript with `test()`.
- **Faker.js** fake data with completion, hover samples and a picker.
- **cURL import/export**, **OpenAPI → `.http`** generation, and code snippets for **31 HTTP clients**.
- A built-in **MCP server** and **Agent Skills** let AI agents preview, send and author requests, with safety guards.

## Conventions used in these docs

- `{{name}}` is a variable reference inside a `.http` file.
- *HTTP Explorer: …* names a command in the Command Palette (`Ctrl/Cmd+Shift+P`).
- Setting names such as `httpExplorer.timeout` are VS Code settings; see [Configuration](11-configuration.md).
