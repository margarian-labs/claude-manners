import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createEnv, runCli, entryV2, PROJECT } from '../helpers/cli-env.mjs';
import { stepsOf } from '../../sync/lib/cli.mjs';

const fleet = [];
let n = 0;

after(() => {
  for (const e of fleet) e.cleanup();
});

const ok = (r) => {
  assert.equal(r.status, 0, `${r.text}\n${r.stderr}`);
  assert.equal(r.json.ok, true);
  return r.json;
};
const build = (parts, { extra = {} } = {}) => {
  const e = createEnv({ questions: true });
  fleet.push(e);
  e.putPart(entryV2('core', { always_on: 'payload/core/core.md' }), { 'payload/core/core.md': 'Core rule line.\n' });
  for (const p of parts) e.putPart(p, extra);
  const tag = `v2026.12.14.${++n}`;
  return { e, clone: e.cloneAt(e.release('fixture', tag)) };
};
const cfgOf = (f) => {
  const d = path.join(f.e.root, `cfg-${++n}`);
  fs.mkdirSync(d, { recursive: true });
  return d;
};
const cli = (f, dir, args) => runCli(f.e, [...args, '--repo', f.clone, '--no-fetch'], { dir });

test('install_cards header and footer count the parts outside Core Recommendations, singular for one', () => {
  const f = build([
    entryV2('skill-clarify', { level: 'recommended' }),
    entryV2('tidy'),
    entryV2('setting-no-cron', { needs: ['cmd:no-such-tool-xyz'] }),
  ]);
  const j = ok(cli(f, cfgOf(f), ['catalog']));
  const lines = j.install_cards.split('\n');
  assert.equal(lines[0], 'Core Recommendations adds these 1 parts');
  assert.equal(lines.at(-1), 'Everything else (1 part) is optional. Choose "Core Recommendations + optionals" to add Core Recommendations and then pick from the rest, or "Let me pick everything" to choose each part yourself.');
  const more = build([entryV2('skill-clarify', { level: 'recommended' }), entryV2('tidy'), entryV2('away-mode'), entryV2('style-short')]);
  const k = ok(cli(more, cfgOf(more), ['catalog']));
  assert.match(k.install_cards.split('\n').at(-1), /^Everything else \(3 parts\) is optional\. /);
  assert.deepEqual(k.install_options.map((o) => o.label), ['Core Recommendations', 'Core Recommendations + optionals', 'Let me pick everything', 'Show details']);
  assert.deepEqual(k.install_options.map((o) => o.description), [
    'Installs the parts listed above, after one confirm.',
    'Installs the parts listed above, then asks about the optional parts.',
    `${k.questions.length} short questions about every part. Recommended parts come ticked.`,
    'The full card of every part: what, when, gain, cost and an example.',
  ]);
  assert.equal(k.install_options[0].preview, k.choice_previews['core-recommended']);
  assert.equal(k.install_options[1].preview, '**Core Recommendations + optionals**\nInstalls the parts listed above, then asks about the optional parts.');
  assert.equal('core-only' in k.choice_previews, false);
});

test('--choice core-only is still accepted and compact-window is part of every install', () => {
  const f = build([entryV2('update-check')]);
  const j = ok(cli(f, cfgOf(f), ['install', '--choice', 'core-only']));
  assert.deepEqual(j.parts, ['core', 'sync-engine', 'compact-window', 'update-check']);
});

const rootValue = { key: 'PROJECTS_ROOT', type: 'string', default: '', ask: 'Which folders hold your projects?', target: { always_on: true }, detect_dirs: ['Desktop/Projects', 'Desktop/code', 'Projects', 'code', 'repos', 'Documents/GitHub'] };
const withHome = (f, dirs, files = []) => {
  fs.rmSync(f.e.home, { recursive: true, force: true });
  for (const d of dirs) fs.mkdirSync(path.join(f.e.home, ...d.split('/')), { recursive: true });
  for (const d of files) {
    fs.mkdirSync(path.dirname(path.join(f.e.home, d)), { recursive: true });
    fs.writeFileSync(path.join(f.e.home, d), 'x');
  }
};

test('a value question with detect_dirs offers the folders that exist, in listed order, at most 4', () => {
  const f = build([entryV2('style-short', { always_on: 'payload/always-on/style-short.md', values: [rootValue] })], { extra: { 'payload/always-on/style-short.md': 'Roots {{PROJECTS_ROOT}}.\n' } });
  const args = ['install', '--choice', 'pick', '--parts', 'style-short'];
  const options = () => {
    const r = cli(f, cfgOf(f), args);
    assert.equal(r.status, 2, r.text);
    const q = r.json.questions.find((x) => x.kind === 'value');
    assert.equal(q.key, 'PROJECTS_ROOT');
    return q.options;
  };
  withHome(f, []);
  assert.deepEqual(options(), ['Desktop/Projects']);
  withHome(f, ['code', 'Desktop/code'], ['repos']);
  assert.deepEqual(options(), ['Desktop/code', 'code']);
  withHome(f, ['Desktop/Projects', 'Desktop/code', 'Projects', 'code', 'repos', 'Documents/GitHub']);
  assert.deepEqual(options(), ['Desktop/Projects', 'Desktop/code', 'Projects', 'code']);
});

