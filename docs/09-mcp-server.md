# 9. MCP server for AI agents

HTTP Explorer ships a [Model Context Protocol](https://modelcontextprotocol.io) server. With it, AI agents can list, preview, send and author requests in your `.http` files, using the same engine as the UI.

![MCP server and safety guards](images/mcp-bridge.svg)

## Setup

### VS Code 1.101+ (automatic)

The extension registers the server through `mcpServerDefinitionProviders`, so it appears in agent mode without an `mcp.json`. A local bridge (127.0.0.1 with a random token) routes agent writes through the editor:

- Agent edits land in the undo history.
- Writes are refused while the file has unsaved changes.
- Requests an agent sends appear in the open UI.

### Other clients (Claude Code, Cursor, Claude Desktop)

Run *HTTP Explorer: Copy MCP Server Config*, or add it manually:

```json
{
  "mcpServers": {
    "http-explorer": {
      "command": "node",
      "args": ["<extension>/dist/mcp/server.js", "--root", "/path/to/project"]
    }
  }
}
```

## Tools

| Tool | Inputs | Description |
|---|---|---|
| `list_http_files` | — | Lists `.http` / `.rest` files in the workspace |
| `list_requests` | `file` | Index, name, method and URL of each request |
| `get_request` | `file`, `request` | Raw `.http` text of one request (by name or index) |
| `list_environments` | `file?` | Environment names and variable keys (values hidden) |
| `preview_request` | `file`, `request`, `environment?` | Resolves the request without sending it; secrets redacted |
| `run_request` | `file`, `request`, `environment?`, `confirm?`, `durationMs?` | Sends the request; returns the response, test results and console output |
| `create_request` | `file`, `http?` or `name`/`method`/`url`/`headers`/`body` | Appends a request |
| `update_request` | `file`, `request`, `http` | Replaces one request block |
| `generate_code` | `file`, `request`, `target`, `mode?`, `environment?` | Code snippet for one of the 31 clients |
| `generate_from_openapi` | `spec`, `out` | Creates a `.http` file from an OpenAPI spec |

## Safety guards

| Guard | Setting | Default |
|---|---|---|
| Turn agent requests on or off | `httpExplorer.agent.allowRequests` | `true` |
| Refuse matching environments | `httpExplorer.agent.blockedEnvironments` | `["prod*"]` |
| Non-GET to other hosts needs `confirm: true` | `httpExplorer.agent.allowedHosts` | `["localhost", "127.0.0.1"]` |

- The `confirm` flag must be set only after the user explicitly agrees. The tool description instructs agents to ask.
- Authorization headers, cookies and private-environment values are masked in tool output.
- Response bodies are truncated to 20 KB.

## Typical agent loop

1. `list_http_files` → `list_requests` to find the request.
2. `list_environments` to choose an environment.
3. `preview_request` to check that every variable resolves.
4. `run_request`, asking the user before sending with `confirm: true` if required.
5. `update_request` to add `test()` checks or `??` asserts.
