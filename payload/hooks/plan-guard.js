const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const STATE = path.join(__dirname, '..', 'state');
const DIR = path.join(STATE, 'plan');
const TTL_MS = 7 * 24 * 60 * 60 * 1000;
const STUCK_MS = 20 * 60 * 1000;
const FREE_FILES = 2;
const PLANNERS = ['planner', 'Plan'];
const EDITS = { Edit: 'file_path', Write: 'file_path', NotebookEdit: 'notebook_path' };
const FLAG = '-[a-z]+(?:[\\s,]+\\d{1,3}%?)?';
const LEAD = new RegExp(`^(?:${FLAG}(?:[\\s,.]+|$))+`);
const TRAIL = new RegExp(`(?:^|[\\s,])(?:${FLAG}[\\s,.]*)+$`);
const COMMAND = /(?:^|\s)(?:mkdir|claude|docker run|git (?:add|checkout|commit|diff|log|reset|show|stash))$/i;
const NO_PLAN = /(?:^|[,.;:!\n-]\s*|\bok(?:ay)?[\s,]+)["'`]?(?:no plan(?:ner|ning)?|skip the plan(?:ner|ning)?)["'`]?(?:\s+please)?\s*(?:[,.;:!\n]|$)/i;
const NOT_THE_USER = /^(?:continue[.!]?$|<(?:task-notification|cross-session-message|agent-message|background-updates)\b|<[a-z][\w-]* from=|\[(?:SYSTEM NOTIFICATION|cross-session|request interrupted)|another claude session sent|your claude\.ai usage |you can continue now\.)/i;
const APPROVED = 'Implement the following plan:';

const fileFor = (sid) => path.join(DIR, `${String(sid).replace(/[^\w-]/g, '_')}.jsonl`);

function replay(events, noPlanMode) {
  const s = { p: false, planned: false, earlier: false, inPlan: false, files: [], asked: [], starts: [], stale: 0 };
  const ask = (key) => {
    if (s.asked.includes(key) && s.earlier && !s.p) s.planned = true;
    else if (!s.asked.includes(key)) s.asked.push(key);
  };
  for (const e of events) {
    if (e.type === 'prompt') {
      const left = s.inPlan && !e.inPlan;
      const pending = s.p && !left && !e.skip && !e.approved && !e.away && !s.files.length;
      s.earlier = s.earlier || left || e.approved || e.handoff;
      s.p = !noPlanMode && (e.p || pending);
      s.stale += s.starts.length;
      Object.assign(s, { planned: !s.p && (e.skip || e.approved), inPlan: e.inPlan, files: [], asked: [], starts: [] });
    } else if (e.type === 'handoff') s.earlier = true;
    else if (e.type === 'inPlan') s.inPlan = true;
    else if (e.type === 'start') s.starts.push(e.at);
    else if (e.type === 'planner') {
      s.earlier = true;
      if (s.stale) s.stale--;
      else {
        if (!s.p && s.starts.length) s.planned = true;
        s.starts = [];
      }
    } else if (e.type === 'exit') Object.assign(s, { p: false, planned: true, earlier: true, inPlan: false });
    else if (e.type === 'orchestrator') ask(e.key);
    else if (e.type === 'edit' && !s.files.includes(e.key)) {
      if (s.files.length < FREE_FILES) s.files.push(e.key);
      else ask(e.ask);
    }
  }
  return s;
}

function awayWithoutPlanMode(sid) {
  try {
    const away = require('./away-mode.js').liveState(sid);
    return !!away && !away.plan;
  } catch { return false; }
}

function read(sid) {
  let text;
  try { text = fs.readFileSync(fileFor(sid), 'utf8'); } catch { return null; }
  return replay(text.split('\n').flatMap((line) => {
    try { return [JSON.parse(line)]; } catch { return []; }
  }), awayWithoutPlanMode(sid));
}

function add(sid, event) {
  fs.mkdirSync(DIR, { recursive: true });
  fs.appendFileSync(fileFor(sid), `\n${JSON.stringify(event)}\n`);
}

function prune(sid) {
  try {
    for (const name of fs.readdirSync(DIR)) {
      const file = path.join(DIR, name);
      if (file !== fileFor(sid) && Date.now() - fs.statSync(file).mtimeMs > TTL_MS) fs.unlinkSync(file);
    }
  } catch {}
}

function hasPart(id) {
  try { return JSON.parse(fs.readFileSync(path.join(STATE, 'parts.json'), 'utf8')).parts.includes(id); } catch { return false; }
}

function deny(reason) {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } }) + '\n');
}

const norm = (p) => (process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p));

