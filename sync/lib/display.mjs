const CONTEXT = 3;
const MAX_LINES = 200;
const BYPASS_PART = 'bypass-mode';
const HOOK_POINTER = /^\/hooks(\/|$)/;

function lines(text) {
  if (text === '') return [];
  const a = text.replace(/\r\n/g, '\n').split('\n');
  if (a[a.length - 1] === '') a.pop();
  return a;
}

function diffLines(a, b) {
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let e = 0;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const am = a.slice(s, a.length - e);
  const bm = b.slice(s, b.length - e);
  const out = a.slice(0, s).map((x) => [' ', x]);
  const n = am.length;
  const m = bm.length;
  if (n * m > 25_000_000) {
    for (const x of am) out.push(['-', x]);
    for (const x of bm) out.push(['+', x]);
  } else {
    const w = m + 1;
    const t = new Uint32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        t[i * w + j] = am[i] === bm[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (am[i] === bm[j]) { out.push([' ', am[i]]); i++; j++; }
      else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) out.push(['-', am[i++]]);
      else out.push(['+', bm[j++]]);
    }
    while (i < n) out.push(['-', am[i++]]);
    while (j < m) out.push(['+', bm[j++]]);
  }
  for (const x of a.slice(a.length - e)) out.push([' ', x]);
  return out;
}

export function unifiedDiff(oldText, newText, name, { oldMissing = false, newMissing = false } = {}) {
  const ops = diffLines(lines(oldText), lines(newText));
  const changed = [];
  ops.forEach((o, i) => { if (o[0] !== ' ') changed.push(i); });
  const head = [`--- ${oldMissing ? '/dev/null' : 'a/' + name}`, `+++ ${newMissing ? '/dev/null' : 'b/' + name}`];
  if (!changed.length) return { text: head.concat('(no changes)').join('\n'), added: [], changed: false };
  const ranges = [];
  for (const i of changed) {
    const lo = Math.max(0, i - CONTEXT);
    const hi = Math.min(ops.length - 1, i + CONTEXT);
    const last = ranges[ranges.length - 1];
    if (last && lo <= last[1] + 1) last[1] = Math.max(last[1], hi);
    else ranges.push([lo, hi]);
  }
  const body = [];
  for (const [lo, hi] of ranges) {
    let oldStart = 1;
    let newStart = 1;
    for (let k = 0; k < lo; k++) {
      if (ops[k][0] !== '+') oldStart++;
      if (ops[k][0] !== '-') newStart++;
    }
    const seg = ops.slice(lo, hi + 1);
    const oc = seg.filter((o) => o[0] !== '+').length;
    const nc = seg.filter((o) => o[0] !== '-').length;
    body.push(`@@ -${oc ? oldStart : oldStart - 1},${oc} +${nc ? newStart : newStart - 1},${nc} @@`);
    for (const [t, s] of seg) body.push(t + s);
  }
  let shown = body;
  if (body.length > MAX_LINES) shown = body.slice(0, MAX_LINES).concat(`... ${body.length - MAX_LINES} more lines`);
  return { text: head.concat(shown).join('\n'), added: ops.filter((o) => o[0] === '+').map((o) => o[1]), changed: true };
}

const settingsOps = (plan) => (plan.ops || []).filter((o) => (o.kind || o.type) === 'settings');

export function riskyPointers(plan, partId) {
  if (partId !== BYPASS_PART) return [];
  return settingsOps(plan).filter((o) => o.op !== 'keep' && o.value !== '(removed)').map((o) => o.pointer);
}

export function hookPointers(plan) {
  return settingsOps(plan).filter((o) => o.op !== 'keep' && HOOK_POINTER.test(o.pointer)).map((o) => o.pointer);
}


const num = (n) => n.toLocaleString('en-US');
const sentence = (s) => (/[.!?]$/.test(s) ? s : `${s}.`);

export function tokenText(t, label, when) {
  if (t?.value == null) return `${label} not measured`;
  const est = String(t.how ?? '').startsWith('estimated');
  if (t.value === 0) return `nothing ${when}`;
  return `about ${num(t.value)} tokens ${when}${est ? ' (estimated)' : ''}`;
}

export function partCard(e) {
  const c = e.card;
  const cost = c.cost;
  const parts = [
    sentence(`${tokenText(cost.tokens_always_on, 'session cost', 'in every session')}, ${tokenText(cost.tokens_on_use, 'cost when used', 'when it is used')}`),
    `Disk: ${sentence(cost.disk)}`,
  ];
  if (cost.installs.length) parts.push(`Needs installed: ${cost.installs.join(', ')}.`);
  if (!/^none\.?$/i.test(cost.network)) parts.push(`Network: ${sentence(cost.network)}`);
  if (cost.writes_to_projects.length) parts.push(`Writes to projects: ${cost.writes_to_projects.join(', ')}.`);
  const out = [`${e.title} (${e.level})`, `What it is: ${c.what}`, `When: ${c.when}`, `Gain: ${c.gain}`, `Cost: ${parts.join(' ')}`];
  if (c.example) out.push(`Example: ${c.example}`);
  return out.join('\n');
}

const stripDot = (s) => s.replace(/\.+$/, '');

const wrapAngles = (s) => s.replace(/\S*<[^<>\s]*>\S*/g, (t) => {
  if (t.startsWith('`')) return t;
  const tail = /[;,.:]+$/.exec(t)?.[0] ?? '';
  return `\`${t.slice(0, t.length - tail.length)}\`${tail}`;
});

export function previewCard({ title, pitch, level, card }) {
  const cost = card.cost;
  const bits = [
    cost.disk,
    cost.installs.length ? `Installs ${cost.installs.join(', ')}` : '',
    /^none/i.test(cost.network) && !/except/i.test(cost.network) ? '' : `Network: ${cost.network}`,
    cost.writes_to_projects.length ? `Writes to projects: ${cost.writes_to_projects.join('; ')}` : '',
  ].filter(Boolean).map(stripDot);
  const out = [`**${title}**`, pitch || card.what, ''];
  if (level === 'recommended') out.push('Recommended');
  out.push(`When: ${card.when}`);
  if (bits.length) out.push(`Costs: ${bits.join('. ')}.`);
  return wrapAngles(out.join('\n'));
}

export function cardBlock({ title, pitch, card, adds, recommended }) {
  const out = [`▸ ${title}${recommended ? ' (recommended)' : ''}`, `  ${pitch || card.what}`];
  if (adds) out.push(`  Adds: ${adds}`);
  return out.join('\n');
}

export function cardList(header, blocks, footer) {
  const out = [header];
  if (blocks.length) out.push('', blocks.join('\n\n'));
  if (footer) out.push('', footer);
  return out.join('\n');
}

export function choicePreview(title, rows) {
  const shown = rows.length > 11 ? rows.slice(0, 10) : rows;
  const out = [`**${title}**`, ...shown.map((r) => `- ${r.title}: ${r.pitch || r.card.what}`)];
  if (rows.length > 11) out.push(`- and ${rows.length - 10} more`);
  return out.join('\n');
}
