import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createEnv, runCli, entryV2, PROJECT } from '../helpers/cli-env.mjs';

const ENTRY = 'rules/claude-manners.md';
const MARK = '<!-- claude-manners entry point';
const UNDO = 'To remove everything: say "remove claude-manners". Anything it replaced is restored from backup.';
const TRY = 'Try it first: ask Claude to explain a change before it is made (-d), to plan before editing (-p), or to ask you questions first (-q).';
const TRY_O = 'Try it first: ask Claude to explain a change before it is made (-d), to plan before editing (-p), or to orchestrate a big task (-o).';
const LINE = { type: 'command', command: 'bash ~/.claude/claude-manners/tools/statusline.sh', padding: 0 };
const aim = (dir, s) => s.replace('~/.claude/', `${dir.replace(/\\/g, '/')}/`);
const VERIFY = 'skills/verification-before-completion';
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
const plain = (dir, args) => runCli(env, [...args, '--repo', clone, '--no-fetch'], { dir, json: false }).text;
const read = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
const has = (dir, rel) => fs.existsSync(path.join(dir, rel));
const stateOf = (dir) => env.stateOf(dir);
const ids = (j) => j.parts.map((p) => (typeof p === 'string' ? p : p.id));
const hookFragment = (cmd) => JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command: cmd }] }] } });

