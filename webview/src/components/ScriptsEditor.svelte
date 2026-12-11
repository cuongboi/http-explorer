<!--
  Scripts tab: pre-request and post-response JavaScript.
  Pre-request  -> `{{ ... }}` block above the request line
  Post-response -> `> {% ... %}` block after the body (JetBrains syntax)
-->
<script lang="ts">
  import CodeArea from './CodeArea.svelte';

  let {
    pre,
    post,
    tab,
    ontab,
    onchange,
  }: {
    pre: string;
    post: string;
    tab: 'pre' | 'post';
    ontab: (t: 'pre' | 'post') => void;
    onchange: (which: 'pre' | 'post', code: string) => void;
  } = $props();

  let editor: ReturnType<typeof CodeArea> | undefined = $state();

  const SNIPPETS: Record<'pre' | 'post', { label: string; code: string }[]> = {
    pre: [
      { label: 'Set a variable', code: `setVar('requestId', crypto.randomUUID());` },
      { label: 'Timestamp header value', code: `exports.ts = Date.now();  // use {{ts}} in this request` },
      { label: 'Read a variable', code: `console.log('token is', getVar('token'));` },
      { label: 'HMAC signature', code: `const crypto = require('crypto');\nexports.signature = crypto.createHmac('sha256', getVar('secret') ?? '').update(String(Date.now())).digest('hex');` },
      { label: 'Set a global (all files)', code: `setGlobal('tenant', 'acme');` },
    ],
    post: [
      { label: 'Test: status is 2xx', code: `test('status is 2xx', () => {\n  assert.ok(response.status >= 200 && response.status < 300, \`got \${response.status}\`);\n});` },
      { label: 'Test: JSON field', code: `test('has an id', () => {\n  assert.ok(response.json?.id, 'missing id');\n});` },
      { label: 'Save token for later requests', code: `setVar('token', response.json.token);  // then: Authorization: Bearer {{token}}` },
      { label: 'Save token for all files', code: `setGlobal('token', response.json.token);` },
      { label: 'Test: response time', code: `test('faster than 500 ms', () => {\n  assert.ok(response.timeMs < 500, \`\${response.timeMs} ms\`);\n});` },
      { label: 'Read a header', code: `console.log(response.headers['content-type']);` },
      { label: 'Log the response', code: `console.log(response.status, response.body);` },
    ],
  };

  const API: Record<'pre' | 'post', [string, string][]> = {
    pre: [
      ['setVar(name, value)', 'Save for later requests in this file'],
      ['setGlobal(name, value)', 'Save for every .http file'],
      ['getVar(name)', 'Read a variable in scope'],
      ['exports.name = value', 'Variable for this request only'],
      ['console.log(…)', 'Shown in the response Console tab'],
      ['require(…)', 'Node modules relative to the file'],
    ],
    post: [
      ['response.status / .ok', 'Status code, true for 2xx'],
      ['response.json / .body', 'Parsed JSON (or text)'],
      ['response.headers[name]', 'Lower-case header names'],
      ['response.timeMs / .size', 'Timing and size'],
      ['request.url / .headers', 'What was sent'],
      ['test(name, fn)', 'Shown in the Tests tab'],
      ['assert.ok / .equal / .deepEqual', "Node's strict assert"],
      ['setVar / setGlobal', 'Save values for later requests'],
      ['client.global.set(n, v)', 'JetBrains HTTP Client style'],
    ],
  };

  const code = $derived(tab === 'pre' ? pre : post);
  let showApi = $state(false);
</script>

