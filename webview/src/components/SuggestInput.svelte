<!--
  Text input with a suggestion dropdown.
  - `fetch` suggests whole values (header names, URLs, MIME types)
  - typing `{{` switches to variable / fake suggestions via `fetchVars`
-->
<script lang="ts">
  import type { SuggestionItem } from '@shared/protocol';

  let {
    value,
    oninput,
    placeholder = '',
    mono = false,
    fetch,
    fetchVars,
    onenter,
    ariaLabel,
    type = 'text',
    bare = false,
  }: {
    value: string;
    oninput: (v: string) => void;
    placeholder?: string;
    mono?: boolean;
    fetch?: (prefix: string) => Promise<SuggestionItem[]>;
    fetchVars?: (prefix: string) => Promise<SuggestionItem[]>;
    onenter?: () => void;
    ariaLabel?: string;
    type?: 'text' | 'password';
    /** No border/background: for inputs embedded in a composite control (URL bar). */
    bare?: boolean;
  } = $props();

  let input: HTMLInputElement | undefined = $state();
  let items = $state<SuggestionItem[]>([]);
  let open = $state(false);
  let active = $state(0);
  let mode: 'value' | 'template' = 'value';
  let tplStart = 0;
  let seq = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(query, 80);
  }

  async function query() {
    if (!input) return;
    const my = ++seq;
    const caret = input.selectionStart ?? value.length;
    const before = value.slice(0, caret);
    const m = /\{\{\s*([\w.$]*)$/.exec(before);
    let result: SuggestionItem[] = [];
    if (m && fetchVars) {
      mode = 'template';
      tplStart = caret - m[1].length;
      result = await fetchVars(m[1]);
    } else if (fetch) {
      mode = 'value';
      result = await fetch(value);
      result = result.filter((i) => i.insert !== value);
    }
    if (my !== seq) return;
    items = result.slice(0, 50);
    active = 0;
    open = items.length > 0 && document.activeElement === input;
  }

  function choose(item: SuggestionItem) {
    if (!input) return;
    const caret = input.selectionStart ?? value.length;
    let next: string;
    let pos: number;
    if (mode === 'template') {
      const after = value.slice(caret);
      const close = after.trimStart().startsWith('}}') || item.insert.endsWith('.') ? '' : '}}';
      next = value.slice(0, tplStart) + item.insert + close + after;
      pos = tplStart + item.insert.length + close.length;
    } else {
      next = item.insert;
      pos = next.length;
    }
    oninput(next);
    open = false;
    requestAnimationFrame(() => input?.setSelectionRange(pos, pos));
    // Header name chosen: continue with fake. suggestions if the insert ends with "."
    if (item.insert.endsWith('.')) schedule();
  }

  function onkeydown(e: KeyboardEvent) {
    if (open) {
      if (e.key === 'ArrowDown') { active = (active + 1) % items.length; e.preventDefault(); return; }
      if (e.key === 'ArrowUp') { active = (active - 1 + items.length) % items.length; e.preventDefault(); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { choose(items[active]); e.preventDefault(); return; }
      if (e.key === 'Escape') { open = false; e.preventDefault(); e.stopPropagation(); return; }
    } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      onenter?.();
    }
  }
</script>

<div class="wrap">
  <input
    bind:this={input}
    class:mono
    class:bare
    {type}
    {value}
    {placeholder}
    aria-label={ariaLabel ?? placeholder}
    spellcheck="false"
    autocomplete="off"
    oninput={(e) => { oninput(e.currentTarget.value); schedule(); }}
    onfocus={schedule}
    onblur={() => setTimeout(() => (open = false), 120)}
    {onkeydown}
  />
  {#if open}
    <ul class="list" role="listbox">
      {#each items as item, i (item.label + i)}
        <li
          role="option"
          aria-selected={i === active}
          class:active={i === active}
          onmousedown={(e) => { e.preventDefault(); choose(item); }}
          onmouseenter={() => (active = i)}
        >
          <span class="label mono">{item.label}</span>
          {#if item.detail}<span class="detail">{item.detail}</span>{/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .wrap { position: relative; display: flex; flex: 1; min-width: 0; }
  input { flex: 1; width: 100%; }
  input.bare { border: 0; background: transparent; height: 100%; }
  input.bare:focus { outline: none; }
  .list {
    position: absolute;
    top: calc(100% + 2px);
    left: 0;
    min-width: 100%;
    max-width: 520px;
    max-height: 260px;
    overflow-y: auto;
    margin: 0;
    padding: 2px 0;
    list-style: none;
    z-index: 30;
    background: var(--vscode-editorSuggestWidget-background, var(--vscode-dropdown-background));
    border: 1px solid var(--vscode-editorSuggestWidget-border, var(--border));
    border-radius: var(--radius);
    box-shadow: 0 4px 12px var(--vscode-widget-shadow, rgba(0, 0, 0, 0.3));
  }
  li { display: flex; gap: 12px; justify-content: space-between; padding: 3px 8px; cursor: pointer; white-space: nowrap; }
  li.active {
    background: var(--vscode-editorSuggestWidget-selectedBackground, var(--vscode-list-activeSelectionBackground));
    color: var(--vscode-editorSuggestWidget-selectedForeground, var(--vscode-list-activeSelectionForeground));
  }
  .detail { color: var(--muted); overflow: hidden; text-overflow: ellipsis; max-width: 260px; }
</style>
