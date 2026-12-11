<!--
  Plain-text code editor: line-number gutter, Tab/Shift+Tab indent, Enter keeps indentation,
  Ctrl/Cmd+/ toggles // comments. Lightweight on purpose (no editor library in the webview).
-->
<script lang="ts">
  let {
    value,
    onchange,
    placeholder = '',
    minRows = 10,
    ariaLabel,
  }: {
    value: string;
    onchange: (v: string) => void;
    placeholder?: string;
    minRows?: number;
    ariaLabel?: string;
  } = $props();

  let area: HTMLTextAreaElement | undefined = $state();
  let gutter: HTMLDivElement | undefined = $state();
  const lineCount = $derived(Math.max(1, value.split('\n').length));
  const rows = $derived(Math.min(40, Math.max(minRows, lineCount + 1)));

  /** Replaces the selection range and keeps the caret/selection sensible. */
  function replace(start: number, end: number, text: string, selStart: number, selEnd = selStart) {
    onchange(value.slice(0, start) + text + value.slice(end));
    requestAnimationFrame(() => area?.setSelectionRange(selStart, selEnd));
  }

  function lineBounds(start: number, end: number) {
    const from = value.lastIndexOf('\n', start - 1) + 1;
    let to = value.indexOf('\n', end === start ? end : end - 1);
    if (to < 0) to = value.length;
    return { from, to };
  }

  function onkeydown(e: KeyboardEvent) {
    if (!area) return;
    const { selectionStart: s, selectionEnd: t } = area;
    if (e.key === 'Tab') {
      e.preventDefault();
      if (s === t && !e.shiftKey) return replace(s, t, '  ', s + 2);
      const { from, to } = lineBounds(s, t);
      const lines = value.slice(from, to).split('\n');
      const next = lines.map((l) => (e.shiftKey ? l.replace(/^ {1,2}/, '') : '  ' + l)).join('\n');
      return replace(from, to, next, from, from + next.length);
    }
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      const lineStart = value.lastIndexOf('\n', s - 1) + 1;
      const indent = /^[ \t]*/.exec(value.slice(lineStart, s))![0];
      const extra = /[{[(]\s*$/.test(value.slice(lineStart, s)) ? '  ' : '';
      const text = '\n' + indent + extra;
      return replace(s, t, text, s + text.length);
    }
    if (e.key === '/' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      const { from, to } = lineBounds(s, t);
      const lines = value.slice(from, to).split('\n');
      const commented = lines.every((l) => !l.trim() || /^\s*\/\//.test(l));
      const next = lines.map((l) => (!l.trim() ? l : commented ? l.replace(/^(\s*)\/\/ ?/, '$1') : l.replace(/^(\s*)/, '$1// '))).join('\n');
      return replace(from, to, next, from, from + next.length);
    }
  }

  /** Inserts text at the caret (used by the snippets list). */
  export function insert(text: string) {
    const s = area?.selectionStart ?? value.length;
    const t = area?.selectionEnd ?? value.length;
    const before = value.slice(0, s);
    const pre = before && !before.endsWith('\n') ? '\n' : '';
    replace(s, t, pre + text, s + pre.length + text.length);
    area?.focus();
  }
</script>

<div class="code-area" style:--rows={rows}>
  <div class="gutter mono" bind:this={gutter} aria-hidden="true">
    {#each { length: lineCount } as _, i}<div>{i + 1}</div>{/each}
  </div>
  <textarea
    bind:this={area}
    class="mono"
    {value}
    {rows}
    {placeholder}
    aria-label={ariaLabel}
    spellcheck="false"
    autocomplete="off"
    wrap="off"
    oninput={(e) => onchange(e.currentTarget.value)}
    onscroll={() => { if (gutter && area) gutter.scrollTop = area.scrollTop; }}
    {onkeydown}
  ></textarea>
</div>

<style>
  .code-area {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    border: 1px solid var(--input-border);
    background: var(--input-bg);
    line-height: 1.5;
  }
  .code-area:focus-within { outline: 1px solid var(--focus); outline-offset: -1px; }
  .gutter {
    padding: 6px 8px 6px 10px;
    text-align: right;
    color: var(--vscode-editorLineNumber-foreground, var(--muted));
    background: var(--vscode-editorGutter-background, transparent);
    border-right: 1px solid var(--border);
    user-select: none;
    overflow: hidden;
    min-width: 36px;
    font-variant-numeric: tabular-nums;
  }
  textarea {
    border: 0;
    background: transparent;
    resize: vertical;
    width: 100%;
    line-height: 1.5;
    tab-size: 2;
    white-space: pre;
    overflow: auto;
    padding: 6px 10px;
  }
  textarea:focus { outline: none; }
</style>