<div class="scripts">
  <nav class="side" aria-label="Script type">
    <button class:active={tab === 'pre'} onclick={() => ontab('pre')}>
      Pre-request {#if pre.trim()}<span class="dot" title="Has a script"></span>{/if}
    </button>
    <button class:active={tab === 'post'} onclick={() => ontab('post')}>
      Post-response {#if post.trim()}<span class="dot" title="Has a script"></span>{/if}
    </button>
    <div class="side-hint hint">
      {#if tab === 'pre'}
        Runs before the request is built. Saved above the request line as <code>{'{{ … }}'}</code>.
      {:else}
        Runs after the response arrives. Saved after the body as <code>{'> {% … %}'}</code>.
      {/if}
    </div>
  </nav>

  <div class="main">
    {#key tab}
      <CodeArea
        bind:this={editor}
        value={code}
        ariaLabel={tab === 'pre' ? 'Pre-request script' : 'Post-response script'}
        placeholder={tab === 'pre'
          ? '// JavaScript run before the request.\n// setVar(\'ts\', Date.now())  then use {{ts}}'
          : '// JavaScript run after the response.\n// test(\'ok\', () => assert.equal(response.status, 200))\n// setVar(\'token\', response.json.token)'}
        onchange={(v) => onchange(tab, v)}
      />
    {/key}
    <div class="foot hint">
      <kbd>Tab</kbd> indent · <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>/</kbd> comment
      <span class="grow"></span>
      <button class="icon" onclick={() => (showApi = !showApi)} aria-expanded={showApi}>{showApi ? 'Hide' : 'Show'} API</button>
    </div>
    {#if showApi}
      <table class="api mono">
        <tbody>
          {#each API[tab] as [sig, desc]}<tr><td>{sig}</td><td class="muted">{desc}</td></tr>{/each}
        </tbody>
      </table>
    {/if}
  </div>

  <aside class="snippets" aria-label="Snippets">
    <div class="label-caps">Snippets</div>
    {#each SNIPPETS[tab] as s}
      <button class="snippet" title={s.code} onclick={() => editor?.insert(s.code)}>{s.label}</button>
    {/each}
  </aside>
</div>

<style>
  .scripts {
    display: grid;
    grid-template-columns: 150px minmax(0, 1fr) 190px;
    border: 1px solid var(--border);
    min-height: 220px;
  }
  @container (max-width: 680px) {
    .scripts { grid-template-columns: minmax(0, 1fr); }
    .side { flex-direction: row !important; flex-wrap: wrap; border-right: 0 !important; border-bottom: 1px solid var(--border); }
    .side-hint { display: none; }
    .snippets { border-left: 0 !important; border-top: 1px solid var(--border); }
  }
  .side { display: flex; flex-direction: column; border-right: 1px solid var(--border); padding: 4px 0; }
  .side button {
    justify-content: space-between;
    background: transparent;
    border-left: 2px solid transparent;
    color: var(--muted);
    text-align: left;
    padding: 0 10px;
    min-height: 30px;
  }
  .side button:hover { color: var(--vscode-foreground); background: var(--hover); }
  .side button.active { color: var(--vscode-foreground); border-left-color: var(--vscode-panelTitle-activeBorder, var(--focus)); background: var(--hover); }
  .dot { width: 6px; height: 6px; background: var(--ok); display: inline-block; }
  .side-hint { padding: 8px 10px; }
  .side-hint code { font-family: var(--mono); }
  .main { padding: 8px; display: flex; flex-direction: column; gap: 6px; min-width: 0; }
  .foot { display: flex; align-items: center; gap: 4px; }
  .grow { flex: 1; }
  .api { border-collapse: collapse; font-size: 0.92em; }
  .api td { padding: 2px 12px 2px 0; vertical-align: top; }
  .snippets { border-left: 1px solid var(--border); padding: 8px; display: flex; flex-direction: column; gap: 2px; }
  .snippets .label-caps { margin-bottom: 4px; }
  .snippet {
    background: transparent;
    color: var(--vscode-textLink-foreground);
    padding: 0 6px;
    min-height: 24px;
    text-align: left;
    white-space: normal;
    justify-content: flex-start;
  }
  .snippet:hover { background: var(--hover); color: var(--vscode-textLink-activeForeground, var(--vscode-textLink-foreground)); }
</style>