before(() => {
  env = createEnv({ questions: true });
  const text = (id) => ({ [`payload/always-on/${id}.md`]: `Rule text of ${id}.\n` });
  const on = (id) => `payload/always-on/${id}.md`;
  env.putPart(entryV2('core', { always_on: 'payload/core/core.md', files: [{ src: 'payload/skills/verification-before-completion', dest: VERIFY, mode: 'managed' }] }), { 'payload/core/core.md': 'Core rule line.\n', 'payload/skills/verification-before-completion/SKILL.md': '# Verify\n' });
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
  env.putPart(entryV2('bypass-mode', { parent: 'away-mode', always_on: on('bypass-mode'), settings: ['payload/settings/fragments/bypass.json'] }), { ...text('bypass-mode'), 'payload/settings/fragments/bypass.json': JSON.stringify({ permissions: { defaultMode: 'bypassPermissions' } }) });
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
  env.putPart(entryV2('fullscreen', { settings: ['payload/settings/fragments/fullscreen.json'] }), { 'payload/settings/fragments/fullscreen.json': JSON.stringify({ env: { CLAUDE_FULL: '1', CLAUDE_FULL_B: '1' } }) });
  env.putPart(entryV2('setting-utf8', { default_ticked: true, settings: ['payload/settings/fragments/setting-utf8.json'] }), { 'payload/settings/fragments/setting-utf8.json': JSON.stringify({ env: { PYTHONUTF8: '1' } }) });
  env.putPart(JSON.parse(fs.readFileSync(path.join(PROJECT, 'catalog', 'skill-overrides.json'), 'utf8')));
  env.write('catalog/cards/pitches.json', JSON.stringify({ 'update-check': 'One line when a new version is out.', 'skill-clarify': 'Every open choice settled before work starts.', 'setting-utf8': 'No garbled text from Python on Windows.', orchestration: 'Big tasks split over cheap Haiku workers.', 'skill-research': '   ' }));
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
  assert.deepEqual(j.core, ['core', 'sync-engine', 'compact-window']);
  assert.deepEqual(j.outside.map((p) => p.id), ['update-check']);
  assert.deepEqual(j.choices['core-only'], ['core', 'sync-engine', 'compact-window', 'update-check']);
  assert.deepEqual(j.choices['core-recommended'], ['core', 'sync-engine', 'compact-window', 'update-check', 'skill-clarify', 'setting-utf8']);
  assert.equal(j.questions.length, 14);
  assert.deepEqual(j.questions.map((q) => q.order), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
  const planning = j.questions.find((q) => q.id === 'planning');
  assert.deepEqual(planning.parts.map((p) => p.id), ['skill-clarify', 'orchestration']);
  const row = planning.parts[0];
  for (const k of ['id', 'title', 'level', 'default_ticked', 'parent', 'card', 'use_when', 'installed', 'available', 'unmet_needs', 'needs_parts', 'values']) assert.ok(k in row, k);
  assert.equal(row.installed, false);
  assert.equal(row.available, true);
  for (const k of ['pitch', 'preview']) assert.ok(k in row, k);
  assert.equal(row.pitch, 'Every open choice settled before work starts.');
  assert.equal(row.preview, ['**Part skill-clarify**', 'Every open choice settled before work starts.', '', 'Recommended', 'When: Used when the person asks for it.', 'Costs: Not measured.'].join('\n'));
  assert.equal(planning.parts[1].pitch, 'Big tasks split over cheap Haiku workers.');
  const bare = j.questions.find((q) => q.id === 'coding-skills').parts.find((p) => p.id === 'tidy');
  assert.equal(bare.pitch, null);
  assert.equal(bare.preview.split('\n')[1], 'Does one small thing for the person.');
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

test('catalog gives a preview for each install choice, without core and the engine', () => {
  const j = ok(cli(fresh(), ['catalog']));
  assert.deepEqual(Object.keys(j.choice_previews), ['core-recommended']);
  assert.equal(j.choice_previews['core-recommended'], [
    '**Core Recommendations**',
    '- Part update-check: One line when a new version is out.',
    '- Part skill-clarify: Every open choice settled before work starts.',
    '- Part setting-utf8: No garbled text from Python on Windows.',
  ].join('\n'));
});

test('catalog gives four install options with short descriptions and previews', () => {
  const j = ok(cli(fresh(), ['catalog']));
  assert.deepEqual(j.install_options.map((o) => o.label), ['Core Recommendations', 'Core Recommendations + optionals', 'Let me pick everything', 'Show details']);
  for (const o of j.install_options) {
    assert.deepEqual(Object.keys(o), ['label', 'description', 'preview']);
    assert.equal(o.description.includes('\n'), false);
    assert.ok(o.description.length <= 80, o.description);
    assert.equal(dash(o.preview) || dash(o.description), false);
  }
  assert.equal(j.install_options[0].preview, j.choice_previews['core-recommended']);
  assert.equal(j.install_options[0].description, 'Installs the parts listed above, after one confirm.');
  const optText = 'Installs the parts listed above, then asks about the optional parts.';
  assert.equal(j.install_options[1].description, optText);
  assert.equal(j.install_options[1].preview, `**Core Recommendations + optionals**\n${optText}`);
  const text = `${j.questions.length} short questions about every part. Recommended parts come ticked.`;
  assert.equal(j.install_options[2].description, text);
  assert.equal(j.install_options[2].preview, `**Let me pick everything**\n${text}`);
  assert.equal(j.install_options[3].preview, '**Show details**\nThe full card of every part: what, when, gain, cost and an example.');
});

test('install core-only writes core, the engine and update-check only', () => {
  const dir = fresh();
  const j = ok(cli(dir, ['install', '--choice', 'core-only']));
  assert.equal(j.mode, 'applied');
  assert.deepEqual(ids(j), ['core', 'sync-engine', 'compact-window', 'update-check']);
  const st = stateOf(dir);
  assert.deepEqual(Object.keys(st.parts).sort(), ['compact-window', 'core', 'sync-engine', 'update-check']);
  assert.equal(JSON.parse(read(dir, 'settings.json')).env, undefined);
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

test('core-only plan lists core, the engine and update-check and not setting-utf8', () => {
  const j = ok(cli(fresh(), ['install', '--choice', 'core-only', '--plan']));
  assert.deepEqual(ids(j), ['core', 'sync-engine', 'compact-window', 'update-check']);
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
  assert.deepEqual(JSON.parse(read(dir, 'claude-manners/state/parts.json')).parts, ['compact-window', 'core', 'setting-utf8', 'skill-clarify', 'sync-engine', 'update-check']);
});

test('core-recommended adds the recommended parts and the default parts', () => {
  const dir = fresh();
  const j = ok(cli(dir, ['install', '--choice', 'core-recommended']));
  assert.deepEqual(ids(j), ['core', 'sync-engine', 'compact-window', 'update-check', 'skill-clarify', 'setting-utf8']);
  assert.equal(JSON.parse(read(dir, 'settings.json')).env.PYTHONUTF8, '1');
  assert.equal(has(dir, 'skills/clarify/SKILL.md'), true);
  assert.equal(has(dir, 'claude-manners/scripts/orch.sh'), false);
});

test('pick installs exactly --parts and pulls in the parent and the needed parts', () => {
  const dir = fresh();
  const j = ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'bypass-mode,tidy', '--plan']));
  assert.deepEqual(ids(j), ['core', 'sync-engine', 'compact-window', 'orchestration', 'away-mode', 'bypass-mode', 'tidy']);
  assert.deepEqual(j.added_needed, [{ id: 'away-mode', needed_by: ['bypass-mode'] }, { id: 'orchestration', needed_by: ['tidy'] }]);
  const reason = Object.fromEntries(j.parts.map((p) => [p.id, p.reason]));
  assert.equal(reason.core, 'always');
  assert.equal(reason.tidy, 'picked');
  assert.equal(reason['away-mode'], 'needed by bypass-mode');
  assert.equal(reason.orchestration, 'needed by tidy');
  assert.match(j.summary.join('\n'), /Also added because another part needs it: away-mode \(needed by bypass-mode\)/);
  const applied = ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'bypass-mode', '--confirm-risky', 'bypass-mode']));
  assert.deepEqual(applied.added_needed.map((a) => a.id), ['away-mode']);
  assert.equal(stateOf(dir).parts['update-check'], undefined);
  assert.deepEqual(Object.keys(stateOf(dir).parts).sort(), ['away-mode', 'bypass-mode', 'compact-window', 'core', 'sync-engine']);
});

