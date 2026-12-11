---
name: api-testing
description: Explore and test HTTP APIs through .http files and the HTTP Explorer MCP tools - preview, send, inspect responses, chain requests with named responses and add asserts. Use when the user asks to call, debug, smoke-test or verify an API endpoint or flow.
---

# Testing APIs with HTTP Explorer

## Loop

1. **Find or create the request.** `list_http_files` → `list_requests`. If missing, add it with `create_request` (follow the http-file-authoring skill: `# @name`, variables for hosts and secrets, `{{ fake.* }}` for test data).
2. **Check the environment.** `list_environments` shows names and variable keys. Pass `environment` explicitly when the user names one.
3. **Preview first.** `preview_request` resolves variables without sending. Fix any "Unresolved variable" error before sending (add the variable to the env file, or run the request that produces the named response first).
4. **Send.** `run_request`. GET/HEAD/OPTIONS and local hosts go straight through. Other methods to remote hosts return a confirmation message: show the user what will be sent and only resend with `confirm: true` after they agree. Production-like environments may be blocked; then ask the user to send it from the UI.
5. **Inspect.** Read status, headers and body. Bodies over 20 KB are truncated; secrets are masked.
6. **Record expectations.** Add asserts under the body with `update_request`, e.g. `?? status == 200`.

## Chaining a flow

Send requests in dependency order. A named request's JSON body becomes a variable:

```http
# @name login
POST {{host}}/login
...

###
# @name orders
GET {{host}}/orders
Authorization: Bearer {{login.accessToken}}
```

Run `login`, then `orders`. Named responses are kept in memory for the session.

## Debugging checklist

- 401/403: check the `Authorization` header resolves (preview) and the token is fresh (re-run `login`).
- 404: check `baseUrl` for the selected environment and path parameters.
- 415/400: check `Content-Type` and that the body is valid JSON after Faker values are inserted (quote string templates).
- Timeouts or connection errors: the host may be local-only; confirm the environment.

## Reporting back

Summarize: request sent (method + URL), status, time, the relevant part of the body, and what you changed in the .http file.
