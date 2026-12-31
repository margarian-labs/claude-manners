import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PACKS, PART_QUESTIONS, packChoices } from '../sync/lib/catalog.mjs';

const GROUPS = Object.keys(PART_QUESTIONS);
const ORDER = Object.values(PART_QUESTIONS).flat();
const inPack = (p) => PACK_LEVEL.has(p.id);
const PACK_LEVEL = new Map(Object.values(PACKS).flatMap((p) => packChoices(p).full.map((id) => [id, p.minimum.includes(id) ? 'Minimum' : 'Full'])));
const SITE = path.join('owner', 'site');
const OUT = 'docs';
export const hiddenFromSite = (e) => e.id === 'sync-engine';
const NEED_LABEL = { node: 'Node', python: 'Python', git: 'Git', pwsh: 'PowerShell 7' };
const SKILL_DOC = /^skills\/[^/]+\/(?!(?:SKILL|VENDOR|SOURCES|LICENSE|README)\.md$).+\.md$/;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const num = (n) => n.toLocaleString('en-US');
const uniq = (a) => [...new Set(a)];
const readIf = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n') : null);

export function readCatalog(repoDir, all = false) {
  const dir = path.join(repoDir, 'catalog');
  const rank = (id) => { const i = ORDER.indexOf(id); return i < 0 ? ORDER.length : i; };
  return fs.readdirSync(dir).filter((n) => n.endsWith('.json')).sort()
    .map((n) => JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')))
    .filter((e) => all || !hiddenFromSite(e))
    .sort((a, b) => rank(a.id) - rank(b.id) || a.title.localeCompare(b.title));
}

function walk(abs, rel = '') {
  if (!fs.existsSync(abs)) return [];
  if (!fs.statSync(abs).isDirectory()) return [rel];
  return fs.readdirSync(abs).sort().flatMap((n) => walk(path.join(abs, n), rel ? `${rel}/${n}` : n));
}

export function footprint(repoDir, e, byId) {
  const dests = (e.files ?? []).flatMap((f) => walk(path.join(repoDir, f.src)).map((r) => (r ? `${f.dest}/${r}` : f.dest)));
  return {
    files: dests.length,
    rules: e.always_on ? 1 : 0,
    settings: uniq((e.settings ?? []).flatMap((f) => Object.keys(JSON.parse(fs.readFileSync(path.join(repoDir, f), 'utf8'))))),
    mcp: (e.mcp ?? []).map((m) => m.name),
    plugins: (e.plugins ?? []).map((x) => x.name),
    outside: (e.machine_steps ?? []).length,
    user: (e.user_steps ?? []).length,
    references: dests.some((d) => SKILL_DOC.test(d)),
    needs: (e.needs ?? []).flatMap((n) => (n.startsWith('cmd:') ? [NEED_LABEL[n.slice(4)] ?? n.slice(4)] : n.startsWith('part:') ? [byId.get(n.slice(5))?.title ?? n.slice(5)] : n.startsWith('plugin:') ? [`the ${n.slice(7)} plugin`] : [])),
  };
}

export function loadStory(repoDir) {
  const raw = readIf(path.join(repoDir, SITE, 'story.json'));
  if (!raw) return { flags: [] };
  try {
    return { flags: JSON.parse(raw)?.flags ?? [] };
  } catch {
    return { flags: [] };
  }
}

export function validateStory(story) {
  const flags = story?.flags ?? [];
  if (!Array.isArray(flags) || flags.some((x) => !/^-[a-z]+$/.test(x?.flag) || typeof x.does !== 'string' || !x.does.trim())) return ['story.json: flags must be a list of { flag, does }'];
  return [];
}

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function affects(foot) {
  const out = [];
  if (foot.rules) out.push('Adds text to the rule file.');
  if (foot.files) out.push(`Writes ${count(foot.files, 'file', 'files')}.`);
  if (foot.settings.length) out.push(`Changes settings (${foot.settings.join(', ')}).`);
  if (foot.mcp.length) out.push(`Adds the MCP ${foot.mcp.length === 1 ? 'server' : 'servers'} ${foot.mcp.join(', ')}.`);
  if (foot.plugins.length) out.push(`Installs the ${foot.plugins.join(', ')} ${foot.plugins.length === 1 ? 'plugin' : 'plugins'}.`);
  if (foot.outside) out.push(`Has ${count(foot.outside, 'step', 'steps')} outside the Claude folder.`);
  if (foot.user) out.push(`Leaves ${count(foot.user, 'step', 'steps')} for you to do.`);
  return out.join(' ');
}

const named = (n, one, many, names) => (n === 1 ? `${one} ${names[0]}` : n === 2 ? `${many} ${names.join(', ')}` : `${n} ${many}`);

function settingCounts(repoDir, e) {
  let hooks = 0;
  let other = 0;
  for (const f of e.settings ?? []) {
    const doc = JSON.parse(fs.readFileSync(path.join(repoDir, f), 'utf8'));
    for (const [k, v] of Object.entries(doc)) {
      if (k === 'hooks') hooks += Object.values(v).flat().flatMap((g) => g.hooks ?? []).filter((h) => h.command).length;
      else if (k === 'env') other += Object.keys(v).length;
      else other += 1;
    }
  }
  return { hooks, other };
}

export function addsText(repoDir, e) {
  const dests = (e.files ?? []).flatMap((f) => walk(path.join(repoDir, f.src)).map((r) => (r ? `${f.dest}/${r}` : f.dest)));
  const skills = uniq(dests.map((d) => /^skills\/([^/]+)/.exec(d)?.[1]).filter(Boolean));
  const agents = uniq(dests.map((d) => /^agents\/([^/]+)\.md$/.exec(d)?.[1]).filter(Boolean));
  const otherFiles = dests.filter((d) => !/^skills\/|^agents\//.test(d)).length;
  const { hooks, other } = settingCounts(repoDir, e);
  const bits = [
    e.always_on && 'text in your rule file',
    skills.length && named(skills.length, 'skill', 'skills', skills),
    agents.length && named(agents.length, 'agent', 'agents', agents),
    hooks && count(hooks, 'hook', 'hooks'),
    other && count(other, 'setting', 'settings'),
    otherFiles && count(otherFiles, 'file', 'files'),
    (e.mcp ?? []).length && count(e.mcp.length, 'MCP server', 'MCP servers'),
    (e.plugins ?? []).length && count(e.plugins.length, 'plugin', 'plugins'),
  ].filter(Boolean);
  return bits.length ? bits.join(', ') : 'a check only, nothing written unless you agree';
}

function readPitches(repoDir) {
  const raw = readIf(path.join(repoDir, 'catalog', 'cards', 'pitches.json'));
  if (!raw) return {};
  try {
    const v = JSON.parse(raw);
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v).filter(([, t]) => typeof t === 'string' && t.trim() !== ''));
  } catch {
    return {};
  }
}

