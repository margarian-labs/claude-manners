import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createEnv, runCli, entryV2 } from '../helpers/cli-env.mjs';

const ENTRY = 'rules/claude-manners.md';
const TOOL = 'claude-manners/tools/core-tool.sh';
const STATUS = 'claude-manners/tools/statusline.sh';
const SKILL = 'skills/skill-research/SKILL.md';
const IDS = ['core', 'sync-engine', 'status-line', 'skill-research', 'plugin-playwright', 'skill-liteparse', 'memohopper'];
const LINE = { type: 'command', command: 'bash ~/.claude/claude-manners/tools/statusline.sh', padding: 0 };
const lineAt = (dir) => ({ ...LINE, command: LINE.command.replace('~/.claude/', `${dir.replace(/\\/g, '/')}/`) });

let env;
let clone;
let c1;
let L;

const ok = (r) => {
  assert.equal(r.status, 0, `${r.text}\n${r.stderr}`);
  assert.equal(r.json.ok, true);
  return r.json;
};
const asked = (r) => {
  assert.equal(r.status, 2, `${r.text}\n${r.stderr}`);
  assert.equal(r.json.status, 'needs-answer');
  return r.json.questions;
};
const setJson = (rel, v) => fs.writeFileSync(path.join(env.cfg, rel), `${JSON.stringify(v, null, 2)}\n`);
const settings = () => JSON.parse(env.read('settings.json'));
const snap = () => {
  const out = {};
  const rec = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) rec(path.join(d, e.name), r);
      else out[r] = fs.readFileSync(path.join(d, e.name)).toString('base64');
    }
  };
  rec(env.cfg, '');
  return out;
};

// Builds an installed state in-process with the real lib (the install command is not used here): plan every part, execute, finalize.
async function install(ids = IDS, { accept = [] } = {}) {
  const { boot, parseArgs, loadCat, baseX, execute, finalize } = L.cli;
  const b = boot(parseArgs(['install', '--repo', clone, ...accept.flatMap((p) => ['--accept-settings', p])]));
  const { cat } = loadCat(b, c1);
  const chosen = new Set(ids);
  const readText = (e) => { try { return L.repo.showFileAt(clone, c1, e.always_on).toString('utf8'); } catch { return null; } };
  const bytes = Buffer.from(L.entry.renderEntry({ cat, chosen, values: {}, readText }), 'utf8');
  const x = baseX(b);
  const items = ids.map((id) => L.cli.planPartItem(b, c1, cat.get(id), x, cat, { chosen, ...(id === 'core' && { synthetic: [{ dest: ENTRY, bytes }] }) }));
  for (const it of items) assert.deepEqual(it.questions, [], `${it.entry.id} has open questions`);
  const { run } = execute(b, c1, items, x, {});
  finalize(b, c1, run);
  return b.state;
}

function reset() {
  fs.rmSync(env.cfg, { recursive: true, force: true });
  fs.mkdirSync(env.cfg, { recursive: true });
  env.fakeSet({ mcp: {}, calls: [] });
}

