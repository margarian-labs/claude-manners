const DIRECTIVE = /<!--\s*(?:(if)\b([^\r\n]*?)|(endif))\s*-->/g;
const TERM = /^(!?)part:([a-z0-9]+(?:-[a-z0-9]+)*)$/;

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

export const hasConditions = (text) => /<!--\s*if\b[^\r\n]*?-->/.test(text);

function parseTerms(source, fail) {
  if (!source.trim()) fail('empty condition');
  return source.split(',').map((raw) => {
    const m = TERM.exec(raw.trim());
    if (!m) fail(`bad condition term "${raw.trim()}" (use part:<id> or !part:<id>)`);
    return { id: m[2], not: m[1] === '!' };
  });
}

export function resolveConditions(text, chosen, where = 'text') {
  const found = [...text.matchAll(DIRECTIVE)];
  if (!found.length) return text;
  const stack = [];
  const active = () => (stack.length ? stack[stack.length - 1].kept : true);
  let out = '';
  let pos = 0;
  for (const m of found) {
    const start = m.index;
    const end = start + m[0].length;
    const line = lineOf(text, start);
    const fail = (msg) => {
      throw new Error(`${where}: line ${line}: ${msg}`);
    };
    const lineStart = text.lastIndexOf('\n', start - 1) + 1;
    const nl = text.indexOf('\n', end);
    const lineEnd = nl === -1 ? text.length : nl + 1;
    const alone = /^[ \t]*$/.test(text.slice(lineStart, start)) && /^[ \t\r]*$/.test(text.slice(end, nl === -1 ? text.length : nl));
    const cut = alone ? lineStart : start;
    if (active()) out += text.slice(pos, cut);
    pos = alone ? lineEnd : end;
    if (m[3]) {
      if (!stack.length) fail('endif without if');
      stack.pop();
    } else {
      const terms = parseTerms(m[2], fail);
      stack.push({ kept: active() && terms.every((t) => chosen.has(t.id) !== t.not), line });
    }
  }
  if (stack.length) throw new Error(`${where}: line ${stack[stack.length - 1].line}: if is never closed`);
  if (active()) out += text.slice(pos);
  return out;
}
