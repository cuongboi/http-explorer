import type { StreamProtocol } from '../model';

export function protocolOf(method: string): StreamProtocol | undefined {
  const m = method.toUpperCase();
  return m === 'WS' ? 'ws' : m === 'SSE' ? 'sse' : m === 'GRPC' ? 'grpc' : m === 'MQTT' ? 'mqtt' : m === 'AMQP' ? 'amqp' : undefined;
}
