import fs from 'node:fs';
import path from 'node:path';
import { destAllowed } from './layout.mjs';
import { lsTree, showFileAt } from './repo.mjs';

export const NEEDS_RE = /^(windows|macos|linux|second-profile|memohopper-connected|fable-access|haiku-access|part:[a-z0-9-]+|plugin:[a-z0-9-]+|cmd:[a-z0-9.-]+|claude>=[0-9.]+)$/;

export const QUESTION_IDS = ['planning', 'long-sessions', 'behavior', 'code', 'design', 'security', 'extra-abilities', 'terminal-look', 'sessions', 'cc-settings', 'your-setup'];

export const PART_QUESTIONS = {
  core: ['core', 'sync-engine', 'compact-window'],
  outside: ['update-check', 'contribute'],
  planning: ['skill-clarify', 'habit-plan-mode', 'orchestration'],
  'long-sessions': ['compact-recovery', 'compact-summary', 'handoff'],
  behavior: ['style-short', 'tidy', 'away-mode', 'bypass-mode', 'skill-plain-writing', 'style-no-dashes', 'habit-use-skills', 'skill-research'],
  code: ['skill-code', 'skill-code-full', 'skill-systematic-debugging', 'skill-test-driven-development', 'skill-pr-description'],
  design: ['skill-ui-craft', 'skill-ui-craft-full', 'skill-readable-pages', 'skill-real-design', 'skill-design-md'],
  'extra-abilities': ['plugin-playwright', 'skill-video-analysis', 'skill-liteparse'],
  'terminal-look': ['status-line', 'jq', 'fullscreen', 'session-names'],
  sessions: ['inbound-sessions', 'remote-control'],
  'cc-settings': ['setting-utf8', 'setting-no-cron', 'setting-transcript-days', 'setting-worktree-fresh', 'skill-overrides'],
  'your-setup': ['two-accounts', 'memohopper'],
  security: ['skill-security', 'skill-security-full', 'plugin-claude-security', 'tool-skillspector'],
};

export const PART_IDS = new Set(Object.values(PART_QUESTIONS).flat());

export const PACKS = {
  behavior: {
    question: 'behavior', header: 'Behavior',
    minimum: ['style-short', 'tidy', 'away-mode'],
    full: ['skill-plain-writing', 'style-no-dashes', 'habit-use-skills', 'skill-research'],
    tools: [],
    text: 'How should Claude talk and work? Minimum: short answers, cleanup after a task, and work that goes on while you are away. Full adds plain writing, no long dashes, your skills used unasked, and research with sources.',
  },
  code: {
    question: 'code', header: 'Code',
    minimum: ['skill-code'],
    full: ['skill-code-full', 'skill-test-driven-development', 'skill-pr-description'],
    tools: [],
    text: 'How much help with code? Minimum: follow the project\'s style, reuse what exists, test what changed and check before done. Full adds safe refactoring, what to test, test-first work, a deep review offered once, and pull request texts.',
  },
  ui: {
    question: 'design', header: 'UI/UX',
    minimum: ['skill-ui-craft'],
    full: ['skill-ui-craft-full', 'skill-readable-pages', 'skill-real-design', 'skill-design-md'],
    tools: [],
    text: 'How much UI/UX help? Minimum: the core design rules. Full adds guides for each kind of screen, Readable pages, Real Design and Design MD.',
  },
  security: {
    question: 'security', header: 'Security',
    minimum: ['skill-security'],
    full: ['skill-security-full'],
    tools: ['plugin-claude-security', 'tool-skillspector'],
    text: 'How much security help for the apps you build? Minimum: 13 checks for the worst holes. Full adds 10 more, a deeper check of a whole app, a check of skills before you install them, and two outside tools, each after its own yes.',
  },
};
export const packChoices = (p) => ({ none: [], minimum: p.minimum, full: [...p.minimum, ...p.full, ...p.tools] });

