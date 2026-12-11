<!-- Multipart form fields: one row per part, Text or File. Unknown parts are kept and shown read-only. -->
<script lang="ts">
  import type { MultipartRow } from '@core/body';
  import type { SuggestionItem } from '@shared/protocol';
  import { app } from '../lib/state.svelte';
  import { formatBytes } from '../lib/format';
  import SuggestInput from './SuggestInput.svelte';

  let { rows, onchange, suggestVars }: {
    rows: MultipartRow[];
    onchange: (rows: MultipartRow[]) => void;
    suggestVars?: (prefix: string) => Promise<SuggestionItem[]>;
  } = $props();

  let sizes = $state<Record<string, string>>({});

  const update = (i: number, patch: Partial<MultipartRow>) => onchange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const remove = (i: number) => onchange(rows.filter((_, j) => j !== i));

  async function choose(i: number) {
    const f = await app.pickFile();
    if (!f.path) return;
    if (f.size !== undefined) sizes[f.path] = formatBytes(f.size);
    update(i, { kind: 'file', value: f.path, key: rows[i]?.key || stem(f.path) });
  }

  const stem = (p: string) => p.split('/').pop()!.replace(/\.[^.]+$/, '') || 'file';

  async function add(kind: 'text' | 'file') {
    if (kind === 'text') return onchange([...rows, { key: '', kind, value: '' }]);
    const f = await app.pickFile();
    if (!f.path) return;
    if (f.size !== undefined) sizes[f.path] = formatBytes(f.size);
    onchange([...rows, { key: stem(f.path), kind: 'file', value: f.path }]);
  }
</script>

<div class="mp" role="table" aria-label="Multipart fields">
  <div class="row head" role="row">
    <span class="label-caps">Key</span><span class="label-caps">Type</span><span class="label-caps">Value</span><span></span>
  </div>
  {#each rows as row, i (i)}
    {#if row.raw !== undefined}
      <div class="row raw" role="row" title="Kept as written: edit it in the text editor">
        <span class="mono">{row.key || '(part)'}</span><span class="muted">raw</span>
        <pre class="mono">{row.raw}</pre>
        <button class="icon" aria-label="Remove part {i + 1}" onclick={() => remove(i)}>✕</button>
      </div>
    {:else}
      <div class="row" role="row">
        <input class="mono" value={row.key} placeholder="Key" aria-label="Key {i + 1}" spellcheck="false"
          oninput={(e) => update(i, { key: e.currentTarget.value })} />
        <div class="seg" role="radiogroup" aria-label="Part type {i + 1}">
          <button role="radio" aria-checked={row.kind === 'text'} class:on={row.kind === 'text'} onclick={() => update(i, { kind: 'text', value: row.kind === 'text' ? row.value : '' })}>Text</button>
          <button role="radio" aria-checked={row.kind === 'file'} class:on={row.kind === 'file'} onclick={() => (row.kind === 'file' ? null : choose(i))}>File</button>
        </div>
        {#if row.kind === 'text'}
          <SuggestInput mono value={row.value} placeholder="Value" ariaLabel="Value {i + 1}" fetchVars={suggestVars}
            oninput={(v) => update(i, { value: v })} />
        {:else}
          <div class="file">
            <input class="mono" value={row.value} placeholder="./path/to/file" aria-label="File path {i + 1}" spellcheck="false"
              oninput={(e) => update(i, { value: e.currentTarget.value })} />
            {#if sizes[row.value]}<span class="muted size">{sizes[row.value]}</span>{/if}
            <button class="ghost" onclick={() => choose(i)}>Choose file…</button>
          </div>
        {/if}
        <button class="icon" aria-label="Remove field {i + 1}" onclick={() => remove(i)}>✕</button>
      </div>
    {/if}
  {/each}
  <div class="add">
    <button class="ghost" onclick={() => add('text')}>+ Text field</button>
    <button class="ghost" onclick={() => add('file')}>+ File</button>
  </div>
</div>

<style>
  .mp { display: flex; flex-direction: column; border: 1px solid var(--border); }
  .row { display: grid; grid-template-columns: minmax(110px, 2fr) auto minmax(160px, 4fr) 28px; gap: 0; align-items: stretch; border-bottom: 1px solid var(--border); }
  .row > :global(*) { border: 0; }
  .row > input, .row :global(.wrap input), .file input { border: 0; border-right: 1px solid var(--border); background: transparent; height: 30px; }
  .head { min-height: 26px; align-items: center; }
  .head span { padding: 0 8px; }
  .seg { display: flex; align-items: center; padding: 0 6px; border-right: 1px solid var(--border); gap: 0; }
  .seg button { min-height: 22px; padding: 0 8px; border: 1px solid var(--border); background: transparent; margin-right: -1px; color: var(--muted); }
  .seg button.on { color: var(--vscode-foreground); border-color: var(--focus); background: var(--hover); position: relative; }
  .file { display: flex; align-items: center; gap: 6px; padding-right: 6px; border-right: 1px solid var(--border); min-width: 0; }
  .file input { flex: 1; min-width: 0; }
  .file button { min-height: 22px; }
  .size { font-size: 0.88em; white-space: nowrap; }
  .raw { grid-template-columns: minmax(110px, 2fr) auto minmax(160px, 4fr) 28px; color: var(--muted); }
  .raw > span { padding: 6px 8px; }
  .raw pre { margin: 0; padding: 6px 8px; white-space: pre-wrap; font-size: 0.9em; }
  .add { display: flex; gap: 6px; padding: 6px; }
</style>
