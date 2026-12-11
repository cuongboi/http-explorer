# 8. Import and export

## cURL

| Direction | How |
|---|---|
| cURL → request | *HTTP Explorer: Import cURL from Clipboard*, or **Import cURL** in the UI toolbar |
| Request → cURL | **Copy as cURL** on each request, or the cURL client in the code card |

Method, URL, headers, `-d` / `--data*`, `-F` form parts, `-u` basic auth and common flags are all converted.

## OpenAPI → `.http`

Run *HTTP Explorer: New .http File from OpenAPI* and choose a JSON or YAML file, or enter a URL.

- One named request is generated for each operation.
- Path and query parameters become variables.
- Request bodies are generated from the schema, with Faker expressions chosen by `format` and field name (for example `email` → `fake.internet.email()`).

AI agents can do the same with the MCP tool `generate_from_openapi`.

## Code generation (31 clients)

![Request code card](images/ui-code-card.svg)

The code card under each request, and *HTTP Explorer: Copy Request as Code…*, produce snippets for:

| Language | Clients |
|---|---|
| Shell | cURL, HTTPie, wget, PowerShell |
| JavaScript / Node | fetch, axios, node-fetch, undici |
| Python | requests, httpx, http.client |
| C / C# | libcurl, HttpClient |
| JVM | Java, Kotlin, Clojure |
| PHP | cURL, Guzzle, Laravel |
| Others | Go, Ruby, Rust, Swift, Objective-C, OCaml, Dart, R |

| Option | Effect |
|---|---|
| Resolve variables | Substitutes current values instead of `{{variables}}` |
| Hide secrets | Masks authorization and private-environment values |

The chosen client is remembered and used for every request.