function excluded(key, scratch) {
  const roots = [os.tmpdir()];
  if (process.platform !== 'win32') roots.push('/tmp', '/private/tmp');
  if (scratch) roots.push(scratch);
  for (const cfg of [path.join(os.homedir(), '.claude'), process.env.CLAUDE_CONFIG_DIR]) {
    if (cfg) for (const d of ['plans', 'orchestration', 'handoffs', 'projects', 'claude-manners/state']) roots.push(path.join(cfg, d));
  }
  return roots.some((r) => {
    const spellings = [r];
    try { spellings.push(fs.realpathSync.native(r)); } catch {}
    return spellings.some((p) => key.startsWith(norm(p) + path.sep));
  });
}

function flags(text) {
  const lead = (text.match(LEAD) || [''])[0];
  const end = text.slice(-300);
  const trail = end.match(TRAIL);
  const tail = trail && !COMMAND.test(end.slice(0, trail.index)) ? trail[0] : '';
  return `${lead} ${tail}`.split(/[\s,.]+/);
}

function onPrompt(i, sid) {
  prune(sid);
  const text = i.prompt.trim();
  const handoff = /HANDOFF\.md/.test(text);
  if (NOT_THE_USER.test(text) && read(sid)) {
    if (handoff) add(sid, { type: 'handoff' });
    return;
  }
  const typed = flags(text);
  add(sid, {
    type: 'prompt',
    p: typed.includes('-p'),
    away: typed.includes('-away') || typed.includes('-back'),
    skip: NO_PLAN.test(text),
    approved: text.startsWith(APPROVED),
    inPlan: i.permission_mode === 'plan',
    handoff,
  });
}

function onTool(i, sid) {
  const tool = i.tool_name;
  const input = i.tool_input || {};
  const planner = `start the Agent tool with subagent_type "${hasPart('orchestration') ? 'planner' : 'Plan'}"`;
  const before = read(sid);
  const inPlan = i.permission_mode === 'plan';
  if (tool === 'EnterPlanMode') {
    if (inPlan || !before || before.p) add(sid, { type: 'inPlan' });
    else deny(`Plan mode starts only when the user asks for it with -p, Shift+Tab or /plan. Do not retry. A small, clear task: make the change now. 3 or more files, unclear or risky: ${planner}, then show the plan in short and start, without asking for approval. If the user asked for plan mode in words, tell them to press Shift+Tab.`);
    return;
  }
  if (tool === 'ExitPlanMode') {
    if (inPlan || (before && before.inPlan)) add(sid, { type: 'exit' });
    return;
  }
  if (inPlan) {
    if (!before || !before.inPlan) add(sid, { type: 'inPlan' });
    return;
  }
  if (tool === 'Agent' && PLANNERS.includes(input.subagent_type)) return add(sid, { type: 'start', at: Date.now() });
  if (before && before.planned) return;

  let event;
  if (tool === 'Agent') {
    if (input.subagent_type !== 'sub-orchestrator') return;
    event = { type: 'orchestrator', key: String(input.description) };
  } else {
    const file = EDITS[tool] && input[EDITS[tool]];
    if (typeof file !== 'string') return;
    const key = norm(path.resolve(i.cwd || '.', file));
    if (excluded(key, i.scratchpad_dir)) return;
    event = { type: 'edit', key, ask: `${key} ${crypto.createHash('sha1').update(JSON.stringify(input)).digest('hex')}` };
  }
  add(sid, event);
  const s = read(sid);
  if (s.planned || s.files.includes(event.key)) return;
  if (!s.p && (s.starts.length > 2 || (s.starts.length && Date.now() - s.starts[0] > STUCK_MS))) return;

  const what = event.type === 'edit' ? 'Editing a 3rd file' : 'Starting a sub-orchestrator';
  if (s.p) {
    deny(`${what} needs the plan first: the user typed -p. Enter plan mode (EnterPlanMode), get the plan approved, then repeat this call. Only the user can skip this, by writing "no plan".`);
    return;
  }
  const how = `${planner} with the goal, the facts, the paths and what is already changed, and wait until it finishes. Then show the plan in short and repeat this call. Do not ask for approval`;
  if (s.earlier) deny(`${what}: there is an earlier plan, but the user has written since. Same task, covered by that plan: repeat this exact call and it goes through. A new task: ${how}.`);
  else deny(`${what} needs a plan first, and no planner has finished for this task. Do not make the change through the shell or a worker instead. Now: ${how}. If a planner is already running, wait for it. If a plan exists in a file, give it to the planner to check. Only the user can skip this, by writing "no plan".`);
}

function run(data) {
  const i = JSON.parse(data);
  const sid = i.session_id || process.env.CLAUDE_CODE_SESSION_ID;
  if (!sid) return;
  if (i.hook_event_name === 'SubagentStop') {
    if (PLANNERS.includes(i.agent_type)) add(sid, { type: 'planner' });
    return;
  }
  if (i.agent_id) return;
  if (i.hook_event_name === 'UserPromptSubmit' && typeof i.prompt === 'string') onPrompt(i, sid);
  else if (i.hook_event_name === 'PreToolUse') onTool(i, sid);
}

let data = '';
process.stdin.on('data', (c) => (data += c));
process.stdin.on('end', () => {
  try { run(data); } catch {}
});