const KEYS = ['id', 'title', 'question', 'parent', 'level', 'default_ticked', 'condition', 'card', 'use_when', 'always_on', 'needs', 'files', 'settings', 'mcp', 'plugins', 'values', 'user_steps', 'machine_steps', 'verify', 'license'];
const OPTIONAL = ['condition'];
const REMOVED = ['group', 'summary', 'benefit', 'solves', 'use_cases', 'details', 'use', 'trigger', 'rules', 'drop_settings', 'quality', 'risk', 'ask_alone', 'cost_note', 'tokens_always_on', 'tokens_on_use'];
const LEVELS = ['core', 'recommended', 'optional'];
const MODES = ['managed', 'rendered', 'seed'];
const HOWS = ['measured /context', 'estimated chars/2.6', 'estimated chars/4', 'not measured yet'];
const CARD_KEYS = ['what', 'when', 'gain', 'cost', 'example'];
const COST_KEYS = ['tokens_always_on', 'tokens_on_use', 'disk', 'installs', 'network', 'writes_to_projects'];
const VALUE_KEYS = ['key', 'type', 'default', 'ask', 'target', 'min', 'max', 'whole', 'silent', 'detect_dirs'];
const VALUE_OPTIONAL = ['min', 'max', 'whole', 'silent', 'detect_dirs'];
const VALUE_TYPES = ['string', 'number', 'list'];
const QUESTION_KEYS = ['id', 'title', 'order', 'kind', 'intro', 'condition'];
const KINDS = ['yes-no', 'multi', 'one-of'];
const TICKED = ['setting-utf8', 'update-check', 'orchestration'];
const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const VALUE_KEY_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const POINTER_RE = /^(\/([^/~]|~[01])+)+$/;
const DASH_RE = new RegExp('[' + String.fromCharCode(0x2014) + String.fromCharCode(0x2013) + ']');

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.length > 0;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const normDest = (d) => d.replace(/\\/g, '/').replace(/\/+$/, '');

function sameKeys(obj, keys) {
  const k = Object.keys(obj);
  return k.length === keys.length && keys.every((x, i) => k[i] === x);
}

function strList(e, key, errs) {
  if (!Array.isArray(e[key])) { errs.push(`${key}: must be an array`); return false; }
  e[key].forEach((v, i) => { if (!isStr(v)) errs.push(`${key}[${i}]: must be a non-empty string`); });
  return true;
}

function shortText(v, label, max, errs) {
  if (!isStr(v)) errs.push(`${label}: must be a non-empty string`);
  else if (v.length > max) errs.push(`${label}: ${v.length} characters, max ${max}`);
}

function shortList(v, label, maxItems, max, errs) {
  if (!Array.isArray(v)) { errs.push(`${label}: must be an array`); return; }
  if (v.length > maxItems) errs.push(`${label}: ${v.length} items, max ${maxItems}`);
  v.forEach((s, i) => shortText(s, `${label}[${i}]`, max, errs));
}

function tokens(t, label, errs) {
  if (!isObj(t) || !sameKeys(t, ['value', 'how'])) { errs.push(`${label}: keys must be value, how`); return; }
  if (!(t.value === null || isNum(t.value))) errs.push(`${label}.value: must be a number or null`);
  if (!HOWS.includes(t.how)) errs.push(`${label}.how: must be one of ${HOWS.join(', ')}`);
  else if (t.value === null && t.how !== 'not measured yet') errs.push(`${label}.how: must be "not measured yet" when value is null`);
}

function card(c, errs) {
  if (!isObj(c) || !sameKeys(c, CARD_KEYS)) { errs.push(`card: keys must be ${CARD_KEYS.join(', ')}`); return; }
  for (const k of ['what', 'when', 'gain']) shortText(c[k], `card.${k}`, 160, errs);
  if (c.example !== null) shortText(c.example, 'card.example', 320, errs);
  const cost = c.cost;
  if (!isObj(cost) || !sameKeys(cost, COST_KEYS)) { errs.push(`card.cost: keys must be ${COST_KEYS.join(', ')}`); return; }
  tokens(cost.tokens_always_on, 'card.cost.tokens_always_on', errs);
  tokens(cost.tokens_on_use, 'card.cost.tokens_on_use', errs);
  shortText(cost.disk, 'card.cost.disk', 100, errs);
  shortList(cost.installs, 'card.cost.installs', 6, 60, errs);
  shortText(cost.network, 'card.cost.network', 100, errs);
  shortList(cost.writes_to_projects, 'card.cost.writes_to_projects', 6, 80, errs);
}

const relSrc = (s) => !(/^([A-Za-z]:|[\\/])/.test(s) || s.split(/[\\/]/).includes('..'));

