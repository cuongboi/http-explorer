<!-- Response panel: body (pretty JSON, image preview), headers, and the resolved request that was sent. -->
<script lang="ts">
  import type { ResultState } from '../lib/state.svelte';
  import { formatBytes, highlightJson, statusClass } from '../lib/format';
  import { post } from '../lib/vscode';

  let { index, result, sending }: { index: number; result: ResultState | undefined; sending: boolean } = $props();

  let tab = $state<'body' | 'headers' | 'tests' | 'console' | 'request'>('body');
  let copied = $state(false);
  const HIGHLIGHT_LIMIT = 300_000;

  const r = $derived(result?.response);
  const pretty = $derived.by(() => {
    if (!r) return '';
    if (r.parsedBody !== undefined) return JSON.stringify(r.parsedBody, null, 2);
    return r.body;
  });
  const isJson = $derived(r?.parsedBody !== undefined);
  const html = $derived(isJson && pretty.length < HIGHLIGHT_LIMIT ? highlightJson(pretty) : null);
  const scripts = $derived(result?.scripts);
  const tests = $derived(scripts?.tests ?? []);
  const passed = $derived(tests.filter((t) => t.passed).length);
  const logs = $derived(scripts?.logs ?? []);
  // A failing test or script error is the first thing to show.
  let lastAt = 0;
  $effect(() => {
    if (!result || result.at === lastAt) return;
    lastAt = result.at;
    if (scripts?.error || tests.some((t) => !t.passed)) tab = 'tests';
    else if ((tab === 'tests' && !tests.length) || (tab === 'console' && !logs.length)) tab = 'body';
  });
  const sentBody = $derived(typeof result?.request?.body === 'string' ? result.request.body : result?.request?.bodyPreview);

  async function copy() {
    await navigator.clipboard.writeText(pretty);
    copied = true;
    setTimeout(() => (copied = false), 1200);
  }
</script>

