# 4. Variables and environments

## Referencing variables

| Syntax | Example |
|---|---|
| Plain variable | `{{host}}` |
| Nested path | `{{login.json.user}}`, `{{items[0].id}}` |
| JavaScript expression | `{{ new Date().getFullYear() }}`, `{{ fake.person.fullName() }}` |
| Dynamic variable | `{{$uuid}}` |

If a variable can't be resolved, the request is **not sent** and every missing name is reported, for example `Unresolved variables: token, tenantId`.

## Dynamic variables

| Variable | Value |
|---|---|
| `{{$uuid}}` | Random UUID v4 |
| `{{$timestamp}}` | Unix time in seconds |
| `{{$isoTimestamp}}` | ISO-8601 date-time |
| `{{$randomInt 1 100}}` | Random integer in the range |
| `{{$processEnv NAME}}` | Value of the environment variable `NAME` |

## File variables

```http
@host = https://api.example.com
@version = v2

###
GET {{host}}/{{version}}/users
```

## Environments

Environments are searched from the `.http` file's folder up to the workspace root.

| File | Purpose |
|---|---|
| `http-client.env.json` | Named environments; `$shared` applies to all of them |
| `http-client.private.env.json` | Same format, **secret** values (masked in agent output; add it to `.gitignore`) |
| `.env` | `KEY=value` pairs for every environment |
| `.env.<name>` | `KEY=value` pairs for environment `<name>` |

```json
{
  "$shared": { "version": "v2" },
  "dev":  { "host": "http://localhost:3000" },
  "prod": { "host": "https://api.example.com" }
}
```

Pick the active environment in the UI toolbar or with *HTTP Explorer: Select Environment*.

## Resolution order

When the same name is defined in several places, the later source wins:

![Variable resolution order](images/env-resolution.svg)

1. Environment (`$shared`, the selected environment, `.env`, `.env.<env>`, private env)
2. Global script variables: `setGlobal()` / `client.global.set()`
3. Imported files: `# @import ./other.http`
4. File script variables: `setVar()`
5. Named responses: `{{login.token}}`, `{{response}}`
6. File variables: `@name = value`
7. Script blocks in global regions: `exports.x = …`
8. Request-level `@vars` and the pre-request script

## Named responses and chaining

A request with `# @name login` exposes its parsed JSON response as `login`:

```http
# @name login
POST {{host}}/login
Content-Type: application/json

{ "user": "{{user}}", "password": "{{password}}" }

###
GET {{host}}/me
Authorization: Bearer {{login.token}}
```

To chain across files:

```http
# orders.http
# @import ./auth.http

###
# @ref login            # send login first if it has no response yet (@forceRef: always)
GET {{host}}/orders
Authorization: Bearer {{login.token}}
```

`@ref` searches the current file and imported files. Circular references are reported as an error.

## Lifetime of script variables

Variables set with `setVar` / `setGlobal` are kept in memory for the editor session. They are cleared when VS Code restarts. The UI lists them under **Variables & scripts**, with buttons to clear them.