function renderedDest(entry, dest) {
  if (!Array.isArray(entry.files)) return false;
  const d = normDest(dest);
  return entry.files.some((f) => isObj(f) && f.mode === 'rendered' && isStr(f.dest) && (d === normDest(f.dest) || d.startsWith(normDest(f.dest) + '/')));
}

function valueTarget(entry, v, at, errs) {
  const t = v.target;
  if (!isObj(t)) { errs.push(`${at}.target: must be an object`); return; }
  if (sameKeys(t, ['file']) || sameKeys(t, ['file', 'frontmatter'])) {
    if (!isStr(t.file) || !destAllowed(t.file)) errs.push(`${at}.target.file: must be an allowed dest path`);
    else if (!renderedDest(entry, t.file)) errs.push(`${at}.target.file: must be the dest of a rendered files entry or lie inside one`);
    if ('frontmatter' in t && !isStr(t.frontmatter)) errs.push(`${at}.target.frontmatter: must be a non-empty string`);
  } else if (sameKeys(t, ['setting']) || sameKeys(t, ['setting', 'map_to'])) {
    if (!isStr(t.setting) || !POINTER_RE.test(t.setting)) errs.push(`${at}.target.setting: must be a JSON pointer starting with "/"`);
    else if (t.setting.startsWith('/hooks') || t.setting.startsWith('/statusLine')) errs.push(`${at}.target.setting: must not start with /hooks or /statusLine`);
    if ('map_to' in t) {
      if (!isStr(t.map_to)) errs.push(`${at}.target.map_to: must be a non-empty string`);
      if (v.type !== 'list') errs.push(`${at}.target.map_to: allowed only when type is list`);
    }
  } else if (sameKeys(t, ['always_on'])) {
    if (t.always_on !== true) errs.push(`${at}.target.always_on: must be true`);
    if (entry.always_on === null) errs.push(`${at}.target.always_on: the part has no always_on file`);
  } else errs.push(`${at}.target: must be { file, [frontmatter] }, { setting, [map_to] } or { always_on: true }`);
}

function valueDefault(v, at, errs) {
  if (v.type === 'string') {
    if (typeof v.default !== 'string') errs.push(`${at}.default: must be a string`);
  } else if (v.type === 'number') {
    if (!isNum(v.default)) errs.push(`${at}.default: must be a finite number`);
    else {
      if (isNum(v.min) && v.default < v.min) errs.push(`${at}.default: below min`);
      if (isNum(v.max) && v.default > v.max) errs.push(`${at}.default: above max`);
      if (v.whole === true && !Number.isInteger(v.default)) errs.push(`${at}.default: must be a whole number`);
    }
  } else if (!Array.isArray(v.default) || v.default.some((s) => !isStr(s))) errs.push(`${at}.default: must be a list of non-empty strings`);
}

function values(entry, errs) {
  if (!Array.isArray(entry.values)) { errs.push('values: must be an array'); return; }
  const seen = new Map();
  entry.values.forEach((v, i) => {
    const at = `values[${i}]`;
    if (!isObj(v)) { errs.push(`${at}: must be an object`); return; }
    if (!sameKeys(v, VALUE_KEYS.filter((k) => !VALUE_OPTIONAL.includes(k) || k in v))) { errs.push(`${at}: keys must be key, type, default, ask, target, [min], [max], [whole], [silent], [detect_dirs] in this order`); return; }
    if (!isStr(v.key) || !VALUE_KEY_RE.test(v.key)) errs.push(`${at}.key: must be letters, digits and underscores, not starting with a digit`);
    if (!VALUE_TYPES.includes(v.type)) { errs.push(`${at}.type: must be one of ${VALUE_TYPES.join(', ')}`); return; }
    if (!isStr(v.ask)) errs.push(`${at}.ask: must be a non-empty string`);
    for (const k of ['min', 'max']) {
      if (!(k in v)) continue;
      if (v.type !== 'number') errs.push(`${at}.${k}: allowed only when type is number`);
      else if (!isNum(v[k])) errs.push(`${at}.${k}: must be a finite number`);
    }
    if ('whole' in v) {
      if (v.type !== 'number') errs.push(`${at}.whole: allowed only when type is number`);
      else if (typeof v.whole !== 'boolean') errs.push(`${at}.whole: must be true or false`);
    }
    if ('silent' in v && typeof v.silent !== 'boolean') errs.push(`${at}.silent: must be true or false`);
    if ('detect_dirs' in v) {
      if (v.type !== 'string') errs.push(`${at}.detect_dirs: allowed only when type is string`);
      else if (!Array.isArray(v.detect_dirs) || !v.detect_dirs.length || v.detect_dirs.some((d) => !isStr(d) || !relSrc(d))) errs.push(`${at}.detect_dirs: must be a non-empty list of relative folder paths`);
    }
    if (isNum(v.min) && isNum(v.max) && v.min > v.max) errs.push(`${at}: min is greater than max`);
    valueDefault(v, at, errs);
    valueTarget(entry, v, at, errs);
    const prev = seen.get(v.key);
    if (prev && (prev.type !== v.type || JSON.stringify(prev.default) !== JSON.stringify(v.default))) errs.push(`${at}.key: "${v.key}" is defined twice with a different type or default`);
    else if (!prev) seen.set(v.key, v);
  });
}

