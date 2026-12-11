# 6. Streaming protocols

HTTP Explorer can open long-lived connections over **WebSocket, Server-Sent Events, gRPC, MQTT and AMQP**. Write the protocol as the method, or pick it from the **Streaming** group of the method dropdown.

![Streaming session lifecycle](images/streaming-lifecycle.svg)

## How a session works

1. **Connect** opens the stream.
2. The request body (the **Message** tab) is split on blank lines, and each chunk is sent as a separate message.
3. The **Messages** panel shows a live, timestamped log (↓ received, ↑ sent). JSON messages are pretty-printed.
4. While connected you can send more messages (not for SSE).
5. **Disconnect** closes the stream. The received messages become the response body as a JSON array, so named responses, `{{response}}` and post-response scripts work as usual.

## Protocol reference

### WebSocket (`WS`)

```http
### chat
WS wss://echo.example.com/socket
Authorization: Bearer {{token}}

{"type": "hello"}
```

Headers are sent with the handshake.

### Server-Sent Events (`SSE`)

```http
### events
SSE https://api.example.com/events
```

Sends a GET with `Accept: text/event-stream`. If the request has a body, it is sent as a POST.

### gRPC (`GRPC`)

```http
### hello
# @proto ./greeter.proto
GRPC localhost:50051/demo.Greeter/SayHello
X-User: ann

{"name": "Ann"}
```

- The URL format is `host:port/package.Service/Method`. Use `grpcs://` or the `Ssl: true` header for TLS.
- The `# @proto` path is relative to the `.http` file and is required.
- Headers are sent as metadata. Unary, server-streaming and client-streaming methods are supported.

### MQTT (`MQTT`)

```http
### sensors
MQTT mqtt://broker.example.com:1883
Topic: sensors/temp
QoS: 1

{"temp": 21}
```

| Header | Meaning |
|---|---|
| `Topic` | Subscribed to and published to |
| `QoS` | 0, 1 or 2 |
| `Username`, `Password`, `Client-Id` | Connection options |

### AMQP (`AMQP`)

```http
### jobs
AMQP amqp://guest:guest@localhost:5672
amqp_queue: jobs

{"id": 1}
```

| Header | Meaning |
|---|---|
| `amqp_queue` | Queue to consume from, and to publish to by default |
| `amqp_exchange` | Exchange to publish to |
| `amqp_routing_key` | Routing key |

## Notes

- In the text editor, the **Connect** CodeLens opens the request in the Explorer UI.
- **Send all** skips streaming requests.
- The MCP `run_request` tool listens for `durationMs` (default 5000 ms, maximum 60000) and then returns the message log.
