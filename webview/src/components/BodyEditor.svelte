<!--
  Body tab. A type picker (Multipart, Form URL Encoded, Binary, JSON, XML, YAML, EDN, GraphQL,
  Other, None) and the matching input. Everything is stored as plain .http body text
  (see src/core/body.ts); the type follows the Content-Type header.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import type { SuggestionItem } from '@shared/protocol';
  import {
    BODY_TYPES, binaryBody, binaryPath, boundaryOf, contentTypeFor, convertBody, detectBodyType,
    parseForm, parseMultipart, serializeForm, serializeMultipart, type BodyType,
  } from '@core/body';
  import { app } from '../lib/state.svelte';
  import { formatBytes, formatJsonWithTemplates } from '../lib/format';
  import FakePicker from './FakePicker.svelte';
  import KeyValueTable from './KeyValueTable.svelte';
  import MultipartTable from './MultipartTable.svelte';
  import CodeArea from './CodeArea.svelte';

  let {
    body,
    contentType,
    onchange,
    oncontenttype,
    suggestVars,
  }: {
    body: string;
    contentType: string | undefined;
    onchange: (body: string) => void;
    oncontenttype: (ct: string | undefined) => void;
    suggestVars?: (prefix: string) => Promise<SuggestionItem[]>;
  } = $props();

  const type = $derived(detectBodyType(contentType, body));
  const label = $derived(BODY_TYPES.find((t) => t.type === type)!.label);
  const boundary = $derived(boundaryOf(contentType));

  // ---------------------------------------------------------------- type picker
  let picking = $state(false);
  let pending = $state<BodyType | null>(null);
  let root: HTMLDivElement | undefined = $state();

  function apply(to: BodyType, nextBody: string) {
    oncontenttype(contentTypeFor(to, contentType));
    if (nextBody !== body) onchange(nextBody);
  }

  function starter(to: BodyType): string {
    switch (to) {
      case 'json': return '{\n  \n}';
      case 'graphql': return 'query Example {\n  __typename\n}\n\n{}';
      case 'xml': return '<?xml version="1.0" encoding="UTF-8"?>\n<root></root>';
      default: return '';
    }
  }

  function choose(to: BodyType) {
    picking = false;
    pending = null;
    if (to === type) return;
    const toCt = contentTypeFor(to, contentType);
    const kept = convertBody(type, to, body, contentType, toCt);
    if (kept === undefined) {
      pending = to; // ask before throwing the current body away
      return;
    }
    apply(to, kept.trim() ? kept : starter(to));
  }

  function onWindowDown(e: MouseEvent) {
    if (picking && root && !root.contains(e.target as Node)) picking = false;
  }

  // ---------------------------------------------------------------- per-type state
  const formRows = $derived(type === 'form' ? parseForm(body) : []);
  const multipartRows = $derived(type === 'multipart' ? parseMultipart(body, boundary) : []);
  const filePath = $derived(type === 'binary' ? binaryPath(body) : '');
  let fileInfo = $state<{ path: string; text: string; missing?: boolean } | null>(null);

  $effect(() => {
    const p = filePath;
    if (!p || fileInfo?.path === p) return;
    const t = setTimeout(async () => {
      const s = await app.statFile(p);
      fileInfo = { path: p, text: s.missing ? 'File not found' : s.size !== undefined ? formatBytes(s.size) : '', missing: s.missing };
    }, 250);
    return () => clearTimeout(t);
  });

  async function pickBinary() {
    const f = await app.pickFile();
    if (!f.path) return;
    fileInfo = { path: f.path, text: f.size !== undefined ? formatBytes(f.size) : '' };
    onchange(binaryBody(f.path));
  }

  let showFake = $state(false);
  let formatError = $state(false);
  let editor: ReturnType<typeof CodeArea> | undefined = $state();

  function format() {
    const out = formatJsonWithTemplates(body);
    formatError = out === undefined;
    if (out !== undefined) onchange(out);
  }

  async function reset() {
    onchange(type === 'none' ? '' : starter(type));
    await tick();
  }
</script>

<svelte:window onmousedown={onWindowDown} />

