import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createEnv, runCli, entryV2 } from '../helpers/cli-env.mjs';

const ENTRY = 'rules/claude-manners.md';
const SKILL = 'skills/clarify/SKILL.md';
const dash = (s) => s.includes(String.fromCharCode(0x2014)) || s.includes(String.fromCharCode(0x2013));

let env;
let clone;
let c1;
let c2;
let c3;
let c4;
let c5;
let c6;
let c7;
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
const cli = (dir, args) => runCli(env, [...args, '--repo', clone, '--no-fetch'], { dir });
const read = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
const has = (dir, rel) => fs.existsSync(path.join(dir, rel));
const stateOf = (dir) => env.stateOf(dir);
const snap = (dir) => {
  const out = {};
  const rec = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) rec(path.join(d, e.name), r);
      else out[r] = fs.readFileSync(path.join(d, e.name)).toString('base64');
    }
  };
  rec(dir, '');
  return out;
};
const setup = () => {
  const dir = path.join(env.root, `cfg-${++n}`);
  fs.mkdirSync(dir, { recursive: true });
  env.cloneAt(c1);
  ok(cli(dir, ['install', '--choice', 'recommended', '--parts', 'orchestration,skill-liteparse']));
  return dir;
};
const to = (sha) => env.cloneAt(sha);
const setupAt = (sha) => {
  const dir = path.join(env.root, `cfg-${++n}`);
  fs.mkdirSync(dir, { recursive: true });
  env.cloneAt(sha);
  ok(cli(dir, ['install', '--choice', 'recommended']));
  return dir;
};

before(() => {
  env = createEnv({ questions: true });
  const on = (id) => `payload/always-on/${id}.md`;
  env.putPart(entryV2('core', { always_on: 'payload/core/core.md' }), { 'payload/core/core.md': 'Core rule line.\n' });
  env.putPart(entryV2('update-check', {
    default_ticked: true, always_on: on('update-check'),
    files: [{ src: 'payload/hooks/update-check.sh', dest: 'claude-manners/hooks/update-check.sh', mode: 'managed' }],
  }), { [on('update-check')]: 'Rule text of update-check.\n', 'payload/hooks/update-check.sh': '#!/bin/sh\necho check\n' });
  env.putPart(entryV2('skill-clarify', {
    level: 'recommended', always_on: on('skill-clarify'),
    files: [{ src: 'payload/skills/clarify', dest: 'skills/clarify', mode: 'managed' }],
  }), { [on('skill-clarify')]: 'Clarify rule v1.\n', 'payload/skills/clarify/SKILL.md': '# Clarify v1\n' });
  env.putPart(entryV2('orchestration', { files: [{ src: 'payload/scripts/orch.sh', dest: 'claude-manners/scripts/orch.sh', mode: 'managed' }] }), { 'payload/scripts/orch.sh': 'echo orch\n' });
  env.putPart(entryV2('skill-liteparse', { machine_steps: [{ run: 'echo install-it', undo: 'echo undo-it', ask: 'Install the helper tool?' }] }));
  env.putPart(entryV2('status-line'));
  c1 = env.release('base', 'v2026.12.09.1');

  env.write('payload/always-on/skill-clarify.md', 'Clarify rule v2.\n');
  env.write('payload/skills/clarify/SKILL.md', '# Clarify v2\n');
  env.putPart(entryV2('away-mode', { always_on: on('away-mode') }), { [on('away-mode')]: 'Away rule.\n' });
  env.write('catalog/cards/pitches.json', JSON.stringify({ 'away-mode': 'Add -away, leave, and come back to finished work.' }));
  env.write('CHANGES.md', '# Changes\n\n## v2026.12.09.2 - 2026-12-09\n\n- Clarify got sharper\n- Added away mode\n\n## v2026.12.09.1 - 2026-12-09\n\n- First release\n');
  c2 = env.release('second', 'v2026.12.09.2');

  fs.rmSync(path.join(env.owner, 'catalog', 'orchestration.json'));
  env.write('CHANGES.md', '## v2026.12.09.3 - 2026-12-09\n\n- Orchestration moved out\n- Settings:\n  - hooks: added\n\n' + fs.readFileSync(path.join(env.owner, 'CHANGES.md'), 'utf8'));
  c3 = env.release('third', 'v2026.12.09.3');

  env.write('sync/INTERFACES.md', `${fs.readFileSync(path.join(env.owner, 'sync', 'INTERFACES.md'), 'utf8')}\nExtra line for the engine test.\n`);
  c4 = env.release('fourth', 'v2026.12.09.4');
  env.putPart(entryV2('status-line', { level: 'recommended' }));
  c5 = env.release('fifth', 'v2026.12.09.5');
  const measured = (id, extra) => {
    const e = entryV2(id, extra);
    e.card.cost.tokens_always_on = { value: 300, how: 'estimated chars/4' };
    return e;
  };
  env.putPart(measured('skill-research', { level: 'recommended' }));
  env.putPart(entryV2('tidy'));
  env.putPart(entryV2('bypass-mode'));
  env.putPart(entryV2('skill-ui-craft', { condition: 'Only when the person works on web pages' }));
  env.putPart(entryV2('inbound-sessions'));
  c6 = env.release('sixth', 'v2026.12.09.6');
  env.putPart(entryV2('bypass-mode', { parent: 'away-mode' }));
  c7 = env.release('seventh', 'v2026.12.09.7');
  clone = env.user;
  env.cloneAt(c1);
});