test('--without drops a part from the choice', () => {
  const dir = fresh();
  const j = ok(cli(dir, ['install', '--choice', 'core-recommended', '--without', 'update-check,skill-clarify,setting-utf8']));
  assert.deepEqual(ids(j), ['core', 'sync-engine', 'compact-window']);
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
  assert.equal(j.summary[0], 'claude-manners will install 6 new parts.');
  assert.ok(j.summary.includes(UNDO));
  assert.ok(j.summary.includes(TRY));
  assert.ok(j.summary.some((l) => l.startsWith('- Part skill-clarify: rule text added to the entry point, skill clarify')));
  assert.ok(j.summary.some((l) => l.startsWith('- Part update-check: rule text added to the entry point, 1 file in claude-manners/, settings /hooks')));
  assert.ok(j.summary.some((l) => l.includes(ENTRY)));
  assert.ok(j.summary.includes(`Hook: SessionStart runs ${aim(dir, 'bash ~/.claude/claude-manners/hooks/update-check.sh')}.`));
  assert.ok(j.summary.includes('Setting: /env/PYTHONUTF8 = "1".'));
  assert.equal(j.summary.some((l) => l.startsWith('Confirm step')), false);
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

test('the plan has a confirm list: a header, one line per part, a footer, no dashes', () => {
  const dir = fresh();
  const j = ok(cli(dir, ['install', '--choice', 'core-recommended', '--plan']));
  const cat = ok(cli(dir, ['catalog']));
  const rows = [...cat.questions.flatMap((q) => q.parts), ...cat.outside];
  const order = ['core', 'sync-engine', 'compact-window', ...j.parts.map((p) => p.id).filter((id) => !['core', 'sync-engine', 'compact-window'].includes(id))];
  assert.equal(order.length, 6);
  assert.equal(j.confirm.length, order.length + 2);
  assert.equal(j.confirm[0], 'Core Recommendations installs these 6 parts:');
  assert.equal(j.confirm.at(-1), 'Nothing is written until you choose Install.');
  order.forEach((id, i) => {
    const line = j.confirm[i + 1];
    const row = rows.find((p) => p.id === id);
    if (row) assert.equal(line, `- ${row.title}: ${row.pitch ?? row.card.what}`);
    else assert.match(line, /^- .+: .+$/);
  });
  assert.equal(j.confirm.some(dash), false);
});

test('the confirm list leaves out a part whose settings the person keeps, and the count matches', () => {
  const dir = fresh();
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ env: { PYTHONUTF8: '0' } }, null, 2));
  const j = ok(cli(dir, ['install', '--choice', 'core-recommended', '--plan']));
  assert.ok(ids(j).includes('setting-utf8'));
  assert.equal(j.confirm[0], 'Core Recommendations installs these 5 parts:');
  assert.equal(j.confirm.length, 7);
  assert.equal(j.confirm.some((l) => l.includes('setting-utf8') || l.includes('Part setting-utf8')), false);
  const lines = j.confirm.filter((l) => l.startsWith('- '));
  assert.equal(lines.length, 5);
  const applied = ok(cli(dir, ['install', '--choice', 'core-recommended']));
  assert.equal(applied.parts.length, 5);
  const again = ok(cli(fresh(), ['install', '--choice', 'core-recommended', '--accept-settings', '/env', '--plan']));
  assert.equal(again.confirm[0], 'Core Recommendations installs these 6 parts:');
});

test('the confirm list of the real catalog names every part of Core Recommendations and has no dashes', () => {
  const real = createEnv({ questions: true });
  try {
    fs.cpSync(path.join(PROJECT, 'catalog'), path.join(real.owner, 'catalog'), { recursive: true });
    fs.cpSync(path.join(PROJECT, 'payload'), path.join(real.owner, 'payload'), { recursive: true });
    real.write('CHANGES.md', fs.readFileSync(path.join(PROJECT, 'CHANGES.md'), 'utf8'));
    real.fakeSet({ version: '2.1.400 (Claude Code)' });
    const repo = real.cloneAt(real.release('real catalog', 'v2026.12.13.1'));
    const dir = path.join(real.root, 'cfg-real');
    fs.mkdirSync(dir, { recursive: true });
    const r = runCli(real, ['install', '--choice', 'core-recommended', '--plan', '--repo', repo, '--no-fetch'], { dir });
    assert.equal(r.status, 0, `${r.text}\n${r.stderr}`);
    const want = process.platform === 'win32' ? 18 : 17;
    const confirm = r.json.confirm;
    assert.equal(confirm[0], `Core Recommendations installs these ${want} parts:`);
    assert.equal(confirm.filter((l) => l.startsWith('- ')).length, want);
    assert.equal(confirm.some(dash), false);
  } finally {
    real.cleanup();
  }
});

