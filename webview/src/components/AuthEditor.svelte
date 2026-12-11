<!--
  Authorization tab. Left: auth type + what it writes to the file. Right: its fields.
  Everything is stored as plain .http syntax (see src/core/auth.ts), so the file
  stays usable in other tools.
-->
<script lang="ts">
  import type { AuthConfig, AuthType, SuggestionItem } from '@shared/protocol';
  import SuggestInput from './SuggestInput.svelte';

  let {
    auth,
    onchange,
    suggestVars,
  }: {
    auth: AuthConfig;
    onchange: (auth: AuthConfig) => void;
    suggestVars: (prefix: string) => Promise<SuggestionItem[]>;
  } = $props();

  const TYPES: { type: AuthType; label: string; help: string }[] = [
    { type: 'none', label: 'No Auth', help: 'This request does not send an Authorization header.' },
    { type: 'bearer', label: 'Bearer Token', help: 'Sends Authorization: Bearer <token>. Use a variable like {{token}} set by a login request or a post-response script.' },
    { type: 'basic', label: 'Basic Auth', help: 'Written as Authorization: Basic user:password and Base64-encoded when the request is sent.' },
    { type: 'apikey', label: 'API Key', help: 'Sends a key in a header or a query parameter. Saved with a # @auth apikey line so this tab can find it again.' },
    { type: 'custom', label: 'Custom header', help: 'Any other Authorization value (Digest, AWS Signature, a raw scheme…), sent as written.' },
  ];

  let showSecret = $state(false);
  /** Literal secrets are masked; `{{variables}}` are not secret, so they stay readable. */
  const kind = (v: string): 'text' | 'password' => (showSecret || !v || /^\s*\{\{[^}]*\}\}\s*$/.test(v) ? 'text' : 'password');
  const meta = $derived(TYPES.find((t) => t.type === auth.type)!);

  /** Keep what the user typed when switching types, where it makes sense. */
  function setType(type: AuthType) {
    const token = auth.type === 'bearer' ? auth.token : auth.type === 'apikey' ? auth.value : auth.type === 'custom' ? auth.value : '';
    switch (type) {
      case 'none': return onchange({ type });
      case 'bearer': return onchange({ type, token: token || '{{token}}' });
      case 'basic': return onchange({ type, username: '{{username}}', password: '{{password}}' });
      case 'apikey': return onchange({ type, in: 'header', key: 'X-API-Key', value: token || '{{apiKey}}' });
      case 'custom': return onchange({ type, value: auth.type === 'bearer' ? `Bearer ${auth.token}` : 'Digest ' });
    }
  }

  const preview = $derived.by(() => {
    switch (auth.type) {
      case 'none': return '';
      case 'bearer': return `Authorization: Bearer ${auth.token}`;
      case 'basic': return `Authorization: Basic ${auth.username}:${auth.password}`;
      case 'apikey': return auth.in === 'header' ? `# @auth apikey header ${auth.key}\n${auth.key}: ${auth.value}` : `# @auth apikey query ${auth.key}\n?${auth.key}=${auth.value}`;
      case 'custom': return `Authorization: ${auth.value}`;
    }
  });
</script>

