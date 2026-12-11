<!-- Live message log of a streaming request (WS, SSE, gRPC, MQTT, AMQP), with a box to send more messages while connected. -->
<script lang="ts">
  import type { ResultState } from '../lib/state.svelte';
  import { app } from '../lib/state.svelte';
  import { highlightJson } from '../lib/format';
  import { post } from '../lib/vscode';

  let { index, method, result, sending }: { index: number; method: string; result: ResultState | undefined; sending: boolean } = $props();

  let message = $state('');
  let filter = $state('');
  let log: HTMLElement | undefined = $state();

  const events = $derived(app.streams[index] ?? result?.stream ?? []);
  const connected = $derived(sending && events.some((e) => e.kind === 'open') && !events.some((e) => e.kind === 'close'));
  const canSend = $derived(method !== 'SSE');
  const shown = $derived(filter ? events.filter((e) => (e.data ?? '').toLowerCase().includes(filter.toLowerCase())) : events);
  const counts = $derived({
    in: events.filter((e) => e.kind === 'message' && e.dir === 'in' && !e.meta?.system).length,
    out: events.filter((e) => e.kind === 'message' && e.dir === 'out').length,
  });
  const status = $derived(connected ? 'connected' : sending ? 'connecting' : events.length ? 'closed' : 'idle');

  const time = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour12: false }) + '.' + String(at % 1000).padStart(3, '0');
  function pretty(d: string | undefined): { html: string | null; text: string } {
    const text = d ?? '';
    const t = text.trim();
    if ((t.startsWith('{') || t.startsWith('[')) && t.length < 50_000) {
      try { const j = JSON.stringify(JSON.parse(t), null, 2); return { html: highlightJson(j), text: j }; } catch { /* not JSON */ }
    }
    return { html: null, text };
  }
  const metaText = (m: Record<string, unknown> | undefined) =>
    m && !m.system ? Object.entries(m).map(([k, v]) => `${k}=${v}`).join(' ') : '';

  // Keep the newest message in view.
  $effect(() => {
    void events.length;
    if (log) requestAnimationFrame(() => log && (log.scrollTop = log.scrollHeight));
  });

  function sendMessage() {
    if (!message.trim() || !connected) return;
    post({ type: 'streamSend', index, data: message });
    message = '';
  }
  function onKey(e: KeyboardEvent) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sendMessage(); }
  }
</script>

<div class="stream">
  <div class="bar">
    <span class="state {status}"><span class="dot-s"></span>{status}</span>
    <span class="muted">↓ {counts.in} · ↑ {counts.out}</span>
    <span class="spacer"></span>
    <input class="filter" placeholder="Filter messages" bind:value={filter} aria-label="Filter messages" />
  </div>

  <div class="log mono" bind:this={log} role="log" aria-live="polite">
    {#if !events.length}
      <div class="empty muted">{sending ? 'Connecting…' : 'Press Connect to open the stream.'}</div>
    {/if}
    {#each shown as e}
      {@const p = pretty(e.data)}
      <div class="ev {e.kind} {e.dir ?? ''}" class:system={!!e.meta?.system}>
        <span class="t">{time(e.at)}</span>
        <span class="k">{e.kind === 'message' ? (e.dir === 'out' ? '↑' : '↓') : e.kind === 'open' ? '●' : e.kind === 'close' ? '○' : '!'}</span>
        <div class="body">
          {#if metaText(e.meta)}<div class="meta">{metaText(e.meta)}</div>{/if}
          {#if e.kind === 'close'}<span class="muted">closed</span>
          {:else if e.kind === 'open'}<span class="muted">connected {e.data ?? ''}</span>
          {:else if p.html}<pre>{@html p.html}</pre>
          {:else}<pre>{p.text}</pre>{/if}
        </div>
      </div>
    {/each}
  </div>

  {#if canSend}
    <div class="compose">
      <textarea class="mono" rows="2" bind:value={message} onkeydown={onKey} disabled={!connected}
        placeholder={connected ? (method === 'GRPC' ? 'JSON message (client streaming)… Ctrl+Enter to send' : 'Message… Ctrl+Enter to send') : 'Connect to send messages'}
        aria-label="Message to send"></textarea>
      <button class="primary" disabled={!connected || !message.trim()} onclick={sendMessage}>Send</button>
    </div>
  {/if}
</div>

<style>
  .stream { display: flex; flex-direction: column; gap: 6px; }
  .bar { display: flex; align-items: center; gap: 10px; }
  .spacer { flex: 1; }
  .filter { width: 180px; }
  .muted { color: var(--muted); }
  .state { display: inline-flex; align-items: center; gap: 6px; text-transform: capitalize; font-weight: 600; }
  .dot-s { width: 8px; height: 8px; border-radius: 50%; background: var(--muted); }
  .connected .dot-s { background: var(--ok); }
  .connecting .dot-s { background: var(--m-post); }
  .closed .dot-s { background: var(--bad); opacity: 0.6; }
  .log { max-height: 360px; min-height: 80px; overflow: auto; border: 1px solid var(--border); background: var(--surface); }
  .empty { padding: 12px; }
  .ev { display: flex; gap: 8px; padding: 3px 8px; border-bottom: 1px solid var(--border); align-items: flex-start; }
  .ev.system, .ev.open, .ev.close { opacity: 0.75; }
  .ev.error { color: var(--bad); }
  .t { color: var(--muted); flex: none; }
  .k { flex: none; width: 1em; text-align: center; }
  .ev.in .k { color: var(--ok); }
  .ev.out .k { color: var(--m-put); }
  .body { min-width: 0; flex: 1; }
  .meta { color: var(--muted); font-size: 0.9em; }
  pre { margin: 0; white-space: pre-wrap; word-break: break-word; }
  .compose { display: flex; gap: 6px; align-items: stretch; }
  .compose textarea { flex: 1; resize: vertical; }
</style>