test('the confirm list names the choice and leaves out a skipped part', () => {
  const dir = fresh();
  const only = ok(cli(dir, ['install', '--choice', 'core-only', '--plan']));
  assert.equal(only.confirm[0], 'Core only installs these 4 parts:');
  assert.equal(only.confirm.length, 6);
  fs.mkdirSync(path.join(dir, 'skills', 'research'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'skills', 'research', 'SKILL.md'), '# mine\n');
  const pick = ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'skill-research', '--plan']));
  assert.ok(pick.skipped.some((s) => s.part === 'skill-research'));
  assert.equal(pick.confirm[0], 'Your pick installs these 3 parts:');
  assert.equal(pick.confirm.length, 5);
  assert.equal(pick.confirm.some((l) => l.includes('Research')), false);
});

test('the short summary has one card block per new part and none of the file, hook or setting lines', () => {
  const dir = fresh();
  const j = ok(cli(dir, ['install', '--choice', 'core-recommended', '--plan']));
  const cat = ok(cli(dir, ['catalog']));
  const rows = cat.questions.flatMap((q) => q.parts);
  const pitchOf = (title) => { const p = rows.find((r) => r.title === title); return p ? (p.pitch ?? p.card.what) : null; };
  assert.equal(j.short_summary[0], j.summary[0]);
  assert.equal(j.short_summary[1], '');
  const partLines = j.short_summary.filter((l) => l.startsWith('▸ '));
  assert.ok(partLines.length >= 3);
  for (const l of partLines) {
    const title = l.slice(2);
    const want = pitchOf(title);
    const next = j.short_summary[j.short_summary.indexOf(l) + 1];
    if (want) assert.equal(next, `  ${want}`);
    else assert.ok(next.length > 4, l);
    assert.ok(j.short_summary[j.short_summary.indexOf(l) + 2].startsWith('  Adds: ') || j.short_summary[j.short_summary.indexOf(l) + 2] === '', l);
  }
  assert.equal(j.short_summary.some((l) => l.startsWith('- ')), false);
  assert.ok(j.short_summary.includes('▸ Part skill-clarify'));
  assert.ok(j.short_summary.includes('  Every open choice settled before work starts.'));
  assert.ok(j.short_summary.includes('  Adds: skill clarify'));
  assert.equal(j.short_summary.some((l) => /^(Setting|Hook|Folders outside)/.test(l) || l.includes(ENTRY)), false);
  assert.equal(j.short_summary.includes(TRY), false);
  assert.equal(j.short_summary.at(-2), 'Every file, hook and setting is listed under "Show every file and setting".');
  assert.equal(j.short_summary.at(-1), UNDO);
  assert.equal(j.short_summary.some(dash), false);
  const own = j.steps.filter((s) => s.kind === 'user');
  assert.equal(j.short_summary.includes('Steps for you:'), own.length > 0);
  assert.equal(j.short_summary.includes('Steps that need a separate yes:'), j.steps.length > own.length);
  assert.ok(j.summary.some((l) => l.startsWith('Setting:')));
  assert.equal(j.summary[0], 'claude-manners will install 6 new parts.');
});

test('the short summary keeps the confirm step and the skipped lines', () => {
  const dir = fresh();
  const plan = ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'bypass-mode', '--plan']));
  assert.ok(plan.short_summary.includes('Confirm step: Part bypass-mode changes sensitive settings (/permissions/defaultMode). You must type "confirm" before it is applied.'));
  fs.mkdirSync(path.join(dir, 'skills', 'research'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'skills', 'research', 'SKILL.md'), 'mine\n');
  const p2 = ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'skill-research,skill-clarify', '--plan']));
  assert.ok(p2.short_summary.some((l) => l.startsWith('Skipped Part skill-research:')));
});

test('the plan summary counts only parts that are not installed yet', () => {
  const dir = fresh();
  ok(cli(dir, ['install', '--choice', 'core-only']));
  const same = ok(cli(dir, ['install', '--choice', 'core-only', '--plan']));
  assert.equal(same.summary[0], 'No new parts to install.');
  const more = ok(cli(dir, ['install', '--choice', 'core-recommended', '--plan']));
  assert.equal(more.summary[0], 'claude-manners will install 2 new parts.');
});

