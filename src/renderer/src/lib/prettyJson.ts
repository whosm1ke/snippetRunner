// prettyJson.ts — re-indents JSON text without parsing its values. The
// obvious JSON.stringify(JSON.parse(text), null, 2) silently changes what
// the command printed: 12345678901234567890 becomes 12345678901234567000,
// 1.0 becomes 1, a repeated key disappears. JSON.parse is used here only to
// decide whether the text is JSON at all; every literal is copied as is.
const INDENT = '  ';

function reindent(json: string): string {
  let out = '';
  let depth = 0;
  let i = 0;
  const newline = () => { out += '\n' + INDENT.repeat(depth); };
  while (i < json.length) {
    const ch = json[i];
    if (ch === '"') {
      const start = i++;
      while (json[i] !== '"') i += json[i] === '\\' ? 2 : 1;
      out += json.slice(start, ++i);
    } else if (ch === '{' || ch === '[') {
      const close = ch === '{' ? '}' : ']';
      let next = i + 1;
      while (/\s/.test(json[next])) next++;
      if (json[next] === close) {
        out += ch + close;
        i = next + 1;
      } else {
        out += ch;
        depth++;
        newline();
        i++;
      }
    } else if (ch === '}' || ch === ']') {
      depth--;
      newline();
      out += ch;
      i++;
    } else if (ch === ',') {
      out += ch;
      newline();
      i++;
    } else if (ch === ':') {
      out += ': ';
      i++;
    } else if (/\s/.test(ch)) {
      i++;
    } else {
      const start = i;
      while (i < json.length && !/[\s,:{}[\]"]/.test(json[i])) i++;
      out += json.slice(start, i);
    }
  }
  return out;
}

/** `text` re-indented if it is a JSON object or array, otherwise unchanged. */
export function prettyMaybeJson(text: string): string {
  const t = text.trim();
  const looksJson = (t.startsWith('{') && t.endsWith('}')) || (t.startsWith('[') && t.endsWith(']'));
  if (!looksJson) return text;
  try {
    JSON.parse(t);
  } catch {
    return text;
  }
  return reindent(t);
}