after(() => env.cleanup());

test('update with nothing new does nothing and says so', () => {
  const dir = setup();
  const before = snap(dir);
  const j = ok(cli(dir, ['update']));
  assert.equal(j.command, 'update');
  assert.equal(j.mode, 'applied');
  assert.equal(j.nothing_to_do, true);
  assert.equal(j.run, null);
  assert.deepEqual(j.applied, []);
  assert.deepEqual(j.new_parts, []);
  assert.deepEqual(j.changes, []);
  assert.deepEqual(snap(dir), before);
  const plan = ok(cli(dir, ['update', '--plan']));
  assert.equal(plan.mode, 'plan');
  assert.equal(plan.nothing_to_do, true);
  assert.deepEqual(plan.files.filter((f) => f.action === 'write'), []);
});

test('update before install is a clear error', () => {
  env.cloneAt(c1);
  const dir = path.join(env.root, `cfg-${++n}`);
  fs.mkdirSync(dir, { recursive: true });
  assert.match(cli(dir, ['update']).json.error, /not installed/);
});

test('a changed always-on text re-renders the entry point and is listed', () => {
  const dir = setup();
  assert.ok(read(dir, ENTRY).includes('Clarify rule v1.'));
  to(c2);
  const plan = ok(cli(dir, ['update', '--plan']));
  assert.equal(plan.mode, 'plan');
  assert.equal(plan.engine_update, false);
  assert.equal(plan.nothing_to_do, false);
  assert.deepEqual(plan.rules_changed.sort(), [ENTRY, SKILL].sort());
  assert.ok(plan.files.some((f) => f.part === 'core' && f.dest === ENTRY && f.action === 'write'));
  assert.ok(plan.files.some((f) => f.part === 'skill-clarify' && f.dest === SKILL && f.action === 'write'));
  assert.ok(plan.summary.some((l) => l.startsWith('Rule and skill text that changes:') && l.includes(ENTRY)));
  assert.equal(dash(plan.summary.join('\n')), false);
  assert.ok(read(dir, ENTRY).includes('Clarify rule v1.'));

  const j = ok(cli(dir, ['update']));
  assert.equal(j.mode, 'applied');
  assert.equal(j.nothing_to_do, false);
  assert.equal(j.repo_advanced, true);
  assert.deepEqual(j.pending, []);
  assert.ok(j.applied.includes('core') && j.applied.includes('skill-clarify'));
  const text = read(dir, ENTRY);
  assert.ok(text.includes('Clarify rule v2.'));
  assert.equal(text.includes('Clarify rule v1.'), false);
  assert.equal(read(dir, SKILL), '# Clarify v2\n');
  const st = stateOf(dir);
  assert.equal(st.repo.commit, c2);
  assert.equal(st.repo.tag, 'v2026.12.09.2');
  for (const id of Object.keys(st.parts)) assert.equal(st.parts[id].at_commit, c2, id);
  assert.equal(st.runs.length, 2);
  assert.equal(ok(cli(dir, ['update'])).nothing_to_do, true);
});

