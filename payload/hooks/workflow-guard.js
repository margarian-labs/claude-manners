const fs = require('fs');
const path = require('path');

const STATE = path.join(__dirname, '..', 'state');
const CALL = /(?<![.\w$]|\bfunction\s)agent\s*\(/g;
const MENTION = /(?<![.\w$]|\bfunction\s)agent\b(?!\s*[:(])/g;
const CHILD = /(?<![.\w$]|\bfunction\s)workflow\s*\(/;
const FIELD = /^["']?(model|effort)["']?\s*(:|$)/;
const KEPT_KEY = /^(["'])(?:model|effort)\1\s*:/;
const RESULT = /(?:^|[?:|])\s*(["'`])([^"'`$]*)\1/g;
const PATH = /^([A-Za-z_$][\w$]*)((?:(?:\?\.)?\[\]|\??\.[\w$]+)*)$/;
const BEFORE_REGEX = /(?:^|[(,=:[!&|?{};+*%~^<>-]|\b(?:return|typeof|case|in|of))\s*$/;
const NONE = { model: false, effort: false };
const UNKNOWN = { model: null, effort: null };
const FORM = 'Write both in the options of the call: agent(prompt, { model: "haiku", effort: "medium", ... }), or spread one row of a map declared in the script: agent(prompt, { ...LEVEL[item.level], ... }) with const LEVEL = { easy: { model: "haiku", effort: "medium" }, ... }. Call agent() directly, not through another name';

// Blanks strings, templates, comments and regexes with spaces, so brackets, commas and offsets still match the source.
function mask(src) {
  const out = src.split('');
  const holes = [];
  const blank = (from, to) => { for (let k = from; k < to && k < src.length; k++) if (src[k] !== '\n') out[k] = ' '; };
  const stringEnd = (from) => {
    let k = from + 1;
    while (k < src.length && src[k] !== src[from]) k += src[k] === '\\' ? 2 : 1;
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
    blank(from, k + 1);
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
    if (end) { blank(i, end); i = end; continue; }
    if (holes.length && c === '{') holes[holes.length - 1]++;
    if (holes.length && c === '}') holes[holes.length - 1]--;
    i++;
  }
  return out.join('');
}

function closing(code, open) {
  let depth = 0;
  for (let k = open; k < code.length; k++) {
    if ('([{'.includes(code[k])) depth++;
    else if (')]}'.includes(code[k]) && --depth === 0) return k;
  }
  return code.length;
}

function trim(code, from, to) {
  while (from < to && /\s/.test(code[from])) from++;
  while (to > from && /\s/.test(code[to - 1])) to--;
  return [from, to];
}

function split(code, from, to) {
  const parts = [];
  let start = from;
  for (let k = from; k < to; k++) {
    if ('([{'.includes(code[k])) k = closing(code, k);
    else if (code[k] === ',') { parts.push([...trim(code, start, k), k]); start = k + 1; }
  }
  parts.push([...trim(code, start, to), to]);
  return parts;
}

function inspect(src) {
  const code = mask(src);
  const used = { model: new Set(), effort: new Set() };
  const bad = (text) => text === '' || text === 'inherit';
  const merge = (list) => Object.fromEntries(['model', 'effort'].map((key) => [key, list.some((r) => r[key] === false) ? false : list.every((r) => r[key]) || null]));

  function literal(open, seen) {
    const has = { ...NONE };
    for (const [from, to, end] of split(code, open + 1, closing(code, open))) {
      const text = code.slice(from, to);
      const field = FIELD.exec(text);
      if (field) has[field[1]] = field[2] ? value(field[1], from + field[0].length, end, seen) : constant(field[1], field[1], seen);
      else if (text.startsWith('...')) {
        const spread = options(from + 3, to, seen);
        for (const key of ['model', 'effort']) if (!has[key] && spread[key] !== false) has[key] = spread[key];
      }
    }
    return has;
  }

  // The name and the members of a plain path such as LEVEL[item.level].model, or null for any other expression.
  function reference(from, to) {
    let text = '';
    for (let k = from; k < to; k++) {
      if (code[k] === '[') { text += '[]'; k = closing(code, k); } else text += code[k];
    }
    return PATH.exec(text.trim());
  }

  function value(key, from, to, seen) {
    const raw = src.slice(from, to);
    if (/\b(?:undefined|null)\b/.test(code.slice(from, to))) return false;
    const ref = reference(from, to);
    if (ref) {
      const member = /\.(model|effort)$/.exec(ref[2]);
      return member ? declared(ref[1], seen)[member[1]] : ref[2] ? null : constant(key, ref[1], seen);
    }
    const results = [...raw.matchAll(RESULT)].map((m) => m[2]);
    for (const text of results) used[key].add(text);
    return results.length ? !results.some(bad) : null;
  }

  function declarations(name) {
    const at = new RegExp(`\\b(?:const|let|var)\\s+${name.replace(/\$/g, '\\$&')}\\s*=(?!=)`, 'g');
    return [...code.matchAll(at)].map((m) => {
      const from = m.index + m[0].length;
      let k = from;
      for (; k < code.length && !';,)}'.includes(code[k]); k++) {
        if ('([{'.includes(code[k])) k = closing(code, k);
        else if (code[k] === '\n' && src.slice(from, k).trim() && !/^\s*[?:|&.]/.test(code.slice(k, k + 200))) break;
      }
      return [from, k];
    });
  }

  function constant(key, name, seen) {
    const found = seen.includes(name) ? [] : declarations(name).map(([from, to]) => value(key, from, to, [...seen, name]));
    return found.includes(false) ? false : (found.length > 0 && found.every(Boolean)) || null;
  }

  function declared(name, seen) {
    const found = seen.includes(name) ? [] : declarations(name);
    const inside = [...seen, name];
    return found.length ? merge(found.map(([from, to]) => {
      const [start, end] = trim(code, from, to);
      return code[start] === '{' ? rowsOf(start, inside) : options(start, end, inside);
    })) : UNKNOWN;
  }

  function rowsOf(open, seen) {
    const own = literal(open, seen);
    if (own.model !== false || own.effort !== false) return own;
    const rows = split(code, open + 1, closing(code, open)).filter(([from, to]) => from < to).map(([from, to]) => {
      const colon = code.indexOf(':', from);
      return colon < 0 || colon >= to || code.startsWith('...', from) ? UNKNOWN : options(colon + 1, to, seen);
    });
    return rows.some((r) => r.model !== null || r.effort !== null) ? merge(rows) : UNKNOWN;
  }

  function options(from, to, seen = []) {
    const [start, end] = trim(code, from, to);
    if (start < end && code[start] === '{') return literal(start, seen);
    const ref = reference(start, end);
    return ref ? declared(ref[1], seen) : UNKNOWN;
  }

  const line = (at) => src.slice(0, at).split('\n').length;
  const calls = [...code.matchAll(CALL)].map((m) => {
    const open = m.index + m[0].length - 1;
    const [, second] = split(code, open + 1, closing(code, open));
    return { line: line(m.index), ...(second && second[0] < second[1] ? options(second[0], second[1]) : NONE) };
  });
  for (const m of code.matchAll(MENTION)) calls.push({ line: line(m.index), ...UNKNOWN });
  return { calls, child: CHILD.test(code), models: [...used.model], efforts: [...used.effort] };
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

function readScript(cwd, t) {
  if (!t.scriptPath) return t.script || null;
  try { return fs.readFileSync(path.resolve(cwd, t.scriptPath), 'utf8'); } catch { return null; }
}

function decide(permissionDecision, permissionDecisionReason) {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision, permissionDecisionReason } }) + '\n');
}

const where = (calls) => calls.map((c) => `line ${c.line} (${['model', 'effort'].filter((k) => !c[k]).join(' and ')})`).join(', ');

function run(data) {
  const i = JSON.parse(data);
  const t = i.tool_input || {};
  if (i.tool_name !== 'Workflow' || !(t.script || t.scriptPath || t.name)) return;
  const cwd = i.cwd || '.';
  const away = awayState(i.session_id || process.env.CLAUDE_CODE_SESSION_ID);
  if (away && !away.workflow) {
    decide('deny', "Away mode: a workflow needs the user's yes, and the -away message did not ask for one. Do not retry. Do the work with sub-agents by the orchestration skill, and name the workflow as an option in the final report.");
    return;
  }

  const unattended = !!process.env.CLAUDE_VOICE || (process.env.CLAUDE_CODE_ENTRYPOINT || '').startsWith('sdk-');
  const name = t.scriptPath || t.script ? null : t.name;
  const quiet = away || unattended || alwaysAllowed(cwd, name);
  const script = readScript(cwd, t);
  const found = script && inspect(script);
  const open = found ? found.calls.filter((c) => !c.model || !c.effort) : [];
  const missing = open.filter((c) => c.model === false || c.effort === false);
  const blocked = t.resumeFromRunId && !quiet ? [] : t.scriptPath ? missing : open;
  if (blocked.length) {
    decide('deny', `Workflow not started: every agent() call must name its model and its effort, also with agentType. Missing or not readable: ${where(blocked)}. ${FORM}. Choose them per stage from the stage table (references/workflows.md of the orchestration skill), not one pair for all. Then call Workflow again.`);
    return;
  }

  if (quiet) return;
  const fallback = process.env.CLAUDE_CODE_SUBAGENT_MODEL || "this session's model";
  const what = found
    ? `Start this workflow? Its script has ${found.calls.length} agent() call(s); one call can start many agents. Models: ${found.models.join(', ') || 'not readable'}. Efforts: ${found.efforts.join(', ') || 'not readable'}.`
    : `Start the workflow ${name ? `"${name}"` : 'from this file'}? Its models and efforts could not be checked. Agents that name no model run on ${fallback}.`;
  const warn = open.length ? ` Not sure for ${where(open)}: such an agent can run on ${fallback}.` : '';
  const child = found && found.child ? ' It also starts another workflow, whose agents were not checked.' : '';
  decide('ask', `${what}${warn}${child}${weekly()}`);
}

let data = '';
process.stdin.on('data', (c) => (data += c));
process.stdin.on('end', () => {
  try { run(data); } catch {}
});