test('update shows a new child part only when its parent is installed or named in --parts', () => {
  const e = createEnv({ questions: true });
  fleet.push(e);
  e.putPart(entryV2('core', { always_on: 'payload/core/core.md' }), { 'payload/core/core.md': 'Core rule line.\n' });
  const clone = e.cloneAt(e.release('v1', 'v2026.12.14.90'));
  const f = { e, clone };
  const dir = cfgOf(f);
  ok(cli(f, dir, ['install', '--choice', 'core-only']));
  e.putPart(entryV2('away-mode'));
  e.putPart(entryV2('bypass-mode', { parent: 'away-mode' }));
  f.clone = e.cloneAt(e.release('v2', 'v2026.12.14.91'));
  const plan = ok(cli(f, dir, ['update', '--plan']));
  assert.deepEqual(plan.new_parts.map((p) => p.id), ['away-mode']);
  assert.equal(plan.not_added.some((p) => p.id === 'bypass-mode'), false);
  const named = ok(cli(f, dir, ['update', '--plan', '--parts', 'away-mode']));
  assert.deepEqual(named.new_parts.map((p) => p.id), ['away-mode', 'bypass-mode']);
  ok(cli(f, dir, ['update', '--parts', 'away-mode']));
  const after = ok(cli(f, dir, ['update', '--plan']));
  assert.deepEqual(after.new_parts, []);
  assert.deepEqual(after.not_added.map((p) => p.id), ['bypass-mode']);
});

const bare = (steps) => ({ ...entryV2('jq'), machine_steps: steps });
const step = (tag, skip) => ({ run: `echo ${tag}`, undo: 'none', ask: `Run ${tag}?`, ...(skip && { skip_if: skip }) });

const withPath = (dirs, fn) => {
  const was = process.env.PATH;
  process.env.PATH = dirs.join(path.delimiter);
  try {
    return fn();
  } finally {
    process.env.PATH = was;
  }
};
const fakeB = () => {
  const cfg = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-steps-'));
  fleet.push({ cleanup: () => fs.rmSync(cfg, { recursive: true, force: true }) });
  return { cfg, home: cfg, state: { parts: {}, facts: {} }, run: () => ({ status: null, stdout: '', stderr: '', error: new Error('none') }) };
};

test('a machine step with skip_if cmd:jq is left out when jq is found and listed, with its index, when not', () => {
  const b = fakeB();
  const withJq = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-jq-'));
  const without = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-nojq-'));
  fleet.push({ cleanup: () => { fs.rmSync(withJq, { recursive: true, force: true }); fs.rmSync(without, { recursive: true, force: true }); } });
  fs.writeFileSync(path.join(withJq, 'jq'), 'x');
  const entry = bare([step('a', 'cmd:jq'), step('b')]);
  const plan = { plugins: [] };
  const found = withPath([withJq], () => stepsOf(b, entry, plan, {}));
  assert.deepEqual(found.map((s) => [s.index, s.ask]), [[1, 'Run b?']]);
  const missing = withPath([without], () => stepsOf(b, entry, plan, {}));
  assert.deepEqual(missing.map((s) => [s.index, s.ask]), [[0, 'Run a?'], [1, 'Run b?']]);
});

test('the real jq part lists its install step when jq is missing and nothing when jq is there', () => {
  const jq = JSON.parse(fs.readFileSync(path.join(PROJECT, 'catalog', 'jq.json'), 'utf8'));
  const b = fakeB();
  const withJq = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-jq-'));
  const without = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-nojq-'));
  fleet.push({ cleanup: () => { fs.rmSync(withJq, { recursive: true, force: true }); fs.rmSync(without, { recursive: true, force: true }); } });
  fs.writeFileSync(path.join(withJq, 'jq'), 'x');
  const plan = { plugins: [] };
  assert.deepEqual(withPath([withJq], () => stepsOf(b, jq, plan, {})), []);
  const steps = withPath([without], () => stepsOf(b, jq, plan, {}));
  assert.equal(steps.length, 1);
  assert.deepEqual({ part: steps[0].part, index: steps[0].index, kind: steps[0].kind, ask: steps[0].ask }, { part: 'jq', index: 0, kind: 'machine', ask: 'Install jq so the status line shows exact token counts? Restart Claude Code afterwards.' });
  assert.match(steps[0].run, /^command -v jq >\/dev\/null 2>&1 \|\| \{ if command -v winget/);
});
