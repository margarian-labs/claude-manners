const fs = require('fs');
const path = require('path');

const STATE = path.join(__dirname, '..', 'state');
const CALL = /(?<![.\w$]|\bfunction\s)agent\s*\(/g;
const MENTION = /(?<![.\w$]|\bfunction\s)agent\b(?!\s*[:(])/g;
const CHILD = /(?<![.\w$]|\bfunction\s)workflow\s*\(/;
const FIELD = /^["']?(model|effort)["']?\s*(:|$)/;
const KEPT_KEY = /^(["'])(?:model|effort)\1\s*:/;
const TEXT = /^\s*(["'`])([^"'`$]*)\1/;
const BEFORE_REGEX = /(?:^|[(,=:[!&|?{};+*%~^<>-]|\b(?:return|typeof|case|in|of))\s*$/;
const UNKNOWN = { model: null, effort: null };
const HARMLESS = { model: true, effort: true };
const MAX_MS = 5000;
const FORM = 'Write both in the options of the call: agent(prompt, { model: "haiku", effort: "medium", ... }), or spread one row of a map declared in the script, with a fallback row for an unknown level: agent(prompt, { ...(LEVEL[item.level] ?? LEVEL.hard), ... }) with const LEVEL = { easy: { model: "haiku", effort: "medium" }, hard: { ... } }. Call agent() directly, not through another name';

// Two copies of the source with the same offsets: one without strings, comments and regexes, one without comments only.
function mask(src) {
  const out = src.split('');
  const plain = src.split('');
  const holes = [];
  const blank = (copy, from, to) => { for (let k = from; k < to && k < src.length; k++) if (src[k] !== '\n') copy[k] = ' '; };
  const stringEnd = (from) => {
    let k = from + 1;
    while (k < src.length && src[k] !== src[from] && src[k] !== '\n') k += src[k] === '\\' ? 2 : 1;
    return k + 1;
  };
  const commentEnd = (mark, from) => {
    const k = src.indexOf(mark, from + 2);
    return k < 0 ? src.length : k + (mark === '\n' ? 0 : 2);
  };
  const regexEnd = (from) => {
    let inClass = false;
    for (let k = from + 1; k < src.length && src[k] !== '\n'; k++) {
      if (src[k] === '\\') k++;
      else if (src[k] === '[') inClass = true;
      else if (src[k] === ']') inClass = false;
      else if (src[k] === '/' && !inClass) return k + 1;
    }
    return from + 1;
  };
  const template = (from) => {
    let k = from + 1;
    while (k < src.length && src[k] !== '`' && !(src[k] === '$' && src[k + 1] === '{')) k += src[k] === '\\' ? 2 : 1;
    if (src[k] === '$') { holes.push(0); k++; }
    blank(out, from, k + 1);
    return k + 1;
  };
  for (let i = 0; i < src.length;) {
    const c = src[i];
    let end = 0;
    if (c === '`') { i = template(i); continue; }
    if (holes.length && c === '}' && holes[holes.length - 1] === 0) { holes.pop(); i = template(i); continue; }
    if (src.startsWith('//', i)) end = commentEnd('\n', i);
    else if (src.startsWith('/*', i)) end = commentEnd('*/', i);
    else if (c === '/' && BEFORE_REGEX.test(out.slice(Math.max(0, i - 40), i).join(''))) end = regexEnd(i);
    else if (c === '"' || c === "'") {
      end = stringEnd(i);
      if (KEPT_KEY.test(src.slice(i, end + 20))) { i = end; continue; }
    }
    if (end) {
      blank(out, i, end);
      if (/^\/[/*]/.test(src.slice(i, i + 2))) blank(plain, i, end);
      i = end;
      continue;
    }
    if (holes.length && c === '{') holes[holes.length - 1]++;
    if (holes.length && c === '}') holes[holes.length - 1]--;
    i++;
  }
  return [out.join(''), plain.join('')];
}

function pairs(code) {
  const ends = new Map();
  const open = [];
  for (let k = 0; k < code.length; k++) {
    if ('([{'.includes(code[k])) open.push(k);
    else if (')]}'.includes(code[k]) && open.length) ends.set(open.pop(), k);
  }
  return ends;
}

function trim(code, from, to) {
  while (from < to && /\s/.test(code[from])) from++;
  while (to > from && /\s/.test(code[to - 1])) to--;
  return [from, to];
}

function inspect(source) {
  const [code, src] = mask(source);
  const ends = pairs(code);
  const closing = (open) => ends.get(open) ?? code.length;
  const parameters = [...ends].filter(([open, end]) => code[open] === '(' && /^\s*(?:=>|\{)/.test(code.slice(end + 1, end + 40))
    && !/\b(?:if|for|while|switch|await)\s*$/.test(code.slice(Math.max(0, open - 12), open)));
  const deadline = Date.now() + MAX_MS;
  const used = { model: new Set(), effort: new Set() };

  function split(from, to) {
    const parts = [];
    let start = from;
    for (let k = from; k < to; k++) {
      if ('([{'.includes(code[k])) k = closing(k);
      else if (code[k] === ',') { parts.push([...trim(code, start, k), k, start]); start = k + 1; }
    }
    parts.push([...trim(code, start, to), to, start]);
    return parts;
  }

  // true: named, false: named wrongly, undefined: left out, null: cannot tell.
  const verdict = (all) => (!all.length ? null : all.includes(false) ? false : all.includes(undefined) ? undefined : all.every(Boolean) || null);
  const merge = (list) => ({ model: verdict(list.map((r) => r.model)), effort: verdict(list.map((r) => r.effort)) });

  // The results an expression can have: a ? B : C gives B and C, A ?? B gives A (soft, B replaces it) and B.
  function branches(from, to) {
    const [start, end] = trim(code, from, to);
    if (code[start] === '(' && closing(start) === end - 1) return branches(start + 1, end - 1);
    const found = [];
    let at = from;
    let condition = 0;
    for (let k = from; k < to; k++) {
      if ('([{'.includes(code[k])) { k = closing(k); continue; }
      const op = /^(?:\?\?|\|\||\?(?!\.)|:)/.exec(code.slice(k, k + 2));
      if (!op) continue;
      if (op[0] === '?') found.length = condition;
      else found.push(...branches(at, k).map((b) => ({ ...b, soft: op[0] !== ':' })));
      if (op[0] === '?' || op[0] === ':') condition = found.length;
      k += op[0].length - 1;
      at = k + 1;
    }
    return at === from ? [{ from, to }] : [...found, ...branches(at, to)];
  }

  // A plain path such as LEVEL[item.level].model as its name and steps, or null for any other expression.
  function reference(from, to) {
    const [start, end] = trim(code, from, to);
    const name = /^[A-Za-z_$][\w$]*/.exec(code.slice(start, end));
    if (!name) return null;
    const steps = [];
    for (let k = start + name[0].length; k < end;) {
      const dot = /^\s*(\?\.|\.)?\s*(\[|[A-Za-z_$][\w$]*)/.exec(code.slice(k, end));
      if (!dot || (!dot[1] && dot[2] !== '[')) return null;
      const open = k + dot[0].length - 1;
      steps.push({ optional: dot[1] === '?.', keys: dot[2] === '[' ? fixedKeys(open + 1, closing(open)) : [dot[2]] });
      k = dot[2] === '[' ? closing(open) + 1 : k + dot[0].length;
    }
    return { name: name[0], steps };
  }

  function fixedKeys(from, to) {
    const keys = branches(from, to).map((b) => (code.slice(b.from, b.to).trim() ? null : TEXT.exec(src.slice(b.from, b.to))));
    return keys.every(Boolean) ? keys.map((m) => m[2]) : null;
  }

  // Every value a name gets in the script, or none when a parameter or a later change makes it unknown.
  const known = new Map();
  function once(key, work) {
    if (!known.has(key)) known.set(key, work());
    return known.get(key);
  }

  const assigned = (name, withDefault) => once(`${name} ${withDefault}`, () => search(name, withDefault));

  function search(name, withDefault) {
    const id = `(?<![.\\w$])${name.replace(/\$/g, '\\$&')}(?![\\w$])`;
    if (Date.now() > deadline) throw new Error('too slow');
    const parameter = [...code.matchAll(new RegExp(id, 'g'))].some(({ index }) => {
      const next = code.slice(index + name.length, index + name.length + 40);
      if (/^\s*=>/.test(next)) return true;
      return !(withDefault && /^\s*=[^>=]/.test(next)) && parameters.some(([open, end]) => open < index && index < end);
    });
    const member = '(?:\\s*(?:\\?\\.)?\\[[^\\]]*\\]|\\s*\\.[\\w$]+)+';
    const changed = `${id}${member}(?<!\\.(?:label|phase|schema|agentType|isolation))\\s*[-+*/%&|?]*=(?![=>])|\\bdelete\\s+${id}|\\bObject\\.assign\\(\\s*${id}`;
    if (parameter || new RegExp(changed).test(code)) return [];
    const empty = new RegExp(`\\b(?:let|var)\\b[^;=\\n]*${id}[^\\S\\n]*(?:[,;\\n]|$)`).test(code) ? [[0, 0]] : [];
    return [...empty, ...[...code.matchAll(new RegExp(`${id}\\s*=(?![=>])`, 'g'))].map((m) => {
      const from = m.index + m[0].length;
      let k = from;
      for (; k < code.length && !';,)}'.includes(code[k]); k++) {
        if ('([{'.includes(code[k])) k = closing(k);
        else if (code[k] === '\n' && src.slice(from, k).trim() && !/[?:|]\s*$/.test(src.slice(from, k)) && !/^\s*[?:|&.]/.test(code.slice(k, k + 200))) break;
      }
      return [from, k];
    })];
  }

  function value(key, from, to, seen) {
    return verdict(branches(from, to).map((b) => {
      const text = code.slice(b.from, b.to).trim();
      const quoted = text ? null : TEXT.exec(src.slice(b.from, b.to));
      if (quoted) {
        used[key].add(quoted[2]);
        return quoted[2] !== '' && quoted[2] !== 'inherit';
      }
      if (b.soft) return true;
      if (text === 'undefined' || text === 'null') return false;
      const ref = reference(b.from, b.to);
      if (!ref) return null;
      if (!ref.steps.length) return constant(key, ref.name, seen);
      const last = ref.steps.pop();
      if (!last.keys || !['model', 'effort'].includes(last.keys[0])) return null;
      const has = declared(ref.name, seen, ref.steps, !last.optional)[last.keys[0]];
      return has === undefined ? false : has;
    }));
  }

  function constant(key, name, seen) {
    if (seen.includes(name)) return null;
    return once(`${name} = ${key}`, () => verdict(assigned(name, true).map(([from, to]) => value(key, from, to, [...seen, name]))));
  }

  function declared(name, seen, steps, soft) {
    if (seen.includes(name)) return UNKNOWN;
    return once(`${name} ${JSON.stringify(steps)} ${soft}`, () => merge(assigned(name, false).map(([from, to]) => options(from, to, [...seen, name], steps, soft))));
  }

  // soft: a missing row does no harm here, because a fallback follows or the script stops.
  function options(from, to, seen = [], steps = [], soft = false) {
    return merge(branches(from, to).map((b) => {
      const [start, end] = trim(code, b.from, b.to);
      if (start < end && code[start] === '{') return steps.length ? rows(start, seen, steps, soft || b.soft) : literal(start, seen);
      const ref = reference(start, end);
      return ref ? declared(ref.name, seen, [...ref.steps, ...steps], soft || b.soft) : UNKNOWN;
    }));
  }

  function rows(open, seen, [{ keys }, ...steps], soft) {
    const own = new Map();
    const all = [];
    for (const [from, to, , rawFrom] of split(open + 1, closing(open)).filter(([from, to]) => from < to)) {
      if (code.startsWith('...', from)) { all.push(options(from + 3, to, seen, [{ keys }, ...steps], true)); continue; }
      const colon = code.slice(from, to).includes(':') ? code.indexOf(':', from) : to;
      const quoted = /(["'`])([^"'`]*)\1\s*$/.exec(src.slice(rawFrom, colon));
      const row = () => options(colon < to ? colon + 1 : from, to, seen, steps, soft);
      own.set(code.slice(from, colon).trim() || (quoted && quoted[2]), row);
    }
    if (!keys) return merge([...all, ...[...own.values()].map((row) => row()), ...(soft ? [] : [UNKNOWN])]);
    return merge(keys.map((key) => (own.has(key) ? own.get(key)() : all.length ? merge(all) : soft ? HARMLESS : {})));
  }

  function literal(open, seen) {
    const has = { model: undefined, effort: undefined };
    for (const [from, to, end] of split(open + 1, closing(open))) {
      const text = code.slice(from, to);
      const field = FIELD.exec(text);
      if (field) has[field[1]] = field[2] ? value(field[1], from + field[0].length, end, seen) : constant(field[1], field[1], seen);
      else if (text.startsWith('...')) {
        const spread = options(from + 3, to, seen);
        for (const key of ['model', 'effort']) if (spread[key] !== undefined && !(spread[key] === null && has[key])) has[key] = spread[key];
      }
    }
    return has;
  }

  const line = (at) => src.slice(0, at).split('\n').length;
  const calls = [...code.matchAll(CALL)].map((m) => {
    const open = m.index + m[0].length - 1;
    const [, second] = split(open + 1, closing(open));
    const has = second && second[0] < second[1] ? options(second[0], second[1]) : {};
    return { line: line(m.index), model: has.model === undefined ? false : has.model, effort: has.effort === undefined ? false : has.effort };
  });
  for (const m of code.matchAll(MENTION)) calls.push({ line: line(m.index), ...UNKNOWN });
  return { calls, child: CHILD.test(code), models: [...used.model].sort(), efforts: [...used.effort].sort() };
}

function check(script) {
  try { return inspect(script); } catch { return { calls: [{ line: 1, ...UNKNOWN }], child: false, models: [], efforts: [] }; }
}

function allowList(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')).permissions.allow || []; } catch { return []; }
}

function alwaysAllowed(cwd, name) {
  const allow = [path.join(__dirname, '..', '..', 'settings.json'), path.join(cwd, '.claude', 'settings.local.json')].flatMap(allowList);
  return allow.includes('Workflow') || (!!name && allow.includes(`Workflow(${name})`));
}

function weekly() {
  try {
    const [pct, resetsAt] = fs.readFileSync(path.join(STATE, 'usage-weekly.txt'), 'utf8').trim().split(/\s+/).map(Number);
    if (!Number.isFinite(pct)) return '';
    return ` Weekly usage now: ${resetsAt > 0 && resetsAt * 1000 <= Date.now() ? 0 : pct}%.`;
  } catch { return ''; }
}

function awayState(sid) {
  try { return require('./away-mode.js').liveState(sid); } catch { return null; }
}

// The yes is the answer to the question with the header "Workflow" that the user gave after the -away message.
function approvedBeforeLeaving(transcript, since) {
  let lines = [];
  try { lines = fs.readFileSync(transcript, 'utf8').split('\n').filter((l) => l.includes('"toolUseResult"') && l.includes('"header":"Workflow"')); } catch {}
  return lines.some((l) => {
    try {
      const { timestamp, toolUseResult: { questions, answers } } = JSON.parse(l);
      return Date.parse(timestamp) >= Date.parse(since) && questions.some((q) => q.header === 'Workflow' && /^Run the workflow\b/.test(answers[q.question]));
    } catch { return false; }
  });
}

// A saved workflow runs by its name: the project folder closest to the working directory wins, then the personal one.
function savedWorkflow(cwd, name) {
  const folders = [];
  for (let dir = path.resolve(cwd); ; dir = path.dirname(dir)) {
    folders.push(path.join(dir, '.claude', 'workflows'));
    if (fs.existsSync(path.join(dir, '.git')) || dir === path.dirname(dir)) break;
  }
  folders.push(path.join(process.env.CLAUDE_CONFIG_DIR || path.join(__dirname, '..', '..'), 'workflows'));
  for (const folder of folders) {
    let files = [];
    try { files = fs.readdirSync(folder).filter((f) => /\.[cm]?js$/.test(f)); } catch {}
    for (const file of files) {
      try {
        const script = fs.readFileSync(path.join(folder, file), 'utf8');
        const meta = /\bexport\s+const\s+meta\s*=\s*\{[\s\S]*?\bname["']?\s*:\s*(["'`])(.*?)\1/.exec(script);
        if (meta && meta[2] === name) return script;
      } catch {}
    }
  }
  return null;
}

function readScript(cwd, t) {
  if (!t.scriptPath) return t.script || savedWorkflow(cwd, t.name);
  try { return fs.readFileSync(path.resolve(cwd, t.scriptPath), 'utf8'); } catch { return null; }
}

function decide(permissionDecision, permissionDecisionReason, systemMessage) {
  process.stdout.write(JSON.stringify({ systemMessage, hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision, permissionDecisionReason } }) + '\n');
}

const where = (calls) => calls.map((c) => `line ${c.line} (${['model', 'effort'].filter((k) => !c[k]).join(' and ')})`).join(', ');

function run(data) {
  const i = JSON.parse(data);
  const t = i.tool_input || {};
  if (i.tool_name !== 'Workflow' || !(t.script || t.scriptPath || t.name)) return;
  const cwd = i.cwd || '.';
  const away = awayState(i.session_id || process.env.CLAUDE_CODE_SESSION_ID);
  if (away && !approvedBeforeLeaving(i.transcript_path, away.since)) {
    decide('deny', 'Away mode: no workflow starts without the answer "Run the workflow" in the question round before the user left. Do not retry and do not ask now. Do the work with sub-agents by the orchestration skill, and name the workflow as an option in the final report.');
    return;
  }

  const unattended = !!process.env.CLAUDE_VOICE || (process.env.CLAUDE_CODE_ENTRYPOINT || '').startsWith('sdk-');
  const name = t.scriptPath || t.script ? null : t.name;
  const quiet = away || unattended || alwaysAllowed(cwd, name);
  const script = readScript(cwd, t);
  const found = script && check(script);
  const open = found ? found.calls.filter((c) => !c.model || !c.effort) : [];
  const missing = open.filter((c) => c.model === false || c.effort === false);
  const blocked = t.resumeFromRunId && !quiet ? [] : name || t.scriptPath ? missing : open;
  if (blocked.length) {
    decide('deny', `Workflow not started: every agent() call must name its model and its effort, also with agentType. Missing or not readable: ${where(blocked)}. ${FORM}. Choose them per stage from the stage table (references/workflows.md of the orchestration skill), not one pair for all. Then call Workflow again.`);
    return;
  }

  if (quiet) return;
  const fallback = process.env.CLAUDE_CODE_SUBAGENT_MODEL || "this session's model";
  const what = found
    ? `Workflow check: ${name ? `"${name}"` : 'the script'} has ${found.calls.length} agent() call(s); one call can start many agents. Models: ${found.models.join(', ') || 'not readable'}. Efforts: ${found.efforts.join(', ') || 'not readable'}.`
    : `Workflow check: the models and efforts of ${name ? `"${name}"` : 'this file'} could not be checked. Agents that name no model run on ${fallback}.`;
  const warn = open.length ? ` Missing or not readable: ${where(open)}. Such an agent can run on ${fallback} or on the default effort.` : '';
  const child = found && found.child ? ' It also starts another workflow, whose agents were not checked.' : '';
  // Claude Code's workflow question does not show the reason of a hook. It shows the message right after the answer.
  const text = `${what}${warn}${child}${weekly()}${warn || child || !found ? ' To stop it: /workflows, then x.' : ''}`;
  decide('ask', text, text);
}

let data = '';
process.stdin.on('data', (c) => (data += c));
process.stdin.on('end', () => {
  try { run(data); } catch {}
});
