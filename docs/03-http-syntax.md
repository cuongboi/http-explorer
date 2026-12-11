# 3. `.http` syntax reference

HTTP Explorer reads and writes the widely used JetBrains / REST Client style of `.http` file. This page is the complete reference. A runnable example of every request type is in [`test/fixtures/sample.http`](../test/fixtures/sample.http).

## File structure

```http
@host = https://httpbin.org        # file variable (global region)

### Get profile                     # separator; the text after ### is the request name
# @name profile                     # metadata
GET {{host}}/anything               # request line
Accept: application/json            # headers

                                    # blank line, then the body (optional)
```

- `###` separates blocks. A block without a request line is a **global region** for file variables and scripts.
- A full request line after a blank line also starts a new request, even without `###`.
- Lines starting with `#` or `//` are comments. `# @key value` lines are **metadata**.

## Request line

`METHOD URL [HTTP/version]`. For GET you can omit the method when the line is a full URL.

| Group | Methods |
|---|---|
| HTTP | `GET` `POST` `PUT` `PATCH` `DELETE` `HEAD` `OPTIONS` `CONNECT` `TRACE`, plus the WebDAV verbs |
| Streaming | `WS` `SSE` `GRPC` `MQTT` `AMQP` (see [Streaming](06-streaming.md)) |

Long query strings may continue on indented lines:

```http
GET {{host}}/anything
  ?q=explorer
  &lang=en
```

## Headers

One `Name: value` per line directly after the request line.

| Form | Meaning |
|---|---|
| `X-Debug: 1` | Sent |
| `# X-Debug: 1` | Disabled: kept in the file, not sent |
| `...defaultHeaders` | Spreads an object variable into headers |

## Bodies

**JSON**

```http
POST {{host}}/items
Content-Type: application/json

{ "name": "{{ fake.commerce.productName() }}" }
```

**Form URL-encoded.** Continuation lines starting with `&` are joined.

```http
POST {{host}}/token
Content-Type: application/x-www-form-urlencoded

grant_type=client_credentials
&client_id={{clientId}}
```

**Multipart** with file parts:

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

**File body:** `< ./file.json` sends the file as-is. `<@ ./file.json` substitutes variables first; `<@latin1 ./file.txt` also sets the encoding.

**GraphQL:** the query, a blank line, then a JSON variables object. The operation name is detected automatically.

```http
POST https://countries.trevorblades.com/graphql
Content-Type: application/json

query Country($code: ID!) {
  country(code: $code) { name capital }
}

{ "code": "VN" }
```

You can also load a query from a file: `gql Country < ./country.graphql`.

## Authorization

The Authorization tab writes plain syntax that other tools understand:

```http
Authorization: Bearer {{token}}
Authorization: Basic {{username}}:{{password}}     # Base64-encoded when sent

# @auth apikey header X-API-Key
X-API-Key: {{apiKey}}

# @auth apikey query api_key
GET {{host}}/items?api_key={{apiKey}}
```

## Metadata

| Metadata | Effect |
|---|---|
| `# @name login` | Names the request; its response becomes `{{login.…}}` |
| `# @import ./auth.http` | Makes another file's variables and named requests available |
| `# @ref login` | Sends `login` first if it has no response yet |
| `# @forceRef login` | Always sends `login` first |
| `# @auth apikey header\|query <name>` | Marks API-key auth for the UI |
| `# @proto ./service.proto` | Proto file for a `GRPC` request |
| `# @fakeLocale vi` / `# @fakeSeed 42` | Per-file Faker locale and seed |

## Scripts and asserts

```http
{{ exports.ts = Date.now(); }}          # pre-request script (above the request line)
POST {{host}}/login
...

> {% test('ok', () => assert.equal(response.status, 200)); %}   # post-response script
?? status == 200                        # assert line, kept verbatim
```

See [Scripts and tests](05-scripts-and-tests.md).

## Complete example: one of every type

```http
@host = https://httpbin.org
@user = alice

### Create (JSON)
# @name login
POST {{host}}/post
Content-Type: application/json

{ "user": "{{user}}", "id": "{{$uuid}}" }

### Read
GET {{host}}/anything?q=explorer
Authorization: Bearer {{login.json.user}}

### Update
PUT {{host}}/put
Content-Type: application/json

{"name": "updated"}

### Partial update
PATCH {{host}}/patch
Content-Type: application/json

{"name": "patched"}

### Delete
DELETE {{host}}/delete

### Head / Options
HEAD https://httpbin.org/get

###
OPTIONS https://httpbin.org/get

### WebSocket
WS wss://echo.websocket.org

{"msg": "hi"}

### Server-sent events
SSE https://sse.dev/test

### gRPC
# @proto ./service.proto
GRPC grpcb.in:9000/hello.HelloService/SayHello

{"greeting": "world"}
```
