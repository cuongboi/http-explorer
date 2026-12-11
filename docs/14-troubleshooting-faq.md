# 14. Troubleshooting and FAQ

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `Unresolved variable: host` | The variable isn't defined in the active environment or the file. Select an environment, or add `@host = …` |
| `{{login.token}}` is unresolved | `login` hasn't been sent yet. Send it first, or add `# @ref login` |
| `Add a "# @proto ./service.proto" line above the GRPC request` | gRPC needs a proto file path relative to the `.http` file |
| The UI shows a blank panel after install | Run `npm run build`; the webview bundle (`dist/webview/`) is missing |
| Highlighting looks different with another extension | Another extension also defines the `http` language (for example REST Client). VS Code merges the grammars |
| The request ignores my corporate proxy | Node `fetch` doesn't use VS Code proxy settings. Set `HTTPS_PROXY` for the VS Code process |
| Cookies aren't sent on the next request | Cookies aren't persisted. Save them in a post-response script and send a `Cookie` header |
| The agent says the request needs confirmation | It's a non-GET request to a host outside `allowedHosts`. Approve it in chat, or add the host |
| The agent is refused for an environment | The environment matches `blockedEnvironments`. Send it from the UI instead |
| Huge response is truncated | Raise `httpExplorer.maxResponsePreviewBytes`, or use **Open in editor** |

## FAQ

**Does HTTP Explorer change my file format?**
No. It writes standard `.http` syntax and rewrites only the request block you edit.

**Can I keep using the text editor?**
Yes. Both views edit the same document. Use *Open as Text* / *Open in HTTP Explorer* to switch.

**Where are script variables stored?**
In memory for the editor session. They are cleared when VS Code restarts.

**Can I run requests in CI?**
Not directly from the extension. The MCP server (`dist/mcp/server.js`) runs headless with `--root`, and the core engine in `src/core/` has no VS Code dependency.

**Which code clients are supported?**
31 clients; see [Import and export](08-import-export.md#code-generation-31-clients).
