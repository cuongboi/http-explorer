import * as amqp from 'amqplib';
import { Adapter, bodyMessages, header } from './index';

export const openAmqp: Adapter = async (ctx) => {
  const hs = ctx.request.headers;
  const queue = header(hs, 'amqp_queue');
  const exchange = header(hs, 'amqp_exchange') ?? '';
  const routingKey = header(hs, 'amqp_routing_key') ?? queue ?? '';
  const conn = await amqp.connect(ctx.request.url);
  const ch = await conn.createChannel();
  ctx.emit({ kind: 'open', data: ctx.request.url });
  conn.on('close', () => ctx.done());
  conn.on('error', (e: Error) => ctx.emit({ kind: 'error', data: e.message }));
  if (queue) {
    await ch.assertQueue(queue);
    await ch.consume(queue, (msg) => {
      if (!msg) return;
      ctx.emit({ kind: 'message', dir: 'in', data: msg.content.toString(), meta: { queue, routingKey: msg.fields.routingKey } });
      ch.ack(msg);
    });
  }
  const publish = async (d: string) => {
    if (!exchange && !routingKey) throw new Error('Add "amqp_queue:" or "amqp_exchange:" to publish');
    ch.publish(exchange, routingKey, Buffer.from(d));
  };
  for (const m of bodyMessages(ctx.request.body)) {
    await publish(m);
    ctx.emit({ kind: 'message', dir: 'out', data: m });
  }
  return { send: publish, close: () => { void conn.close().catch(() => undefined); } };
};
