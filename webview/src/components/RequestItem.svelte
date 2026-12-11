<!--
  One request as an accordion item. The header row is always rendered (cheap);
  the editor + response only render when expanded AND near the viewport.

  Open layout:
    file.http › Name                         (click to rename)
    [METHOD][ URL ........................ ][ Send ]
    Params · Authorization · Headers · Body · Scripts        Preview  </> Code
-->
<script lang="ts">
  import { tick, untrack } from 'svelte';
  import type { AuthConfig, Header, HttpRequestModel, SuggestionItem } from '@shared/protocol';
  import { joinQuery, splitQuery } from '@core/querystring';
  import { managedHeaderKeys, readAuth, writeAuth } from '@core/auth';
  import { findPostScript } from '@core/parser';
  import { app } from '../lib/state.svelte';
  import { post } from '../lib/vscode';
  import { HTTP_METHOD_CHOICES, METHODS, PROTOCOLS, PROTOCOL_LABELS, statusClass, formatBytes } from '../lib/format';
  import RenderIfVisible from '../lib/RenderIfVisible.svelte';
  import SuggestInput from './SuggestInput.svelte';
  import KeyValueTable, { type Row } from './KeyValueTable.svelte';
  import BodyEditor from './BodyEditor.svelte';
  import ResponseView from './ResponseView.svelte';
  import StreamView from './StreamView.svelte';
  import AuthEditor from './AuthEditor.svelte';
  import ScriptsEditor from './ScriptsEditor.svelte';
  import CodeSnippetCard from './CodeSnippetCard.svelte';

  let { req, version }: { req: HttpRequestModel; version: number } = $props();

  type Tab = 'params' | 'auth' | 'headers' | 'body' | 'scripts';
  type Dirty = 'name' | 'auth' | 'preScript' | 'postScript';

  interface Draft {
    name: string; method: string; url: string; headers: Header[]; body: string;
    preScript: string; postScript: string;
    /** Value of `# @auth` (API key location), mirrored so auth can be read from the draft. */
    authMeta: string | undefined;
  }
  const toDraft = (r: HttpRequestModel): Draft => ({
    name: r.metaName ?? '',
    method: r.method,
    url: r.url,
    headers: r.headers.map((h) => ({ ...h })),
    body: r.body,
    preScript: r.preScript ?? '',
    postScript: r.postScript ?? '',
    authMeta: r.metadata['auth'],
  });

  const index = $derived(req.index);
  // Only the initial value: the effect below refreshes the draft when `req` changes.
  let draft = $state<Draft>(untrack(() => toDraft(req)));
  let lastEdit = 0;
  const dirty = new Set<Dirty>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let editing = $state(false);
  let item: HTMLElement | undefined = $state();

  // Accept model updates from the document unless the user is mid-edit.
  $effect(() => {
    const fresh = toDraft(req);
    if (Date.now() - lastEdit > 800 && timer === undefined) {
      draft = fresh;
      dirty.clear();
    }
  });

  $effect(() => {
    if (app.focusIndex === index && item) {
      item.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      app.focusIndex = null;
    }
  });

  function edit(patch: Partial<Draft>, mark?: Dirty) {
    draft = { ...draft, ...patch };
    if (mark) dirty.add(mark);
    lastEdit = Date.now();
    clearTimeout(timer);
    timer = setTimeout(flush, 300);
  }

  function flush() {
    timer = undefined;
    const d = $state.snapshot(draft);
    post({
      type: 'edit',
      index,
      version,
      patch: {
        method: d.method,
        url: d.url,
        headers: d.headers,
        body: d.body,
        ...(dirty.has('name') ? { name: d.name } : {}),
        ...(dirty.has('auth') ? { auth: readAuth({ url: d.url, headers: d.headers, metadata: authMetadata(d.authMeta) }) } : {}),
        ...(dirty.has('preScript') ? { preScript: d.preScript } : {}),
        ...(dirty.has('postScript') ? { postScript: d.postScript } : {}),
      },
    });
    dirty.clear();
  }

  function send() {
    const pending = timer !== undefined;
    if (pending) { clearTimeout(timer); flush(); }
    // Give a pending edit a moment to land in the document before sending.
    setTimeout(() => post({ type: 'send', index }), pending ? 80 : 0);
    app.toggle(index, true);
  }

  const authMetadata = (meta: string | undefined): Record<string, string> => (meta ? { auth: meta } : {});

  const expanded = $derived(!!app.expanded[index]);
  const result = $derived(app.results[index]);
  const sending = $derived(!!app.sending[index]);
  const preview = $derived(app.previews[index]);
  /** WS, SSE, GRPC, MQTT or AMQP: a long-lived stream instead of one HTTP exchange. */
  const isStream = $derived(PROTOCOLS.includes(draft.method.toUpperCase()));
  /** Params only make sense for URL-based protocols. */
  const showParams = $derived(!['GRPC', 'MQTT', 'AMQP'].includes(draft.method.toUpperCase()));
  const hasBody = $derived(!['GET', 'HEAD', 'SSE'].includes(draft.method.toUpperCase()));
  const tab = $derived.by(() => {
    const t = (app.tabs[index] as Tab | undefined) ?? (hasBody ? 'body' : 'params');
    return t === 'params' && !showParams ? 'body' : t;
  });
  const sendLabel = $derived(isStream ? 'Connect' : 'Send');
  const stopLabel = $derived(isStream ? 'Disconnect' : 'Cancel');
  const URL_HINTS: Record<string, string> = {
    WS: 'wss://echo.example.com/socket or {{wsHost}}/path',
    SSE: 'https://api.example.com/events',
    GRPC: 'localhost:50051/package.Service/Method',
    MQTT: 'mqtt://broker.example.com:1883',
    AMQP: 'amqp://user:pass@localhost:5672',
  };
  const urlPlaceholder = $derived(URL_HINTS[draft.method.toUpperCase()] ?? 'https://api.example.com/path or {{host}}/path');
  const query = $derived(splitQuery(draft.url));
  const authTarget = $derived({ url: draft.url, headers: draft.headers, metadata: authMetadata(draft.authMeta) });
  const auth = $derived(readAuth(authTarget));
  const managed = $derived(managedHeaderKeys(authTarget));
  const isManaged = (h: Header) => h.raw === undefined && !h.disabled && managed.has(h.key.toLowerCase());
  const visibleHeaders = $derived(draft.headers.filter((h) => h.raw === undefined && !isManaged(h)));
  const managedHeaders = $derived(draft.headers.filter(isManaged));
  const contentType = $derived(draft.headers.find((h) => !h.disabled && h.key.toLowerCase() === 'content-type')?.value);
  const title = $derived(req.metaName ?? req.separatorComment ?? '');
  const scriptTab = $derived(app.scriptTabs[index] ?? (draft.preScript.trim() && !draft.postScript.trim() ? 'pre' : 'post'));
  const hasScripts = $derived(!!(draft.preScript.trim() || draft.postScript.trim()));
  /** Asserts and other trailer lines, without the post-response block (edited in Scripts). */
  const trailer = $derived.by(() => {
    const block = findPostScript(req.trailer);
    return block ? req.trailer.filter((_, i) => i < block.start || i > block.end) : req.trailer;
  });

  function setTab(t: Tab) {
    app.setTab(index, t);
  }

  function setHeaders(rows: Row[]) {
    // Re-insert the headers owned by the Authorization tab where they were, and keep comment lines.
    const owned = draft.headers.map((h, i) => ({ h, i })).filter(({ h }) => isManaged(h));
    const raw = draft.headers.filter((h) => h.raw !== undefined);
    const next: Header[] = rows.map((r) => ({ key: r.key, value: r.value, disabled: r.disabled }));
    for (const { h, i } of owned) next.splice(Math.min(i, next.length), 0, h);
    edit({ headers: [...next, ...raw] });
  }

  function setAuth(cfg: AuthConfig) {
    const r = writeAuth(authTarget, cfg);
    edit({ url: r.url, headers: r.headers, authMeta: r.authMeta }, 'auth');
  }

  function setContentType(ct: string | undefined) {
    const others = draft.headers.filter((h) => h.key.toLowerCase() !== 'content-type');
    edit({ headers: ct ? [{ key: 'Content-Type', value: ct }, ...others] : others });
  }

  const suggestKey = (p: string) => app.suggest(index, 'headerKey', p);
  const suggestValue = (key: string, p: string) => app.suggest(index, 'headerValue', p, key);
  const suggestUrl = (p: string) => app.suggest(index, 'url', p);
  async function suggestVars(p: string): Promise<SuggestionItem[]> {
    if (p.startsWith('fake')) return app.suggest(index, 'fake', p);
    const vars = await app.suggest(index, 'variable', p);
    const fake: SuggestionItem = { label: 'fake', insert: 'fake.', detail: 'Faker.js fake data', kind: 'fake' };
    return 'fake'.startsWith(p) ? [fake, ...vars] : vars;
  }

  // Delegated listeners on the item: Ctrl/Cmd+Enter sends from any field, and focus
  // tracking keeps the editor mounted while the user is typing in it.
  $effect(() => {
    const el = item;
    if (!el) return;
    const onkeydown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        send();
      }
    };
    const onfocusin = () => (editing = true);
    const onfocusout = (e: FocusEvent) => { if (!el.contains(e.relatedTarget as Node)) editing = false; };
    el.addEventListener('keydown', onkeydown);
    el.addEventListener('focusin', onfocusin);
    el.addEventListener('focusout', onfocusout);
    return () => {
      el.removeEventListener('keydown', onkeydown);
      el.removeEventListener('focusin', onfocusin);
      el.removeEventListener('focusout', onfocusout);
    };
  });

  // ---------------------------------------------------------------- inline rename (header row)
  let renaming = $state(false);
  let nameValue = $state('');
  let nameInput: HTMLInputElement | undefined = $state();

  async function startRename() {
    nameValue = draft.name;
    renaming = true;
    await tick();
    nameInput?.focus();
    nameInput?.select();
  }

  function commitName() {
    if (!renaming) return;
    renaming = false;
    const next = nameValue.trim().replace(/\s+/g, '_');
    if (next !== draft.name) edit({ name: next }, 'name');
  }

  function onNameKey(e: KeyboardEvent) {
    if (e.key === 'Enter') { e.preventDefault(); commitName(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); renaming = false; }
  }

  let codeCard: ReturnType<typeof CodeSnippetCard> | undefined = $state();

  /** Opens the request (if needed) and its code card, then scrolls to it. */
  async function openCode() {
    if (timer !== undefined) { clearTimeout(timer); flush(); }
    app.codeOpen[index] = true;
    app.toggle(index, true);
    await tick();
    requestAnimationFrame(() => codeCard?.reveal());
  }
