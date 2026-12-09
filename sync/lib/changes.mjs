const TAG_RE = /^v\d+(\.\d+)*$/;
const HEAD_RE = /^##\s+(\S+)\s+-\s+(\d{4}-\d{2}-\d{2})\s*$/;

export function compareTags(a, b) {
  const x = String(a).replace(/^v/, '').split('.').map(Number);
  const y = String(b).replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d;
  }
  return 0;
}

export function parseChanges(text) {
  const out = [];
  let cur = null;
  let inSettings = false;
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    if (raw.startsWith('## ')) {
      const m = HEAD_RE.exec(raw);
      cur = m && TAG_RE.test(m[1]) ? { tag: m[1], date: m[2], lines: [], settings: [] } : null;
      inSettings = false;
      if (cur) out.push(cur);
      continue;
    }
    if (!cur) continue;
    const nested = /^\s+-\s+(.*\S)\s*$/.exec(raw);
    const top = /^-\s+(.*\S)\s*$/.exec(raw);
    if (top) {
      inSettings = /^Settings:\s*$/.test(top[1]);
      if (!inSettings) cur.lines.push(top[1]);
    } else if (nested && inSettings) cur.settings.push(nested[1]);
  }
  return out;
}

export function entryFor(text, tag) {
  return parseChanges(text).find((e) => e.tag === tag) ?? null;
}

export function entriesBetween(text, fromTag, toTag) {
  const all = parseChanges(text);
  if (!fromTag) return all.filter((e) => e.tag === toTag).slice(0, 1);
  return all.filter((e) => compareTags(e.tag, fromTag) > 0 && compareTags(e.tag, toTag) <= 0).sort((a, b) => compareTags(b.tag, a.tag));
}

export function changesSummary(entries) {
  return entries.flatMap((e) => [
    `${e.tag}:`,
    ...e.lines.map((l) => `- ${l}`),
    ...(e.settings.length ? ['- Settings:', ...e.settings.map((s) => `  - ${s}`)] : []),
  ]);
}
