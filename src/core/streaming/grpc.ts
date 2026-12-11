import * as path from 'node:path';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import { Adapter, bodyMessages, header } from './index';

/** URL: host:port/package.Service/Method (an optional grpc:// or grpcs:// prefix is allowed). */
export function parseGrpcUrl(url: string) {
  const m = /^(?:(grpcs?):\/\/)?([^/]+)\/([\w.]+)\/(\w+)$/.exec(url.trim());
  if (!m) throw new Error('gRPC URL must look like host:port/package.Service/Method');
  return { tls: m[1] === 'grpcs', address: m[2], service: m[3], method: m[4] };
}

export const openGrpc: Adapter = async (ctx) => {
  const u = parseGrpcUrl(ctx.request.url);
  const proto = ctx.metadata['proto'];
  if (!proto) throw new Error('Add a "# @proto ./service.proto" line above the GRPC request');
  const def = await protoLoader.load(path.resolve(ctx.baseDir, proto), { keepCase: true, longs: String, enums: String, defaults: true, oneofs: true });
  const pkg = grpc.loadPackageDefinition(def);
  const Svc = u.service.split('.').reduce<any>((o, k) => o?.[k], pkg);
  if (typeof Svc !== 'function') throw new Error(`Service ${u.service} not found in ${proto}`);
  const methodDef = Svc.service[u.method];
  if (!methodDef) throw new Error(`Method ${u.method} not found in ${u.service}`);
  const hs = ctx.request.headers;
  const tls = u.tls || /^true$/i.test(header(hs, 'Ssl') ?? '');
  const client = new Svc(u.address, tls ? grpc.credentials.createSsl() : grpc.credentials.createInsecure());
  const md = new grpc.Metadata();
  for (const h of hs) if (!/^ssl$/i.test(h.key)) md.add(h.key.toLowerCase(), h.value);
  const parse = (s: string) => { try { return JSON.parse(s); } catch { throw new Error(`Message must be JSON: ${s.slice(0, 80)}`); } };
  const msgs = bodyMessages(ctx.request.body);
  const fn = client[u.method].bind(client);
  ctx.emit({ kind: 'open', data: `${u.address} ${u.service}/${u.method}` });
  const onData = (d: unknown) => ctx.emit({ kind: 'message', dir: 'in', data: JSON.stringify(d) });
  const onErr = (e: grpc.ServiceError) => { if (e.code !== grpc.status.CANCELLED) ctx.emit({ kind: 'error', data: `${grpc.status[e.code] ?? e.code}: ${e.details || e.message}` }); };
  let call: any;
  const end = () => { client.close(); ctx.done(); };
  if (!methodDef.requestStream && !methodDef.responseStream) {
    const req = parse(msgs[0] ?? '{}');
    ctx.emit({ kind: 'message', dir: 'out', data: JSON.stringify(req) });
    call = fn(req, md, (e: grpc.ServiceError | null, d: unknown) => { if (e) onErr(e); else onData(d); end(); });
  } else if (!methodDef.requestStream) {
    const req = parse(msgs[0] ?? '{}');
    ctx.emit({ kind: 'message', dir: 'out', data: JSON.stringify(req) });
    call = fn(req, md);
    call.on('data', onData); call.on('error', onErr); call.on('end', end);
  } else {
    call = methodDef.responseStream ? fn(md) : fn(md, (e: grpc.ServiceError | null, d: unknown) => { if (e) onErr(e); else onData(d); end(); });
    if (methodDef.responseStream) { call.on('data', onData); call.on('error', onErr); call.on('end', end); }
    for (const m of msgs) { call.write(parse(m)); ctx.emit({ kind: 'message', dir: 'out', data: m }); }
  }
  return {
    send: (d: string) => {
      if (!methodDef.requestStream) throw new Error('This method takes a single request; edit the body and connect again');
      call.write(parse(d));
    },
    close: () => { try { call.cancel?.(); } catch { /* ignore */ } client.close(); },
  };
};
