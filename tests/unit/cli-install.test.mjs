import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createEnv, runCli, entryV2 } from '../helpers/cli-env.mjs';

const ENTRY = 'rules/claude-manners.md';
const MARK = '<!-- claude-manners entry point';
const UNDO = 'To remove everything: say "remove claude-manners". Anything it replaced is restored from backup.';
const TRY = 'Try it first: ask Claude to explain a change before it is made (-d), to plan before editing (-p), or to ask you questions first (-q).';
const LINE = { type: 'command', command: 'bash ~/.claude/claude-manners/tools/statusline.sh', padding: 0 };
const dash = (s) => s.includes(String.fromCharCode(0x2014)) || s.includes(String.fromCharCode(0x2013));

let env;
let clone;
let head;
let n = 0;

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
const fresh = () => {
  const d = path.join(env.root, `cfg-${++n}`);
  fs.mkdirSync(d, { recursive: true });
  return d;
};
const cli = (dir, args) => runCli(env, [...args, '--repo', clone, '--no-fetch'], { dir });
const read = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
const has = (dir, rel) => fs.existsSync(path.join(dir, rel));
const stateOf = (dir) => env.stateOf(dir);
const ids = (j) => j.parts.map((p) => (typeof p === 'string' ? p : p.id));
const hookFragment = (cmd) => JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command: cmd }] }] } });

before(() => {
  env = createEnv({ questions: true });
  const text = (id) => ({ [`payload/always-on/${id}.md`]: `Rule text of ${id}.\n` });
  const on = (id) => `payload/always-on/${id}.md`;
  env.putPart(entryV2('core', { always_on: 'payload/core/core.md' }), { 'payload/core/core.md': 'Core rule line.\n' });
  env.putPart(entryV2('update-check', {
    default_ticked: true, always_on: on('update-check'),
    files: [{ src: 'payload/hooks/update-check.sh', dest: 'claude-manners/hooks/update-check.sh', mode: 'managed' }],
    settings: ['payload/settings/fragments/update-check.json'],
  }), { ...text('update-check'), 'payload/hooks/update-check.sh': '#!/bin/sh\necho check\n', 'payload/settings/fragments/update-check.json': hookFragment('bash ~/.claude/claude-manners/hooks/update-check.sh') });
  env.putPart(entryV2('skill-clarify', {
    level: 'recommended', always_on: on('skill-clarify'),
    files: [{ src: 'payload/skills/clarify', dest: 'skills/clarify', mode: 'managed' }],
  }), { ...text('skill-clarify'), 'payload/skills/clarify/SKILL.md': '# Clarify\n' });
  env.putPart(entryV2('orchestration', { always_on: on('orchestration'), files: [{ src: 'payload/scripts/orch.sh', dest: 'claude-manners/scripts/orch.sh', mode: 'managed' }] }), { ...text('orchestration'), 'payload/scripts/orch.sh': 'echo orch\n' });
  env.putPart(entryV2('tidy', { needs: ['part:orchestration'], always_on: on('tidy') }), text('tidy'));
  env.putPart(entryV2('away-mode', { always_on: on('away-mode') }), text('away-mode'));
  env.putPart(entryV2('bypass-mode', { parent: 'away-mode', always_on: on('bypass-mode') }), text('bypass-mode'));
  env.putPart(entryV2('setting-no-cron', { needs: ['cmd:no-such-tool-xyz'] }));
  env.putPart(entryV2('setting-transcript-days', { needs: ['part:setting-no-cron'] }));
  env.putPart(entryV2('skill-research', { files: [{ src: 'payload/skills/research', dest: 'skills/research', mode: 'managed' }] }), { 'payload/skills/research/SKILL.md': '# Research\n' });
  env.putPart(entryV2('status-line', {
    files: [{ src: 'payload/tools/statusline.sh', dest: 'claude-manners/tools/statusline.sh', mode: 'managed' }],
    settings: ['payload/settings/fragments/status-line.json'],
  }), { 'payload/tools/statusline.sh': '#!/bin/sh\necho line\n', 'payload/settings/fragments/status-line.json': JSON.stringify({ statusLine: LINE }) });
  env.putPart(entryV2('style-short', {
    always_on: on('style-short'),
    values: [{ key: 'WORD', type: 'string', default: '', ask: 'Which word do you want repeated?', target: { always_on: true } }],
  }), { 'payload/always-on/style-short.md': 'Say {{WORD}} often.\n' });
  env.putPart(entryV2('fullscreen', { settings: ['payload/settings/fragments/fullscreen.json'] }), { 'payload/settings/fragments/fullscreen.json': JSON.stringify({ env: { CLAUDE_FULL: '1' } }) });
  head = env.release('fixture catalog', 'v2026.12.09.1');
  clone = env.cloneAt(head);
});

