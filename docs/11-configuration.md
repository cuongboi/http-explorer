# 11. Configuration reference

## Settings

| Setting | Type | Default | Description |
|---|---|---|---|
| `httpExplorer.timeout` | number | `30000` | Request timeout in milliseconds |
| `httpExplorer.maxResponsePreviewBytes` | number | `1048576` | Larger responses are shown truncated, with **Open in editor** |
| `httpExplorer.faker.locale` | string | `"en"` | Faker locale, e.g. `en`, `vi`, `de`, `ja`, `pt_BR` |
| `httpExplorer.faker.seed` | number \| null | `null` | Seed for reproducible fake data |
| `httpExplorer.agent.allowRequests` | boolean | `true` | Allow AI agents (via MCP) to send requests |
| `httpExplorer.agent.blockedEnvironments` | string[] | `["prod*"]` | Environment name patterns where agents may not send requests |
| `httpExplorer.agent.allowedHosts` | string[] | `["localhost","127.0.0.1"]` | Hosts where agents may send non-GET requests without confirmation |

Example `settings.json`:

```json
{
  "httpExplorer.timeout": 10000,
  "httpExplorer.faker.locale": "vi",
  "httpExplorer.agent.blockedEnvironments": ["prod*", "staging"]
}
```

## Commands

| Command | ID |
|---|---|
| New .http File | `httpExplorer.newFile` |
| Open as Text | `httpExplorer.openAsText` |
| Open in HTTP Explorer | `httpExplorer.openInExplorer` |
| Send Request at Cursor | `httpExplorer.sendRequest` |
| Send All Requests in File | `httpExplorer.sendAll` |
| Select Environment | `httpExplorer.selectEnvironment` |
| Import cURL from Clipboard | `httpExplorer.importCurl` |
| Copy Request as Code… | `httpExplorer.copyAsCode` |
| New .http File from OpenAPI | `httpExplorer.generateFromOpenApi` |
| Copy MCP Server Config | `httpExplorer.copyMcpConfig` |
| Add HTTP Skills to Workspace | `httpExplorer.addSkillsToWorkspace` |

## Keyboard shortcuts

| Action | Windows / Linux | macOS | When |
|---|---|---|---|
| Send request at cursor | `Ctrl+Enter` | `Cmd+Enter` | Text editor, `http` language |
| Send all | `Ctrl+Alt+Enter` | `Cmd+Alt+Enter` | Text editor, `http` language |

## File associations

| Extension | Language ID | Default editor |
|---|---|---|
| `.http`, `.rest` | `http` | HTTP Explorer (custom editor) |

The TextMate grammar in `syntaxes/` highlights `{{ }}` expressions, `fake.*`, metadata and asserts.
