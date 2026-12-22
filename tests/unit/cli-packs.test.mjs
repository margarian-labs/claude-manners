import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createEnv, runCli, entryV2 } from '../helpers/cli-env.mjs';

const CODE = ['skill-code', 'skill-code-full', 'skill-test-driven-development', 'skill-pr-description'];
const DESIGN = ['skill-ui-craft', 'skill-ui-craft-full', 'skill-readable-pages', 'skill-real-design', 'skill-design-md'];
const SECURITY = ['skill-security', 'skill-security-full', 'plugin-claude-security', 'tool-skillspector'];
const UI_SKILL = 'skills/ui-craft/SKILL.md';
const SEC_SKILL = 'skills/app-security/SKILL.md';
const NONE = ['--code', 'none', '--ui', 'none', '--security', 'none'];

let env;
let clone;
let n = 0;
let old;
let packs;
let noTool;
let later;

const ok = (r) => {
  assert.equal(r.status, 0, `${r.text}\n${r.stderr}`);
  assert.equal(r.json.ok, true);
  return r.json;
};
const cli = (dir, args) => runCli(env, [...args, '--repo', clone, '--no-fetch'], { dir });
const fresh = () => {
  const dir = path.join(env.root, `cfg-${++n}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
};
const read = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
const snap = (dir) => Object.fromEntries(fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => {
  const file = path.join(e.parentPath, e.name);
  return [path.relative(dir, file), fs.readFileSync(file).toString('base64')];
}));
const installed = (dir) => Object.entries(env.stateOf(dir).parts).filter(([, p]) => p.installed).map(([id]) => id);
const has = (dir, ids) => ids.filter((id) => installed(dir).includes(id));
const recorded = (dir) => env.stateOf(dir).packs;
const patchState = (dir, fn) => {
  const file = path.join(dir, 'claude-manners', 'state', 'state.json');
  const st = JSON.parse(fs.readFileSync(file, 'utf8'));
  fn(st);
  fs.writeFileSync(file, JSON.stringify(st));
};
const idsOf = (rows) => rows.map((r) => (typeof r === 'string' ? r : r.id));
const question = (j, kind) => j.pack_questions.find((q) => q.kind === kind);
const kinds = (list) => list.map((q) => q.kind);
const choices = (q) => q.options.map((o) => o.choice);
const option = (q, choice) => q.options.find((o) => o.choice === choice);
const skill = (id, name, extra = {}, text = `${name}\n`) => env.putPart(entryV2(id, { files: [{ src: `payload/skills/${name}`, dest: `skills/${name}`, mode: 'managed' }], ...extra }), { [`payload/skills/${name}/SKILL.md`]: text });
const ref = (id, parent, dest) => env.putPart(entryV2(id, { parent, files: [{ src: `payload/skills/${id}/a.md`, dest, mode: 'managed' }] }), { [`payload/skills/${id}/a.md`]: '# A\n' });

before(() => {
  env = createEnv();
  env.putPart(entryV2('core', { always_on: 'payload/core/core.md' }), { 'payload/core/core.md': 'Core rule line.\n' });
  skill('skill-clarify', 'clarify', { level: 'recommended' });
  skill('skill-ui-craft', 'ui-craft', {}, 'Base\n<!-- if part:skill-ui-craft-full -->\nFull block.\n<!-- endif -->\n<!-- if part:skill-real-design -->\nReal block.\n<!-- endif -->\nEnd\n');
  skill('skill-readable-pages', 'readable-pages');
  skill('skill-real-design', 'real-design');
  skill('skill-design-md', 'design-md');
  skill('skill-test-driven-development', 'tdd');
  old = env.release('old', 'v2026.12.16.1');
  skill('skill-ui-craft', 'ui-craft', { level: 'recommended' }, 'Base\n<!-- if part:skill-ui-craft-full -->\nFull block.\n<!-- endif -->\n<!-- if part:skill-real-design -->\nReal block.\n<!-- endif -->\nEnd\n');
  ref('skill-ui-craft-full', 'skill-ui-craft', 'skills/ui-craft/references/a.md');
  skill('skill-code', 'code-craft', { level: 'recommended' });
  ref('skill-code-full', 'skill-code', 'skills/code-craft/references/a.md');
  skill('skill-pr-description', 'pr-description');
  skill('skill-security', 'app-security', { level: 'recommended' });
  ref('skill-security-full', 'skill-security', 'skills/app-security/references/a.md');
  env.putPart(entryV2('plugin-claude-security', { parent: 'skill-security', plugins: [{ name: 'claude-security', marketplace: 'anthropics/claude-plugins-official' }] }));
  const tool = (cmd) => entryV2('tool-skillspector', { parent: 'skill-security', needs: [`cmd:${cmd}`, 'part:skill-security-full'], machine_steps: [{ run: 'uv tool install x', undo: 'uv tool uninstall x', ask: 'Install it?' }] });
  env.putPart(tool('node'));
  packs = env.release('packs', 'v2026.12.16.2');
  env.putPart(tool('no-such-command-here'));
  noTool = env.release('packs without the tool', 'v2026.12.16.3');
  env.putPart(tool('node'));
  skill('tidy', 'tidy', { needs: ['part:plugin-claude-security'] });
  later = env.release('chain', 'v2026.12.16.4');
  env.cloneAt(old);
  clone = env.user;
});

after(() => env.cleanup());

const oldInstall = (args = ['--choice', 'core-only'], to = packs) => {
  env.cloneAt(old);
  const dir = fresh();
  ok(cli(dir, ['install', ...args]));
  env.cloneAt(to);
  return dir;
};
const install = (...args) => {
  env.cloneAt(packs);
  const dir = fresh();
  return [dir, ok(cli(dir, ['install', ...args]))];
};

test('catalog carries one question per complete pack', () => {
  env.cloneAt(old);
  assert.deepEqual(ok(cli(fresh(), ['catalog'])).pack_questions, []);
  env.cloneAt(packs);
  const j = ok(cli(fresh(), ['catalog']));
  assert.deepEqual(kinds(j.pack_questions), ['code', 'ui', 'security']);
  assert.deepEqual(option(question(j, 'code'), 'full').parts, CODE);
  assert.deepEqual(option(question(j, 'security'), 'full').parts, SECURITY);
  assert.deepEqual(j.install_options.map((o) => o.label), ['Recommended', 'Choose my packs', 'Pick every part', 'Show details']);
});

test('recommended installs the Minimum of every pack and records it; the old name still works', () => {
  for (const name of ['recommended', 'core-recommended']) {
    const [dir, r] = install('--choice', name);
    assert.equal(r.choice, 'recommended');
    assert.deepEqual(has(dir, ['skill-clarify', ...CODE, ...DESIGN, ...SECURITY]), ['skill-clarify', 'skill-code', 'skill-ui-craft', 'skill-security']);
    assert.deepEqual(recorded(dir), { code: 'minimum', ui: 'minimum', security: 'minimum' });
    assert.deepEqual(ok(cli(dir, ['update', '--plan'])).pack_questions, []);
  }
});

test('a pack flag overrides its pack under recommended', () => {
  const [dir] = install('--choice', 'recommended', '--ui', 'decline', '--code', 'full');
  assert.deepEqual(has(dir, [...CODE, ...DESIGN]), CODE);
  assert.deepEqual(recorded(dir), { code: 'full', ui: 'none', security: 'minimum' });
});

test('packs needs every flag, then installs the base and the chosen levels', () => {
  env.cloneAt(packs);
  const missing = cli(fresh(), ['install', '--choice', 'packs', '--code', 'full']);
  assert.equal(missing.status, 1);
  assert.match(missing.json.error, /--choice packs needs --behavior, --code, --ui, --security/);
  const bad = cli(fresh(), ['install', '--choice', 'recommended', '--ui', 'bogus']);
  assert.match(bad.json.error, /--ui needs none, minimum, full or decline/);
  const [dir, r] = install('--choice', 'packs', '--code', 'decline', '--ui', 'full', '--security', 'full');
  assert.deepEqual(has(dir, ['skill-clarify', ...CODE, ...DESIGN, ...SECURITY]), ['skill-clarify', ...DESIGN, ...SECURITY]);
  assert.deepEqual(r.steps.map((s) => [s.part, s.kind]), [['plugin-claude-security', 'plugin'], ['tool-skillspector', 'machine']]);
  assert.match(read(dir, UI_SKILL), /Full block\.\nReal block\./);
  assert.match(r.packs_line, /Code None, UI\/UX Full, Security Full/);
});

test('pick records the level the picked parts reach', () => {
  const [dir] = install('--choice', 'pick', '--parts', 'skill-ui-craft,skill-readable-pages');
  assert.deepEqual(recorded(dir), { code: 'none', ui: 'minimum', security: 'none' });
});

test('an update asks only the open packs, all at once, and writes nothing before the answer', () => {
  const dir = oldInstall(['--choice', 'pick', '--parts', 'skill-ui-craft']);
  const plan = ok(cli(dir, ['update', '--plan']));
  assert.deepEqual(kinds(plan.pack_questions), ['code', 'security']);
  const offered = [...idsOf(plan.new_parts), ...idsOf(plan.not_added), ...plan.install_all, ...plan.ask_separately];
  assert.deepEqual(offered.filter((id) => [...CODE, ...SECURITY].includes(id)), []);
  const was = snap(dir);
  const r = cli(dir, ['update']);
  assert.equal(r.status, 2);
  assert.deepEqual(kinds(r.json.questions), ['code', 'security']);
  assert.deepEqual(snap(dir), was);
  assert.deepEqual(kinds(cli(dir, ['update', '--code', 'none']).json.questions), ['security']);
  assert.deepEqual(kinds(cli(dir, ['update', '--parts', 'skill-security']).json.questions), ['code']);
  assert.equal(cli(dir, ['update', '--only', 'core']).status, 0);
});

test('each answer: none asks again, decline and full do not', () => {
  const dir = oldInstall();
  ok(cli(dir, ['update', '--code', 'none', '--ui', 'decline', '--security', 'full']));
  assert.deepEqual(has(dir, [...CODE, ...DESIGN, ...SECURITY]), SECURITY);
  assert.deepEqual(kinds(ok(cli(dir, ['update', '--plan'])).pack_questions), ['code']);
  const idle = ok(cli(dir, ['update', '--code', 'decline']));
  assert.equal(idle.nothing_to_do, true);
  assert.deepEqual(recorded(dir), { code: 'none', ui: 'none', security: 'full' });
  assert.deepEqual(ok(cli(dir, ['update', '--plan'])).pack_questions, []);
});

test('parts someone already has count, and Full adds only the rest', () => {
  const dir = oldInstall(['--choice', 'pick', '--parts', 'skill-test-driven-development,skill-readable-pages']);
  const plan = ok(cli(dir, ['update', '--plan']));
  assert.equal(option(question(plan, 'code'), 'decline').label, 'Keep what I have');
  assert.deepEqual(option(question(plan, 'code'), 'full').parts, ['skill-code', 'skill-code-full', 'skill-pr-description']);
  assert.deepEqual(option(question(plan, 'ui'), 'full').parts, DESIGN.filter((id) => id !== 'skill-readable-pages'));
});

test('a never mark is named by the option that removes it, and never closes a pack', () => {
  const dir = oldInstall();
  ok(cli(dir, ['offers', '--never', 'skill-real-design']));
  let plan = ok(cli(dir, ['update', '--plan']));
  assert.match(option(question(plan, 'ui'), 'full').description, /Removes your never mark on Part skill-real-design/);
  ok(cli(dir, ['offers', '--never', option(question(plan, 'security'), 'never').parts.join(',')]));
  plan = ok(cli(dir, ['update', '--plan']));
  assert.deepEqual(kinds(plan.pack_questions), ['code', 'ui']);
  assert.deepEqual(idsOf([...plan.new_parts, ...plan.not_added]).filter((id) => SECURITY.includes(id)), []);
  ok(cli(dir, ['update', '--code', 'none', '--ui', 'full']));
  assert.deepEqual(has(dir, DESIGN), DESIGN);
  assert.equal(env.stateOf(dir).never_ask.includes('skill-real-design'), false);
});

test('Full names what cannot be installed here and still installs the rest', () => {
  env.cloneAt(noTool);
  const dir = fresh();
  const full = option(question(ok(cli(dir, ['catalog'])), 'security'), 'full');
  assert.deepEqual(full.parts, SECURITY.slice(0, 3));
  assert.match(full.description, /Not available here: Part tool-skillspector \(needs no-such-command-here\)\./);
  ok(cli(dir, ['install', '--choice', 'core-only', '--security', 'full']));
  assert.deepEqual(has(dir, SECURITY), SECURITY.slice(0, 3));
});

test('a skill folder of the person is named, kept, and nothing it blocks is promised', () => {
  env.cloneAt(packs);
  const dir = fresh();
  fs.mkdirSync(path.join(dir, 'skills/app-security'), { recursive: true });
  fs.writeFileSync(path.join(dir, SEC_SKILL), 'mine\n');
  const q = question(ok(cli(dir, ['catalog'])), 'security');
  assert.deepEqual(q.options.map((o) => [o.choice, o.parts]), [['decline', []], ['full', []]]);
  assert.match(option(q, 'full').description, /^Nothing can be added on this PC\. Not available here: Part skill-security \(you already have your own skills\/app-security\)/);
  ok(cli(dir, ['install', '--choice', 'core-only', '--security', 'full']));
  assert.deepEqual(has(dir, SECURITY), []);
  assert.equal(read(dir, SEC_SKILL), 'mine\n');
});

test('change my packs: catalog shows the level now, and lowering it works with the listed parts', () => {
  const [dir] = install('--choice', 'packs', '--code', 'full', '--ui', 'full', '--security', 'decline');
  const j = ok(cli(dir, ['catalog']));
  assert.deepEqual(kinds(j.pack_questions), ['code', 'ui', 'security']);
  assert.equal(question(j, 'code').options[0].label, 'Full (now)');
  assert.deepEqual(choices(question(j, 'security')).slice(0, 3), ['keep', 'minimum', 'full']);
  const down = option(question(j, 'ui'), 'minimum');
  assert.deepEqual([...down.remove].sort(), DESIGN.slice(1).sort());
  ok(cli(dir, ['uninstall', '--parts', down.remove.join(',')]));
  assert.deepEqual(has(dir, DESIGN), ['skill-ui-craft']);
  assert.equal(recorded(dir).ui, 'minimum');
  const plan = ok(cli(dir, ['update', '--plan']));
  assert.deepEqual(plan.pack_questions, []);
  assert.deepEqual(idsOf(plan.not_added).filter((id) => DESIGN.includes(id)), []);
});

test('ask again reopens a pack until it is answered', () => {
  const [dir] = install('--choice', 'recommended');
  ok(cli(dir, ['offers', '--ask-again']));
  assert.deepEqual(kinds(ok(cli(dir, ['update', '--plan'])).pack_questions), ['code', 'ui', 'security']);
  ok(cli(dir, ['update', ...NONE]));
  assert.deepEqual(kinds(ok(cli(dir, ['update', '--plan'])).pack_questions), ['code', 'ui', 'security']);
  ok(cli(dir, ['update', '--code', 'decline', '--ui', 'decline', '--security', 'decline']));
  assert.deepEqual(ok(cli(dir, ['update', '--plan'])).pack_questions, []);
  assert.deepEqual(recorded(dir), { code: 'minimum', ui: 'minimum', security: 'minimum' });
});

test('undoing the answer opens the pack again', () => {
  const dir = oldInstall();
  ok(cli(dir, ['update', '--code', 'full', '--ui', 'decline', '--security', 'decline']));
  ok(cli(dir, ['rollback', '--last']));
  assert.deepEqual(has(dir, CODE), []);
  assert.deepEqual(kinds(ok(cli(dir, ['update', '--plan'])).pack_questions), ['code', 'ui', 'security']);
});

test('going back to a release without the packs and forward again asks again', () => {
  const dir = oldInstall();
  ok(cli(dir, ['update', '--code', 'full', '--ui', 'full', '--security', 'minimum']));
  ok(cli(dir, ['rollback', '--to', 'v2026.12.16.1']));
  assert.deepEqual(has(dir, ['skill-code', 'skill-security', 'skill-ui-craft-full']), []);
  env.cloneAt(packs);
  assert.deepEqual(kinds(ok(cli(dir, ['update', '--plan'])).pack_questions), ['code', 'ui', 'security']);
});

test('removing a part leaves an open pack open, and a decided one takes the level that is left', () => {
  const dir = oldInstall();
  ok(cli(dir, ['update', '--code', 'none', '--ui', 'full', '--security', 'none', '--parts', 'skill-test-driven-development']));
  ok(cli(dir, ['uninstall', '--parts', 'skill-test-driven-development']));
  assert.ok(kinds(ok(cli(dir, ['update', '--plan'])).pack_questions).includes('code'));
  const lowered = ok(cli(dir, ['uninstall', '--parts', 'skill-real-design']));
  assert.match(lowered.packs_line, /UI\/UX Minimum/);
  assert.equal(recorded(dir).ui, 'minimum');
});

test('Minimum never lowers a recorded Full', () => {
  const [dir] = install('--choice', 'packs', '--code', 'decline', '--ui', 'full', '--security', 'decline');
  patchState(dir, (st) => { delete st.parts['skill-design-md']; });
  ok(cli(dir, ['update', '--ui', 'minimum']));
  assert.equal(recorded(dir).ui, 'full');
});

test('a reopened pack that is complete offers no empty never option', () => {
  const [dir] = install('--choice', 'packs', '--code', 'decline', '--ui', 'full', '--security', 'decline');
  ok(cli(dir, ['offers', '--ask-again', 'skill-ui-craft']));
  const q = ok(cli(dir, ['update', '--plan'])).pack_questions.find((x) => x.kind === 'ui');
  assert.deepEqual(q.options.map((o) => o.choice), ['decline', 'full']);
  assert.match(q.options[1].description, /You already have all of it/);
});

test('one part of a pack can go; a part others need is refused with a list that works', () => {
  const [dir] = install('--choice', 'packs', '--code', 'decline', '--ui', 'full', '--security', 'full');
  ok(cli(dir, ['uninstall', '--parts', 'skill-real-design']));
  assert.doesNotMatch(read(dir, UI_SKILL), /Real block\./);
  ok(cli(dir, ['rollback', '--last']));
  assert.match(read(dir, UI_SKILL), /Real block\./);
  const refused = (id) => {
    const r = cli(dir, ['uninstall', '--parts', id]);
    assert.equal(r.status, 1);
    return r.json.error;
  };
  assert.match(refused('skill-security-full'), /^tool-skillspector needs skill-security-full: remove it too \(--parts skill-security-full,tool-skillspector\) or leave both$/);
  const text = refused('skill-security');
  for (const id of SECURITY.slice(1)) assert.ok(text.includes(id), text);
  ok(cli(dir, ['uninstall', '--parts', /--parts ([^)]+)\)/.exec(text)[1]]));
  assert.deepEqual(has(dir, SECURITY), []);
  assert.equal(recorded(dir).security, 'none');
});

test('uninstall also names a part that needs the removed one only through another part', () => {
  env.cloneAt(later);
  const dir = fresh();
  ok(cli(dir, ['install', '--choice', 'core-only', '--security', 'full']));
  ok(cli(dir, ['update', '--parts', 'tidy', ...NONE]));
  const r = cli(dir, ['uninstall', '--parts', 'skill-security']);
  assert.equal(r.status, 1);
  assert.match(r.json.error, /--parts skill-security,[^)]*tidy/);
});
