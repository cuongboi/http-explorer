export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function statusClass(status: number): string {
  if (status >= 500) return 's5';
  if (status >= 400) return 's4';
  if (status >= 300) return 's3';
  return 's2';
}

const escapeMap: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => escapeMap[c]);

/** Lightweight JSON syntax highlighting (input is escaped first, so {@html} is safe). */
export function highlightJson(json: string): string {
  return escapeHtml(json).replace(
    /(&quot;(?:\\.|(?!&quot;).)*&quot;)(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g,
    (m, str, colon, lit, num) => {
      if (str) return colon ? `<span class="j-key">${str}</span>${colon}` : `<span class="j-str">${str}</span>`;
      if (lit) return `<span class="j-lit">${lit}</span>`;
      if (num) return `<span class="j-num">${num}</span>`;
      return m;
    },
  );
}

/** Highlights {{ templates }} inside plain text (for previews). */
export function highlightTemplates(text: string): string {
  return escapeHtml(text).replace(/\{\{(.+?)\}\}/g, '<span class="tpl">{{$1}}</span>');
}

/**
 * Pretty-prints a JSON body that may contain {{ }} templates, including
 * unquoted ones like {{ fake.number.int() }}.
 */
export function formatJsonWithTemplates(body: string): string | undefined {
  const templates: string[] = [];
  const masked = body.replace(/\{\{[\s\S]*?\}\}/g, (m, offset: number, all: string) => {
    const i = templates.push(m) - 1;
    const quoted = all[offset - 1] === '"' && all[offset + m.length] === '"';
    return quoted ? `__TPL_${i}__` : `"__TPLQ_${i}__"`;
  });
  try {
    const pretty = JSON.stringify(JSON.parse(masked), null, 2);
    return pretty
      .replace(/"__TPLQ_(\d+)__"/g, (_, i) => templates[Number(i)])
      .replace(/__TPL_(\d+)__/g, (_, i) => templates[Number(i)]);
  } catch {
    return undefined;
  }
}

export const HTTP_METHOD_CHOICES = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
/** Streaming protocols, written as the request method. */
export const PROTOCOLS = ['WS', 'SSE', 'GRPC', 'MQTT', 'AMQP'];
export const PROTOCOL_LABELS: Record<string, string> = { WS: 'WebSocket', SSE: 'Server-Sent Events', GRPC: 'gRPC', MQTT: 'MQTT', AMQP: 'AMQP' };
export const METHODS = [...HTTP_METHOD_CHOICES, ...PROTOCOLS];

const KEYWORDS = new Set([
  // shared by most C-like languages
  'import', 'from', 'export', 'const', 'let', 'var', 'await', 'async', 'function', 'return', 'new', 'if', 'else', 'try', 'catch',
  'true', 'false', 'null', 'nil', 'None', 'True', 'False', 'def', 'class', 'package', 'func', 'defer', 'using', 'val', 'fn',
  'use', 'mut', 'struct', 'int', 'void', 'include', 'require', 'print', 'println', 'echo', 'puts', 'static', 'public', 'string',
]);

/**
 * Small single-pass highlighter for generated snippets: strings, comments, numbers, keywords.
 * Input is escaped first, so the result is safe for {@html}.
 */
export function highlightCode(code: string, languageId: string): string {
  const hashComments = ['python', 'ruby', 'shellscript', 'powershell'].includes(languageId);
  const re = hashComments
    ? /(#[^\n]*)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\])*'|`[^`]*`)|\b(\d+(?:\.\d+)?)\b|\b([A-Za-z_]\w*)\b/g
    : /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`[^`]*`|r#"[\s\S]*?"#)|\b(\d+(?:\.\d+)?)\b|\b([A-Za-z_]\w*)\b/g;
  let out = '';
  let last = 0;
  for (const m of code.matchAll(re)) {
    out += escapeHtml(code.slice(last, m.index));
    const [all, com, str, num, word] = m;
    if (com) out += `<span class="c-com">${escapeHtml(com)}</span>`;
    else if (str) out += `<span class="j-str">${escapeHtml(str)}</span>`;
    else if (num) out += `<span class="j-num">${num}</span>`;
    else if (word && KEYWORDS.has(word)) out += `<span class="c-kw">${word}</span>`;
    else out += escapeHtml(all);
    last = m.index! + all.length;
  }
  return out + escapeHtml(code.slice(last));
}