function readQuestions(repoDir) {
  const dir = path.join(repoDir, 'catalog', 'questions');
  if (!fs.existsSync(dir)) return [];
  const all = fs.readdirSync(dir).filter((n) => n.endsWith('.json')).sort().map((n) => JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')));
  return GROUPS.map((id) => all.find((q) => q.id === id)).filter(Boolean).map((q) => ({ id: q.id, title: q.title, intro: q.intro }));
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”' };
const plain = (h) => h.replace(/<\/p>/g, ' ').replace(/<[^>]*>/g, '')
  .replace(/&(#\d+|\w+);/g, (all, e) => (e[0] === '#' ? String.fromCodePoint(Number(e.slice(1))) : ENTITIES[e] ?? all))
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();

function readFaq(repoDir) {
  const html = readIf(path.join(repoDir, SITE, 'details.html')) ?? '';
  const section = /<section\b[^>]*\sid="faq"[\s\S]*?<\/section>/.exec(html)?.[0] ?? '';
  return [...section.matchAll(/<details\b[^>]*>\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/g)]
    .map((x) => ({ k: 'Question', t: plain(x[1]), d: plain(x[2]), u: 'details.html#faq' }));
}

export async function model(repoDir) {
  const { partCard } = await import(pathToFileURL(path.join(repoDir, 'sync', 'lib', 'display.mjs')).href);
  const entries = readCatalog(repoDir);
  const byId = new Map(entries.map((e) => [e.id, e]));
  const pitches = readPitches(repoDir);
  const line = (card, label) => (card.split('\n').find((l) => l.startsWith(`${label}: `)) ?? '').slice(label.length + 2);
  const toPart = (e) => {
    const foot = footprint(repoDir, e, byId);
    const card = partCard(e);
    return {
      id: e.id, title: e.title, group: e.question, level: e.level, parent: e.parent ?? null, use: e.always_on || foot.settings.some((k) => k !== 'permissions') ? 'auto' : 'you', trigger: e.use_when,
      summary: e.card.what, when: e.card.when, gain: e.card.gain, use_cases: e.card.example ? [e.card.example] : [],
      affects: affects(foot), cost: line(card, 'Cost'), needs: foot.needs.join(', '),
      tokens_always_on: e.card.cost.tokens_always_on.value, tokens_on_use: e.card.cost.tokens_on_use.value,
      pitch: pitches[e.id] ?? null, card: e.card,
      needs_raw: e.needs ?? [], default_ticked: e.default_ticked === true, adds: addsText(repoDir, e),
    };
  };
  const parts = entries.map(toPart);
  const hidden = readCatalog(repoDir, true).filter(hiddenFromSite).map(toPart);
  const flags = loadStory(repoDir).flags;
  const sum = (list) => (list.some((p) => p.tokens_always_on != null) ? list.reduce((n, p) => n + (p.tokens_always_on ?? 0), 0) : null);
  const rec = parts.filter((p) => p.level === 'recommended');
  const stats = { parts: parts.length, recommended: rec.length, 'tokens-recommended': sum(rec), 'tokens-all': sum(parts), questions: readQuestions(repoDir).length };
  return { parts, hidden, flags, faq: readFaq(repoDir), questions: readQuestions(repoDir), stats, groups: GROUPS.filter((g) => parts.some((p) => p.group === g)) };
}

export function flagsHtml(flags) {
  return ['<ul class="flags">', ...(Array.isArray(flags) ? flags : []).map((f) => `<li class="flag" data-flag="${esc(f.flag)}"><code class="flag__name measured">${esc(f.flag)}</code><span class="flag__does">${esc(f.does)}</span></li>`), '</ul>'].join('\n');
}

function placeOf(p, titles) {
  if (titles.has(p.group)) return { k: titles.get(p.group), u: `details.html#part-${p.id}` };
  if (p.level === 'core') return { k: 'Always installed', u: 'details.html#pack' };
  return { k: p.default_ticked ? 'On by default' : 'Optional', u: 'details.html#always-on' };
}

function findHtml(m) {
  const titles = new Map(m.questions.map((q) => [q.id, q.title]));
  const list = [
    ...m.faq,
    ...(Array.isArray(m.flags) ? m.flags : []).map((f) => ({ k: 'Flag', t: f.flag, d: f.does, u: '#flags' })),
    ...[...m.parts, ...m.hidden].map((p) => ({ ...placeOf(p, titles), t: p.title, d: p.pitch || p.summary, x: p.when })),
  ];
  return `<script type="application/json" id="find-data">${JSON.stringify(list).replace(/</g, '\\u003c')}</script>`;
}

const CODE = new RegExp([
  '(?<![\\w-])-(?:away|back|nc|rc|pn|d|w|q|a|p|m|o)(?![\\w-])',
  '(?<![\\w/.<@-])(?:~/|[\\w.-]+/)(?:[^\\s,;()]*[\\w>/])?',
  '(?<![\\w.-])[\\w-]+\\.(?:json|md)(?![\\w])',
  '(?<![\\w/])/[a-z][\\w-]*(?![\\w/])',
].join('|'), 'g');
const typo = (t) => esc(t.replace(/(\w)'(\w)/g, '$1’$2').replace(/"([^"]*)"/g, '“$1”'));
const rich = (s) => {
  let out = '';
  let last = 0;
  for (const m of String(s).matchAll(CODE)) {
    out += `${typo(String(s).slice(last, m.index))}<code>${esc(m[0])}</code>`;
    last = m.index + m[0].length;
  }
  return out + typo(String(s).slice(last));
};

const REC = '<span class="rec">Recommended</span>';
const fact = (label, body) => `<div><dt>${label}</dt><dd>${body}</dd></div>`;
const bare = (s) => String(s).trim().replace(/\.$/, '');

function costLine(k = {}) {
  const bits = [];
  if (k.disk) bits.push(`Disk: ${rich(bare(k.disk))}`);
  if (k.installs?.length) bits.push(`Installs: ${k.installs.map((i) => rich(bare(i))).join(', ')}`);
  if (k.network && (!/^None/.test(k.network) || /except/.test(k.network))) bits.push(`Network: ${rich(bare(k.network))}`);
  if (k.writes_to_projects?.length) bits.push(`Writes to projects: ${k.writes_to_projects.map((w) => rich(bare(w))).join('; ')}`);
  return bits.length ? `<div class="facts__cost"><dt>What it costs</dt><dd>${bits.join('. ')}.</dd></div>` : '';
}

function partBlock(p, parts, child) {
  const c = p.card ?? {};
  const kids = parts.filter((x) => x.parent === p.id);
  const rows = [
    c.what && fact('What it is', rich(c.what)),
    c.when && fact('When you need it', rich(c.when)),
    c.gain && fact('What you gain', rich(c.gain)),
    c.example && fact('Example', rich(c.example)),
    costLine(c.cost),
  ].filter(Boolean).join('\n');
  return [
    `<section class="pb${child ? ' pb--child' : ''}" id="part-${esc(p.id)}" aria-labelledby="pt-${esc(p.id)}">`,
    `<div class="pb__head"><h4 class="pb__t" id="pt-${esc(p.id)}">${esc(p.title)}</h4>${p.level === 'recommended' ? REC : ''}${PACK_LEVEL.has(p.id) ? `<span class="pb__level">${PACK_LEVEL.get(p.id)}</span>` : ''}</div>`,
    p.pitch ? `<p class="pb__pitch">${rich(p.pitch)}</p>` : '',
    `<dl class="facts">\n${rows}\n</dl>`,
    ...kids.map((x) => partBlock(x, parts, true)),
    '</section>',
  ].filter(Boolean).join('\n');
}

function questionCard(q, parts) {
  const mine = parts.filter((p) => p.group === q.id);
  const top = mine.filter((p) => !p.parent);
  const rec = mine.some((p) => p.level === 'recommended');
  return [
    `<article class="card" id="card-${esc(q.id)}" data-card>`,
    '<div class="card__head">',
    `<div class="card__top"><h3 class="card__h"><button class="card__btn" type="button" aria-expanded="true" aria-controls="panel-${esc(q.id)}"><span class="card__title">${esc(q.title)}</span></button></h3>${rec ? REC : ''}</div>`,
    `<p class="card__intro">${rich(q.intro ?? '')}</p>`,
    '<span class="card__chev" aria-hidden="true"></span>',
    '</div>',
    `<div class="card__panel" id="panel-${esc(q.id)}">`,
    top.map((p) => partBlock(p, parts, false)).join('\n'),
    '</div>',
    '</article>',
  ].join('\n');
}

export function choicesHtml(m) {
  return `<div class="cards">\n${m.questions.map((q) => questionCard(q, m.parts)).join('\n')}\n</div>`;
}

const NOT_MEASURED = 'token cost not measured yet';
const NOTHING_WRITTEN = 'a check only, nothing written unless you agree';
const forWindows = (p) => (p.needs_raw ?? []).includes('windows');

function packItem(p, href) {
  const name = href ? `<a class="pack__name" href="${href}">${esc(p.title)}</a>` : `<span class="pack__name">${esc(p.title)}</span>`;
  const os = forWindows(p) ? '<span class="pack__os"> (Windows only)</span>' : '';
  const tokens = p.tokens_always_on == null ? NOT_MEASURED : p.tokens_always_on === 0 ? 'nothing in every session' : `~${num(p.tokens_always_on)} tokens per session (estimated)`;
  return [
    '<li class="pack__item">',
    `<div class="pack__main">${name}${os}<span class="pack__pitch">${rich(p.pitch || p.card?.what || '')}</span></div>`,
    `<div class="pack__meta"><span>Adds: ${esc(p.adds ?? NOTHING_WRITTEN)}</span><span>${tokens}</span></div>`,
    '</li>',
  ].join('\n');
}

export function packHtml(m) {
  const hidden = m.hidden ?? [];
  const shown = new Set(m.questions.map((q) => q.id));
  const inOrder = m.questions.flatMap((q) => m.parts.filter((p) => p.group === q.id));
  const core = [...m.parts.filter((p) => p.level === 'core'), ...hidden.filter((p) => p.level === 'core')];
  const ordered = [...inOrder, ...m.parts.filter((p) => !shown.has(p.group)), ...hidden.filter((p) => !inOrder.includes(p))];
  const recommended = ordered.filter((p) => p.level === 'recommended');
  const onByDefault = ordered.filter((p) => p.level === 'optional' && p.default_ticked);
  const all = [...core, ...recommended, ...onByDefault];
  const href = (p) => (hidden.includes(p) ? null : p.level === 'core' ? '#always-on' : shown.has(p.group) ? `#part-${esc(p.id)}` : null);
  const group = (title, list) => (list.length ? [`<h3 class="pack__group">${title}</h3>`, '<ul class="pack__list">', ...list.map((p) => packItem(p, href(p))), '</ul>'] : []);
  const windows = all.filter(forWindows).length;
  const everywhere = all.length - windows;
  const measured = all.filter((p) => p.tokens_always_on != null);
  return [
    '<div class="pack" aria-labelledby="pack-h">',
    '<h2 id="pack-h">What Recommended installs</h2>',
    `<p class="pack__lead">Pick &ldquo;Recommended&rdquo; and you get these ${count(everywhere, 'part', 'parts')}${windows ? ` (${everywhere + windows} on Windows)` : ''}. Each line says what it does, what it adds to your Claude Code folder, and its estimated cost in every session.</p>`,
    ...group('Always installed', core),
    ...group('Base', recommended.filter((p) => !inPack(p))),
    ...Object.values(PACKS).flatMap((k) => group(`${esc(k.header)}: Minimum`, recommended.filter((p) => k.minimum.includes(p.id)))),
    ...group('On by default', onByDefault),
    measured.length ? `<p class="pack__total">Together: about ${num(measured.reduce((s, p) => s + p.tokens_always_on, 0))} tokens in every session (estimated).</p>` : '',
    `<p class="pack__more">Everything else is optional: see the <a href="#choices">${count(m.questions.length, 'choice', 'choices')}</a> below.</p>`,
    '</div>',
  ].filter(Boolean).join('\n');
}

const partLink = (p) => `<a href="details.html#${p.level === 'core' ? 'always-on' : `part-${esc(p.id)}`}">${esc(p.title)}</a>`;
const tokensOf = (list) => list.reduce((n, p) => n + (p.tokens_always_on ?? 0), 0);

export function baseHtml(m, onCards = new Set()) {
  const list = m.parts.filter((p) => p.level === 'core' || (p.level === 'recommended' && !inPack(p)));
  if (!list.length) return '';
  const rest = list.filter((p) => !onCards.has(p.id));
  const also = rest.length ? `Also included: ${rest.map(partLink).join(', ')}. ` : '';
  return `<p class="packs__also">${also}All of it is about ${num(tokensOf(list))} tokens in every session (estimated).</p>`;
}

export function extrasHtml(m) {
  const shown = new Set(m.questions.map((q) => q.id));
  const n = m.parts.filter((p) => shown.has(p.group) && p.level === 'optional' && !inPack(p)).length;
  return n ? `<p class="packs__also">${count(n, 'extra is', 'extras are')} up to you, one by one: <a href="details.html#choices">see what&rsquo;s inside</a>.</p>` : '';
}

export function packsHtml(m) {
  const shown = new Set(m.questions.map((q) => q.id));
  const byId = new Map(m.parts.filter((p) => shown.has(p.group)).map((p) => [p.id, p]));
  const pick = (ids) => ids.map((id) => byId.get(id)).filter(Boolean);
  const cost = (list) => (list.some((p) => p.tokens_always_on == null) ? null : num(tokensOf(list)));
  const toolCost = (p) => (p.tokens_always_on ? `about ${num(p.tokens_always_on)} tokens in every session` : rich(bare(p.card.cost.disk).replace(/^About/, 'about')));
  const panels = Object.values(PACKS).filter((p) => p.minimum.every((id) => byId.has(id))).map((p) => {
    const min = pick(p.minimum);
    const more = pick(p.full);
    const tools = pick(p.tools);
    const deeper = more.filter((t) => p.minimum.includes(t.parent)).map((t) => `<a href="details.html#part-${esc(t.id)}">${esc(bare(t.pitch || t.card.what))}</a>. `).join('');
    const names = more.filter((t) => !p.minimum.includes(t.parent)).map(partLink).join(', ');
    const low = cost(min);
    const high = cost([...min, ...more]);
    return [
      `<article class="packs__row"><div class="packs__name"><h3>${esc(p.header)}</h3><p class="packs__cost">Minimum ${low ? `${low} tokens` : 'not measured yet'}${more.length ? `, Full ${high ?? 'not measured yet'}` : ''}</p></div>`,
      `<div><h4 class="packs__level">Minimum</h4><ul class="packs__list" role="list">${min.map((t) => `<li>${partLink(t)}<span>${rich(t.pitch || t.card.what)}</span></li>`).join('')}</ul></div>`,
      more.length ? `<div class="packs__full"><h4 class="packs__level">Full adds</h4><p>${deeper}${deeper && names ? 'Also ' : ''}${names}${names ? '.' : ''}</p>` : '',
      more.length && tools.length ? `<p>Outside tools, each only after its own yes: ${tools.map((t) => `${partLink(t)} (${toolCost(t)})`).join(', ')}.</p>` : '',
      more.length ? '</div>' : '',
      '</article>',
    ].filter(Boolean).join('\n');
  });
  return panels.length ? `<div class="packs">\n${panels.join('\n')}\n</div>` : '';
}

const FALLBACK_PAGE =`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>claude-manners</title>
<!-- site:css -->
</head>
<body>
<main>
<h1><!-- site:stat:parts --> parts</h1>
<section id="choices"><!-- site:choices --></section>
<section id="flags-list"><!-- site:flags --></section>
</main>
<!-- site:js -->
</body>
</html>
`;
const CSS_FILES = ['tokens.css', 'base.css', 'page.css'];
const JS_FILES = ['guide.js', 'film.js'];

export const PAGES = [['page.html', 'index.html'], ['details.html', 'details.html']];

function renderPage(m, repoDir, template) {
  const dir = path.join(repoDir, SITE);
  let html = readIf(path.join(dir, template)) ?? FALLBACK_PAGE;
  const css = CSS_FILES.map((f) => (readIf(path.join(dir, f)) ?? '').trim()).filter(Boolean).join('\n');
  const js = JS_FILES.map((f) => readIf(path.join(dir, f))).filter(Boolean).map((s) => `(() => {\n${s.trim()}\n})();`).join('\n');
  const fill = {
    'site:css': css ? `<style>\n${css}\n</style>` : '',
    'site:js': js ? `<script>\n${js}\n</script>` : '',
    'site:choices': choicesHtml(m),
    'site:pack': packHtml(m),
    'site:base': baseHtml(m, new Set([...html.matchAll(/href="details\.html#part-([\w-]+)"/g)].map((x) => x[1]))),
    'site:packs': packsHtml(m),
    'site:extras': extrasHtml(m),
    'site:flags': flagsHtml(m.flags),
    'site:find': findHtml(m),
  };
  for (const [k, v] of Object.entries(m.stats)) fill[`site:stat:${k}`] = v === null ? 'not measured' : num(v).replace(/,/g, '<span class="num-sep">,</span>');
  html = html.replace(/<!-- (site:[a-z:-]+) -->/g, (all, key) => (key in fill ? fill[key] : all));
  return html.replace(/\r\n/g, '\n');
}

export async function render(repoDir, template = 'page.html') {
  return renderPage(await model(repoDir), repoDir, template);
}

export async function renderAll(repoDir) {
  const m = await model(repoDir);
  return Object.fromEntries(PAGES.map(([template, out]) => [out, renderPage(m, repoDir, template)]));
}

const REQUIRED = ['page.html', 'details.html', 'tokens.css', 'base.css', 'page.css', 'guide.js', 'film.js', 'story.json'];
const VENDOR = ['gsap.min.js', 'MotionPathPlugin.min.js'];
const MARKERS = { 'page.html': ['css', 'js', 'base', 'packs', 'extras', 'flags', 'find'], 'details.html': ['css', 'js', 'choices', 'pack', 'flags'] };
const DASH = new RegExp(`[${String.fromCharCode(0x2014)}${String.fromCharCode(0x2013)}]`);

function coreFlags(repoDir) {
  const raw = readIf(path.join(repoDir, 'payload', 'core', 'core.md'));
  if (raw === null) return null;
  const section = raw.split(/^## /m).find((s) => s.startsWith('Flags\n')) ?? '';
  return uniq([...section.matchAll(/^- `(-[a-z]+)`/gm)].map((x) => x[1]));
}

export async function problems(repoDir) {
  const dir = path.join(repoDir, SITE);
  const out = REQUIRED.filter((f) => !fs.existsSync(path.join(dir, f))).map((f) => `missing owner/site/${f}`);
  if (fs.existsSync(path.join(dir, 'story.json'))) {
    let parsed = null;
    try { parsed = JSON.parse(readIf(path.join(dir, 'story.json'))); } catch { parsed = null; }
    if (parsed && typeof parsed === 'object') out.push(...validateStory(loadStory(repoDir)));
    else out.push('story.json: not valid JSON');
  }
  for (const [name, keys] of Object.entries(MARKERS)) {
    const template = readIf(path.join(dir, name));
    if (template === null) continue;
    for (const k of keys) if (!template.includes(`<!-- site:${k} -->`)) out.push(`${name}: missing marker <!-- site:${k} -->`);
    if (name === 'page.html') for (const f of VENDOR) if (!template.includes(`<script src="vendor/${f}"></script>`)) out.push(`page.html: missing script vendor/${f}`);
  }
  const m = await model(repoDir);
  const nFlags = Array.isArray(m.flags) ? m.flags.length : 0;
  if (nFlags < 8) out.push(`only ${nFlags} flags parsed from the flags part (need 8 or more)`);
  const core = coreFlags(repoDir);
  if (core) {
    const told = (Array.isArray(m.flags) ? m.flags : []).map((f) => f?.flag);
    for (const f of core) if (!told.includes(f)) out.push(`flag ${f} is in core.md but not in story.json`);
    for (const f of told) if (!core.includes(f)) out.push(`flag ${f} is in story.json but not in core.md`);
  }
  for (const f of VENDOR) if (!fs.existsSync(path.join(repoDir, 'docs', 'vendor', f))) out.push(`missing docs/vendor/${f}`);
  const pages = await renderAll(repoDir);
  for (const k of uniq(Object.values(pages).flatMap((h) => h.match(/<!-- (?:site|include):[\s\S]*?-->/g) ?? []))) out.push(`marker left in the page: ${k}`);
  const idsOf = (h) => new Set([...h.matchAll(/\sid="([^"]*)"/g)].map((x) => x[1]));
  const ids = { 'index.html': idsOf(pages['index.html']), 'details.html': idsOf(pages['details.html']) };
  for (const [file, h] of Object.entries(pages)) {
    for (const link of uniq([...h.matchAll(/(?:href=|"u":)"(?:\.\/)?(index\.html|details\.html)?(?:\?[^"#]*)?#([^"]+)"/g)].map((x) => `${x[1] ?? ''}#${x[2]}`))) {
      const [page, id] = link.split('#');
      if (!ids[page || file].has(id)) out.push(`broken link ${link}`);
    }
  }
  const shown = new Set(m.questions.map((q) => q.id));
  for (const p of m.parts) {
    if (!shown.has(p.group)) continue;
    if (pages['details.html'].split(`id="part-${esc(p.id)}"`).length - 1 !== 1) out.push(`part missing from the page: ${p.id}`);
  }
  for (const [file, h] of Object.entries(pages)) h.split('\n').forEach((l, i) => { if (DASH.test(l)) out.push(`em or en dash on line ${i + 1} of ${file}`); });
  return uniq(out);
}

async function main(argv) {
  let repoDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  let out = null;
  let check = false;
  let strict = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--repo') repoDir = path.resolve(argv[++i]);
    else if (argv[i] === '--out') out = path.resolve(argv[++i]);
    else if (argv[i] === '--check') check = true;
    else if (argv[i] === '--strict') strict = true;
    else { console.error('usage: build-site.mjs [--out folder] [--check] [--strict] [--repo dir]'); return 2; }
  }
  const folder = out ?? path.join(repoDir, OUT);
  const pages = await renderAll(repoDir);
  const errs = strict || check || !out ? await problems(repoDir) : [];
  for (const e of errs) console.error(e);
  if (check) {
    const same = Object.entries(pages).every(([file, html]) => readIf(path.join(folder, file)) === html);
    console.log(same ? 'guide page is up to date' : 'guide page is out of date (run: node owner/build-site.mjs)');
    return same && !errs.length ? 0 : 1;
  }
  if (errs.length) return 1;
  fs.mkdirSync(folder, { recursive: true });
  for (const [file, html] of Object.entries(pages)) {
    fs.writeFileSync(path.join(folder, file), html);
    console.log(`wrote ${path.join(folder, file)} (${html.length} characters)`);
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(await main(process.argv.slice(2)));