after(() => env.cleanup());

test('catalog lists the questions, choices, availability and first run', () => {
  const dir = fresh();
  const j = ok(cli(dir, ['catalog']));
  assert.equal(j.command, 'catalog');
  assert.equal(j.head, head);
  assert.equal(j.tag, 'v2026.12.09.1');
  assert.equal(j.first_run, true);
  assert.deepEqual(j.core, ['core', 'sync-engine']);
  assert.deepEqual(j.outside.map((p) => p.id), ['update-check']);
  assert.deepEqual(j.choices['core-only'], ['core', 'sync-engine', 'update-check']);
  assert.deepEqual(j.choices['core-recommended'], ['core', 'sync-engine', 'update-check', 'skill-clarify']);
  assert.equal(j.questions.length, 13);
  assert.deepEqual(j.questions.map((q) => q.order), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
  const planning = j.questions.find((q) => q.id === 'planning');
  assert.deepEqual(planning.parts.map((p) => p.id), ['skill-clarify', 'orchestration']);
  const row = planning.parts[0];
  for (const k of ['id', 'title', 'level', 'default_ticked', 'parent', 'card', 'use_when', 'installed', 'available', 'unmet_needs', 'needs_parts', 'values']) assert.ok(k in row, k);
  assert.equal(row.installed, false);
  assert.equal(row.available, true);
  assert.deepEqual(j.questions.find((q) => q.id === 'planning').parts[1].needs_parts, []);
  assert.deepEqual(j.questions.find((q) => q.id === 'coding-skills').parts.find((p) => p.id === 'tidy').needs_parts, ['part:orchestration'].map((s) => s.slice(5)));
  const cron = j.questions.find((q) => q.id === 'cc-settings').parts.find((p) => p.id === 'setting-no-cron');
  assert.equal(cron.available, false);
  assert.deepEqual(cron.unmet_needs, ['cmd:no-such-tool-xyz']);
  assert.deepEqual(j.unavailable.map((u) => u.id), ['setting-no-cron', 'setting-transcript-days']);
  assert.equal(j.questions.find((q) => q.id === 'terminal-look').parts.find((p) => p.id === 'status-line').level, 'optional');
  const wv = j.questions.find((q) => q.id === 'answer-style').parts[0].values;
  assert.deepEqual(wv, [{ key: 'WORD', ask: 'Which word do you want repeated?', type: 'string', default: '' }]);
  assert.ok(j.questions[0].parts.length >= 0);
  assert.equal(has(dir, 'claude-manners'), false);
  assert.ok(j.warnings.every((w) => !/skipped:/.test(w)), j.warnings.join('|'));
});

test('install core-only writes core, the engine and the default parts', () => {
  const dir = fresh();
  const j = ok(cli(dir, ['install', '--choice', 'core-only']));
  assert.equal(j.mode, 'applied');
  assert.deepEqual(ids(j), ['core', 'sync-engine', 'update-check']);
  const st = stateOf(dir);
  assert.deepEqual(Object.keys(st.parts).sort(), ['core', 'sync-engine', 'update-check']);
  assert.equal(st.repo.commit, head);
  assert.equal(st.repo.tag, 'v2026.12.09.1');
  assert.equal(st.parts.core.at_commit, head);
  assert.ok(st.seen.includes('orchestration'));
  assert.ok(st.seen.includes('core'));
  assert.equal(st.runs.length, 1);
  assert.equal(st.runs[0].status, 'done');
  assert.equal(has(dir, 'skills/clarify'), false);
  assert.equal(has(dir, 'claude-manners/hooks/update-check.sh'), true);
  assert.equal(has(dir, 'claude-manners/sync/sync.mjs'), true);
  assert.equal(JSON.parse(read(dir, 'settings.json')).hooks.SessionStart.length, 1);
  assert.equal(j.result.run, j.run);
});

test('the entry point is a regular file with the marker and the text of the chosen parts', () => {
  const dir = fresh();
  ok(cli(dir, ['install', '--choice', 'core-recommended']));
  const file = path.join(dir, ENTRY);
  const st = fs.lstatSync(file);
  assert.equal(st.isFile(), true);
  assert.equal(st.isSymbolicLink(), false);
  const text = read(dir, ENTRY);
  assert.ok(text.startsWith(MARK));
  const at = (s) => text.indexOf(s);
  assert.ok(at('Core rule line.') > 0);
  assert.ok(at('Rule text of update-check.') > at('Core rule line.'));
  assert.ok(at('Rule text of skill-clarify.') > 0);
  assert.equal(text.includes('Rule text of orchestration.'), false);
  assert.ok(text.includes('## Setup index'));
  assert.match(text, /Part orchestration: .*\(not installed, add it with: sync my setup, add orchestration\)/);
  assert.match(text, /Part skill-clarify: .*\(installed\)/);
  assert.equal(dash(text), false);
  const rec = stateOf(dir).files[ENTRY];
  assert.equal(rec.part, 'core');
  assert.equal(rec.existed_before, false);
});

test('parts.json lists the installed ids', () => {
  const dir = fresh();
  ok(cli(dir, ['install', '--choice', 'core-recommended']));
  assert.deepEqual(JSON.parse(read(dir, 'claude-manners/state/parts.json')).parts, ['core', 'skill-clarify', 'sync-engine', 'update-check']);
});

test('core-recommended adds the recommended parts and the default parts', () => {
  const dir = fresh();
  const j = ok(cli(dir, ['install', '--choice', 'core-recommended']));
  assert.deepEqual(ids(j), ['core', 'sync-engine', 'update-check', 'skill-clarify']);
  assert.equal(has(dir, 'skills/clarify/SKILL.md'), true);
  assert.equal(has(dir, 'claude-manners/scripts/orch.sh'), false);
});

test('pick installs exactly --parts and pulls in the parent and the needed parts', () => {
  const dir = fresh();
  const j = ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'bypass-mode,tidy', '--plan']));
  assert.deepEqual(ids(j), ['core', 'sync-engine', 'orchestration', 'away-mode', 'bypass-mode', 'tidy']);
  assert.deepEqual(j.added_needed, [{ id: 'away-mode', needed_by: ['bypass-mode'] }, { id: 'orchestration', needed_by: ['tidy'] }]);
  const reason = Object.fromEntries(j.parts.map((p) => [p.id, p.reason]));
  assert.equal(reason.core, 'always');
  assert.equal(reason.tidy, 'picked');
  assert.equal(reason['away-mode'], 'needed by bypass-mode');
  assert.equal(reason.orchestration, 'needed by tidy');
  assert.match(j.summary.join('\n'), /Also added because another part needs it: away-mode \(needed by bypass-mode\)/);
  const applied = ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'bypass-mode']));
  assert.deepEqual(applied.added_needed.map((a) => a.id), ['away-mode']);
  assert.equal(stateOf(dir).parts['update-check'], undefined);
  assert.deepEqual(Object.keys(stateOf(dir).parts).sort(), ['away-mode', 'bypass-mode', 'core', 'sync-engine']);
});

