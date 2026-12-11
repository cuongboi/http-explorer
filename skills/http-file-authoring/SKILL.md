---
name: http-file-authoring
description: Write and edit .http / .rest request files (REST, GraphQL, multipart) with variables, environments and Faker.js test data. Use when the user asks to create, fix, organize or explain API requests in .http files, or to turn cURL, Postman or OpenAPI definitions into .http requests.
---

# Writing .http files

Requests live in plain-text `.http` files. HTTP Explorer shows each request as an accordion item, and the MCP tools (`create_request`, `update_request`, `run_request`, …) operate on the same files.

## Structure

```http
@host = https://api.example.com

###
# @name login
POST {{host}}/auth/login
Content-Type: application/json

{
  "email": "{{email}}",
  "password": "{{password}}"
}

###
# @name profile
GET {{host}}/me
Authorization: Bearer {{login.token}}
```

Rules that matter:

1. Separate requests with a line starting with `###`. A region with no request line holds file-wide variables and scripts.
2. Order inside a request: `# @name` and other comments → request line → headers → **one blank line** → body. After the body starts, no more headers are allowed.
3. Always give requests a `# @name` in camelCase. Named responses are reusable: `{{login.token}}` reads field `token` from the JSON body of the `login` response (send `login` first).
4. Never hard-code secrets. Put them in `http-client.private.env.json` or `.env` and reference `{{token}}`. Shared, non-secret values go in `http-client.env.json`.
5. Use Faker for test data instead of made-up literals: `"{{ fake.internet.email() }}"`. Quote it inside JSON strings; leave numbers and booleans unquoted: `"age": {{ fake.number.int({ min: 18, max: 65 }) }}`.
6. To reuse one generated value, export it from a script block above the request line:
   ```http
   {{ exports.email = fake.internet.email(); }}
   POST {{host}}/signup
   ```

## Quick reference

- Variables: `{{name}}`, dynamic: `{{$uuid}}`, `{{$timestamp}}`, `{{$isoTimestamp}}`, `{{$randomInt 1 100}}`, `{{$processEnv NAME}}`
- Any JavaScript expression works inside `{{ }}`
- Body from file: `< ./payload.json` (as is) or `<@ ./payload.json` (with variable substitution)
- Disabled header: prefix with `# ` (kept in file, not sent)
- Per-file Faker options: `# @fakeLocale vi`, `# @fakeSeed 42`

Full syntax, GraphQL, multipart and form examples: [references/syntax.md](references/syntax.md).
Faker methods with sample output: [references/faker-catalog.md](references/faker-catalog.md).
Example files: [references/examples/](references/examples/).

## Workflow with the MCP tools

1. `list_http_files` / `list_requests` to see what exists; prefer adding to an existing file for the same API.
2. `create_request` with raw `http` text that follows the rules above.
3. `preview_request` to check variables resolve (missing variables are reported by name).
4. Ask before `run_request` for anything that changes data on a non-local host.
