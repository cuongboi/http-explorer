# 13. Security

## Scripts are trusted code

Pre-request and post-response scripts run in Node's `node:vm` module inside the extension host. **`node:vm` is not a security sandbox.** A script can use `require`, read files and reach the network with your permissions.

> Only open `.http` files from sources you trust, as you would with any other `.http` tool.

## Secrets

- Put secrets in `http-client.private.env.json` or `.env` files and add them to `.gitignore`.
- Values from the private environment, `Authorization` headers and cookies are masked in MCP tool output and in the code card when **Hide secrets** is on.

## AI agent guards

| Risk | Mitigation |
|---|---|
| Agent sends to production | `httpExplorer.agent.blockedEnvironments` (default `prod*`) |
| Agent mutates remote data | Non-GET requests outside `httpExplorer.agent.allowedHosts` require `confirm: true` after the user agrees |
| Agent should not send at all | `httpExplorer.agent.allowRequests: false` |
| Secret leakage into model context | Masking plus a 20 KB body limit |
| Agent overwrites your edits | Writes are refused while the file has unsaved changes; edits go through undo history |
| Bridge hijacking | The bridge listens on 127.0.0.1 only and requires a per-session random token |

## Webview

The UI runs under a strict Content Security Policy with a per-load nonce and no remote resources.

## Network

Requests use Node's `fetch`. It does **not** follow VS Code's proxy settings, and cookies are not persisted between requests.