test('--without drops a part from the choice', () => {
  const dir = fresh();
  const j = ok(cli(dir, ['install', '--choice', 'core-recommended', '--without', 'update-check,skill-clarify']));
  assert.deepEqual(ids(j), ['core', 'sync-engine']);
  assert.equal(has(dir, 'claude-manners/hooks/update-check.sh'), false);
  assert.equal(read(dir, ENTRY).includes('Rule text of update-check.'), false);
});

test('a part with an unmet need is unavailable and so is what needs it', () => {
  const dir = fresh();
  const j = ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'setting-no-cron,setting-transcript-days,tidy', '--plan']));
  assert.deepEqual(j.unavailable, [
    { id: 'setting-no-cron', unmet: ['cmd:no-such-tool-xyz'] },
    { id: 'setting-transcript-days', unmet: ['part:setting-no-cron'] },
  ]);
  assert.equal(ids(j).includes('setting-no-cron'), false);
  assert.ok(ids(j).includes('tidy'));
  assert.match(j.summary.join('\n'), /Not available on this PC: Part setting-no-cron \(needs cmd:no-such-tool-xyz\)/);
});

test('--without on a needed part makes its dependant unavailable', () => {
  const dir = fresh();
  const j = ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'tidy', '--without', 'orchestration', '--plan']));
  assert.deepEqual(j.unavailable, [{ id: 'tidy', unmet: ['part:orchestration (left out)'] }]);
});