test('a skill that already exists is skipped and reported while the rest installs', () => {
  const dir = fresh();
  fs.mkdirSync(path.join(dir, 'skills', 'research'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'skills', 'research', 'SKILL.md'), 'mine\n');
  const plan = ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'skill-research,skill-clarify', '--plan']));
  assert.deepEqual(plan.skipped, [{ part: 'skill-research', reason: 'skill-exists', dest: 'skills/research' }]);
  assert.match(plan.summary.join('\n'), /Skipped Part skill-research: skills\/research already exists and is not managed by claude-manners; yours is not touched\./);
  const j = ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'skill-research,skill-clarify']));
  assert.deepEqual(j.skipped, plan.skipped);
  assert.match(plain(dir, ['install', '--choice', 'pick', '--parts', 'skill-research,skill-clarify']), /Skipped Part skill-research: skills\/research already exists/);
  assert.deepEqual(ids(j), ['core', 'sync-engine', 'compact-window', 'skill-clarify']);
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
  assert.deepEqual(kept.skipped, [{ part: 'status-line', reason: 'settings-declined', dest: '/statusLine' }]);
  assert.equal(stateOf(dir).parts['status-line'], undefined);
  assert.equal(stateOf(dir).settings['/statusLine/command'], undefined);

  const dir2 = fresh();
  fs.writeFileSync(path.join(dir2, 'settings.json'), JSON.stringify({ statusLine: mine }, null, 2));
  const plan2 = ok(cli(dir2, [...parts, '--accept-settings', '/statusLine', '--plan']));
  assert.ok(plan2.settings.find((x) => x.conflict).accepted);
  assert.ok(plan2.summary.some((l) => l.includes('you already have a status line: yours is backed up and put back when you remove claude-manners')));
  const j = ok(cli(dir2, [...parts, '--accept-settings', '/statusLine']));
  assert.deepEqual(JSON.parse(read(dir2, 'settings.json')).statusLine, { ...LINE, command: aim(dir2, LINE.command) });
  assert.deepEqual(j.result.settings_written, ['/statusLine/command']);
  const rec = stateOf(dir2).settings['/statusLine/command'];
  assert.equal(rec.prev, 'my-line');
  assert.equal(rec.value, aim(dir2, LINE.command));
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
  assert.deepEqual(JSON.parse(read(dir, 'settings.json')).statusLine, { ...LINE, command: aim(dir, LINE.command) });
  assert.equal(stateOf(dir).settings['/statusLine'].prev, 'old-line');
});

test('a user skill folder with the name of a core skill is left alone and reported', () => {
  const dir = fresh();
  fs.mkdirSync(path.join(dir, VERIFY), { recursive: true });
  fs.writeFileSync(path.join(dir, VERIFY, 'SKILL.md'), 'mine\n');
  const plan = ok(cli(dir, ['install', '--choice', 'core-only', '--plan']));
  const entry = { part: 'core', reason: 'skill-exists', dest: VERIFY, kept: true };
  assert.deepEqual(plan.skipped, [entry]);
  const line = `Left alone: ${VERIFY} already exists and is not managed by claude-manners; yours is not touched. Part core is installed without it.`;
  assert.ok(plan.summary.includes(line));
  const j = ok(cli(dir, ['install', '--choice', 'core-only']));
  assert.deepEqual(j.skipped, [entry]);
  assert.ok(plain(dir, ['install', '--choice', 'core-only']).includes(line));
  assert.equal(fs.readFileSync(path.join(dir, VERIFY, 'SKILL.md'), 'utf8'), 'mine\n');
  assert.deepEqual(fs.readdirSync(path.join(dir, VERIFY)), ['SKILL.md']);
  assert.equal(stateOf(dir).parts.core.installed, true);
});

test('only bypass-mode needs --confirm-risky; setting-utf8 does not', () => {
  const dir = fresh();
  const plan = ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'setting-utf8', '--plan']));
  assert.deepEqual(plan.questions, []);
  assert.equal(plan.summary.some((l) => l.startsWith('Confirm step')), false);
  ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'setting-utf8']));
  assert.equal(JSON.parse(read(dir, 'settings.json')).env.PYTHONUTF8, '1');

  const dir2 = fresh();
  const args = ['install', '--choice', 'pick', '--parts', 'bypass-mode'];
  const plan2 = ok(cli(dir2, [...args, '--plan']));
  assert.equal(plan2.questions.length, 1);
  assert.equal(plan2.questions[0].kind, 'risky');
  assert.equal(plan2.questions[0].id, 'bypass-mode');
  assert.ok(plan2.summary.includes('Confirm step: Part bypass-mode changes sensitive settings (/permissions/defaultMode). You must type "confirm" before it is applied.'));
  const q = asked(cli(dir2, args));
  assert.equal(q[0].kind, 'risky');
  assert.equal(has(dir2, 'claude-manners'), false);
  ok(cli(dir2, [...args, '--confirm-risky', 'bypass-mode']));
  assert.equal(JSON.parse(read(dir2, 'settings.json')).permissions.defaultMode, 'bypassPermissions');
});

