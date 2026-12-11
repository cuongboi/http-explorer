<script lang="ts">
  import type { GlobalBlock } from '@shared/protocol';
  import { app } from '../lib/state.svelte';
  import { post } from '../lib/vscode';
  import { highlightTemplates } from '../lib/format';

  let { globals }: { globals: GlobalBlock } = $props();
  const fileVars = $derived(Object.entries(app.vars.file));
  const globalVars = $derived(Object.entries(app.vars.global));
  const staticCount = $derived(globals.variables.length + globals.scripts.length + Object.keys(globals.metadata).length + globals.imports.length);
  const runtimeCount = $derived(fileVars.length + globalVars.length);
  const count = $derived(staticCount + runtimeCount);
</script>

{#if count > 0}
  <section class="globals">
    <button class="head" aria-expanded={app.globalsOpen} onclick={() => { app.globalsOpen = !app.globalsOpen; app.save(); }}>
      <svg class="chev" class:open={app.globalsOpen} width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M3 1.5 6.5 5 3 8.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>
      Variables &amp; scripts <span class="muted">({count})</span>
      {#if runtimeCount}<span class="live" title="Set by scripts in this session">{runtimeCount} runtime</span>{/if}
    </button>
    {#if app.globalsOpen}
      <div class="content">
        {#if staticCount}
          <div class="group">
            <div class="label-caps">In this file</div>
            {#each globals.imports as p}
              <div class="var mono"><span class="muted"># @import</span> {p}</div>
            {/each}
            {#each globals.variables as v}
              <div class="var mono"><span class="name">@{v.name}</span> = {@html highlightTemplates(v.value)}</div>
            {/each}
            {#each Object.entries(globals.metadata) as [k, v]}
              <div class="var mono muted"># @{k} {v}</div>
            {/each}
            {#if globals.scripts.length}
              <div class="muted">{globals.scripts.length} script block{globals.scripts.length > 1 ? 's' : ''} run before every request.</div>
            {/if}
            <button class="icon link" onclick={() => post({ type: 'openAsText' })}>Edit in text editor</button>
          </div>
        {/if}

        {#if runtimeCount}
          <div class="group">
            <div class="label-caps">Set by scripts</div>
            <table class="vars mono">
              <tbody>
                {#each fileVars as [k, v]}
                  <tr><td class="scope">file</td><td class="name">{k}</td><td class="val" title={v}>{v}</td></tr>
                {/each}
                {#each globalVars as [k, v]}
                  <tr><td class="scope global">global</td><td class="name">{k}</td><td class="val" title={v}>{v}</td></tr>
                {/each}
              </tbody>
            </table>
            <div class="row-actions">
              <button class="ghost" onclick={() => post({ type: 'clearVars', scope: 'file' })}>Clear this file</button>
              <button class="ghost" onclick={() => post({ type: 'clearVars', scope: 'all' })}>Clear all</button>
            </div>
          </div>
        {/if}
      </div>
    {/if}
  </section>
{/if}

<style>
  .globals { border: 1px solid var(--border); margin-bottom: var(--gap); }
  .head { display: flex; gap: 8px; align-items: center; width: 100%; background: transparent; text-align: left; padding: 0 10px; min-height: 32px; }
  .chev { color: var(--muted); transition: transform 0.1s; }
  .chev.open { transform: rotate(90deg); }
  .live { margin-left: auto; font-size: 0.82em; color: var(--ok); border: 1px solid currentColor; padding: 0 5px; }
  .content { padding: 4px 12px 10px 28px; display: flex; flex-direction: column; gap: 12px; }
  .group { display: flex; flex-direction: column; gap: 3px; align-items: flex-start; }
  .name { color: var(--vscode-symbolIcon-variableForeground, var(--vscode-foreground)); }
  .link { color: var(--vscode-textLink-foreground); padding: 0; }
  .vars { border-collapse: collapse; width: 100%; }
  .vars td { padding: 2px 12px 2px 0; vertical-align: top; }
  .vars .scope { color: var(--muted); font-size: 0.85em; width: 1%; }
  .vars .scope.global { color: var(--m-put); }
  .vars .val { max-width: 0; width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .row-actions { display: flex; gap: 6px; margin-top: 4px; }
</style>