test('unknown ids, a missing choice and leaving out core are errors', () => {
  const dir = fresh();
  assert.match(cli(dir, ['install', '--choice', 'pick', '--parts', 'nope']).json.error, /unknown part/);
  assert.match(cli(dir, ['install']).json.error, /--choice/);
  assert.match(cli(dir, ['install', '--choice', 'core-only', '--without', 'core']).json.error, /cannot be left out/);
  assert.equal(has(dir, 'claude-manners'), false);
});

test('the plan summary has the undo line and the try-first line and writes nothing', () => {
  const dir = fresh();
  const j = ok(cli(dir, ['install', '--choice', 'core-recommended', '--plan']));
  assert.equal(j.mode, 'plan');
  assert.equal(j.choice, 'core-recommended');
  assert.equal(j.summary[0], 'claude-manners will install 4 parts.');
  assert.ok(j.summary.includes(UNDO));
  assert.ok(j.summary.includes(TRY));
  assert.ok(j.summary.some((l) => l.startsWith('- Part skill-clarify: rule text added to the entry point, skill clarify')));
  assert.ok(j.summary.some((l) => l.startsWith('- Part update-check: rule text added to the entry point, 1 file in claude-manners/, settings /hooks')));
  assert.ok(j.summary.some((l) => l.includes(ENTRY)));
  assert.ok(j.summary.some((l) => l.startsWith('Settings: hooks are added next to yours (SessionStart)')));
  assert.ok(j.summary.some((l) => l.startsWith('Folders outside claude-manners/:') && l.includes('skills/clarify')));
  assert.equal(j.summary.some(dash), false);
  assert.ok(j.files.some((f) => f.part === 'core' && f.dest === ENTRY && f.action === 'write'));
  assert.ok(j.settings.some((s) => s.part === 'update-check' && s.pointer === '/hooks/SessionStart/-' && s.conflict === false && s.prev === null));
  assert.deepEqual(j.mcp, []);
  assert.deepEqual(j.questions, []);
  assert.deepEqual(fs.readdirSync(dir), []);
  assert.equal(has(dir, 'claude-manners'), false);
  assert.equal(runCli(env, ['versions', '--repo', clone], { dir }).json.runs.length, 0);
});

test('a skill that already exists is skipped and reported while the rest installs', () => {
  const dir = fresh();
  fs.mkdirSync(path.join(dir, 'skills', 'research'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'skills', 'research', 'SKILL.md'), 'mine\n');
  const plan = ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'skill-research,skill-clarify', '--plan']));
  assert.deepEqual(plan.skipped, [{ part: 'skill-research', reason: 'skill-exists', dest: 'skills/research' }]);
  assert.match(plan.summary.join('\n'), /Skipped Part skill-research: skills\/research already exists/);
  const j = ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'skill-research,skill-clarify']));
  assert.deepEqual(j.skipped, plan.skipped);
  assert.deepEqual(ids(j), ['core', 'sync-engine', 'skill-clarify']);
  assert.equal(read(dir, 'skills/research/SKILL.md'), 'mine\n');
  assert.equal(stateOf(dir).parts['skill-research'], undefined);
  assert.equal(has(dir, 'skills/clarify/SKILL.md'), true);
  assert.equal(read(dir, ENTRY).includes('Rule text of skill-clarify.'), true);
  assert.match(read(dir, ENTRY), /Part skill-research: .*\(not installed/);
});

