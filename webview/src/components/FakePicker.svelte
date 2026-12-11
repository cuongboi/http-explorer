<!-- Searchable Faker.js catalog with live samples. Renders only while open; list is capped for speed. -->
<script lang="ts">
  import { app } from '../lib/state.svelte';

  let { onpick, onclose }: { onpick: (expr: string) => void; onclose: () => void } = $props();

  let q = $state('');
  let hovered = $state<string | null>(null);
  let samples = $state<string[]>([]);
  let root: HTMLDivElement | undefined = $state();
  let search: HTMLInputElement | undefined = $state();
  let timer: ReturnType<typeof setTimeout> | undefined;

  app.loadCatalog();

  const filtered = $derived.by(() => {
    const all = app.catalog ?? [];
    const term = q.trim().toLowerCase();
    const list = term ? all.filter((e) => e.path.toLowerCase().includes(term)) : all;
    return list.slice(0, 150);
  });

  function hover(path: string) {
    hovered = path;
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const s = await app.fakeSamples(path);
      if (hovered === path) samples = s;
    }, 120);
  }

  $effect(() => {
    search?.focus();
    const onDown = (e: MouseEvent) => {
      const t = e.target as Element | null;
      if (root && !root.contains(t) && !t?.closest?.('[data-fake-toggle]')) onclose();
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  });
</script>

<div class="picker" bind:this={root} role="dialog" aria-label="Insert fake data">
  <input
    bind:this={search}
    bind:value={q}
    placeholder="Search Faker… (e.g. email, name, uuid)"
    onkeydown={(e) => {
      if (e.key === 'Escape') onclose();
      if (e.key === 'Enter' && filtered[0]) onpick(`{{ fake.${filtered[0].path}() }}`);
    }}
  />
  {#if !app.catalog}
    <div class="note">Loading…</div>
  {:else if app.catalog.length === 0}
    <div class="note">Faker catalog not built. Run <code>npm run build:catalog</code>.</div>
  {:else}
    <ul>
      {#each filtered as e (e.path)}
        <li>
          <button
            class="row"
            onmouseenter={() => hover(e.path)}
            onfocus={() => hover(e.path)}
            onclick={() => onpick(`{{ fake.${e.path}() }}`)}
          >
            <span class="mono">{e.path}</span>
            {#if e.sample}<span class="sample">{e.sample}</span>{/if}
          </button>
        </li>
      {/each}
    </ul>
    {#if hovered && samples.length}
      <div class="preview">
        <div class="mono">fake.{hovered}()</div>
        {#each samples as s}<div class="sample-line">{s}</div>{/each}
      </div>
    {/if}
  {/if}
</div>

<style>
  .picker {
    position: absolute;
    right: 0;
    top: calc(100% + 4px);
    z-index: 40;
    width: min(440px, 90vw);
    padding: 6px;
    background: var(--vscode-editorWidget-background, var(--vscode-dropdown-background));
    border: 1px solid var(--vscode-editorWidget-border, var(--border));
    border-radius: var(--radius);
    box-shadow: 0 6px 18px var(--vscode-widget-shadow, rgba(0, 0, 0, 0.35));
  }
  input { width: 100%; margin-bottom: 4px; }
  ul { list-style: none; margin: 0; padding: 0; max-height: 240px; overflow-y: auto; }
  .row {
    display: flex; justify-content: space-between; gap: 12px; width: 100%;
    background: transparent; padding: 3px 6px; text-align: left;
  }
  .row:hover, .row:focus { background: var(--vscode-list-hoverBackground); }
  .sample { color: var(--muted); overflow: hidden; text-overflow: ellipsis; max-width: 180px; }
  .preview { border-top: 1px solid var(--border); margin-top: 4px; padding-top: 4px; }
  .sample-line { color: var(--muted); font-size: 0.92em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .note { color: var(--muted); padding: 6px; }
</style>
