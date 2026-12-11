<!--
  Inline "Request" code card (like Scalar's API reference): a client picker with search,
  an Auth Required badge, copy, and the generated snippet with line numbers.
  The chosen client is global, so every card shows the same one.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { CODE_TARGETS, findTarget } from '@core/codegen';
  import type { AuthType } from '@shared/protocol';
  import { app } from '../lib/state.svelte';
  import { post } from '../lib/vscode';
  import { highlightCode } from '../lib/format';

  let { index, authType }: { index: number; authType: AuthType } = $props();

  const AUTH_LABEL: Record<AuthType, string> = { none: '', bearer: 'Bearer token', basic: 'Basic auth', apikey: 'API key', custom: 'Authorization header' };

  const open = $derived(app.codeOpen[index] ?? true);
  const target = $derived(findTarget(app.code.target) ?? CODE_TARGETS[0]);

  let code = $state('');
  let error = $state<string | undefined>();
  let loading = $state(false);
  let copied = $state(false);
  let menu = $state(false);
  let seq = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  // Regenerate (debounced) when the file, client or options change; drop stale answers.
  $effect(() => {
    void app.code.target; void app.code.mode; void app.code.redact; void app.model?.version;
    if (!open) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const my = ++seq;
      loading = true;
      app.generateCode(index).then((r) => {
        if (my !== seq) return;
        code = r.code ?? '';
        error = r.error;
        loading = false;
      });
    }, 150);
    return () => clearTimeout(timer);
  });

  const html = $derived(highlightCode(code.replace(/\n$/, ''), target.languageId));
  const lineCount = $derived(code.replace(/\n$/, '').split('\n').length);

  async function copy() {
    await navigator.clipboard.writeText(code);
    copied = true;
    setTimeout(() => (copied = false), 1200);
  }

  function toggle() {
    app.codeOpen[index] = !open;
    app.save();
  }

  // ---------------------------------------------------------------- picker
  let picking = $state(false);
  let query = $state('');
  let active = $state(0);
  let search: HTMLInputElement | undefined = $state();
  let list: HTMLDivElement | undefined = $state();
  let root: HTMLDivElement | undefined = $state();

  const matches = $derived.by(() => {
    const q = query.trim().toLowerCase();
    return CODE_TARGETS.filter((t) => !q || `${t.language} ${t.client}`.toLowerCase().includes(q));
  });
  const groups = $derived.by(() => {
    const out: { language: string; items: { t: (typeof CODE_TARGETS)[number]; i: number }[] }[] = [];
    matches.forEach((t, i) => {
      const g = out.at(-1)?.language === t.language ? out.at(-1)! : (out.push({ language: t.language, items: [] }), out.at(-1)!);
      g.items.push({ t, i });
    });
    return out;
  });

  async function openPicker() {
    picking = true;
    query = '';
    active = Math.max(0, CODE_TARGETS.findIndex((t) => t.id === target.id));
    await tick();
    search?.focus();
    list?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'center' });
  }

  function choose(id: string) {
    app.code.target = id;
    app.save();
    picking = false;
  }

  async function onPickerKey(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(matches.length - 1, active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(0, active - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); if (matches[active]) choose(matches[active].id); return; }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); picking = false; return; }
    else return;
    await tick();
    list?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }

  function onWindowDown(e: MouseEvent) {
    if ((picking || menu) && root && !root.contains(e.target as Node)) { picking = false; menu = false; }
  }

  /** Lets the row action / tab button scroll here. */
  export function reveal() {
    root?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
</script>

<svelte:window onmousedown={onWindowDown} />

<div class="card" bind:this={root} data-code-card={index}>
  <header class="head">
    <button class="title" onclick={toggle} aria-expanded={open}>
      <svg class="chev" class:open width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M3 1.5 6.5 5 3 8.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>
      Request
    </button>
    <span class="grow"></span>
    {#if authType !== 'none'}
      <span class="auth" title="Uses {AUTH_LABEL[authType]}">
        <svg width="11" height="11" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M5 7V5a3 3 0 0 1 6 0v2h1v8H4V7zm1.5 0h3V5a1.5 1.5 0 0 0-3 0z"/></svg>
        Auth Required
      </span>
      <span class="sep" aria-hidden="true"></span>
    {/if}
    <div class="picker-wrap">
      <button class="picker-btn" aria-haspopup="listbox" aria-expanded={picking} onclick={() => (picking ? (picking = false) : openPicker())}>
        {target.language} {target.client}
        <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true" class="caret" class:up={picking}><path d="M1.5 3.5 5 7l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>
      </button>
      {#if picking}
        <div class="picker" role="dialog" aria-label="Choose a client">
          <label class="search">
            <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M6.5 1a5.5 5.5 0 0 1 4.4 8.8l4 4-1.1 1.1-4-4A5.5 5.5 0 1 1 6.5 1m0 1.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8"/></svg>
            <input bind:this={search} bind:value={query} placeholder="Search" aria-label="Search clients" spellcheck="false"
              oninput={() => (active = 0)} onkeydown={onPickerKey} />
          </label>
          <div class="options" role="listbox" bind:this={list}>
            {#each groups as g}
              <div class="group">{g.language}</div>
              {#each g.items as { t, i } (t.id)}
                <button role="option" aria-selected={t.id === target.id} data-active={i === active}
                  class:active={i === active} onmouseenter={() => (active = i)} onclick={() => choose(t.id)}>
                  <span class="tick" class:on={t.id === target.id} aria-hidden="true">
                    {#if t.id === target.id}<svg width="9" height="9" viewBox="0 0 10 10"><path d="M1.5 5.2 4 7.5l4.5-5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>{/if}
                  </span>
                  <span class="client">{t.client}</span>
                </button>
              {/each}
            {:else}
              <div class="none">No client matches “{query}”.</div>
            {/each}
          </div>
        </div>
      {/if}
    </div>
    <button class="icon copy" title={copied ? 'Copied' : 'Copy code'} aria-label="Copy code" onclick={copy} disabled={!code}>
      {#if copied}
        <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 8.5 6 12l7.5-8" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>
      {:else}
        <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M5 1h9v11H5zm1.5 1.5v8h6v-8zM2 4h1.5v10.5H11V16H2z"/></svg>
      {/if}
    </button>
    <div class="menu-wrap">
      <button class="icon" title="Options" aria-haspopup="menu" aria-expanded={menu} onclick={() => (menu = !menu)}>⋯</button>
      {#if menu}
        <div class="menu" role="menu">
          <button role="menuitemradio" aria-checked={app.code.mode === 'resolved'} onclick={() => { app.code.mode = 'resolved'; app.save(); menu = false; }}>
            <span class="tick" class:on={app.code.mode === 'resolved'}></span> Resolved values
          </button>
          <button role="menuitemradio" aria-checked={app.code.mode === 'template'} onclick={() => { app.code.mode = 'template'; app.save(); menu = false; }}>
            <span class="tick" class:on={app.code.mode === 'template'}></span> As written ({'{{variables}}'})
          </button>
          <button role="menuitemcheckbox" aria-checked={app.code.redact} onclick={() => { app.code.redact = !app.code.redact; app.save(); menu = false; }}>
            <span class="tick" class:on={app.code.redact}></span> Hide secrets
          </button>
          <div class="menu-sep"></div>
          <button role="menuitem" disabled={!code} onclick={() => { post({ type: 'openCode', code, languageId: target.languageId }); menu = false; }}>Open in editor</button>
        </div>
      {/if}
    </div>
  </header>

  {#if open}
    {#if error}
      <div class="notice">
        <span class="error-text">{error}</span>
        {#if app.code.mode === 'resolved'}
          <button class="ghost" onclick={() => { app.code.mode = 'template'; app.save(); }}>Use As written</button>
        {/if}
      </div>
    {/if}
    <div class="code mono" class:loading>
      <div class="gutter" aria-hidden="true">{#each { length: lineCount } as _, i}<div>{i + 1}</div>{/each}</div>
      <pre aria-label="{target.language} {target.client} code">{@html html}</pre>
    </div>
  {/if}
</div>

<style>
  .card { border: 1px solid var(--border); background: var(--surface); margin-top: 10px; }
  .head { display: flex; align-items: center; gap: 6px; padding: 0 6px 0 0; min-height: 34px; border-bottom: 1px solid var(--border); }
  .title { background: transparent; font-weight: 600; padding: 0 10px; min-height: 34px; }
  .title:hover { background: transparent; }
  .chev { color: var(--muted); transition: transform 0.1s; }
  .chev.open { transform: rotate(90deg); }
  .grow { flex: 1; }
  .auth { display: inline-flex; align-items: center; gap: 5px; color: var(--muted); font-size: 0.92em; white-space: nowrap; }
  .sep { width: 1px; height: 16px; background: var(--border); }
  .picker-wrap, .menu-wrap { position: relative; }
  .picker-btn { background: transparent; color: var(--muted); padding: 0 6px; }
  .picker-btn:hover, .picker-btn[aria-expanded='true'] { color: var(--vscode-foreground); background: var(--hover); }
  .caret { transition: transform 0.1s; }
  .caret.up { transform: rotate(180deg); }
  .copy:disabled { opacity: 0.4; }

  .picker, .menu {
    position: absolute; right: 0; top: calc(100% + 4px); z-index: 40;
    background: var(--vscode-editorWidget-background, var(--vscode-dropdown-background));
    border: 1px solid var(--vscode-editorWidget-border, var(--border-strong));
    box-shadow: 0 8px 24px var(--vscode-widget-shadow, rgba(0, 0, 0, 0.35));
  }
  .picker { width: 240px; }
  .search { display: flex; align-items: center; gap: 6px; padding: 0 8px; margin: 6px; border: 1px solid var(--focus); background: var(--input-bg); color: var(--muted); }
  .search input { border: 0; background: transparent; flex: 1; padding: 0; }
  .search input:focus { outline: none; }
  .options { max-height: 280px; overflow-y: auto; padding-bottom: 4px; }
  .group { padding: 8px 12px 3px; font-size: 0.85em; color: var(--muted); }
  .options button, .menu button {
    display: flex; width: 100%; justify-content: flex-start; gap: 10px;
    background: transparent; padding: 0 12px; min-height: 28px; text-align: left;
  }
  .options button.active, .menu button:hover:not(:disabled) {
    background: var(--vscode-list-hoverBackground);
  }
  .options button[aria-selected='true'] { color: var(--vscode-list-activeSelectionForeground, inherit); }
  .client { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tick {
    width: 14px; height: 14px; flex: none; border: 1px solid var(--border-strong);
    display: inline-flex; align-items: center; justify-content: center;
  }
  .tick.on { background: var(--accent); border-color: var(--accent); color: var(--vscode-button-foreground); }
  .none { padding: 10px 12px; color: var(--muted); }
  .menu { width: 220px; padding: 4px 0; }
  .menu .tick { width: 10px; height: 10px; }
  .menu-sep { height: 1px; background: var(--border); margin: 4px 0; }

  .notice { display: flex; align-items: center; gap: 10px; padding: 6px 10px; border-bottom: 1px solid var(--border); border-left: 2px solid var(--bad); }
  .notice .error-text { flex: 1; }
  .code {
    display: grid; grid-template-columns: auto minmax(0, 1fr);
    max-height: 420px; overflow: auto; background: var(--surface-2); line-height: 1.55;
  }
  .code.loading { opacity: 0.6; }
  .gutter {
    padding: 10px 10px 10px 12px; text-align: right; user-select: none;
    color: var(--vscode-editorLineNumber-foreground, var(--muted)); font-variant-numeric: tabular-nums;
    position: sticky; left: 0; background: var(--surface-2);
  }
  pre { margin: 0; padding: 10px 12px; white-space: pre; tab-size: 4; font: inherit; }
</style>
