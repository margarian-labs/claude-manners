import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCRIPT = path.join(REPO, 'payload', 'settings', 'statusline.sh');
const SAMPLE = path.join(REPO, 'payload', 'settings', 'sample-statusline-input.json');
const fwd = (p) => p.replace(/\\/g, '/');

const findOnPath = (name) => {
  for (const d of (process.env.PATH || '').split(path.delimiter)) {
    const p = path.join(d, name);
    try {
      if (fs.statSync(p).isFile()) return p;
    } catch {}
  }
  return null;
};

const gitBashDir = () => (process.env.PATH || '').split(path.delimiter).find((d) => d && !/system32/i.test(d) && fs.existsSync(path.join(d, 'bash.exe')));

function findBash() {
  if (process.platform === 'win32') {
    const d = gitBashDir();
    return d ? path.join(d, 'bash.exe') : null;
  }
  return fs.existsSync('/bin/bash') ? '/bin/bash' : findOnPath('bash');
}

const BASH = findBash();
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-statusline-'));
after(() => fs.rmSync(root, { recursive: true, force: true }));

function setup() {
  const home = fs.mkdtempSync(path.join(root, 'home-'));
  const sid = 'sl-test-1';
  const transcript = path.join(home, 'transcript.jsonl');
  fs.writeFileSync(transcript, ['{"type":"system","subtype":"compact_boundary"}', '{"type":"user","message":"x"}', '{"type":"system","subtype":"compact_boundary"}'].join('\n') + '\n');
  const away = path.join(home, '.claude', 'claude-manners', 'state', 'away');
  fs.mkdirSync(away, { recursive: true });
  fs.writeFileSync(path.join(away, `${sid}.json`), JSON.stringify({ since: new Date().toISOString(), cwd: '', cap: 85, plan: false }));
  const input = JSON.parse(fs.readFileSync(SAMPLE, 'utf8'));
  input.transcript_path = fwd(transcript);
  input.session_id = sid;
  return { home, input: JSON.stringify(input) };
}

function runLine(home, input, pathValue) {
  const env = { ...process.env, HOME: fwd(home), USERPROFILE: home, CLAUDE_CONFIG_DIR: fwd(path.join(home, '.claude')) };
  delete env.CLAUDE_CODE_BRIDGE_SESSION_ID;
  if (pathValue !== undefined) env.PATH = pathValue;
  return spawnSync(BASH, [fwd(SCRIPT)], { env, input, encoding: 'utf8', timeout: 60000, windowsHide: true });
}

function expectLine(r) {
  assert.equal(r.status, 0, r.stderr);
  const out = r.stdout.replace(/\x1b\[[0-9;]*m/g, '');
  assert.match(out, /Opus 5\.5/);
  assert.match(out, /2 compacts/);
  assert.match(out, /\d(B|KB|MB)\b/);
  assert.match(out, /away 85%/);
}

const TOOLS = ['sed', 'grep', 'tr', 'head', 'tail', 'awk', 'date', 'wc', 'git', 'mkdir', 'cat'];

function toolDir() {
  const dir = fs.mkdtempSync(path.join(root, 'tools-'));
  fs.symlinkSync(BASH, path.join(dir, 'bash'));
  for (const name of TOOLS) {
    const src = findOnPath(name);
    assert.ok(src, `${name} not found on PATH`);
    fs.symlinkSync(src, path.join(dir, name));
  }
  return dir;
}

test('the status line shows model, compacts, size and away', { skip: BASH ? false : 'no bash' }, () => {
  const { home, input } = setup();
  expectLine(runLine(home, input));
});

test('the status line works without jq and with only the tools it needs', { skip: !BASH ? 'no bash' : process.platform === 'win32' ? 'win32 has no jq-free tool folder' : false }, () => {
  const { home, input } = setup();
  const dir = toolDir();
  assert.equal(fs.existsSync(path.join(dir, 'jq')), false);
  expectLine(runLine(home, input, dir));
});

test('an away state older than 72 hours is not shown', { skip: BASH ? false : 'no bash' }, () => {
  const { home, input } = setup();
  const file = path.join(home, '.claude', 'claude-manners', 'state', 'away', 'sl-test-1.json');
  fs.writeFileSync(file, JSON.stringify({ since: new Date(Date.now() - 4 * 86400e3).toISOString(), cwd: '', cap: 85, plan: false }));
  const r = runLine(home, input);
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stdout.replace(/\x1b\[[0-9;]*m/g, ''), /away/);
});

test('the compaction count follows lines added to the transcript', { skip: BASH ? false : 'no bash' }, () => {
  const { home, input } = setup();
  const plain = (r) => {
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.replace(/\x1b\[[0-9;]*m/g, '');
  };
  assert.match(plain(runLine(home, input)), /2 compacts/);
  fs.appendFileSync(path.join(home, 'transcript.jsonl'), '{"type":"system","subtype":"compact_boundary"}\n');
  assert.match(plain(runLine(home, input)), /3 compacts/);
  assert.match(plain(runLine(home, input)), /3 compacts/);
});