<section class="response" aria-label="Response">
  {#if sending}
    <div class="progress" aria-hidden="true"><span></span></div>
    <div class="state">Sending…
      <button class="icon" onclick={() => post({ type: 'cancel', index })}>Cancel</button>
    </div>
  {:else if !result}
    <div class="state muted">Send the request to see the response here. <kbd>Ctrl</kbd>+<kbd>Enter</kbd></div>
  {:else if result.error}
    <div class="state error-text">⚠ {result.error}</div>
  {/if}

  {#if r && !sending}
    <div class="meta">
      <span class="status {statusClass(r.status)}">{r.status} {r.statusText}</span>
      <span class="muted">{r.timeMs} ms</span>
      <span class="muted">{formatBytes(r.size)}</span>
      <span class="grow"></span>
      <button class="icon" onclick={copy}>{copied ? '✓ Copied' : 'Copy'}</button>
      <button class="icon" onclick={() => post({ type: 'openResponseInEditor', index })} title="Open body in an editor tab">Open in editor</button>
    </div>
  {/if}

  {#if result && (r || result.request) && !sending}
    <div class="tabs" role="tablist">
      <button role="tab" aria-selected={tab === 'body'} class:active={tab === 'body'} onclick={() => (tab = 'body')}>Body</button>
      <button role="tab" aria-selected={tab === 'headers'} class:active={tab === 'headers'} onclick={() => (tab = 'headers')}>
        Headers{#if r}<span class="count">{r.headers.length}</span>{/if}
      </button>
      {#if tests.length || scripts?.error}
        <button role="tab" aria-selected={tab === 'tests'} class:active={tab === 'tests'} onclick={() => (tab = 'tests')}>
          Tests<span class="count {passed === tests.length && !scripts?.error ? 's2' : 's5'}">{passed}/{tests.length}</span>
        </button>
      {/if}
      {#if logs.length}
        <button role="tab" aria-selected={tab === 'console'} class:active={tab === 'console'} onclick={() => (tab = 'console')}>
          Console<span class="count">{logs.length}</span>
        </button>
      {/if}
      <button role="tab" aria-selected={tab === 'request'} class:active={tab === 'request'} onclick={() => (tab = 'request')}>Sent request</button>
    </div>

    {#if tab === 'body' && r}
      {#if r.imageBase64}
        <img alt="Response" src="data:{r.contentType};base64,{r.imageBase64}" />
      {:else if html !== null}
        <pre class="mono code">{@html html}</pre>
      {:else}
        <pre class="mono code">{pretty}</pre>
      {/if}
      {#if r.truncated}
        <div class="muted">Response truncated for preview. <button class="icon" onclick={() => post({ type: 'openResponseInEditor', index })}>Open in editor</button></div>
      {/if}
    {:else if tab === 'headers' && r}
      <table class="headers mono">
        <tbody>
          {#each r.headers as h}
            <tr><td class="k">{h.key}</td><td>{h.value}</td></tr>
          {/each}
        </tbody>
      </table>
    {:else if tab === 'tests'}
      {#if scripts?.error}
        <div class="script-error mono">{scripts.error}</div>
      {/if}
      <ul class="tests">
        {#each tests as t}
          <li class:fail={!t.passed}>
            <span class="badge {t.passed ? 's2' : 's5'}">{t.passed ? 'PASS' : 'FAIL'}</span>
            <span class="t-name">{t.name}</span>
            {#if t.error}<span class="t-err mono">{t.error}</span>{/if}
          </li>
        {/each}
      </ul>
    {:else if tab === 'console'}
      <pre class="mono code console">{#each logs as l, i}<div class="log" class:warn={l.startsWith('[warn]')} class:err={l.startsWith('[error]')}><span class="ln">{i + 1}</span>{l}</div>{/each}</pre>
    {:else if tab === 'request' && result.request}
      <pre class="mono code">{result.request.method} {result.request.url}
{#each result.request.headers as h}{h.key}: {h.value}
{/each}{#if sentBody}
{sentBody}{/if}</pre>
    {/if}
  {/if}
</section>

<style>
  .response { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
  .state { display: flex; gap: 8px; align-items: center; padding: 6px 0; }
  .muted { color: var(--muted); }
  .meta { display: flex; gap: 12px; align-items: center; }
  .status { font-weight: 700; font-family: var(--mono); }
  .grow { flex: 1; }
  .code {
    margin: 0;
    padding: 8px;
    max-height: 480px;
    overflow: auto;
    white-space: pre;
    background: var(--surface-2);
    border: 1px solid var(--border);
    line-height: 1.45;
  }
  .tests { list-style: none; margin: 0; padding: 0; border: 1px solid var(--border); }
  .tests li { display: grid; grid-template-columns: auto 1fr; gap: 2px 10px; align-items: center; padding: 6px 10px; border-bottom: 1px solid var(--border); }
  .tests li:last-child { border-bottom: 0; }
  .tests .badge { font-family: var(--mono); font-size: 0.78em; font-weight: 700; border: 1px solid currentColor; padding: 0 5px; letter-spacing: 0.04em; }
  .tests .t-err { grid-column: 2; color: var(--bad); font-size: 0.92em; white-space: pre-wrap; }
  .script-error { border-left: 2px solid var(--bad); padding: 6px 10px; color: var(--bad); white-space: pre-wrap; margin-bottom: 6px; background: var(--surface-2); }
  .console { white-space: pre-wrap; }
  .log { display: flex; gap: 10px; border-bottom: 1px solid var(--border); padding: 1px 0; }
  .log:last-child { border-bottom: 0; }
  .log .ln { color: var(--muted); min-width: 2ch; text-align: right; user-select: none; }
  .log.warn { color: var(--vscode-editorWarning-foreground, var(--m-post)); }
  .log.err { color: var(--bad); }
  .progress { height: 2px; background: var(--border); overflow: hidden; position: relative; }
  .progress span { position: absolute; inset: 0 auto 0 0; width: 30%; background: var(--focus); animation: slide 1s ease-in-out infinite; }
  @keyframes slide { from { left: -30%; } to { left: 100%; } }
  img { max-width: 100%; max-height: 400px; object-fit: contain; align-self: flex-start; }
  .headers { border-collapse: collapse; width: 100%; }
  .headers td { padding: 2px 8px 2px 0; vertical-align: top; word-break: break-all; }
  .headers .k { color: var(--vscode-symbolIcon-propertyForeground, var(--muted)); white-space: nowrap; word-break: normal; }

</style>
