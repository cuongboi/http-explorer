import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as http from 'node:http';
import * as net from 'node:net';
import * as path from 'node:path';
import { AddressInfo } from 'node:net';
import { WebSocketServer } from 'ws';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import { Aedes } from 'aedes';
import { parseHttpFile } from '../src/core/parser';
import { ResponseStore, runRequest } from '../src/core/runner';
import { StreamSession } from '../src/core/streaming';
import { parseGrpcUrl } from '../src/core/streaming/grpc';

const FIXTURES = path.join(__dirname, 'fixtures');
const closers: (() => Promise<void> | void)[] = [];
after(async () => { for (const c of closers) await c(); });

const run = (text: string, extra: Partial<Parameters<typeof runRequest>[0]> = {}) =>
  runRequest({ filePath: path.join(FIXTURES, 'stream.http'), text, index: 0, store: new ResponseStore(), ...extra });

test('streaming methods parse as protocols, not unsupported', () => {
  const f = parseHttpFile('WS ws://x\n###\nSSE http://x\n###\nGRPC h:1/a.B/C\n###\nMQTT mqtt://x\n###\nAMQP amqp://x\n###\nGET http://x\n');
  assert.deepEqual(f.requests.map((r) => r.protocol), ['ws', 'sse', 'grpc', 'mqtt', 'amqp', undefined]);
  assert.ok(f.requests.every((r) => !r.unsupported));
});

test('gRPC url parsing', () => {
  assert.deepEqual(parseGrpcUrl('localhost:50051/demo.Greeter/SayHello'), { tls: false, address: 'localhost:50051', service: 'demo.Greeter', method: 'SayHello' });
  assert.equal(parseGrpcUrl('grpcs://api:443/a.B/C').tls, true);
  assert.throws(() => parseGrpcUrl('localhost/nope'));
});

test('WebSocket: handshake headers, body messages, live send, disconnect', async () => {
  const wss = new WebSocketServer({ port: 0 });
  closers.push(() => new Promise((r) => wss.close(() => r())));
  let token: string | undefined;
  wss.on('connection', (sock, req) => {
    token = req.headers['x-token'] as string;
    sock.on('message', (d) => sock.send(`echo:${d}`));
  });
  const port = (wss.address() as AddressInfo).port;
  const ctrl = new AbortController();
  let session: StreamSession | undefined;
  const p = run(`# @name chat\nWS ws://127.0.0.1:${port}\nX-Token: abc\n\nhello\n\n{"a":1}\n`, {
    signal: ctrl.signal,
    onStreamSession: (s) => { session = s; },
    onStreamEvent: (e) => {
      if (e.dir === 'in' && e.data === 'echo:{"a":1}') void session!.send('more');
      if (e.dir === 'in' && e.data === 'echo:more') ctrl.abort();
    },
  });
  const res = await p;
  assert.equal(res.error, undefined);
  assert.equal(token, 'abc');
  const msgs = res.stream!.filter((e) => e.kind === 'message').map((e) => `${e.dir}:${e.data}`);
  assert.deepEqual(msgs.filter((m) => !m.startsWith('in:closed')), ['out:hello', 'out:{"a":1}', 'in:echo:hello', 'in:echo:{"a":1}', 'out:more', 'in:echo:more']);
  assert.deepEqual(res.response!.parsedBody, ['echo:hello', 'echo:{"a":1}', 'echo:more']);
});

test('SSE: events are parsed until the server ends the stream', async () => {
  const srv = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write(': comment\n\ndata: one\n\nevent: tick\nid: 2\ndata: {"n":2}\n\n');
    setTimeout(() => res.end('data: a\ndata: b\n\n'), 20);
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  closers.push(() => new Promise((r) => srv.close(() => r())));
  const res = await run(`SSE http://127.0.0.1:${(srv.address() as AddressInfo).port}/events\n`);
  assert.equal(res.error, undefined);
  const msgs = res.stream!.filter((e) => e.kind === 'message');
  assert.deepEqual(msgs.map((m) => m.data), ['one', '{"n":2}', 'a\nb']);
  assert.equal(msgs[1].meta?.event, 'tick');
  assert.equal(msgs[1].meta?.id, '2');
});

test('gRPC: unary and server streaming with metadata', async () => {
  const def = grpc.loadPackageDefinition(protoLoader.loadSync(path.join(FIXTURES, 'greeter.proto'))) as any;
  const server = new grpc.Server();
  let seenMeta: string | undefined;
  server.addService(def.demo.Greeter.service, {
    SayHello: (call: any, cb: any) => { seenMeta = call.metadata.get('x-user')[0]; cb(null, { message: `hi ${call.request.name}` }); },
    Count: (call: any) => { for (let i = 1; i <= 3; i++) call.write({ message: `${call.request.name} ${i}` }); call.end(); },
  });
  const port = await new Promise<number>((res, rej) => server.bindAsync('127.0.0.1:0', grpc.ServerCredentials.createInsecure(), (e, p) => (e ? rej(e) : res(p))));
  closers.push(() => { server.forceShutdown(); });
  const unary = await run(`# @proto ./greeter.proto\nGRPC 127.0.0.1:${port}/demo.Greeter/SayHello\nX-User: bob\n\n{"name":"ann"}\n`);
  assert.equal(unary.error, undefined);
  assert.equal(seenMeta, 'bob');
  assert.deepEqual(unary.response!.parsedBody, [{ message: 'hi ann' }]);
  const stream = await run(`# @proto ./greeter.proto\nGRPC 127.0.0.1:${port}/demo.Greeter/Count\n\n{"name":"n"}\n`);
  assert.deepEqual(stream.response!.parsedBody, [{ message: 'n 1' }, { message: 'n 2' }, { message: 'n 3' }]);
  const missing = await run(`GRPC 127.0.0.1:${port}/demo.Greeter/SayHello\n`);
  assert.match(missing.response!.statusText, /@proto/);
});

test('MQTT: subscribe to Topic and publish the body', async () => {
  const broker = await Aedes.createBroker();
  const srv = net.createServer(broker.handle);
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  closers.push(() => new Promise((r) => { broker.close(() => srv.close(() => r())); }));
  const port = (srv.address() as AddressInfo).port;
  const ctrl = new AbortController();
  const res = await run(`MQTT mqtt://127.0.0.1:${port}\nTopic: test/t\n\n{"temp":21}\n`, {
    signal: ctrl.signal,
    onStreamEvent: (e) => { if (e.dir === 'in' && !e.meta?.system) ctrl.abort(); },
  });
  assert.equal(res.error, undefined);
  const got = res.stream!.find((e) => e.dir === 'in' && !e.meta?.system)!;
  assert.equal(got.data, '{"temp":21}');
  assert.equal(got.meta?.topic, 'test/t');
});

test('streamDurationMs closes a stream that never ends', async () => {
  const wss = new WebSocketServer({ port: 0 });
  closers.push(() => new Promise((r) => wss.close(() => r())));
  const t0 = Date.now();
  const res = await run(`WS ws://127.0.0.1:${(wss.address() as AddressInfo).port}\n`, { streamDurationMs: 150 });
  assert.ok(Date.now() - t0 < 2000);
  assert.equal(res.stream!.at(-1)!.kind, 'close');
});

test('connection errors are reported', async () => {
  const res = await run('WS ws://127.0.0.1:1\n');
  assert.ok(res.stream!.some((e) => e.kind === 'error'));
  assert.equal(res.response!.status, 0);
});
