# 5. Scripts and tests

Scripts are plain JavaScript that runs in Node's `node:vm` module. Edit them in the **Scripts** tab or directly in the file.

| Script | Where | When it runs |
|---|---|---|
| Pre-request | `{{ … }}` block above the request line | Before variables are interpolated |
| Post-response | `> {% … %}` block after the body | After the response arrives |
| Global | `{{ … }}` block in a global region | Before every request in the file |

## Example

```http
# @name login
{{
  exports.ts = Date.now();                     // this request only: {{ts}}
  setVar('requestId', crypto.randomUUID());    // later requests in this file
}}
POST {{host}}/login
Content-Type: application/json

{ "user": "{{user}}" }

> {%
  test('status is 200', () => assert.equal(response.status, 200));
  test('has a token', () => assert.ok(response.json.token));
  setVar('token', response.json.token);
  setGlobal('userId', response.json.user.id);  // visible from every .http file
%}
```

## Script API

| Name | Available in | Description |
|---|---|---|
| `setVar(name, value)` | both | Saves a variable for this file |
| `setGlobal(name, value)` | both | Saves a variable for all files |
| `getVar(name)` | both | Reads a variable in scope |
| `exports.x = v` | both | Pre-request: local to this request. Post-response: saved like `setVar` |
| `test(name, fn)` | both | Records a pass/fail result in the **Tests** tab |
| `assert` | both | Node's `assert/strict` |
| `console.log(…)` | both | Output goes to the **Console** tab |
| `fake` | both | Faker instance ([details](07-faker.md)) |
| `sleep(ms)` | both | Returns a promise that resolves after `ms` |
| `crypto`, `require` | both | Node built-ins |
| `response` | post | `status`, `ok`, `headers` (lower-case names), `json`, `body`, `text`, `timeMs`, `size` |
| `request` | post | The resolved request that was sent |

### JetBrains HTTP Client compatibility

`client.global.set/get/clear`, `client.test`, `client.assert` and `response.headers.valueOf(name)` all work, so existing JetBrains scripts run unchanged.

## Asserts

Lines starting with `??` after the body are kept verbatim, for compatibility with other `.http` tools:

```http
GET {{host}}/health

?? status == 200
```

For checks that HTTP Explorer evaluates and reports, use `test()` in a post-response script.

## Snippets

The Scripts tab has one-click snippets. Pre-request: set a variable, a timestamp, read a variable, an HMAC signature, set a global. Post-response: test for a 2xx status, test a JSON field, save a token for this file or for all files.