test('a part whose only settings the user keeps is not installed; with the accept flag it is', () => {
  const mine = JSON.stringify({ env: { PYTHONUTF8: '0' } }, null, 2);
  const args = ['install', '--choice', 'pick', '--parts', 'setting-utf8'];
  const dir = fresh();
  fs.writeFileSync(path.join(dir, 'settings.json'), mine);
  const plan = ok(cli(dir, [...args, '--plan']));
  assert.ok(ids(plan).includes('setting-utf8'));
  assert.ok(plan.summary.includes('If you keep your own env, Part setting-utf8 is not installed.'));
  const j = ok(cli(dir, args));
  assert.deepEqual(j.skipped, [{ part: 'setting-utf8', reason: 'settings-declined', dest: '/env' }]);
  assert.deepEqual(ids(j), ['core', 'sync-engine', 'compact-window']);
  assert.ok(plain(dir, args).includes('Skipped Part setting-utf8: you already have /env and kept it, so this part is not installed.'));
  assert.equal(stateOf(dir).parts['setting-utf8'], undefined);
  assert.deepEqual(JSON.parse(read(dir, 'claude-manners/state/parts.json')).parts, ['compact-window', 'core', 'sync-engine']);
  assert.equal(read(dir, 'settings.json'), mine);
  assert.match(read(dir, ENTRY), /Part setting-utf8: .*\(not installed/);

  const dir2 = fresh();
  fs.writeFileSync(path.join(dir2, 'settings.json'), mine);
  const j2 = ok(cli(dir2, [...args, '--accept-settings', '/env']));
  assert.deepEqual(j2.skipped, []);
  assert.ok(ids(j2).includes('setting-utf8'));
  assert.equal(stateOf(dir2).parts['setting-utf8'].installed, true);
  assert.equal(JSON.parse(read(dir2, 'settings.json')).env.PYTHONUTF8, '1');
});

test('a declined parent is dropped alone; a part with some settings added stays', () => {
  const dir = fresh();
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ permissions: { defaultMode: 'plan' } }));
  const j = ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'bypass-mode,away-mode', '--confirm-risky', 'bypass-mode']));
  assert.deepEqual(j.skipped, [{ part: 'bypass-mode', reason: 'settings-declined', dest: '/permissions' }]);
  assert.deepEqual(ids(j), ['core', 'sync-engine', 'compact-window', 'away-mode']);
  assert.equal(stateOf(dir).parts['bypass-mode'], undefined);
  assert.equal(read(dir, ENTRY).includes('Rule text of bypass-mode.'), false);

  const dir2 = fresh();
  fs.writeFileSync(path.join(dir2, 'settings.json'), JSON.stringify({ env: { CLAUDE_FULL: '0' } }));
  const j2 = ok(cli(dir2, ['install', '--choice', 'pick', '--parts', 'fullscreen']));
  assert.deepEqual(j2.skipped, []);
  assert.equal(stateOf(dir2).parts.fullscreen.installed, true);
  assert.deepEqual(JSON.parse(read(dir2, 'settings.json')).env, { CLAUDE_FULL: '0', CLAUDE_FULL_B: '1' });
});