function machineSteps(entry, errs) {
  if (!Array.isArray(entry.machine_steps)) { errs.push('machine_steps: must be an array'); return; }
  entry.machine_steps.forEach((s, i) => {
    if (!isObj(s) || !sameKeys(s, ['run', 'undo', 'ask', ...('skip_if' in s ? ['skip_if'] : [])])) { errs.push(`machine_steps[${i}]: keys must be run, undo, ask, [skip_if]`); return; }
    for (const k of ['run', 'undo', 'ask']) if (!isStr(s[k])) errs.push(`machine_steps[${i}].${k}: must be a non-empty string`);
    if ('skip_if' in s && !(isStr(s.skip_if) && /^cmd:[a-z0-9.-]+$/.test(s.skip_if))) errs.push(`machine_steps[${i}].skip_if: must be cmd:<exe>`);
  });
}

export function validateEntry(entry, allIds) {
  const errs = [];
  if (!isObj(entry)) return ['entry must be an object'];
  const ids = allIds instanceof Set ? allIds : new Set(allIds instanceof Map ? allIds.keys() : allIds || []);
  const keys = Object.keys(entry);
  const want = KEYS.filter((k) => !OPTIONAL.includes(k) || k in entry);
  const missing = want.filter((k) => !keys.includes(k));
  const removed = keys.filter((k) => REMOVED.includes(k));
  const extra = keys.filter((k) => !want.includes(k) && !REMOVED.includes(k));
  if (missing.length) errs.push(`missing keys: ${missing.join(', ')}`);
  if (removed.length) errs.push(`removed v1 keys: ${removed.join(', ')}`);
  if (extra.length) errs.push(`unknown keys: ${extra.join(', ')}`);
  if (!missing.length && !removed.length && !extra.length && !sameKeys(entry, want)) errs.push(`keys out of order, expected: ${want.join(', ')}`);

  if (!isStr(entry.id) || !ID_RE.test(entry.id)) errs.push('id: must be kebab-case');
  else if (!PART_IDS.has(entry.id)) errs.push(`id: "${entry.id}" is not a known part id`);
  shortText(entry.title, 'title', 60, errs);

  const questions = [...QUESTION_IDS, 'core', 'outside'];
  if (!questions.includes(entry.question)) errs.push(`question: must be one of ${questions.join(', ')}`);
  else if (!(PART_QUESTIONS[entry.question] || []).includes(entry.id)) errs.push(`question: "${entry.id}" is not listed under "${entry.question}"`);

  if (entry.parent !== null && (!isStr(entry.parent) || !ID_RE.test(entry.parent))) errs.push('parent: must be null or a part id');
  else if (entry.parent !== null && entry.parent === entry.id) errs.push('parent: refers to itself');

  if (!LEVELS.includes(entry.level)) errs.push(`level: must be one of ${LEVELS.join(', ')}`);
  else {
    if ((entry.level === 'core') !== (entry.question === 'core')) errs.push('level: core if and only if question is core');
    if (entry.id === 'bypass-mode' && entry.level === 'recommended') errs.push('level: bypass-mode must not be recommended');
  }

  if (typeof entry.default_ticked !== 'boolean') errs.push('default_ticked: must be true or false');
  else if (entry.default_ticked && !TICKED.includes(entry.id)) errs.push(`default_ticked: true is allowed only for ${TICKED.join(', ')}`);

  if ('condition' in entry && entry.condition !== null) {
    shortText(entry.condition, 'condition', 80, errs);
    if (typeof entry.condition === 'string' && /[\r\n]/.test(entry.condition)) errs.push('condition: must be one line');
  }

  card(entry.card, errs);

  shortText(entry.use_when, 'use_when', 200, errs);
  if (typeof entry.use_when === 'string' && /[\r\n]/.test(entry.use_when)) errs.push('use_when: must be one line');

  if (entry.always_on !== null && (!isStr(entry.always_on) || !relSrc(entry.always_on) || !entry.always_on.endsWith('.md'))) errs.push('always_on: must be null or a relative repo path to a .md file');

  if (strList(entry, 'needs', errs)) {
    for (const n of entry.needs) {
      if (typeof n !== 'string' || !n) continue;
      if (!NEEDS_RE.test(n)) { errs.push(`needs: "${n}" is not an allowed form`); continue; }
      if (n.startsWith('part:')) {
        const p = n.slice(5);
        if (p === entry.id) errs.push(`needs: "${n}" refers to itself`);
        else if (!ids.has(p)) errs.push(`needs: part "${p}" does not exist`);
      }
    }
  }

  if (!Array.isArray(entry.files)) errs.push('files: must be an array');
  else entry.files.forEach((f, i) => {
    if (!isObj(f) || !sameKeys(f, ['src', 'dest', 'mode'])) { errs.push(`files[${i}]: keys must be src, dest, mode`); return; }
    if (!isStr(f.src) || !relSrc(f.src)) errs.push(`files[${i}].src: must be a relative repo path`);
    if (!isStr(f.dest) || !destAllowed(f.dest)) errs.push(`files[${i}].dest: must be under claude-manners/ (not state or backups), skills/<name>/ or agents/<file>`);
    if (!MODES.includes(f.mode)) errs.push(`files[${i}].mode: must be one of ${MODES.join(', ')}`);
  });

  if (strList(entry, 'settings', errs)) entry.settings.forEach((v, i) => { if (isStr(v) && !(relSrc(v) && v.endsWith('.json'))) errs.push(`settings[${i}]: must be a relative repo path to a .json file`); });

  if (!Array.isArray(entry.mcp)) errs.push('mcp: must be an array');
  else entry.mcp.forEach((m, i) => {
    if (!isObj(m) || !sameKeys(m, ['name', 'config'])) errs.push(`mcp[${i}]: keys must be name, config`);
    else if (!isStr(m.name) || !isObj(m.config)) errs.push(`mcp[${i}]: name must be a string and config an object`);
  });

  if (!Array.isArray(entry.plugins)) errs.push('plugins: must be an array');
  else entry.plugins.forEach((p, i) => {
    if (!isObj(p) || !sameKeys(p, ['name', 'marketplace'])) errs.push(`plugins[${i}]: keys must be name, marketplace`);
    else if (!isStr(p.name) || !/^[^/\s]+\/[^/\s]+$/.test(p.marketplace || '')) errs.push(`plugins[${i}]: name must be a string and marketplace owner/repo`);
  });

  values(entry, errs);
  strList(entry, 'user_steps', errs);
  machineSteps(entry, errs);
  strList(entry, 'verify', errs);

  if (!(entry.license === null || isStr(entry.license))) errs.push('license: must be a string or null');

  if (DASH_RE.test(JSON.stringify(entry))) errs.push('contains an em or en dash');
  return errs;
}