before(async () => {
  env = createEnv();
  Object.assign(process.env, { CLAUDE_SETUP_TEST: '1', CLAUDE_SETUP_TEST_ROOT: env.root, CLAUDE_SETUP_TEST_HOME: env.home, CLAUDE_SETUP_TEST_FAKE: env.fake, CLAUDE_CONFIG_DIR: env.cfg });
  L = { cli: await import('../../sync/lib/cli.mjs'), repo: await import('../../sync/lib/repo.mjs'), entry: await import('../../sync/lib/entry.mjs') };
  env.putPart(entryV2('core', { always_on: 'payload/always-on/core.md', files: [{ src: 'payload/tools/core-tool.sh', dest: TOOL, mode: 'managed' }] }), {
    'payload/always-on/core.md': 'Core rule text.\n',
    'payload/tools/core-tool.sh': 'echo core\n',
  });
  env.putPart(entryV2('status-line', { question: 'terminal-look', files: [{ src: 'payload/tools/statusline.sh', dest: STATUS, mode: 'managed' }], settings: ['payload/settings/fragments/status-line.json'] }), {
    'payload/tools/statusline.sh': 'echo line\n',
    'payload/settings/fragments/status-line.json': JSON.stringify({ statusLine: LINE }),
  });
  env.putPart(entryV2('skill-research', { files: [{ src: 'payload/skills/skill-research/SKILL.md', dest: SKILL, mode: 'managed' }] }), { 'payload/skills/skill-research/SKILL.md': '# research\n' });
  env.putPart(entryV2('plugin-playwright', { plugins: [{ name: 'playwright', marketplace: 'acme/plugins' }] }));
  env.putPart(entryV2('skill-liteparse', { machine_steps: [{ run: 'npm install -g liteparse', undo: 'npm uninstall -g liteparse', ask: 'Install liteparse with npm install -g?' }] }));
  env.putPart(entryV2('memohopper', { mcp: [{ name: 'memo', config: { command: 'memo-server' } }] }));
  env.write('sync/lib/cli.mjs', fs.readFileSync(path.join(env.owner, 'sync/lib/cli.mjs'), 'utf8').replace(/ENGINE_VERSION = '[^']+'/, "ENGINE_VERSION = '9.9.9'"));
  c1 = env.release('first', 'v0.1.0');
  clone = env.cloneAt(c1);
});

beforeEach(reset);
after(() => env.cleanup());

test('uninstall removes the entry point, files and state folder and keeps the backups', async () => {
  await install();
  assert.equal(env.exists(ENTRY), true);
  assert.match(env.read(ENTRY), /Core rule text\./);
  assert.deepEqual(settings().statusLine, lineAt(env.cfg));
  assert.deepEqual(env.fakeGet().mcp, { memo: { command: 'memo-server' } });
  const r = ok(runCli(env, ['uninstall']));
  assert.equal(r.command, 'uninstall');
  assert.equal(r.mode, 'applied');
  for (const d of [ENTRY, TOOL, STATUS, SKILL, 'claude-manners/sync/sync.mjs', 'skills/claude-manners-sync/SKILL.md']) {
    assert.equal(env.exists(d), false, d);
    assert.ok(r.removed.includes(d), d);
  }
  const eng = r.removed.map((d) => d.startsWith('claude-manners/sync/') || d.startsWith('skills/claude-manners-sync/'));
  assert.equal(eng.lastIndexOf(false) < eng.indexOf(true), true, 'engine files are removed last');
  assert.equal(env.exists('claude-manners/state'), false);
  assert.equal(env.exists('claude-manners/sync'), false);
  assert.equal(env.exists('claude-manners/tools'), false);
  assert.equal(env.exists('skills/skill-research'), false);
  assert.equal(env.exists('claude-manners/backups'), true);
  const day = fs.readdirSync(path.join(env.cfg, 'claude-manners', 'backups'))[0];
  assert.equal(env.exists(`claude-manners/backups/${day}/${r.run}/files/${ENTRY}`), true);
  assert.equal(settings().statusLine, undefined);
  assert.deepEqual(env.fakeGet().mcp, {});
  assert.deepEqual(r.mcp, [{ name: 'memo', action: 'removed' }]);
  assert.equal(r.stays.clone, clone);
  assert.equal(r.stays.backups, path.join(env.cfg, 'claude-manners', 'backups'));
  assert.deepEqual(r.stays.files, []);
  assert.deepEqual(Object.keys(r).filter((k) => ['removed', 'restored', 'kept', 'settings_reverted', 'settings_conflicts', 'outside', 'stays'].includes(k)).length, 7);
});

test('a file that replaced the person\'s own file is put back from the backup', async () => {
  fs.mkdirSync(path.join(env.cfg, 'claude-manners', 'tools'), { recursive: true });
  fs.writeFileSync(path.join(env.cfg, TOOL), 'mine\n');
  await install(['core', 'sync-engine']);
  assert.equal(env.read(TOOL), 'echo core\n');
  const r = ok(runCli(env, ['uninstall']));
  assert.equal(env.read(TOOL), 'mine\n');
  assert.deepEqual(r.restored, [TOOL]);
  assert.equal(env.exists(ENTRY), false);
});

test('--delete-backups removes the backups and the then empty claude-manners folder', async () => {
  await install(['core', 'sync-engine']);
  const r = ok(runCli(env, ['uninstall', '--delete-backups']));
  assert.equal(env.exists('claude-manners'), false);
  assert.equal(r.stays.backups, null);
  assert.equal(env.exists(ENTRY), false);
});

test('uninstall restores a pre-existing statusLine exactly', async () => {
  const mine = { theme: 'dark', statusLine: { padding: 2, type: 'command', command: 'echo mine', extra: { b: [1, 2], a: null } }, other: 1 };
  setJson('settings.json', mine);
  const before = env.read('settings.json');
  const s = await install(undefined, { accept: ['/statusLine/command', '/statusLine/padding'] });
  assert.equal(settings().statusLine.command, lineAt(env.cfg).command);
  assert.equal(settings().statusLine.padding, 0);
  assert.equal(s.settings['/statusLine/command'].prev, 'echo mine');
  assert.equal(s.settings['/statusLine/padding'].prev, 2);
  const r = ok(runCli(env, ['uninstall']));
  assert.deepEqual(r.settings_reverted.sort(), ['/statusLine/command', '/statusLine/padding']);
  const now = settings();
  assert.deepEqual(now, mine);
  assert.deepEqual(Object.keys(now), Object.keys(mine));
  assert.deepEqual(Object.keys(now.statusLine), Object.keys(mine.statusLine));
  assert.deepEqual(Object.keys(now.statusLine.extra), ['b', 'a']);
  assert.equal(env.read('settings.json'), before);
});

test('a changed settings entry is asked, not reverted', async () => {
  await install();
  const edited = { ...settings(), statusLine: { type: 'command', command: 'echo changed' } };
  setJson('settings.json', edited);
  const q = asked(runCli(env, ['uninstall']));
  assert.equal(q.length, 1);
  assert.equal(q[0].kind, 'settings-conflict');
  assert.equal(q[0].pointer, '/statusLine/command');
  assert.deepEqual(q[0].options, ['keep', 'revert']);
  assert.match(q[0].flag, /--accept-settings/);
  assert.deepEqual(settings(), edited);
  assert.equal(env.exists(ENTRY), true);
  assert.equal(env.exists('claude-manners/state/state.json'), true);

  const kept = ok(runCli(env, ['uninstall', '--keep', '/statusLine/command']));
  assert.deepEqual(kept.settings_conflicts, ['/statusLine/command']);
  assert.deepEqual(settings(), { ...edited, statusLine: { command: 'echo changed' } });
  assert.equal(env.exists(ENTRY), false);
});

test('--accept-settings reverts a changed settings entry', async () => {
  await install();
  setJson('settings.json', { ...settings(), statusLine: { type: 'command', command: 'echo changed' } });
  const r = ok(runCli(env, ['uninstall', '--accept-settings', '/statusLine/command']));
  assert.deepEqual(r.settings_reverted.sort(), ['/statusLine/command', '/statusLine/padding', '/statusLine/type']);
  assert.equal(settings().statusLine, undefined);
});

test('a drive-path --accept-settings value is refused with the Git Bash hint', async () => {
  await install();
  const r = runCli(env, ['uninstall', '--plan', '--accept-settings', 'C:/Program Files/Git/statusLine']);
  assert.equal(r.status, 1);
  assert.match(r.json.error, /MSYS_NO_PATHCONV=1/);
});

test('a user-edited file is asked keep or revert', async () => {
  await install();
  fs.writeFileSync(path.join(env.cfg, TOOL), 'echo mine\n');
  const q = asked(runCli(env, ['uninstall']));
  assert.equal(q.length, 1);
  assert.equal(q[0].kind, 'local-edit-remove');
  assert.equal(q[0].dest, TOOL);
  assert.deepEqual(q[0].options, ['keep', 'revert']);
  assert.equal(env.exists(ENTRY), true);

  const kept = ok(runCli(env, ['uninstall', '--answers', `${TOOL}=keep`]));
  assert.deepEqual(kept.kept, [TOOL]);
  assert.deepEqual(kept.stays.files, [TOOL]);
  assert.equal(env.read(TOOL), 'echo mine\n');
  assert.equal(env.exists(ENTRY), false);
  assert.equal(env.exists('claude-manners/state'), false);
});

test('a user-edited file answered revert is removed (backed up first)', async () => {
  await install();
  fs.writeFileSync(path.join(env.cfg, TOOL), 'echo mine\n');
  const r = ok(runCli(env, ['uninstall', '--answers', `${TOOL}=revert`]));
  assert.equal(env.exists(TOOL), false);
  assert.ok(r.removed.includes(TOOL));
  const day = fs.readdirSync(path.join(env.cfg, 'claude-manners', 'backups'))[0];
  assert.equal(env.read(`claude-manners/backups/${day}/${r.run}/files/${TOOL}`), 'echo mine\n');
});

test('an edited entry point is a local-edit question too', async () => {
  await install();
  fs.appendFileSync(path.join(env.cfg, ENTRY), 'my own line\n');
  const q = asked(runCli(env, ['uninstall']));
  assert.deepEqual(q.map((x) => x.dest), [ENTRY]);
});

test('--plan writes nothing and lists files, settings, mcp, outside and stays', async () => {
  await install();
  const before = snap();
  const r = ok(runCli(env, ['uninstall', '--plan']));
  assert.deepEqual(snap(), before);
  assert.equal(r.mode, 'plan');
  assert.ok(r.files.some((f) => f.dest === ENTRY && f.action === 'delete'));
  assert.deepEqual(r.settings.map((s) => [s.pointer, s.action]).sort(), [['/statusLine/command', 'revert'], ['/statusLine/padding', 'revert'], ['/statusLine/type', 'revert']]);
  assert.deepEqual(r.mcp.map((m) => [m.name, m.action]), [['memo', 'remove']]);
  assert.equal(r.stays.clone, clone);
  assert.equal(r.stays.backups, path.join(env.cfg, 'claude-manners', 'backups'));
  assert.deepEqual(r.parts.map((p) => p.id).sort(), [...IDS].sort());
  assert.match(runCli(env, ['uninstall', '--plan'], { json: false }).text, /claude-manners rule file/);
  assert.equal(env.fakeGet().mcp.memo !== undefined, true);
});

test('--plan with open questions lists them and still exits 0', async () => {
  await install();
  fs.writeFileSync(path.join(env.cfg, TOOL), 'echo mine\n');
  const before = snap();
  const r = ok(runCli(env, ['uninstall', '--plan']));
  assert.deepEqual(r.questions.map((q) => q.kind), ['local-edit-remove']);
  assert.deepEqual(snap(), before);
});

test('outside lists plugins, recorded machine steps with undo text and unrecorded mcp servers', async () => {
  await install();
  setJson('settings.json', { ...settings(), enabledPlugins: { 'playwright@acme': true } });
  ok(runCli(env, ['steps', '--done', 'skill-liteparse:0']));
  const s = JSON.parse(env.read('claude-manners/state/state.json'));
  s.mcp = {};
  fs.writeFileSync(path.join(env.cfg, 'claude-manners', 'state', 'state.json'), JSON.stringify(s));
  const plan = ok(runCli(env, ['uninstall', '--plan']));
  const by = (o, k) => o.outside.filter((x) => x.kind === k);
  assert.deepEqual(by(plan, 'plugin').map((x) => x.part), ['plugin-playwright']);
  assert.match(by(plan, 'plugin')[0].text, /playwright/);
  assert.deepEqual(by(plan, 'machine').map((x) => [x.part, x.index, x.undo]), [['skill-liteparse', 0, 'npm uninstall -g liteparse']]);
  assert.equal(by(plan, 'machine')[0].text, 'Install liteparse with npm install -g?');
  assert.deepEqual(by(plan, 'mcp').map((x) => [x.part, x.undo]), [['memohopper', 'claude mcp remove memo -s user']]);
  const r = ok(runCli(env, ['uninstall']));
  assert.deepEqual(r.outside, plan.outside);
  assert.equal(env.exists('claude-manners/state'), false);
});

test('machine steps that were not recorded are not listed', async () => {
  await install();
  const r = ok(runCli(env, ['uninstall', '--plan']));
  assert.deepEqual(r.outside.filter((x) => x.kind === 'machine'), []);
});

test('uninstall works when the clone no longer exists', async () => {
  await install();
  ok(runCli(env, ['steps', '--done', 'skill-liteparse:0']));
  const file = path.join(env.cfg, 'claude-manners', 'state', 'state.json');
  const s = JSON.parse(fs.readFileSync(file, 'utf8'));
  s.repo.path = path.join(env.root, 'no-such-clone');
  fs.writeFileSync(file, JSON.stringify(s));
  const r = ok(runCli(env, ['uninstall']));
  assert.equal(env.exists(ENTRY), false);
  assert.equal(env.exists('claude-manners/state'), false);
  assert.equal(env.exists('claude-manners/sync'), false);
  assert.deepEqual(r.outside.map((x) => [x.kind, x.part, x.index, x.undo]), [['machine', 'skill-liteparse', 0, null]]);
  assert.ok(r.warnings.some((w) => /clone/.test(w)));
  assert.ok(r.warnings.some((w) => /undo text/.test(w)));
});

test('nothing installed is reported, not an error', () => {
  const r = ok(runCli(env, ['uninstall']));
  assert.equal(r.nothing_installed, true);
});

test('status reports installed parts, entry state, update and never writes', async () => {
  await install();
  const before = snap();
  const r = ok(runCli(env, ['status']));
  assert.equal(r.command, 'status');
  assert.deepEqual(r.installed.sort(), [...IDS].sort());
  assert.equal(r.repo.path, clone);
  assert.equal(r.tag, 'v0.1.0');
  assert.equal(r.engine.version, '9.9.9');
  assert.equal(env.stateOf().engine.version, '9.9.9');
  assert.equal(r.entry.state, 'ok');
  assert.equal(r.entry.path, path.join(env.cfg, 'rules', 'claude-manners.md'));
  assert.equal(r.crashed_run, null);
  assert.deepEqual(r.held, []);
  assert.deepEqual(r.update, { installed_tag: 'v0.1.0', latest_tag: 'v0.1.0', available: false });
  assert.deepEqual(r.problems, []);
  assert.deepEqual(snap(), before);
});

test('status on an edited entry point reports edited without asking', async () => {
  await install();
  fs.appendFileSync(path.join(env.cfg, ENTRY), 'mine\n');
  assert.equal(ok(runCli(env, ['status'])).entry.state, 'edited');
});

test('status with the clone gone leaves the latest tag empty', async () => {
  await install();
  const file = path.join(env.cfg, 'claude-manners', 'state', 'state.json');
  const s = JSON.parse(fs.readFileSync(file, 'utf8'));
  s.repo.path = path.join(env.root, 'no-such-clone');
  fs.writeFileSync(file, JSON.stringify(s));
  const r = ok(runCli(env, ['status']));
  assert.deepEqual(r.update, { installed_tag: 'v0.1.0', latest_tag: null, available: false });
  assert.deepEqual(r.problems.map((p) => p.kind), ['clone-missing']);
});

test('status reports a rule file that is a folder as a problem', async () => {
  await install();
  fs.rmSync(path.join(env.cfg, ENTRY));
  fs.mkdirSync(path.join(env.cfg, ENTRY));
  const r = ok(runCli(env, ['status']));
  assert.equal(r.entry.state, 'not-a-file');
  assert.deepEqual(r.problems.map((p) => p.kind), ['entry-not-a-file']);
});

test('a missing entry point is detected and status asks restore or remove', async () => {
  await install();
  fs.rmSync(path.join(env.cfg, ENTRY));
  const before = snap();
  const q = asked(runCli(env, ['status']));
  assert.equal(q.length, 1);
  assert.equal(q[0].kind, 'entry-missing');
  assert.deepEqual(q[0].options, ['restore', 'remove']);
  assert.equal(q[0].text, 'The claude-manners rule file is gone. Put it back, or remove the rest of claude-manners too?');
  assert.deepEqual(snap(), before);
});

test('status --entry restore puts the rule file back with the same bytes and writes only that', async () => {
  const s0 = await install();
  const bytes = fs.readFileSync(path.join(env.cfg, ENTRY));
  fs.rmSync(path.join(env.cfg, ENTRY));
  const gone = snap();
  const plan = ok(runCli(env, ['status', '--entry', 'restore', '--plan']));
  assert.equal(plan.mode, 'plan');
  assert.deepEqual(snap(), gone);
  const r = ok(runCli(env, ['status', '--entry', 'restore']));
  assert.equal(r.mode, 'applied');
  assert.deepEqual(r.result.written, [ENTRY]);
  assert.deepEqual(r.result.steps, []);
  assert.equal(r.entry.state, 'ok');
  assert.deepEqual(fs.readFileSync(path.join(env.cfg, ENTRY)), bytes);
  const s1 = env.stateOf();
  assert.equal(s1.files[ENTRY].hash, s0.files[ENTRY].hash);
  assert.equal(s1.runs.at(-1).status, 'done');
  const after = snap();
  const keys = Object.keys(after).filter((k) => !k.startsWith('claude-manners/state/') && !k.startsWith('claude-manners/backups/'));
  for (const k of keys) assert.equal(after[k], k === ENTRY ? Buffer.from(bytes).toString('base64') : gone[k], k);
  assert.equal(ok(runCli(env, ['status'])).entry.state, 'ok');
});

test('status --entry restore needs the clone', async () => {
  await install();
  fs.rmSync(path.join(env.cfg, ENTRY));
  const file = path.join(env.cfg, 'claude-manners', 'state', 'state.json');
  const s = JSON.parse(fs.readFileSync(file, 'utf8'));
  s.repo.path = path.join(env.root, 'no-such-clone');
  fs.writeFileSync(file, JSON.stringify(s));
  const r = runCli(env, ['status', '--entry', 'restore']);
  assert.equal(r.status, 1);
  assert.match(r.json.error, /clone/);
});

test('status --entry remove uninstalls and honors --plan', async () => {
  await install();
  fs.rmSync(path.join(env.cfg, ENTRY));
  const before = snap();
  const plan = ok(runCli(env, ['status', '--entry', 'remove', '--plan']));
  assert.equal(plan.mode, 'plan');
  assert.deepEqual(snap(), before);
  const r = ok(runCli(env, ['status', '--entry', 'remove']));
  assert.equal(r.mode, 'applied');
  assert.equal(env.exists('claude-manners/state'), false);
  assert.equal(env.exists(TOOL), false);
  assert.equal(env.exists('claude-manners/sync'), false);
  assert.ok(r.removed.includes(TOOL));
});

test('status --entry with another value is an error', async () => {
  await install();
  assert.equal(runCli(env, ['status', '--entry', 'maybe']).status, 1);
});

test('status shows a newer tag in the local clone as an update', async () => {
  await install();
  env.write('payload/tools/core-tool.sh', 'echo core two\n');
  const c2 = env.release('second', 'v0.2.0');
  env.cloneAt(c2);
  const r = ok(runCli(env, ['status']));
  assert.deepEqual(r.update, { installed_tag: 'v0.1.0', latest_tag: 'v0.2.0', available: true });
  assert.equal(r.tag, 'v0.1.0');
});

test('no dash characters in the command module', () => {
  const text = fs.readFileSync(new URL('../../sync/lib/cmd-remove.mjs', import.meta.url), 'utf8');
  assert.equal(text.includes(String.fromCharCode(0x2014)) || text.includes(String.fromCharCode(0x2013)), false);
});

test('an mcp server that existed before is left alone, counts as installed and is forgotten with its part', async () => {
  env.fakeSet({ mcp: { memo: { command: 'own-server' } }, calls: [] });
  const s = await install();
  assert.equal(s.mcp.memo, undefined);
  assert.deepEqual(s.mcp_kept, { memo: { part: 'memohopper' } });
  const plan = ok(runCli(env, ['update', '--plan']));
  assert.deepEqual(plan.mcp, []);
  assert.equal(plan.parts.find((p) => p.id === 'memohopper').noop, true);
  ok(runCli(env, ['uninstall', '--parts', 'memohopper']));
  assert.deepEqual(JSON.parse(env.read('claude-manners/state/state.json')).mcp_kept, {});
  assert.deepEqual(env.fakeGet().mcp, { memo: { command: 'own-server' } });
});