<div class="body-editor">
  <div class="toolbar">
    <div class="picker-wrap" bind:this={root}>
      <button class="picker-btn" aria-haspopup="listbox" aria-expanded={picking} onclick={() => (picking = !picking)}>
        {label}
        <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true" class:up={picking} class="caret"><path d="M1.5 3.5 5 7l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>
      </button>
      {#if picking}
        <div class="picker" role="listbox" aria-label="Body type">
          {#each BODY_TYPES as t}
            <button role="option" aria-selected={t.type === type} onclick={() => choose(t.type)}>
              <span class="radio" class:on={t.type === type} aria-hidden="true">
                {#if t.type === type}<svg width="9" height="9" viewBox="0 0 10 10"><path d="M1.5 5.2 4 7.5l4.5-5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>{/if}
              </span>
              {t.label}
            </button>
          {/each}
        </div>
      {/if}
    </div>
    {#if type === 'other'}
      <input class="mono ct" value={contentType ?? ''} placeholder="Content-Type, e.g. text/csv" aria-label="Content-Type"
        spellcheck="false" onchange={(e) => oncontenttype(e.currentTarget.value.trim() || undefined)} />
    {/if}
    <span class="grow"></span>
    {#if type === 'json'}
      {#if formatError}<span class="bad">Not valid JSON</span>{/if}
      <button class="icon" onclick={format} title={'Format JSON (keeps {{ templates }})'}>{'{ }'} Format</button>
    {/if}
    {#if ['json', 'xml', 'yaml', 'edn', 'graphql', 'other'].includes(type)}
      <div class="fake">
        <button class="icon" data-fake-toggle onclick={() => (showFake = !showFake)} title="Insert fake data at cursor">Fake data</button>
        {#if showFake}
          <FakePicker onclose={() => (showFake = false)} onpick={(expr) => { editor?.insert(expr); showFake = false; }} />
        {/if}
      </div>
    {/if}
    {#if type !== 'none'}
      <button class="icon" title="Reset body" aria-label="Reset body" onclick={reset}>
        <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 2.5a5.5 5.5 0 1 1-5.3 7H4.3A4 4 0 1 0 8 4h-.2l1.6 1.6-1 1L5 3.2 8.4 0l1 1L7.9 2.5z"/></svg>
      </button>
    {/if}
  </div>

  {#if pending}
    <div class="confirm">
      <span>The current body can’t be converted to {BODY_TYPES.find((t) => t.type === pending)?.label}. Replace it?</span>
      <button class="primary" onclick={() => { const to = pending!; pending = null; apply(to, starter(to)); }}>Replace</button>
      <button class="ghost" onclick={() => (pending = null)}>Keep</button>
    </div>
  {/if}

  {#if type === 'none'}
    <div class="empty-body">This request has no body.</div>
  {:else if type === 'form'}
    <KeyValueTable rows={formRows} keyPlaceholder="Key" {suggestVars}
      onchange={(rows) => onchange(serializeForm(rows))} />
    <p class="hint">Values are sent as written: use <code>%20</code> or <code>+</code> for spaces and encode <code>&amp;</code> and <code>=</code>.</p>
  {:else if type === 'multipart'}
    <MultipartTable rows={multipartRows} {suggestVars} onchange={(rows) => onchange(serializeMultipart(rows, boundary))} />
  {:else if type === 'binary'}
    <div class="binary">
      <input class="mono" value={filePath} placeholder="./path/to/file.bin" aria-label="File path" spellcheck="false"
        oninput={(e) => onchange(binaryBody(e.currentTarget.value))} />
      <button class="ghost" onclick={pickBinary}>Choose file…</button>
      {#if fileInfo && fileInfo.path === filePath && fileInfo.text}
        <span class:bad={fileInfo.missing} class:muted={!fileInfo.missing}>{fileInfo.text}</span>
      {/if}
    </div>
    <p class="hint">The file is read and sent as the raw request body. Paths are relative to this .http file.</p>
  {:else}
    <CodeArea bind:this={editor} value={body} onchange={onchange} minRows={8} ariaLabel="{label} body"
      placeholder={type === 'graphql'
        ? 'query Name {\n  field\n}\n\n{ "variables": "as a JSON object after a blank line" }'
        : 'Use {{variables}}, {{ fake.person.fullName() }}, or "< ./file" to import a file.'} />
    {#if type === 'graphql'}
      <p class="hint">Sent as JSON <code>{'{ query, variables }'}</code>. Put the variables object after a blank line.</p>
    {/if}
  {/if}
</div>

<style>
  .body-editor { display: flex; flex-direction: column; gap: 6px; }
  .toolbar { display: flex; align-items: center; gap: 6px; min-height: 28px; }
  .grow { flex: 1; }
  .picker-wrap, .fake { position: relative; }
  .picker-btn { background: transparent; color: var(--muted); padding: 0 6px 0 0; }
  .picker-btn:hover, .picker-btn[aria-expanded='true'] { color: var(--vscode-foreground); background: transparent; }
  .caret { transition: transform 0.1s; }
  .caret.up { transform: rotate(180deg); }
  .picker {
    position: absolute; left: 0; top: calc(100% + 4px); z-index: 40; width: 200px; padding: 4px 0;
    background: var(--vscode-editorWidget-background, var(--vscode-dropdown-background));
    border: 1px solid var(--vscode-editorWidget-border, var(--border-strong));
    box-shadow: 0 8px 24px var(--vscode-widget-shadow, rgba(0, 0, 0, 0.35));
  }
  .picker button { display: flex; width: 100%; justify-content: flex-start; gap: 10px; background: transparent; padding: 0 12px; min-height: 30px; }
  .picker button:hover { background: var(--vscode-list-hoverBackground); }
  .radio {
    width: 14px; height: 14px; flex: none; border: 1px solid var(--border-strong);
    display: inline-flex; align-items: center; justify-content: center;
  }
  .radio.on { background: var(--accent); border-color: var(--accent); color: var(--vscode-button-foreground); }
  .ct { width: 240px; }
  .bad { color: var(--bad); font-size: 0.9em; }
  .confirm { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border: 1px solid var(--border); border-left: 2px solid var(--m-post); }
  .confirm span { flex: 1; }
  .empty-body { color: var(--muted); padding: 18px 12px; border: 1px dashed var(--border); text-align: center; }
  .binary { display: flex; align-items: center; gap: 6px; }
  .binary input { flex: 1; }
  .hint { margin: 0; }
  .hint code { font-family: var(--mono); }
</style>