export function validateQuestion(q) {
  const errs = [];
  if (!isObj(q)) return ['question must be an object'];
  if (!sameKeys(q, QUESTION_KEYS)) errs.push(`keys must be ${QUESTION_KEYS.join(', ')} in this order`);
  if (!QUESTION_IDS.includes(q.id)) errs.push(`id: must be one of ${QUESTION_IDS.join(', ')}`);
  shortText(q.title, 'title', 40, errs);
  if (!Number.isInteger(q.order) || q.order < 1 || q.order > QUESTION_IDS.length) errs.push(`order: must be a whole number from 1 to ${QUESTION_IDS.length}`);
  if (!KINDS.includes(q.kind)) errs.push(`kind: must be one of ${KINDS.join(', ')}`);
  shortText(q.intro, 'intro', 200, errs);
  if (q.condition !== null) shortText(q.condition, 'condition', 80, errs);
  if (DASH_RE.test(JSON.stringify(q))) errs.push('contains an em or en dash');
  return errs;
}

function readJsonFile(label, read) {
  try { return JSON.parse(read()); } catch (err) { throw new Error(`${label}: ${err.message}`); }
}

function buildCatalog(items) {
  const map = new Map();
  for (const { file, read } of items) {
    const e = readJsonFile(`catalog/${file}`, read);
    const want = file.replace(/\.json$/, '');
    if (!isObj(e) || e.id !== want) throw new Error(`catalog/${file}: id must equal the file name "${want}"`);
    map.set(e.id, e);
  }
  return map;
}