test('the CHANGES lines between the two tags are listed, newest first', () => {
  const dir = setup();
  to(c3);
  const j = ok(cli(dir, ['update', '--plan']));
  assert.equal(j.from_tag, 'v2026.12.09.1');
  assert.equal(j.tag, 'v2026.12.09.3');
  assert.deepEqual(j.changes.map((c) => c.tag), ['v2026.12.09.3', 'v2026.12.09.2']);
  assert.deepEqual(j.changes[1].lines, ['Clarify got sharper', 'Added away mode']);
  assert.deepEqual(j.changes[0].settings, ['hooks: added']);
  const i = j.summary.indexOf('What is new in this release:');
  assert.ok(i >= 0);
  assert.deepEqual(j.summary.slice(i + 1, i + 8), ['v2026.12.09.3:', '- Orchestration moved out', '- Settings:', '  - hooks: added', 'v2026.12.09.2:', '- Clarify got sharper', '- Added away mode']);
  const one = ok(cli(setup(), ['update', '--plan']));
  assert.equal(one.nothing_to_do, true);
});

test('a new part is offered but not applied unless it is named in --parts', () => {
  const dir = setup();
  to(c2);
  const plan = ok(cli(dir, ['update', '--plan']));
  assert.deepEqual(plan.new_parts.map((p) => p.id), ['away-mode']);
  const row = plan.new_parts[0];
  assert.equal(row.selected, false);
  for (const k of ['title', 'card', 'use_when', 'level', 'available', 'pitch', 'preview']) assert.ok(k in row, k);
  assert.equal(row.pitch, 'Add -away, leave, and come back to finished work.');
  assert.equal(row.preview, ['**Part away-mode**', 'Add -away, leave, and come back to finished work.', '', 'When: Used when the person asks for it.', 'Costs: Not measured.'].join('\n'));
  assert.ok(plan.summary.some((l) => l.startsWith('New parts you can add (pass --parts <id>):')));
  assert.equal(plan.parts.some((p) => p.id === 'away-mode'), false);
  ok(cli(dir, ['update']));
  let st = stateOf(dir);
  assert.equal(st.parts['away-mode'], undefined);
  assert.equal(has(dir, ENTRY) && read(dir, ENTRY).includes('Away rule.'), false);
  assert.equal(ok(cli(dir, ['update', '--plan'])).new_parts.length, 0);
  assert.ok(st.seen.includes('away-mode'));
  const dir2 = setup();
  to(c2);
  const p2 = ok(cli(dir2, ['update', '--parts', 'away-mode', '--plan']));
  assert.equal(p2.new_parts[0].selected, true);
  assert.ok(p2.parts.some((p) => p.id === 'away-mode' && p.new === true));
  const j = ok(cli(dir2, ['update', '--parts', 'away-mode']));
  assert.ok(j.applied.includes('away-mode'));
  st = stateOf(dir2);
  assert.equal(st.parts['away-mode'].installed, true);
  assert.ok(read(dir2, ENTRY).includes('Away rule.'));
  assert.equal(st.repo.commit, c2);
});

test('--only applies just those parts and leaves the recorded commit alone', () => {
  const dir = setup();
  to(c2);
  const j = ok(cli(dir, ['update', '--only', 'skill-clarify']));
  assert.equal(j.repo_advanced, false);
  assert.deepEqual(j.applied.sort(), ['core', 'skill-clarify']);
  assert.ok(j.pending.includes('update-check'));
  assert.ok(j.pending.includes('orchestration'));
  const st = stateOf(dir);
  assert.equal(st.repo.commit, c1);
  assert.equal(st.repo.tag, 'v2026.12.09.1');
  assert.equal(st.parts['skill-clarify'].at_commit, c2);
  assert.equal(st.parts.orchestration.at_commit, c1);
  assert.equal(read(dir, SKILL), '# Clarify v2\n');
  const rest = ok(cli(dir, ['update']));
  assert.equal(rest.repo_advanced, true);
  assert.equal(stateOf(dir).repo.commit, c2);
  assert.match(cli(dir, ['update', '--only', 'nope']).json.error, /--only names part/);
});

