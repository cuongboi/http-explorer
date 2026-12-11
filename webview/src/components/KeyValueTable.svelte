<!-- Editable key/value rows (query params, headers). The last ghost row adds new entries. -->
<script lang="ts" module>
  export interface Row { key: string; value: string; disabled?: boolean }
</script>

<script lang="ts">
  import { tick } from 'svelte';
  import type { SuggestionItem } from '@shared/protocol';
  import SuggestInput from './SuggestInput.svelte';
  import FakePicker from './FakePicker.svelte';

  let {
    rows,
    onchange,
    keyPlaceholder = 'Key',
    valuePlaceholder = 'Value',
    allowDisable = false,
    suggestKey,
    suggestValue,
    suggestVars,
  }: {
    rows: Row[];
    onchange: (rows: Row[]) => void;
    keyPlaceholder?: string;
    valuePlaceholder?: string;
    allowDisable?: boolean;
    suggestKey?: (prefix: string) => Promise<SuggestionItem[]>;
    suggestValue?: (key: string, prefix: string) => Promise<SuggestionItem[]>;
    suggestVars?: (prefix: string) => Promise<SuggestionItem[]>;
  } = $props();

  let fakeFor = $state<number | null>(null);
  let container: HTMLDivElement | undefined = $state();

  function update(i: number, patch: Partial<Row>) {
    const next = rows.map((r, j) => (j === i ? { ...r, ...patch } : r));
    onchange(next);
  }
  function remove(i: number) {
    onchange(rows.filter((_, j) => j !== i));
  }
  async function add(patch: Partial<Row>, field: 0 | 1) {
    onchange([...rows, { key: '', value: '', ...patch }]);
    await tick();
    const last = container?.querySelectorAll<HTMLElement>('.row:not(.ghost)');
    const input = last?.[last.length - 1]?.querySelectorAll<HTMLInputElement>('input:not([type="checkbox"])')[field];
    if (input) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  }
</script>

<div class="kv" role="table" bind:this={container}>
  {#each rows as row, i (i)}
    <div class="row" class:disabled={row.disabled} role="row">
      {#if allowDisable}
        <input type="checkbox" checked={!row.disabled} title={row.disabled ? 'Enable' : 'Disable (kept as comment)'}
          onchange={(e) => update(i, { disabled: !e.currentTarget.checked })} />
      {/if}
      <SuggestInput mono value={row.key} placeholder={keyPlaceholder} ariaLabel="{keyPlaceholder} {i + 1}"
        oninput={(v) => update(i, { key: v })} fetch={suggestKey} />
      <div class="value">
        <SuggestInput mono value={row.value} placeholder={valuePlaceholder} ariaLabel="{valuePlaceholder} {i + 1}"
          oninput={(v) => update(i, { value: v })}
          fetch={suggestValue ? (p) => suggestValue(row.key, p) : undefined}
          fetchVars={suggestVars} />
        <button class="icon" data-fake-toggle title="Insert fake data" onclick={() => (fakeFor = fakeFor === i ? null : i)}>🎲</button>
        {#if fakeFor === i}
          <FakePicker onclose={() => (fakeFor = null)} onpick={(expr) => { update(i, { value: row.value + expr }); fakeFor = null; }} />
        {/if}
      </div>
      <button class="icon" title="Remove" aria-label="Remove row {i + 1}" onclick={() => remove(i)}>✕</button>
    </div>
  {/each}
  <div class="row ghost" role="row">
    {#if allowDisable}<span class="spacer"></span>{/if}
    <input class="mono" placeholder="Add {keyPlaceholder.toLowerCase()}…" value=""
      oninput={(e) => { const v = e.currentTarget.value; e.currentTarget.value = ''; add({ key: v }, 0); }} />
    <input class="mono" placeholder={valuePlaceholder} value=""
      oninput={(e) => { const v = e.currentTarget.value; e.currentTarget.value = ''; add({ value: v }, 1); }} />
    <span class="spacer-btn"></span>
  </div>
</div>

<style>
  .kv { display: flex; flex-direction: column; gap: 4px; }
  .row { display: grid; grid-template-columns: minmax(120px, 2fr) minmax(160px, 3fr) auto; gap: 4px; align-items: center; }
  .kv:has(input[type='checkbox']) .row { grid-template-columns: 20px minmax(120px, 2fr) minmax(160px, 3fr) auto; }
  .row.disabled :global(input:not([type='checkbox'])) { opacity: 0.55; text-decoration: line-through; }
  .value { position: relative; display: flex; gap: 2px; align-items: center; min-width: 0; }
  .ghost input { opacity: 0.7; }
  .spacer-btn { width: 26px; }
</style>