<div class="auth">
  <aside class="side">
    <label class="field">
      <span class="label-caps">Auth type</span>
      <select value={auth.type} onchange={(e) => setType(e.currentTarget.value as AuthType)} aria-label="Auth type">
        {#each TYPES as t}<option value={t.type}>{t.label}</option>{/each}
      </select>
    </label>
    <p class="hint">{meta.help}</p>
  </aside>

  <div class="fields">
    {#if auth.type === 'none'}
      <div class="placeholder">No authorization for this request.</div>
    {:else if auth.type === 'bearer'}
      <div class="grid">
        <span class="k">Token</span>
        <div class="v">
          <SuggestInput mono type={kind(auth.token)} value={auth.token} placeholder={'{{token}}'} ariaLabel="Bearer token"
            fetchVars={suggestVars} oninput={(v) => onchange({ type: 'bearer', token: v })} />
          <button class="icon" title={showSecret ? 'Hide' : 'Show'} onclick={() => (showSecret = !showSecret)}>{showSecret ? 'Hide' : 'Show'}</button>
        </div>
      </div>
    {:else if auth.type === 'basic'}
      <div class="grid">
        <span class="k">Username</span>
        <div class="v">
          <SuggestInput mono value={auth.username} placeholder={'{{username}}'} ariaLabel="Username" fetchVars={suggestVars}
            oninput={(v) => auth.type === 'basic' && onchange({ ...auth, username: v })} />
        </div>
        <span class="k">Password</span>
        <div class="v">
          <SuggestInput mono type={kind(auth.password)} value={auth.password} placeholder={'{{password}}'} ariaLabel="Password" fetchVars={suggestVars}
            oninput={(v) => auth.type === 'basic' && onchange({ ...auth, password: v })} />
          <button class="icon" title={showSecret ? 'Hide' : 'Show'} onclick={() => (showSecret = !showSecret)}>{showSecret ? 'Hide' : 'Show'}</button>
        </div>
      </div>
    {:else if auth.type === 'apikey'}
      <div class="grid">
        <span class="k">Key</span>
        <div class="v">
          <input class="mono" value={auth.key} placeholder="X-API-Key" aria-label="API key name" spellcheck="false"
            onchange={(e) => auth.type === 'apikey' && onchange({ ...auth, key: e.currentTarget.value.trim() })} />
        </div>
        <span class="k">Value</span>
        <div class="v">
          <SuggestInput mono type={kind(auth.value)} value={auth.value} placeholder={'{{apiKey}}'} ariaLabel="API key value" fetchVars={suggestVars}
            oninput={(v) => auth.type === 'apikey' && onchange({ ...auth, value: v })} />
          <button class="icon" title={showSecret ? 'Hide' : 'Show'} onclick={() => (showSecret = !showSecret)}>{showSecret ? 'Hide' : 'Show'}</button>
        </div>
        <span class="k">Add to</span>
        <div class="v segmented" role="radiogroup" aria-label="Add API key to">
          {#each [['header', 'Header'], ['query', 'Query params']] as [where, label]}
            <button role="radio" aria-checked={auth.in === where} class:on={auth.in === where}
              onclick={() => auth.type === 'apikey' && onchange({ ...auth, in: where as 'header' | 'query' })}>{label}</button>
          {/each}
        </div>
      </div>
    {:else if auth.type === 'custom'}
      <div class="grid">
        <span class="k">Value</span>
        <div class="v">
          <SuggestInput mono value={auth.value} placeholder="Digest username=…" ariaLabel="Authorization header value" fetchVars={suggestVars}
            oninput={(v) => onchange({ type: 'custom', value: v })} />
        </div>
      </div>
    {/if}

    {#if preview}
      <div class="written">
        <span class="label-caps">Written to file</span>
        <pre class="mono">{preview}</pre>
      </div>
    {/if}
  </div>
</div>

<style>
  .auth { display: grid; grid-template-columns: minmax(180px, 240px) minmax(0, 1fr); gap: 0; border: 1px solid var(--border); min-height: 150px; }
  @container (max-width: 560px) { .auth { grid-template-columns: minmax(0, 1fr); } .side { border-right: 0; border-bottom: 1px solid var(--border); } }
  .side { padding: 10px 12px; border-right: 1px solid var(--border); display: flex; flex-direction: column; gap: 8px; }
  .field { display: flex; flex-direction: column; gap: 4px; }
  .field select { width: 100%; }
  .hint { margin: 0; }
  .fields { padding: 10px 12px; display: flex; flex-direction: column; gap: 12px; min-width: 0; }
  .placeholder { color: var(--muted); padding: 12px 0; }
  .grid { display: grid; grid-template-columns: 90px minmax(0, 1fr); gap: 6px 10px; align-items: center; }
  .k { color: var(--muted); }
  .v { display: flex; gap: 2px; align-items: center; min-width: 0; }
  .v > input { flex: 1; }
  .segmented { gap: 0; }
  .segmented button { border: 1px solid var(--border); background: transparent; margin-right: -1px; }
  .segmented button.on { background: var(--vscode-list-activeSelectionBackground, var(--hover)); color: var(--vscode-list-activeSelectionForeground, inherit); border-color: var(--focus); position: relative; }
  .written { display: flex; flex-direction: column; gap: 4px; }
  .written pre { margin: 0; padding: 6px 8px; background: var(--surface-2); border-left: 2px solid var(--border-strong); white-space: pre-wrap; word-break: break-all; }
</style>
