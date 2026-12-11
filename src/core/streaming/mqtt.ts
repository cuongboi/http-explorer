import mqtt from 'mqtt';
import { Adapter, bodyMessages, header } from './index';

export const openMqtt: Adapter = (ctx) => new Promise((resolve, reject) => {
  const hs = ctx.request.headers;
  const topic = header(hs, 'Topic') ?? ctx.metadata['topic'];
  const qos = Number(header(hs, 'QoS') ?? 0) as 0 | 1 | 2;
  const client = mqtt.connect(ctx.request.url, {
    username: header(hs, 'Username'),
    password: header(hs, 'Password'),
    clientId: header(hs, 'Client-Id'),
    reconnectPeriod: 0,
    connectTimeout: 10_000,
  });
  let opened = false;
  const publish = (d: string) => new Promise<void>((res, rej) => {
    if (!topic) return rej(new Error('Add a "Topic:" header to publish'));
    client.publish(topic, d, { qos }, (e) => (e ? rej(e) : res()));
  });
  client.on('connect', async () => {
    opened = true;
    ctx.emit({ kind: 'open', data: ctx.request.url });
    try {
      if (topic) {
        await client.subscribeAsync(topic, { qos });
        ctx.emit({ kind: 'message', dir: 'in', data: `subscribed ${topic}`, meta: { system: true } });
      }
      resolve({ send: publish, close: () => client.end(true) });
      for (const m of bodyMessages(ctx.request.body)) {
        await publish(m);
        ctx.emit({ kind: 'message', dir: 'out', data: m, meta: { topic: topic ?? '' } });
      }
    } catch (e: any) {
      ctx.emit({ kind: 'error', data: e?.message ?? String(e) });
    }
  });
  client.on('message', (t, payload) => ctx.emit({ kind: 'message', dir: 'in', data: payload.toString(), meta: { topic: t } }));
  client.on('error', (e) => { if (!opened) { client.end(true); reject(e); } else ctx.emit({ kind: 'error', data: e.message }); });
  client.on('close', () => { if (opened) ctx.done(); });
});
