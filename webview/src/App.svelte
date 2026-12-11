<script lang="ts">
  import { app } from './lib/state.svelte';
  import { post } from './lib/vscode';
  import RequestItem from './components/RequestItem.svelte';
  import GlobalsPanel from './components/GlobalsPanel.svelte';

  let filter = $state('');
  const requests = $derived.by(() => {
    const all = app.model?.requests ?? [];
    const q = filter.trim().toLowerCase();
    if (!q) return all;
    return all.filter((r) => `${r.name} ${r.method} ${r.url}`.toLowerCase().includes(q));
  });
  const anyExpanded = $derived(Object.values(app.expanded).some(Boolean));
</script>

<main>
  <header class="toolbar">
    <div class="title">
      <span class="logo mono" aria-hidden="true">HTTP</span>
      <strong>{app.model?.fileName ?? 'Loading…'}</strong>
      {#if app.model}<span class="muted">{app.model.requests.length} request{app.model.requests.length === 1 ? '' : 's'}</span>{/if}
    </div>
    <span class="grow"></span>
    <input class="filter" placeholder="Filter requests" bind:value={filter} aria-label="Filter requests" />
    <select aria-label="Environment" value={app.env ?? ''} onchange={(e) => post({ type: 'selectEnvironment', name: e.currentTarget.value || undefined })}>
      <option value="">No environment</option>
      {#each app.envNames as n}<option value={n}>{n}</option>{/each}
    </select>
    <button onclick={() => app.setAll(!anyExpanded)}>{anyExpanded ? 'Collapse all' : 'Expand all'}</button>
    <button onclick={() => post({ type: 'openAsText' })} title="Open the .http file in the text editor">Text</button>
    <button onclick={() => post({ type: 'sendAll' })} disabled={!app.model?.requests.length}>Send all</button>
    <button class="primary" onclick={() => post({ type: 'addRequest' })}>+ Request</button>
  </header>

  {#if app.model}
    <GlobalsPanel globals={app.model.globals} />

    {#if app.model.requests.length === 0}
      <div class="empty">
        <p>No requests in this file yet.</p>
        <button class="primary" onclick={() => post({ type: 'addRequest' })}>+ Add your first request</button>
      </div>
    {:else if requests.length === 0}
      <div class="empty">No requests match “{filter}”.</div>
    {/if}

    {#each requests as req (req.index)}
      <RequestItem {req} version={app.model.version} />
    {/each}
  {/if}
</main>

<style>
  main { padding: 8px 16px 32px; max-width: 1600px; margin: 0 auto; }
  .toolbar {
    position: sticky; top: 0; z-index: 20;
    display: flex; flex-wrap: wrap; gap: 6px; align-items: center;
    padding: 8px 0; margin-bottom: 8px;
    background: var(--vscode-editor-background);
    border-bottom: 1px solid var(--border);
  }
  .title { display: flex; gap: 8px; align-items: center; }
  .logo { font-size: 9px; font-weight: 700; letter-spacing: 0.06em; color: var(--vscode-textLink-foreground); border: 1px solid currentColor; padding: 1px 3px; }
  .muted { color: var(--muted); }
  .grow { flex: 1; }
  .filter { width: 160px; }
  .empty { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .empty p { width: 100%; margin: 0 0 4px; }
</style>
