import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

test('validate accepts a theme with either LF or CRLF line endings', () => {
  const source = readFileSync(new URL('../references/themes/hum.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const cli = fileURLToPath(new URL('./theme.mjs', import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), 'real-design-theme-'));
  try {
    for (const [name, text] of [['lf', source], ['crlf', source.replace(/\n/g, '\r\n')]]) {
      assert.ok(Buffer.byteLength(text) < 8000, 'fixture must stay below the independent size limit');
      const file = join(dir, `${name}.md`);
      writeFileSync(file, text);
      const result = spawnSync(process.execPath, [cli, 'validate', file], { encoding: 'utf8' });
      assert.equal(result.status, 0, `${name}: ${result.stdout}${result.stderr}`);
      assert.match(result.stdout, /: ok \(Hum,/);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('validate rejects an invalid Build hint in a CRLF file, like it does in LF', () => {
  const source = readFileSync(new URL('../references/themes/hum.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const at = source.indexOf('```css', source.indexOf('## Build hint')) + '```css\n'.length;
  const bad = `${source.slice(0, at)}  color: black;\n${source.slice(at)}`;
  const cli = fileURLToPath(new URL('./theme.mjs', import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), 'real-design-theme-crlf-'));
  try {
    for (const [name, text] of [['lf', bad], ['crlf', bad.replace(/\n/g, '\r\n')]]) {
      const file = join(dir, `${name}.md`);
      writeFileSync(file, text);
      const result = spawnSync(process.execPath, [cli, 'validate', file], { encoding: 'utf8' });
      assert.equal(result.status, 1, `${name}: ${result.stdout}${result.stderr}`);
      assert.match(result.stdout, /named colour black in the build hint/, `${name}: ${result.stdout}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('deal never offers a by-request theme', () => {
  const themes = JSON.parse(readFileSync(new URL('../references/themes/index.json', import.meta.url), 'utf8')).themes;
  const blocked = new Set(themes.filter((t) => t.byRequest).map((t) => t.slug));
  assert.deepEqual([...blocked].sort(), ['carnival', 'cobalt', 'halftone', 'newsprint']);
  const cli = fileURLToPath(new URL('./theme.mjs', import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), 'real-design-deal-'));
  const failures = [];
  try {
    for (let i = 0; i < 200; i++) {
      const src = i < 20 ? themes.filter((t) => t.byRequest)[i % 4] : themes[i % themes.length];
      const prompt = `${src.keywords.slice(0, 5).join(' ')} number ${i}`;
      const genre = ['editorial', 'modern-minimal', 'atmospheric', 'playful'][i % 4];
      const result = spawnSync(process.execPath, [cli, 'deal', '--genre', genre, '--prompt', prompt, '--n', '12', '--json', '--log', join(dir, 'log.json')], { encoding: 'utf8' });
      if (result.status !== 0) { failures.push(`${i} ${genre}: exit ${result.status} ${result.stderr}`); continue; }
      const deal = JSON.parse(result.stdout).deal;
      if (deal.length < 1) failures.push(`${i} ${genre}: nothing dealt`);
      for (const pick of deal) if (blocked.has(pick.slug)) failures.push(`${i} ${genre}: dealt by-request theme ${pick.slug}`);
    }
    assert.deepEqual(failures, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('each by-request theme still scaffolds by name', () => {
  const cli = fileURLToPath(new URL('./theme.mjs', import.meta.url));
  for (const slug of ['carnival', 'cobalt', 'halftone', 'newsprint']) {
    const dir = mkdtempSync(join(tmpdir(), `real-design-scaffold-${slug}-`));
    try {
      const result = spawnSync(process.execPath, [cli, 'scaffold', slug, '--dir', dir], { encoding: 'utf8' });
      assert.equal(result.status, 0, `${slug}: ${result.stdout}${result.stderr}`);
      assert.ok(readdirSync(dir).length > 0, `${slug}: ${dir} is empty after scaffold`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});