function buildQuestions(items) {
  const list = [];
  for (const { file, read } of items) {
    const label = `catalog/questions/${file}`;
    const q = readJsonFile(label, read);
    const want = file.replace(/\.json$/, '');
    if (!isObj(q) || q.id !== want) throw new Error(`${label}: id must equal the file name "${want}"`);
    const errs = validateQuestion(q);
    if (errs.length) throw new Error(`${label}: ${errs.join('; ')}`);
    const dup = list.find((x) => x.order === q.order);
    if (dup) throw new Error(`${label}: order ${q.order} is already used by "${dup.id}"`);
    list.push(q);
  }
  return new Map(list.sort((a, b) => a.order - b.order).map((q) => [q.id, q]));
}

const jsonFiles = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isFile() && d.name.endsWith('.json')).map((d) => d.name).sort() : []);

export function loadCatalog(repoDir) {
  const dir = path.join(repoDir, 'catalog');
  return buildCatalog(jsonFiles(dir).map((file) => ({ file, read: () => fs.readFileSync(path.join(dir, file), 'utf8') })));
}

export function loadQuestions(repoDir) {
  const dir = path.join(repoDir, 'catalog', 'questions');
  return buildQuestions(jsonFiles(dir).map((file) => ({ file, read: () => fs.readFileSync(path.join(dir, file), 'utf8') })));
}

export function questionsAt(repo, commit) {
  if (!commit) return new Map();
  const items = [];
  for (const t of lsTree(repo, commit, 'catalog/questions')) {
    if (!/^catalog\/questions\/[^/]+\.json$/.test(t.path)) continue;
    items.push({ file: t.path.slice('catalog/questions/'.length), read: () => showFileAt(repo, commit, t.path).toString('utf8') });
  }
  return buildQuestions(items.sort((a, b) => (a.file < b.file ? -1 : 1)));
}

export function validateCatalog(catalog, questions) {
  const errs = [];
  const qs = questions instanceof Map ? questions : new Map();
  const used = new Set();
  const valueTypes = new Map();
  for (const [id, e] of catalog) {
    const at = `${id}`;
    if (!isObj(e)) { errs.push(`${at}: entry must be an object`); continue; }
    if (e.id !== id) errs.push(`${at}: id "${e.id}" does not match its key`);
    if (e.question !== 'core' && e.question !== 'outside') {
      if (!QUESTION_IDS.includes(e.question)) errs.push(`${at}: question "${e.question}" does not exist`);
      else if (qs.size && !qs.has(e.question) && !used.has(e.question)) { used.add(e.question); errs.push(`question "${e.question}" has parts but no file in catalog/questions`); }
    }
    if (typeof e.parent === 'string') {
      const p = catalog.get(e.parent);
      if (!p) errs.push(`${at}: parent "${e.parent}" does not exist`);
      else {
        if (p.question !== e.question) errs.push(`${at}: parent "${e.parent}" is in another question`);
        if (p.parent !== null) errs.push(`${at}: parent "${e.parent}" has a parent itself`);
      }
    }
    for (const n of Array.isArray(e.needs) ? e.needs : []) {
      if (typeof n === 'string' && n.startsWith('part:') && !catalog.has(n.slice(5))) errs.push(`${at}: needs part "${n.slice(5)}" does not exist`);
    }
    for (const v of Array.isArray(e.values) ? e.values : []) {
      if (!isObj(v) || typeof v.key !== 'string') continue;
      const prev = valueTypes.get(v.key);
      if (prev && prev.type !== v.type) errs.push(`${at}: value "${v.key}" has type ${v.type}, but "${prev.id}" uses ${prev.type}`);
      else if (!prev) valueTypes.set(v.key, { id, type: v.type });
    }
  }
  return errs;
}

export function missingParts(catalog) {
  return [...PART_IDS].filter((id) => !catalog.has(id)).sort();
}

