# .http syntax reference (HTTP Explorer)

## Request line

`METHOD URL [HTTP/1.1]`. The method may be omitted for GET when the line is a full URL.
Supported methods: GET POST PUT DELETE PATCH HEAD OPTIONS CONNECT TRACE and the WebDAV verbs.
`WS`, `SSE`, `GRPC`, `MQTT`, `AMQP` open streaming sessions (`GRPC` needs `# @proto ./file.proto`).

Long query strings may continue on indented lines:

```http
GET {{host}}/search
  ?q=shoes
  &size=42
```

## Headers

`Name: value`, one per line, directly after the request line. Header spread from a script variable: `...defaultHeaders`.

## Body types

JSON:

```http
POST {{host}}/items
Content-Type: application/json

{ "name": "{{ fake.commerce.productName() }}", "price": {{ fake.number.int({ min: 1, max: 99 }) }} }
```

Form URL-encoded (lines are joined):

```http
POST {{host}}/token
Content-Type: application/x-www-form-urlencoded

grant_type=client_credentials
&client_id={{clientId}}
```

Multipart with a file:

```http
POST {{host}}/upload
Content-Type: multipart/form-data; boundary=B

--B
Content-Disposition: form-data; name="title"

Invoice
--B
Content-Disposition: form-data; name="file"; filename="invoice.pdf"
Content-Type: application/pdf

< ./invoice.pdf
--B--
```

GraphQL (query, then a blank line, then a JSON variables object):

```http
POST {{host}}/graphql
Content-Type: application/json

query Country($code: ID!) {
  country(code: $code) { name capital }
}

{ "code": "VN" }
```

## Authorization

The Authorization tab writes plain syntax, so other tools can read it too:

```http
# Bearer
Authorization: Bearer {{token}}

# Basic: written as user:password, Base64-encoded when sent
Authorization: Basic {{username}}:{{password}}

# API key in a header (the @auth line lets the UI find it again)
# @auth apikey header X-API-Key
X-API-Key: {{apiKey}}

# API key in the query string
# @auth apikey query api_key
GET {{host}}/items?api_key={{apiKey}}
```

## Variables and scope (later wins)

1. Environment: `http-client.env.json` (`$shared` + selected env), `.env`, `.env.<env>`, `http-client.private.env.json` (secrets)
2. Global variables set by scripts with `setGlobal()` / `client.global.set()` (shared by every `.http` file)
3. `# @import ./other.http`: that file's `@variables`, script variables and named responses
4. File variables set by scripts with `setVar()` (this file only)
5. Named responses: `{{requestName.field.nested}}`, and `{{response}}` for the last response
6. File variables `@name = value` in global regions
7. Script blocks in global regions (`exports.x = ...`)
8. Request-level `@vars` and the pre-request script block above the request line

Variables set by scripts live in memory for the editor session. The UI lists them under *Variables & scripts* with buttons to clear them.

## Chaining requests across files

```http
# orders.http
# @import ./auth.http

###
# @name orders
# @ref login          send `login` first if it has no response yet (@forceRef: always)
GET {{host}}/orders
Authorization: Bearer {{login.token}}
```

`@ref` looks in the same file and in imported files. Circular references are reported as an error.

## Scripts

Pre-request script: a `{{ ... }}` block above the request line. Post-response script: a `> {% ... %}` block after the body.

```http
# @name login
{{
  exports.ts = Date.now();          // this request only: {{ts}}
  setVar('requestId', crypto.randomUUID());   // kept for later requests in this file
}}
POST {{host}}/login
Content-Type: application/json

{ "user": "{{user}}" }

> {%
  test('status is 200', () => assert.equal(response.status, 200));
  setVar('token', response.json.token);       // later: Authorization: Bearer {{token}}
  setGlobal('userId', response.json.user.id); // visible from every .http file
%}
```

Both scripts get: `setVar(name, value)`, `setGlobal(name, value)`, `getVar(name)`, `exports`, `test(name, fn)`, `assert` (Node's strict assert), `console.log` (shown in the Console tab), `fake`, `sleep(ms)`, `crypto`, `require` and all variables in scope.

Post-response scripts also get `response` (`status`, `ok`, `headers` with lower-case names, `json`, `body`, `text`, `timeMs`, `size`) and `request` (what was sent). `client.global.set/get`, `client.test`, `client.assert` and `response.headers.valueOf(name)` work for JetBrains HTTP Client compatibility. In a post-response script `exports.x = v` is saved like `setVar`; in a pre-request script it stays local to the request.

## Asserts

Lines starting with `??` after the body are kept as written (for compatibility with other `.http` tools), e.g. `?? status == 200`.