const find = (d, name) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? find(path.join(d, e.name), name) : e.name === name ? [path.join(d, e.name)] : []));

test('an existing statusLine is kept without --accept-settings and replaced with it', () => {
  const mine = { type: 'command', command: 'my-line', padding: 0 };
  const parts = ['install', '--choice', 'pick', '--parts', 'status-line'];
  const dir = fresh();
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ statusLine: mine }, null, 2));
  const plan = ok(cli(dir, [...parts, '--plan']));
  const s = plan.settings.find((x) => x.conflict);
  assert.equal(s.pointer, '/statusLine/command');
  assert.equal(s.accepted, false);
  assert.equal(s.prev, 'my-line');
  assert.ok(plan.summary.some((l) => l.includes('you already have a status line: left as it is')));
  const kept = ok(cli(dir, parts));
  assert.deepEqual(JSON.parse(read(dir, 'settings.json')).statusLine, mine);
  assert.deepEqual(kept.result.settings_skipped, ['/statusLine/command']);
  assert.equal(stateOf(dir).settings['/statusLine/command'], undefined);

  const dir2 = fresh();
  fs.writeFileSync(path.join(dir2, 'settings.json'), JSON.stringify({ statusLine: mine }, null, 2));
  const plan2 = ok(cli(dir2, [...parts, '--accept-settings', '/statusLine', '--plan']));
  assert.ok(plan2.settings.find((x) => x.conflict).accepted);
  assert.ok(plan2.summary.some((l) => l.includes('you already have a status line: yours is backed up and put back when you remove claude-manners')));
  const j = ok(cli(dir2, [...parts, '--accept-settings', '/statusLine']));
  assert.deepEqual(JSON.parse(read(dir2, 'settings.json')).statusLine, LINE);
  assert.deepEqual(j.result.settings_written, ['/statusLine/command']);
  const rec = stateOf(dir2).settings['/statusLine/command'];
  assert.equal(rec.prev, 'my-line');
  assert.equal(rec.value, LINE.command);
  const backups = find(path.join(dir2, 'claude-manners'), 'settings.json');
  assert.equal(backups.length, 1);
  assert.deepEqual(JSON.parse(fs.readFileSync(backups[0], 'utf8')).statusLine, mine);
});

test('a statusLine that is not an object is accepted with the plain pointer', () => {
  const dir = fresh();
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ statusLine: 'old-line' }));
  const plan = ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'status-line', '--plan']));
  assert.equal(plan.settings.find((x) => x.conflict).pointer, '/statusLine');
  ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'status-line', '--accept-settings', '/statusLine']));
  assert.deepEqual(JSON.parse(read(dir, 'settings.json')).statusLine, LINE);
  assert.equal(stateOf(dir).settings['/statusLine'].prev, 'old-line');
});

test('settings that change sensitive keys need --confirm-risky', () => {
  const dir = fresh();
  const plan = ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'fullscreen', '--plan']));
  assert.equal(plan.questions.length, 1);
  assert.equal(plan.questions[0].kind, 'risky');
  const q = asked(cli(dir, ['install', '--choice', 'pick', '--parts', 'fullscreen']));
  assert.equal(q[0].kind, 'risky');
  assert.equal(q[0].id, 'fullscreen');
  assert.equal(has(dir, 'claude-manners'), false);
  ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'fullscreen', '--confirm-risky', 'fullscreen']));
  assert.equal(JSON.parse(read(dir, 'settings.json')).env.CLAUDE_FULL, '1');
});