test('--parts X --only Y does not install X and the entry point does not list it as installed', () => {
  const dir = setup();
  to(c2);
  const plan = ok(cli(dir, ['update', '--parts', 'away-mode', '--only', 'skill-clarify', '--plan']));
  assert.equal(plan.new_parts.find((p) => p.id === 'away-mode').selected, false);
  assert.equal(plan.parts.some((p) => p.id === 'away-mode'), false);
  const j = ok(cli(dir, ['update', '--parts', 'away-mode', '--only', 'skill-clarify']));
  assert.deepEqual(j.applied.sort(), ['core', 'skill-clarify']);
  assert.equal(stateOf(dir).parts['away-mode'], undefined);
  const text = read(dir, ENTRY);
  assert.equal(text.includes('Away rule.'), false);
  assert.match(text, /Part away-mode: .*\(not installed/);
  assert.equal(/Part away-mode: .*\(installed\)/.test(text), false);
  assert.match(cli(dir, ['update', '--parts', 'away-mode', '--only', 'nope']).json.error, /--only names part/);
});

test('a local edit asks keep or overwrite, and a kept file stops the commit from advancing', () => {
  const dir = setup();
  fs.appendFileSync(path.join(dir, SKILL), 'my note\n');
  to(c2);
  const q = asked(cli(dir, ['update']));
  assert.equal(q.length, 1);
  assert.equal(q[0].kind, 'local-edit');
  assert.equal(q[0].dest, SKILL);
  assert.deepEqual(q[0].options, ['keep', 'overwrite']);
  assert.equal(stateOf(dir).repo.commit, c1);
  assert.equal(ok(cli(dir, ['update', '--plan'])).questions[0].dest, SKILL);
  const kept = ok(cli(dir, ['update', '--keep', SKILL]));
  assert.equal(kept.repo_advanced, false);
  assert.ok(read(dir, SKILL).includes('my note'));
  assert.equal(stateOf(dir).repo.commit, c1);

  const dir2 = setup();
  fs.appendFileSync(path.join(dir2, SKILL), 'my note\n');
  to(c2);
  const j = ok(cli(dir2, ['update', '--overwrite', SKILL]));
  assert.equal(j.repo_advanced, true);
  assert.equal(read(dir2, SKILL), '# Clarify v2\n');
  assert.equal(stateOf(dir2).repo.commit, c2);
});

test('a local edit of the entry point asks too', () => {
  const dir = setup();
  fs.appendFileSync(path.join(dir, ENTRY), 'my own line\n');
  to(c2);
  const q = asked(cli(dir, ['update']));
  assert.deepEqual(q.map((x) => [x.kind, x.dest]), [['local-edit', ENTRY]]);
  ok(cli(dir, ['update', '--overwrite', ENTRY]));
  assert.equal(read(dir, ENTRY).includes('my own line'), false);
  assert.ok(read(dir, ENTRY).includes('Clarify rule v2.'));
});

test('--diff returns a unified diff only when asked', () => {
  const dir = setup();
  to(c2);
  const plain = ok(cli(dir, ['update', '--plan']));
  assert.equal('diffs' in plain, false);
  const j = ok(cli(dir, ['update', '--plan', '--diff', SKILL]));
  assert.deepEqual(Object.keys(j.diffs), [SKILL]);
  assert.match(j.diffs[SKILL], /^--- /m);
  assert.match(j.diffs[SKILL], /^-# Clarify v1$/m);
  assert.match(j.diffs[SKILL], /^\+# Clarify v2$/m);
  const all = ok(cli(dir, ['update', '--plan', '--diff', 'all']));
  assert.deepEqual(Object.keys(all.diffs).sort(), [ENTRY, SKILL].sort());
  assert.match(all.diffs[ENTRY], /^-Clarify rule v1\.$/m);
  assert.match(all.diffs[ENTRY], /^\+Clarify rule v2\.$/m);
  assert.equal(read(dir, SKILL), '# Clarify v1\n');
});

test('--plan writes nothing and creates no run', () => {
  const dir = setup();
  to(c2);
  const before = snap(dir);
  const st = stateOf(dir);
  const j = ok(cli(dir, ['update', '--plan', '--parts', 'away-mode', '--diff', 'all']));
  assert.equal(j.mode, 'plan');
  assert.deepEqual(snap(dir), before);
  assert.deepEqual(stateOf(dir).runs, st.runs);
  assert.equal(stateOf(dir).repo.commit, c1);
});

test('the engine goes first: it is updated alone, then update runs again for the rest', () => {
  const dir = setup();
  to(c4);
  const plan = ok(cli(dir, ['update', '--plan']));
  assert.equal(plan.engine_update, true);
  assert.deepEqual(plan.engine_files, ['claude-manners/sync/INTERFACES.md']);
  assert.ok(plan.summary[0].includes('sync tool'));
  assert.equal(stateOf(dir).repo.commit, c1);
  const j = ok(cli(dir, ['update']));
  assert.equal(j.mode, 'engine');
  assert.equal(j.updated, true);
  assert.match(j.next, /Run update again/);
  assert.ok(read(dir, 'claude-manners/sync/INTERFACES.md').endsWith('Extra line for the engine test.\n'));
  assert.equal(stateOf(dir).repo.commit, c1);
  const rest = ok(cli(dir, ['update']));
  assert.equal(rest.mode, 'applied');
  assert.equal(rest.engine_update, false);
  assert.equal(stateOf(dir).repo.commit, c4);
});

test('a part that left the catalog is reported and left as it is', () => {
  const dir = setup();
  to(c3);
  const plan = ok(cli(dir, ['update', '--plan']));
  assert.deepEqual(plan.retired, ['orchestration']);
  assert.ok(plan.summary.some((l) => l.startsWith('No longer in the catalog, left as they are: orchestration')));
  const j = ok(cli(dir, ['update']));
  assert.deepEqual(j.retired, ['orchestration']);
  assert.equal(j.repo_advanced, true);
  assert.equal(stateOf(dir).parts.orchestration.installed, true);
  assert.equal(read(dir, 'claude-manners/scripts/orch.sh'), 'echo orch\n');
  assert.equal(stateOf(dir).repo.commit, c3);
});

test('a machine step already recorded is not listed again', () => {
  const dir = setup();
  to(c2);
  const plan = ok(cli(dir, ['update', '--plan']));
  assert.deepEqual(plan.steps.map((s) => [s.part, s.index, s.kind, s.ask]), [['skill-liteparse', 0, 'machine', 'Install the helper tool?']]);
  assert.equal(ok(cli(dir, ['steps', '--done', 'skill-liteparse:0'])).recorded.length, 1);
  assert.deepEqual(ok(cli(dir, ['update', '--plan'])).steps, []);
  const j = ok(cli(dir, ['update']));
  assert.deepEqual(j.steps, []);
  assert.deepEqual(j.result.steps, []);
});

test('a machine step not yet recorded is listed on update', () => {
  const dir = setup();
  to(c2);
  const j = ok(cli(dir, ['update']));
  assert.deepEqual(j.steps.map((s) => `${s.part}:${s.index}`), ['skill-liteparse:0']);
});

test('a crashed run blocks update until it is finished', () => {
  const dir = setup();
  const st = stateOf(dir);
  st.runs.push({ id: '20990101-000000', kind: 'apply', at: new Date().toISOString(), from: null, to: null, status: 'started', backup: 'claude-manners/backups/2099-01-01/20990101-000000' });
  fs.writeFileSync(path.join(dir, 'claude-manners', 'state', 'state.json'), JSON.stringify(st));
  assert.equal(asked(cli(dir, ['update']))[0].kind, 'crash');
});

test('a part that became recommended is offered once, never again, and never when installed', () => {
  const dir = setupAt(c4);
  assert.deepEqual(stateOf(dir).seen_recommended, ['skill-clarify']);
  to(c5);
  const plan = ok(cli(dir, ['update', '--plan']));
  assert.deepEqual(plan.new_parts.map((p) => p.id), ['status-line']);
  const row = plan.new_parts[0];
  assert.equal(row.now_recommended, true);
  assert.equal(row.level, 'recommended');
  assert.equal(row.selected, false);
  assert.ok(plan.summary.includes('Now recommended and not installed (pass --parts <id> to add):'));
  assert.ok(plan.summary.some((l) => l.startsWith('- Part status-line (status-line): ')));
  assert.equal(plan.summary.some((l) => l.startsWith('New parts you can add')), false);
  ok(cli(dir, ['update']));
  const st = stateOf(dir);
  assert.equal(st.parts['status-line'], undefined);
  assert.ok(st.seen_recommended.includes('status-line'));
  assert.deepEqual(ok(cli(dir, ['update', '--plan'])).new_parts, []);
});

test('an installed recommended part is never offered, even with an old state', () => {
  const dir = setupAt(c4);
  const file = path.join(dir, 'claude-manners', 'state', 'state.json');
  const old = JSON.parse(fs.readFileSync(file, 'utf8'));
  delete old.seen_recommended;
  fs.writeFileSync(file, JSON.stringify(old));
  const plan = ok(cli(dir, ['update', '--plan']));
  assert.deepEqual(plan.new_parts, []);
  to(c5);
  const plan5 = ok(cli(dir, ['update', '--plan']));
  assert.deepEqual(plan5.new_parts.map((p) => p.id), ['status-line']);
  assert.equal(plan5.new_parts[0].now_recommended, true);
});

test('a recommended part named in --parts is added and offered no more', () => {
  const dir = setupAt(c4);
  to(c5);
  const j = ok(cli(dir, ['update', '--parts', 'status-line']));
  assert.ok(j.applied.includes('status-line'));
  assert.equal(stateOf(dir).parts['status-line'].installed, true);
  assert.deepEqual(ok(cli(dir, ['update', '--plan'])).new_parts, []);
});

test('an old state without seen_recommended is offered only the parts that became recommended since its install', () => {
  const dir = path.join(env.root, `cfg-${++n}`);
  fs.mkdirSync(dir, { recursive: true });
  env.cloneAt(c4);
  ok(cli(dir, ['install', '--choice', 'core-only']));
  const file = path.join(dir, 'claude-manners', 'state', 'state.json');
  const old = JSON.parse(fs.readFileSync(file, 'utf8'));
  delete old.seen_recommended;
  fs.writeFileSync(file, JSON.stringify(old));
  assert.equal(stateOf(dir).parts['skill-clarify'], undefined);
  assert.deepEqual(ok(cli(dir, ['update', '--plan'])).new_parts, []);
  to(c5);
  const plan = ok(cli(dir, ['update', '--plan']));
  assert.deepEqual(plan.new_parts.map((p) => p.id), ['status-line']);
  assert.equal(plan.new_parts[0].now_recommended, true);
});

const patchState = (dir, fn) => {
  const file = path.join(dir, 'claude-manners', 'state', 'state.json');
  const st = JSON.parse(fs.readFileSync(file, 'utf8'));
  fn(st);
  fs.writeFileSync(file, JSON.stringify(st));
};

test('not_added lists parts seen at install and not picked, minus never_ask ids and new parts', () => {
  const dir = setup();
  to(c2);
  const plan = ok(cli(dir, ['update', '--plan']));
  assert.deepEqual(plan.new_parts.map((p) => p.id), ['away-mode']);
  assert.deepEqual(plan.not_added.map((p) => p.id), ['status-line']);
  assert.equal(plan.not_added[0].ask_separately, false);
  assert.equal(plan.not_added[0].installed, false);
  assert.deepEqual(plan.never_ask, []);
  assert.deepEqual(plan.not_added_list, ['- Part status-line: Does one small thing for the person. Session cost not measured.']);
  assert.deepEqual(plan.new_list, ['- Part away-mode: Add -away, leave, and come back to finished work. Session cost not measured.']);
  assert.equal(dash([...plan.new_list, ...plan.not_added_list].join('\n')), false);
  patchState(dir, (st) => { st.never_ask = ['status-line']; });
  const hidden = ok(cli(dir, ['update', '--plan']));
  assert.deepEqual(hidden.not_added, []);
  assert.deepEqual(hidden.not_added_list, []);
  assert.deepEqual(hidden.never_ask, ['status-line']);
  assert.deepEqual(hidden.new_parts.map((p) => p.id), ['away-mode']);
  patchState(dir, (st) => { st.never_ask = []; st.seen = []; st.seen_recommended = []; });
  assert.deepEqual(ok(cli(dir, ['update', '--plan'])).not_added, []);
});

test('install_all and ask_separately split the new parts; the lists put recommended first', () => {
  const dir = setupAt(c5);
  to(c6);
  const plan = ok(cli(dir, ['update', '--plan']));
  assert.deepEqual(plan.new_parts.map((p) => p.id), ['tidy', 'bypass-mode', 'skill-research', 'skill-ui-craft', 'inbound-sessions']);
  assert.deepEqual(plan.ask_separately, ['bypass-mode', 'skill-ui-craft', 'inbound-sessions']);
  assert.deepEqual(plan.install_all, ['tidy', 'skill-research']);
  assert.deepEqual(plan.new_parts.map((p) => p.ask_separately), [false, true, false, true, true]);
  assert.deepEqual(plan.new_list, [
    '- Part skill-research: Does one small thing for the person. Recommended. About 300 tokens in every session (estimated).',
    '- Part tidy: Does one small thing for the person. Session cost not measured.',
    '- Part bypass-mode: Does one small thing for the person. Session cost not measured.',
    '- Part skill-ui-craft: Does one small thing for the person. Session cost not measured.',
    '- Part inbound-sessions: Does one small thing for the person. Session cost not measured.',
  ]);
  assert.deepEqual(plan.not_added.map((p) => p.id), ['away-mode', 'skill-liteparse']);
  assert.equal(plan.not_added_list.length, 2);
  assert.ok(plan.not_added_list.every((l) => !l.includes('\n')));
  const j = ok(cli(dir, ['update']));
  assert.deepEqual(j.install_all, ['tidy', 'skill-research']);
  assert.deepEqual(j.ask_separately, plan.ask_separately);
});

test('confirm lists the release changes, the added parts and ends with the nothing-written line', () => {
  const dir = setupAt(c5);
  to(c6);
  assert.deepEqual(ok(cli(dir, ['update', '--plan'])).confirm, ['Nothing is written until you choose Update.']);
  const one = ok(cli(dir, ['update', '--plan', '--parts', 'tidy']));
  assert.deepEqual(one.confirm, ['Adds 1 part:', '- Part tidy: Does one small thing for the person.', 'Cost: Not measured for 1 part.', 'Nothing is written until you choose Update.']);
  const two = ok(cli(dir, ['update', '--plan', '--parts', 'tidy,skill-research']));
  assert.deepEqual(two.confirm.slice(0, 3), ['Adds 2 parts:', '- Part tidy: Does one small thing for the person.', '- Part skill-research: Does one small thing for the person.']);
  const d2 = setup();
  to(c3);
  const withChanges = ok(cli(d2, ['update', '--plan'])).confirm;
  assert.equal(withChanges[0], 'What is new in this release:');
  assert.ok(withChanges.includes('- Orchestration moved out'));
  assert.equal(withChanges.at(-1), 'Nothing is written until you choose Update.');
});

test('update --parts X clears X from never_ask and the rule file shows the others', () => {
  const dir = setup();
  to(c2);
  patchState(dir, (st) => { st.never_ask = ['away-mode', 'status-line']; });
  ok(cli(dir, ['update', '--plan', '--parts', 'away-mode']));
  assert.deepEqual(stateOf(dir).never_ask, ['away-mode', 'status-line']);
  ok(cli(dir, ['update', '--parts', 'away-mode']));
  assert.deepEqual(stateOf(dir).never_ask, ['status-line']);
  const text = read(dir, ENTRY);
  assert.match(text, /Part away-mode: .*\(installed\)/);
  assert.match(text, /Part status-line: .*\(not installed, never suggest; add it with: sync my setup, add status-line\)/);
});

test('a part marked never is not offered again, neither as new nor as now recommended', () => {
  const dir = setup();
  patchState(dir, (st) => { st.never_ask = ['away-mode']; });
  to(c2);
  const plan = ok(cli(dir, ['update', '--plan']));
  assert.deepEqual(plan.new_parts, []);
  assert.deepEqual(plan.new_list, []);
  const d2 = setupAt(c4);
  patchState(d2, (st) => { st.never_ask = ['status-line']; });
  to(c5);
  const p5 = ok(cli(d2, ['update', '--plan']));
  assert.deepEqual(p5.new_parts, []);
  assert.equal(p5.not_added.some((p) => p.id === 'status-line'), false);
});

test('not_added hides a part whose parent is neither installed nor being added', () => {
  const dir = setupAt(c6);
  to(c7);
  const plan = ok(cli(dir, ['update', '--plan']));
  assert.ok(plan.not_added.some((p) => p.id === 'away-mode'));
  assert.equal(plan.not_added.some((p) => p.id === 'bypass-mode'), false);
  const withParent = ok(cli(dir, ['update', '--plan', '--parts', 'away-mode']));
  assert.ok(withParent.not_added.some((p) => p.id === 'bypass-mode'));
});