</script>

<article
  bind:this={item}
  class="item"
  class:expanded
  aria-label={title || `${req.method} ${req.url}`}
>
  <header class="row">
    <button class="toggle lead" aria-expanded={expanded} aria-label="{expanded ? 'Collapse' : 'Expand'} request" onclick={() => app.toggle(index)}>
      <svg class="chev" class:open={expanded} width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M3 1.5 6.5 5 3 8.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>
      <span class="method m-{draft.method}">{draft.method}</span>
    </button>
    {#if renaming}
      <input bind:this={nameInput} bind:value={nameValue} class="name-input mono" placeholder="request_name" aria-label="Request name"
        spellcheck="false" size={Math.max(10, nameValue.length + 1)} onblur={commitName} onkeydown={onNameKey} />
    {:else if draft.name || req.separatorComment}
      <button class="name" title="Rename (### name, used for {'{{'}{draft.name || 'name'}.field{'}}'})" onclick={startRename}>
        {draft.name || req.separatorComment}
        <svg class="pen" width="11" height="11" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M13.2 1.8a1.5 1.5 0 0 1 2.1 2.1L5.6 13.6 2 14.5l.9-3.6zM12.5 4.6l-1.1-1.1-7.6 7.6-.4 1.5 1.5-.4z"/></svg>
      </button>
    {:else}
      <button class="add-name" class:show={expanded} title="Name this request (### name)" onclick={startRename}>+ Name</button>
    {/if}
    <button class="toggle url-area" tabindex="-1" aria-hidden="true" onclick={() => app.toggle(index)}>
      <span class="url mono">{draft.url}</span>
    </button>
    {#if result?.scripts?.tests.length && !sending}
      {@const passed = result.scripts.tests.filter((t) => t.passed).length}
      <span class="tag {passed === result.scripts.tests.length ? 's2' : 's5'}" title="Tests passed">{passed}/{result.scripts.tests.length}</span>
    {/if}
    {#if result?.response && !sending}
      <span class="tag {statusClass(result.response.status)}" title="{result.response.timeMs} ms · {formatBytes(result.response.size)}">
        {result.response.status}
      </span>
    {:else if result?.error && !sending}
      <span class="tag s5" title={result.error}>ERR</span>
    {/if}
    <span class="actions">
      {#if !isStream}<button class="icon" title="Generate code" onclick={openCode}>{'</>'}</button>{/if}
      <button class="icon" title="Duplicate" onclick={() => post({ type: 'duplicateRequest', index })}>⧉</button>
      <button class="icon" title="Show in text editor" onclick={() => post({ type: 'revealInText', index })}>Text</button>
      <button class="icon" title="Delete" onclick={() => post({ type: 'deleteRequest', index })}>✕</button>
    </span>
    {#if sending}
      <button class="ghost send-sm" onclick={() => post({ type: 'cancel', index })}>{stopLabel}</button>
    {:else}
      <button class="primary send-sm" title="{sendLabel} (Ctrl+Enter)" onclick={send}>{sendLabel}</button>
    {/if}
  </header>

  {#if expanded}
    <RenderIfVisible keepAlive={editing} minHeight={260}>
      <div class="content">
        <div class="urlbar">
          <div class="url-field">
            <select class="method-select m-{draft.method}" value={METHODS.includes(draft.method) ? draft.method : '__custom'}
              onchange={(e) => edit({ method: e.currentTarget.value })} aria-label="Method">
              <optgroup label="HTTP">
                {#each HTTP_METHOD_CHOICES as m}<option value={m}>{m}</option>{/each}
              </optgroup>
              <optgroup label="Streaming">
                {#each PROTOCOLS as m}<option value={m} title={PROTOCOL_LABELS[m]}>{m}</option>{/each}
              </optgroup>
              {#if !METHODS.includes(draft.method)}<option value="__custom">{draft.method}</option>{/if}
            </select>
            <span class="divider" aria-hidden="true"></span>
            <SuggestInput bare mono value={draft.url} placeholder={urlPlaceholder} ariaLabel="URL"
              oninput={(v) => edit({ url: v })} fetch={suggestUrl} fetchVars={suggestVars} onenter={send} />
          </div>
          {#if sending}
            <button class="send ghost" onclick={() => post({ type: 'cancel', index })}>{stopLabel}</button>
          {:else}
            <button class="send primary" title="{sendLabel} (Ctrl+Enter)" onclick={send}>{sendLabel}</button>
          {/if}
        </div>

        {#if preview}
          <div class="preview">
            <div class="preview-head">
              <span class="label-caps">Resolved request</span>
              <button class="icon" aria-label="Close preview" onclick={() => app.closePreview(index)}>✕</button>
            </div>
            {#if preview.error}
              <div class="error-text">{preview.error}</div>
            {:else if preview.request}
              <pre class="mono">{preview.request.method} {preview.request.url}
{#each preview.request.headers as h}{h.key}: {h.value}
{/each}{#if typeof preview.request.body === 'string' && preview.request.body}
{preview.request.body}{/if}</pre>
            {/if}
          </div>
        {/if}

        <section class="editor" aria-label="Request">
            <div class="tabs" role="tablist">
              {#if showParams}
                <button role="tab" aria-selected={tab === 'params'} class:active={tab === 'params'} onclick={() => setTab('params')}>
                  Params{#if query.params.length}<span class="count">{query.params.length}</span>{/if}
                </button>
              {/if}
              <button role="tab" aria-selected={tab === 'auth'} class:active={tab === 'auth'} onclick={() => setTab('auth')}>
                Authorization{#if auth.type !== 'none'}<span class="dot" title="Configured"></span>{/if}
              </button>
              <button role="tab" aria-selected={tab === 'headers'} class:active={tab === 'headers'} onclick={() => setTab('headers')}>
                Headers{#if visibleHeaders.length + managedHeaders.length}<span class="count">{visibleHeaders.length + managedHeaders.length}</span>{/if}
              </button>
              <button role="tab" aria-selected={tab === 'body'} class:active={tab === 'body'} onclick={() => setTab('body')}>
                {isStream ? 'Message' : 'Body'}{#if draft.body.trim()}<span class="dot" title="Has a body"></span>{/if}
              </button>
              <button role="tab" aria-selected={tab === 'scripts'} class:active={tab === 'scripts'} onclick={() => setTab('scripts')}>
                Scripts{#if hasScripts}<span class="dot" title="Has scripts"></span>{/if}
              </button>
              <span class="spacer"></span>
              <button class="tool" title="Preview the resolved request (variables, scripts, fake data)" onclick={() => post({ type: 'preview', index })}>Preview</button>
              {#if !isStream}
                <button class="tool" title="Generate code: cURL, fetch, axios, Python, C, Go…" onclick={openCode}>{'</>'} Code</button>
              {/if}
            </div>

            <div class="panel">
              {#if tab === 'params'}
                <KeyValueTable rows={query.params} keyPlaceholder="Parameter" suggestVars={suggestVars}
                  onchange={(rows) => edit({ url: joinQuery(query.base, rows) })} />
              {:else if tab === 'auth'}
                <AuthEditor {auth} onchange={setAuth} {suggestVars} />
              {:else if tab === 'headers'}
                {#if managedHeaders.length}
                  <div class="managed">
                    {#each managedHeaders as h}
                      <div class="managed-row">
                        <span class="mono k">{h.key}</span>
                        <span class="mono v">{h.value}</span>
                        <button class="icon link" onclick={() => setTab('auth')}>Set in Authorization</button>
                      </div>
                    {/each}
                  </div>
                {/if}
                <KeyValueTable rows={visibleHeaders} keyPlaceholder="Header" allowDisable
                  {suggestKey} {suggestValue} {suggestVars} onchange={setHeaders} />
              {:else if tab === 'body'}
                <BodyEditor body={draft.body} {contentType} {suggestVars} onchange={(b) => edit({ body: b })} oncontenttype={setContentType} />
              {:else}
                <ScriptsEditor pre={draft.preScript} post={draft.postScript} tab={scriptTab}
                  ontab={(t) => { app.scriptTabs[index] = t; app.save(); }}
                  onchange={(which, code) => (which === 'pre' ? edit({ preScript: code }, 'preScript') : edit({ postScript: code }, 'postScript'))} />
              {/if}
            </div>

            {#if !isStream}
              <CodeSnippetCard bind:this={codeCard} {index} authType={auth.type} />
            {/if}

            {#if trailer.some((l) => l.trim())}
              <div class="trailer mono" title="Asserts and handlers are kept as written">
                {#each trailer as line}<div>{line}</div>{/each}
              </div>
            {/if}
        </section>

        <section class="response-section" aria-label="Response">
          <div class="section-head"><span>{isStream ? 'Messages' : 'Response'}</span></div>
          {#if isStream}
            <StreamView {index} method={draft.method.toUpperCase()} {result} {sending} />
          {:else}
            <ResponseView {index} {result} {sending} />
          {/if}
        </section>
      </div>
    </RenderIfVisible>
  {/if}
</article>

<style>
  .item {
    container-type: inline-size;
    border: 1px solid var(--border);
    margin-bottom: -1px;
    background: var(--vscode-editor-background);
    position: relative;
  }
  .item.expanded { border-color: var(--border-strong); z-index: 1; margin: 8px 0; }
  .item.expanded > .row { border-bottom: 1px solid var(--border); background: var(--surface); }
  .row { display: flex; align-items: center; gap: 6px; padding: 0 6px 0 0; min-height: 34px; }
  .row:hover { background: var(--hover); }
  .toggle {
    display: flex; align-items: center; gap: 10px; min-width: 0;
    background: transparent; text-align: left; padding: 0 10px; min-height: 34px;
  }
  .lead { padding-right: 4px; flex: none; }
  .url-area { flex: 1; padding-left: 6px; }
  .name {
    background: transparent; font-weight: 600; padding: 0 4px; min-height: 24px;
    border: 1px solid transparent; max-width: 40%; overflow: hidden; text-overflow: ellipsis;
  }
  .name:hover { border-color: var(--border); background: transparent; }
  .pen { opacity: 0; color: var(--muted); flex: none; }
  .name:hover .pen, .name:focus-visible .pen { opacity: 1; }
  .name-input { height: 24px; font-weight: 600; }
  .add-name { background: transparent; color: var(--muted); min-height: 22px; padding: 0 6px; border: 1px dashed var(--border); opacity: 0; font-size: 0.9em; }
  .add-name.show, .row:hover .add-name, .add-name:focus-visible { opacity: 1; }
  .add-name:hover { color: var(--vscode-foreground); background: transparent; }
  .toggle:hover { background: transparent; }
  .chev { flex: none; color: var(--muted); transition: transform 0.1s; }
  .chev.open { transform: rotate(90deg); }
  .method { font-weight: 700; font-size: 0.82em; min-width: 54px; font-family: var(--mono); letter-spacing: 0.02em; }
  .url { color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tag {
    font-family: var(--mono); font-weight: 600; font-size: 0.8em;
    padding: 1px 6px; border: 1px solid currentColor; line-height: 16px; font-variant-numeric: tabular-nums;
  }
  .actions { display: flex; opacity: 0; transition: opacity 0.1s; }
  .row:hover .actions, .row:focus-within .actions { opacity: 1; }
  .send-sm { min-width: 64px; justify-content: center; }

  .content { padding: 10px 14px 14px; display: flex; flex-direction: column; gap: 10px; }

  .urlbar { display: flex; align-items: stretch; height: 34px; }
  .url-field {
    flex: 1; min-width: 0; display: flex; align-items: stretch;
    border: 1px solid var(--input-border); background: var(--input-bg);
  }
  .url-field:focus-within { outline: 1px solid var(--focus); outline-offset: -1px; }
  .method-select {
    font-weight: 700; font-family: var(--mono); width: 104px; height: 100%;
    border: 0; background: transparent; padding: 0 8px;
  }
  .method-select:focus { outline: none; }
  .divider { width: 1px; background: var(--border); margin: 6px 0; }
  .send { height: 100%; min-width: 92px; justify-content: center; margin-left: 6px; font-size: 1.02em; }

  .response-section { display: flex; flex-direction: column; gap: 6px; border-top: 1px solid var(--border); padding-top: 4px; }
  .section-head { display: flex; align-items: center; min-height: 28px; font-weight: 600; }
  .editor { display: flex; flex-direction: column; min-width: 0; }
  .tabs .tool { color: var(--muted); padding: 0 8px; }
  .tabs .tool:hover { color: var(--vscode-foreground); background: var(--hover); }
  .panel { padding-top: 10px; display: flex; flex-direction: column; gap: 6px; }

  .managed { display: flex; flex-direction: column; border: 1px dashed var(--border); }
  .managed-row { display: grid; grid-template-columns: minmax(120px, 2fr) minmax(160px, 3fr) auto; gap: 8px; align-items: center; padding: 3px 8px; color: var(--muted); }
  .managed-row .v { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .link { color: var(--vscode-textLink-foreground); }

  .notice { padding: 6px 8px; border-left: 2px solid var(--vscode-editorWarning-foreground, orange); background: var(--vscode-inputValidation-warningBackground, transparent); }
  .preview { border: 1px solid var(--border); border-left: 2px solid var(--focus); padding: 6px 10px; background: var(--surface-2); }
  .preview-head { display: flex; justify-content: space-between; align-items: center; }
  .preview pre { margin: 4px 0 0; white-space: pre-wrap; word-break: break-all; }
  .trailer { color: var(--muted); font-size: 0.92em; border-top: 1px dashed var(--border); padding-top: 4px; margin-top: 8px; }
</style>
