<p align="center">
  <img src="media/icon.png" width="112" alt="HTTP Explorer logo">
</p>

<h1 align="center">HTTP Explorer</h1>

<p align="center">
  <b>A Postman-style API client that lives in your <code>.http</code> files.</b><br>
  Visual request editor · WebSocket, SSE, gRPC, MQTT, AMQP · Faker.js · code export for 31 clients · MCP server for AI agents
</p>

---

HTTP Explorer opens `.http` and `.rest` files in a visual editor. Each request becomes a collapsible card with a request editor and a response viewer. The file itself stays the single source of truth: every change is written back as plain text, so it diffs cleanly in git and still works with other `.http` tools such as REST Client and JetBrains HTTP Client.

No accounts, no cloud sync, no proprietary collection format.

![Explorer view](media/ui-explorer.png)

## Features

- **Visual editor for `.http` files.** Params, Authorization, Headers, Body and Scripts tabs. Undo/redo, Save As and git diff work as they do for any text file, and comments and asserts in the file are kept.
- **Response viewer.** Status, time and size, highlighted JSON, image previews, headers, and the exact request that was sent.
- **Streaming protocols.** WebSocket, Server-Sent Events, gRPC (with `.proto`), MQTT and AMQP, with a live message log and Connect/Disconnect buttons.
- **Scripts and tests.** Pre-request and post-response JavaScript with `test()`, `assert`, `setVar` and `setGlobal`. You can chain requests across files with `# @import` and `# @ref`.
- **Environments.** Reads `http-client.env.json`, `http-client.private.env.json` and `.env` / `.env.<name>`, and switches between them from the toolbar.
- **Fake data.** `{{ fake.person.fullName() }}` uses Faker.js, with locale and seed settings and a searchable 🎲 picker.
- **Code export.** Copy any request as cURL, fetch, axios, Python requests, Go, Java, C#, Rust, Swift and 22 other clients.
- **Import.** Paste a cURL command, or generate a whole `.http` file from an OpenAPI spec (JSON or YAML, from a file or a URL).
- **Text editor support.** Syntax highlighting, a ▶ Send CodeLens, completion for headers, variables and `fake.*`, and hover previews.
- **AI agent integration.** A built-in MCP server lets Copilot agent mode, Claude Code, Cursor and other clients list, preview, run and edit your requests, with guardrails for production environments.

![Request editor](media/ui-request-editor.png)

## Quick start

1. Install **HTTP Explorer** from the Marketplace.
2. Create a file named `api.http` (or run **HTTP Explorer: New .http File**):

   ```http
   @host = https://httpbin.org

   ### Get profile
   GET {{host}}/anything?lang=en
   Accept: application/json

   ### Create user
   POST {{host}}/post
   Content-Type: application/json

   { "name": "{{ fake.person.fullName() }}", "email": "{{ fake.internet.email() }}" }
   ```

3. The file opens in HTTP Explorer. Expand a request and click **Send**.
4. To edit the raw text, click **{ } Text**, or run **HTTP Explorer: Open as Text**. In the text editor, press `Cmd/Ctrl+Enter` to send the request under the cursor.

## Streaming

Choose a protocol from the method dropdown, or type it as the method:

```http
### chat
WS wss://echo.example.com/socket

{"type": "hello"}

### hello
# @proto ./greeter.proto
GRPC localhost:50051/demo.Greeter/SayHello

{"name": "Ann"}

### sensors
MQTT mqtt://broker.example.com:1883
Topic: sensors/temp
```

## Code export

Every open request has a ready-to-copy snippet with a searchable client picker. It can show resolved values or `{{variables}}` as written, and it can hide secrets.

![Code card](media/ui-code-card.png)

## Use it with AI agents (MCP)

In **VS Code 1.101+**, the MCP server registers itself, so it shows up in agent mode with no setup. For **Claude Code, Cursor or Claude Desktop**, run **HTTP Explorer: Copy MCP Server Config** and paste the result into the client's MCP configuration.

Tools: `list_http_files`, `list_requests`, `get_request`, `list_environments`, `preview_request`, `run_request`, `create_request`, `update_request`, `generate_code`, `generate_from_openapi`.

Guardrails:

- Environments that match `prod*` are blocked by default.
- Non-GET requests to hosts outside your allow-list need the user's confirmation.
- Secrets are masked in tool output.
- Edits the agent makes go through the editor, so you can undo them.

**HTTP Explorer: Add HTTP Skills to Workspace** copies two Agent Skills (`.http` authoring and API testing) into your repo, so your whole team can use them.

## Commands and shortcuts

| Command | Shortcut |
|---|---|
| Send Request at Cursor | `Cmd/Ctrl+Enter` |
| Send All Requests in File | `Cmd/Ctrl+Alt+Enter` |
| New .http File / New .http File from OpenAPI | |
| Import cURL from Clipboard / Copy Request as Code… | |
| Select Environment | |
| Copy MCP Server Config / Add HTTP Skills to Workspace | |

## Settings

| Setting | Default | Description |
|---|---|---|
| `httpExplorer.timeout` | `30000` | Request timeout (ms) |
| `httpExplorer.faker.locale` | `en` | Faker locale (`en`, `vi`, `de`, `ja`, `pt_BR`, …) |
| `httpExplorer.faker.seed` | `null` | Seed for reproducible fake data |
| `httpExplorer.maxResponsePreviewBytes` | `1048576` | Larger responses are truncated, with an *Open in editor* button |
| `httpExplorer.agent.allowRequests` | `true` | Allow AI agents to send requests |
| `httpExplorer.agent.blockedEnvironments` | `["prod*"]` | Environments agents may not use |
| `httpExplorer.agent.allowedHosts` | `["localhost","127.0.0.1"]` | Hosts where agents may send non-GET requests without confirmation |

## Known limitations

- Cookies are not kept between requests. Set a `Cookie` header if you need one.
- Requests don't use VS Code's proxy settings.
- Variables set by scripts are cleared when VS Code restarts.
- Scripts run in `node:vm`, which is **not** a security sandbox. Only open `.http` files you trust.
- If REST Client is also installed, either extension's grammar may be used for highlighting.

## Documentation

The full guide is in [docs/](docs/README.md): syntax, variables, scripts, streaming, Faker, MCP, configuration and FAQ. To build from source, see [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md).

## License

[MIT](LICENSE)