test('a local edit of the entry point asks keep or overwrite', () => {
  const dir = fresh();
  ok(cli(dir, ['install', '--choice', 'core-only']));
  const original = read(dir, ENTRY);
  fs.writeFileSync(path.join(dir, ENTRY), `${original}my own line\n`);
  const args = ['install', '--choice', 'core-recommended'];
  const q = asked(cli(dir, args));
  assert.equal(q.length, 1);
  assert.equal(q[0].kind, 'local-edit');
  assert.equal(q[0].dest, ENTRY);
  assert.equal(q[0].part, 'core');
  assert.deepEqual(q[0].options, ['keep', 'overwrite']);
  assert.ok(read(dir, ENTRY).includes('my own line'));
  const plan = ok(cli(dir, [...args, '--plan']));
  assert.equal(plan.questions[0].kind, 'local-edit');

  const dir2 = fresh();
  ok(cli(dir2, ['install', '--choice', 'core-only']));
  fs.appendFileSync(path.join(dir2, ENTRY), 'my own line\n');
  ok(cli(dir2, [...args, '--keep', ENTRY]));
  assert.ok(read(dir2, ENTRY).includes('my own line'));
  assert.equal(stateOf(dir2).files[ENTRY].held, true);

  const dir3 = fresh();
  ok(cli(dir3, ['install', '--choice', 'core-only']));
  fs.appendFileSync(path.join(dir3, ENTRY), 'my own line\n');
  ok(cli(dir3, [...args, '--overwrite', ENTRY]));
  assert.equal(read(dir3, ENTRY).includes('my own line'), false);
  assert.ok(read(dir3, ENTRY).includes('Rule text of skill-clarify.'));
  assert.ok(find(path.join(dir3, 'claude-manners'), 'claude-manners.md').some((f) => fs.readFileSync(f, 'utf8').includes('my own line')));
});

test('a value without a default asks, and the answer lands in the entry point', () => {
  const dir = fresh();
  const args = ['install', '--choice', 'pick', '--parts', 'style-short'];
  const q = asked(cli(dir, args));
  assert.equal(q.length, 1);
  assert.deepEqual({ kind: q[0].kind, part: q[0].part, key: q[0].key, ask: q[0].ask, type: q[0].type }, { kind: 'value', part: 'style-short', key: 'WORD', ask: 'Which word do you want repeated?', type: 'string' });
  assert.equal(has(dir, 'claude-manners'), false);
  assert.equal(asked(cli(dir, [...args, '--plan'])).length, 1);
  ok(cli(dir, [...args, '--values', 'WORD=banana']));
  assert.ok(read(dir, ENTRY).includes('Say banana often.'));
  assert.equal(stateOf(dir).values.WORD, 'banana');
});

test('a crashed run blocks install until it is finished', () => {
  const dir = fresh();
  ok(cli(dir, ['install', '--choice', 'core-only']));
  const st = stateOf(dir);
  st.runs.push({ id: '20990101-000000', kind: 'apply', at: new Date().toISOString(), from: null, to: null, status: 'started', backup: 'claude-manners/backups/2099-01-01/20990101-000000' });
  fs.writeFileSync(path.join(dir, 'claude-manners', 'state', 'state.json'), JSON.stringify(st));
  const q = asked(cli(dir, ['install', '--choice', 'core-only']));
  assert.equal(q[0].kind, 'crash');
  ok(cli(dir, ['install', '--choice', 'core-only', '--crash', 'finish']));
});

test('install twice changes nothing the second time', () => {
  const dir = fresh();
  ok(cli(dir, ['install', '--choice', 'core-recommended']));
  const before = read(dir, ENTRY);
  const j = ok(cli(dir, ['install', '--choice', 'core-recommended']));
  assert.deepEqual(j.result.written, []);
  assert.equal(read(dir, ENTRY), before);
});

test('catalog after an install marks the parts installed and first_run false', () => {
  const dir = fresh();
  ok(cli(dir, ['install', '--choice', 'core-recommended']));
  const j = ok(cli(dir, ['catalog']));
  assert.equal(j.first_run, false);
  const row = j.questions.find((q) => q.id === 'planning').parts.find((p) => p.id === 'skill-clarify');
  assert.equal(row.installed, true);
});