export const PITCH_MAX = 70;

const PITCH_FILE = 'catalog/cards/pitches.json';

export function validatePitches(pitches, ids) {
  if (!isObj(pitches)) return ['pitches: must be an object'];
  const known = [...ids];
  const errs = [];
  for (const id of known) if (typeof pitches[id] !== 'string') errs.push(`pitches: missing pitch for ${id}`);
  for (const id of Object.keys(pitches)) if (!known.includes(id)) errs.push(`pitches: unknown part ${id}`);
  for (const id of known) {
    const p = pitches[id];
    if (typeof p !== 'string') continue;
    if (!p.trim()) errs.push(`pitches: ${id} is empty`);
    else if (p.length > PITCH_MAX) errs.push(`pitches: ${id} is longer than ${PITCH_MAX} characters`);
    if (DASH_RE.test(p)) errs.push(`pitches: ${id} has an em or en dash`);
  }
  return errs;
}

function parsePitches(read) {
  try {
    const p = JSON.parse(read());
    return isObj(p) ? p : {};
  } catch {
    return {};
  }
}

export function pitchesAt(repo, commit) {
  if (!commit) return {};
  return parsePitches(() => showFileAt(repo, commit, PITCH_FILE).toString('utf8'));
}

export function loadPitches(repoDir) {
  return parsePitches(() => fs.readFileSync(path.join(repoDir, PITCH_FILE), 'utf8'));
}

const BEFORE_FILE = 'catalog/cards/before.json';
const CHANGES_FILE = 'catalog/cards/changes.json';
const CHANGE_TAG_RE = /^v\d+(\.\d+)*$/;
const NO_CHANGE = 'no visible change';

export function validateBefore(before, ids) {
  if (!isObj(before)) return ['before: must be an object'];
  const known = [...ids];
  const errs = [];
  for (const id of known) if (typeof before[id] !== 'string') errs.push(`before: missing line for ${id}`);
  for (const id of Object.keys(before)) if (!known.includes(id)) errs.push(`before: unknown part ${id}`);
  for (const id of known) {
    const b = before[id];
    if (typeof b !== 'string') continue;
    if (!b.trim()) errs.push(`before: ${id} is empty`);
    else if (b.length > PITCH_MAX) errs.push(`before: ${id} is longer than ${PITCH_MAX} characters`);
    if (DASH_RE.test(b)) errs.push(`before: ${id} has an em or en dash`);
  }
  return errs;
}

export function validateChanges(changes) {
  if (!isObj(changes)) return ['changes: must be an object'];
  const errs = [];
  for (const [tag, rows] of Object.entries(changes)) {
    if (!CHANGE_TAG_RE.test(tag)) { errs.push(`changes: bad tag ${tag}`); continue; }
    if (!isObj(rows)) { errs.push(`changes: ${tag} must be an object`); continue; }
    for (const [id, row] of Object.entries(rows)) {
      const at = `changes: ${tag} ${id}: `;
      if (row === NO_CHANGE) continue;
      if (!isObj(row) || !sameKeys(row, ['before', 'after'])) { errs.push(`${at}must be "${NO_CHANGE}" or an object with before and after`); continue; }
      for (const k of ['before', 'after']) {
        const s = row[k];
        if (typeof s !== 'string') { errs.push(`${at}${k} must be a string`); continue; }
        if (!s.trim()) { errs.push(`${at}${k} is empty`); continue; }
        if (s.length > PITCH_MAX) errs.push(`${at}${k} is longer than ${PITCH_MAX} characters`);
        if (DASH_RE.test(s)) errs.push(`${at}${k} has an em or en dash`);
      }
    }
  }
  return errs;
}

export function beforeAt(repo, commit) {
  if (!commit) return {};
  return parsePitches(() => showFileAt(repo, commit, BEFORE_FILE).toString('utf8'));
}

export function loadBefore(repoDir) {
  return parsePitches(() => fs.readFileSync(path.join(repoDir, BEFORE_FILE), 'utf8'));
}

export function changesDataAt(repo, commit) {
  if (!commit) return {};
  return parsePitches(() => showFileAt(repo, commit, CHANGES_FILE).toString('utf8'));
}

export function loadChanges(repoDir) {
  return parsePitches(() => fs.readFileSync(path.join(repoDir, CHANGES_FILE), 'utf8'));
}