test('skill-overrides asks for both lists and writes only the skills that were named', () => {
  const args = ['install', '--choice', 'pick', '--parts', 'skill-overrides'];
  const dir = fresh();
  assert.deepEqual(asked(cli(dir, [...args, '--plan'])).map((q) => q.key), ['SKILLS_OFF', 'SKILLS_CALL_ONLY']);
  assert.deepEqual(asked(cli(dir, args)).map((q) => q.key), ['SKILLS_OFF', 'SKILLS_CALL_ONLY']);
  assert.equal(has(dir, 'claude-manners'), false);
  ok(cli(dir, [...args, '--values', 'SKILLS_OFF=init', '--values', 'SKILLS_CALL_ONLY=']));
  assert.deepEqual(JSON.parse(read(dir, 'settings.json')).skillOverrides, { init: 'off' });

  const dir2 = fresh();
  ok(cli(dir2, [...args, '--values', 'SKILLS_OFF=', '--values', 'SKILLS_CALL_ONLY=']));
  assert.equal(has(dir2, 'settings.json') ? JSON.parse(read(dir2, 'settings.json')).skillOverrides : undefined, undefined);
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

test('a silent value without a default is not asked', () => {
  const e2 = createEnv({ questions: true });
  try {
    e2.putPart(entryV2('core', { always_on: 'payload/core/core.md' }), { 'payload/core/core.md': 'Core rule line.\n' });
    e2.putPart(entryV2('style-short', {
      always_on: 'payload/always-on/style-short.md',
      values: [{ key: 'WORD', type: 'string', default: '', ask: 'Which word do you want repeated?', target: { always_on: true }, silent: true }],
    }), { 'payload/always-on/style-short.md': 'Say {{WORD}} often.\n' });
    const head2 = e2.release('fixture silent', 'v2026.12.09.1');
    const clone2 = e2.cloneAt(head2);
    const dir2 = path.join(e2.root, 'cfg-silent');
    fs.mkdirSync(dir2, { recursive: true });
    const r = runCli(e2, ['install', '--choice', 'pick', '--parts', 'style-short', '--repo', clone2, '--no-fetch'], { dir: dir2 });
    assert.equal(r.status, 0, `${r.text}\n${r.stderr}`);
    assert.equal(r.json.ok, true);
  } finally {
    e2.cleanup();
  }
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

const startHooks = (dir) => (JSON.parse(read(dir, 'settings.json')).hooks?.SessionStart ?? []).flatMap((g) => g.hooks.map((h) => h.command));

test('hook commands point into a config folder that is not ~/.claude, and uninstall removes them', () => {
  const dir = fresh();
  const cmd = aim(dir, 'bash ~/.claude/claude-manners/hooks/update-check.sh');
  ok(cli(dir, ['install', '--choice', 'core-recommended']));
  assert.deepEqual(startHooks(dir), [cmd]);
  assert.deepEqual(Object.values(stateOf(dir).settings).filter((e) => e.pointer.startsWith('/hooks/')).map((e) => e.value.command), [cmd]);
  assert.equal(read(dir, 'settings.json').includes('~/.claude/'), false);
  ok(cli(dir, ['uninstall']));
  assert.deepEqual(startHooks(dir), []);
});

test('a config folder under the home folder is written as ~/<folder>/ and ~/.claude is left unchanged', () => {
  const under = path.join(env.home, '.claude-second');
  fs.mkdirSync(under, { recursive: true });
  ok(cli(under, ['install', '--choice', 'core-only']));
  assert.deepEqual(startHooks(under), ['bash ~/.claude-second/claude-manners/hooks/update-check.sh']);
  const main = path.join(env.home, '.claude');
  fs.mkdirSync(main, { recursive: true });
  ok(cli(main, ['install', '--choice', 'core-only']));
  assert.deepEqual(startHooks(main), ['bash ~/.claude/claude-manners/hooks/update-check.sh']);
});

test('the try-first line suggests -o only when orchestration is installed after the run', () => {
  const dir = fresh();
  const without = ok(cli(dir, ['install', '--choice', 'core-recommended', '--plan']));
  assert.ok(without.summary.includes(TRY));
  assert.equal(without.summary.includes(TRY_O), false);
  const withOrch = ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'orchestration', '--plan']));
  assert.ok(withOrch.summary.includes(TRY_O));
  assert.equal(withOrch.summary.includes(TRY), false);
  ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'orchestration']));
  const later = ok(cli(dir, ['install', '--choice', 'core-only', '--plan']));
  assert.ok(later.summary.includes(TRY_O));
});

test('the plan summary leaves out installed parts that have nothing to write', () => {
  const dir = fresh();
  ok(cli(dir, ['install', '--choice', 'core-only']));
  const j = ok(cli(dir, ['install', '--choice', 'core-recommended', '--plan']));
  assert.equal(j.summary[0], 'claude-manners will install 2 new parts.');
  assert.equal(j.summary.some((l) => l.includes('nothing to write')), false);
  assert.equal(j.summary.some((l) => l.startsWith('- Sync engine:')), false);
  assert.ok(j.summary.some((l) => l.startsWith('- Part update-check:')));
  assert.ok(j.summary.some((l) => l.startsWith('- Part skill-clarify:')));
  assert.ok(j.summary.some((l) => l.startsWith('- Part setting-utf8:')));
});

test('install records every recommended part as seen, even when it is left out', () => {
  const dir = fresh();
  ok(cli(dir, ['install', '--choice', 'core-only']));
  assert.deepEqual(stateOf(dir).seen_recommended, ['skill-clarify']);
});

test('catalog treats a blank pitch as no pitch', () => {
  const j = ok(cli(fresh(), ['catalog']));
  const row = j.questions.find((q) => q.id === 'coding-skills').parts.find((p) => p.id === 'skill-research');
  assert.equal(row.pitch, null);
  assert.equal(row.preview.split('\n')[1], 'Does one small thing for the person.');
});

const blocksOf = (text) => text.split('\n\n').filter((b) => b.startsWith('▸ '));

test('catalog gives install_cards: one block per part of Core Recommendations, a footer, no dashes', () => {
  const j = ok(cli(fresh(), ['catalog']));
  const head = j.install_cards.split('\n')[0];
  const n = Number(/^Core Recommendations adds these (\d+) parts$/.exec(head)?.[1]);
  const blocks = blocksOf(j.install_cards);
  assert.equal(blocks.length, n);
  assert.deepEqual(blocks.map((b) => b.split('\n')[0].slice(2)), j.choices['core-recommended'].filter((id) => !j.core.includes(id)).map((id) => [...j.questions.flatMap((q) => q.parts), ...j.outside].find((p) => p.id === id).title));
  assert.equal(blocks.some((b) => b.includes('(recommended)')), false);
  const rest = [...j.questions.flatMap((q) => q.parts), ...j.outside].filter((p) => p.level !== 'core' && !j.choices['core-recommended'].includes(p.id) && p.available).length;
  assert.ok(rest > 0);
  assert.ok(j.install_cards.endsWith(`\n\nEverything else (${rest} ${rest === 1 ? 'part' : 'parts'}) is optional. Choose "Core Recommendations + optionals" to add Core Recommendations and then pick from the rest, or "Let me pick everything" to choose each part yourself.`));
  assert.equal(dash(j.install_cards), false);
  assert.ok(blocks.find((b) => b.startsWith('▸ Part skill-clarify')).includes('\n  Adds: skill clarify'));
});

test('each catalog question has cards with one block per part', () => {
  const j = ok(cli(fresh(), ['catalog']));
  for (const q of j.questions) {
    assert.equal(q.cards.split('\n')[0], q.title);
    const blocks = blocksOf(q.cards);
    assert.equal(blocks.length, q.parts.length, q.id);
    q.parts.forEach((p, i) => assert.equal(blocks[i].split('\n')[0].slice(2).replace(' (recommended)', ''), p.title));
    assert.equal(blocks.some((b, i) => b.includes('(recommended)') !== (q.parts[i].level === 'recommended')), false, q.id);
    assert.equal(dash(q.cards), false);
    assert.equal(q.cards.endsWith('\n'), false);
  }
  const cron = ok(cli(fresh(), ['catalog'])).questions.find((q) => q.id === 'cc-settings');
  assert.ok(cron.cards.includes('▸ Part setting-no-cron\n  Not available here: cmd:no-such-tool-xyz'));
});

test('a part writing no files, hooks or settings gets the rule-text line, and the install plan agrees with the catalog', () => {
  const dir = fresh();
  const cat = ok(cli(dir, ['catalog']));
  const plan = ok(cli(dir, ['install', '--choice', 'core-recommended', '--plan']));
  assert.ok(blocksOf(cat.questions.find((q) => q.id === 'coding-skills').cards).find((b) => b.startsWith('▸ Part tidy')).endsWith('Adds: rule text in the rule file'));
  const addsIn = (lines, title) => {
    const i = lines.indexOf(`▸ ${title}`);
    return i < 0 ? null : lines[i + 2];
  };
  const catLines = cat.install_cards.split('\n');
  for (const title of ['Part update-check', 'Part skill-clarify', 'Part setting-utf8']) {
    assert.ok(addsIn(catLines, title), title);
    assert.equal(addsIn(plan.short_summary, title), addsIn(catLines, title), title);
  }
});

test('catalog cards and the install plan give the same Adds line for orchestration and status-line', () => {
  const dir = fresh();
  const cat = ok(cli(dir, ['catalog']));
  const plan = ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'orchestration,status-line', '--plan']));
  const cards = cat.questions.map((q) => q.cards).join('\n\n');
  const addsOf = (lines, title) => lines[lines.indexOf(`▸ ${title}`) + 2] ?? lines[lines.indexOf(`▸ ${title} (recommended)`) + 2];
  for (const title of ['Part orchestration', 'Part status-line']) {
    const want = addsOf(cards.split('\n'), title);
    assert.ok(want.startsWith('  Adds: '), `${title}: ${want}`);
    assert.equal(addsOf(plan.short_summary, title), want, title);
  }
  assert.equal(addsOf(plan.short_summary, 'Part orchestration'), '  Adds: 1 file');
  assert.equal(addsOf(plan.short_summary, 'Part status-line'), '  Adds: 1 setting, 1 file');
  assert.ok(plan.summary.some((l) => l.startsWith('- Part orchestration: ')));
  assert.equal(plan.summary.some((l) => l.startsWith('▸')), false);
});
