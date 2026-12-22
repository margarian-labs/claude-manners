import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scssToCss } from './scss.mjs';

const cli = fileURLToPath(new URL('./sloplint.mjs', import.meta.url));

function lint(files, stderr = /^$/) {
  const dir = mkdtempSync(join(tmpdir(), 'sloplint-scss-'));
  try {
    for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
    const r = spawnSync(process.execPath, [cli, dir, '--scope', 'app', '--json'], { encoding: 'utf8' });
    assert.match(r.stderr, stderr);
    return JSON.parse(r.stdout);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const found = (files) => lint(files).findings.map((f) => `${f.gate}:${basename(f.file)}:${f.line}`).sort();

const FAULTS = `// don't stop here
$t: .2s;
$ease: cubic-bezier(.34, 1.56, .64, 1);
$fg: #999;
$map: (
  a: 1px,
  b: 2px
);
.one { transition: all $t; }
.two {
  @include box(
    $a,
    $b
  );
  &:hover { transition: transform .2s $ease; }
}
.three { color: $fg; background: #fff; }
.a, .b {
  &-x { padding: 5px }
}
.four {
  @media (max-width: 600px) { width: 100vw; }
}
input {
  &:focus { border-color: red; }
}
.badge { text-transform: uppercase; font-size: 11px; }
`;
const EXPECTED = ['10a:a.scss:9', '12:a.scss:15', '24b:a.scss:19', '34:a.scss:22', '39a:a.scss:25', '40:a.scss:17', '67:a.scss:27'];

test('SCSS faults are found on their own lines, with LF and with CRLF', () => {
  assert.deepEqual(found({ 'a.scss': FAULTS }), EXPECTED);
  assert.deepEqual(found({ 'a.scss': FAULTS.replace(/\n/g, '\r\n') }), EXPECTED);
});

test('SCSS that cannot be worked out is never reported', () => {
  assert.deepEqual(found({ 'a.scss': `@use 'sass:math';
@use 'theme';
$gap: 5px;
$soft: #999 !default;
$twice: #999;
$twice: #000;
.a { padding: 5px + $x; margin: $gap * 2; gap: math.div(10px, 3); row-gap: map.get($m, a); column-gap: -$gap; }
.b { color: $soft; background: #fff; }
.c { color: $twice; background: #fff; }
.d { color: theme.$grey; background: #fff; }
.e { @include ink; color: #999; background: #fff; }
.f { @extend %ink; color: #999; background: #fff; }
.g { color: rgb(0 0 $blue); background: #000; }
.h { color: #999; background: #fff; font-size: $big; }
@mixin m { padding: 5px; }
@function f($a) { @return 5px; }
%ph { padding: 5px; }
@each $k in a, b { .m-#{$k} { padding: 5px; } }
.i { @if $on { padding: 5px; } }
.#{$p}-x { padding: 5px; }
.j { border-left: 4px solid $c; }
.k { background: url(http://x.test/a.png); }
.l { background: url("data:image/svg+xml;utf8,<svg>{}</svg>"); }
:host:focus-visible { outline: 2px solid blue; }
.n { transition: outline .2s; }
:host { grid-template-columns: repeat(3, 1fr); }
input:focus { border-color: red; @include ring; }
button:disabled { opacity: .5; cursor: $no; }
.card { background: #111; @include text; }
.badge { text-transform: uppercase; font-size: $big; }
.btn { text-transform: uppercase; }
.o { background: $img; background-clip: text; color: transparent; }
.p { color: var(--text, #999); background: #fff; }
:root { --soft: var(--other, #999); }
.q { color: var(--soft); background: #fff; }
.label { font-family: var(--font-mono); }
` }), []);
});

test('a mixin in a rule also covers its states and nested media, not its children', () => {
  assert.deepEqual(found({ 'a.scss': `input { @include focus-ring; &:focus { border-color: red; } }
input { &:focus { border-color: red; } @extend %ring; }
input { &:focus { @apply outline-none ring-2; border-color: red; } }
.a { @include text-xl; &.on { color: #888; background: #fff; } }
.a { @include text-xl; @media (min-width: 600px) { color: #888; background: #fff; } }
.a { @include text-xl; .dark & { color: #888; background: #fff; } }
.card { @include on-dark; &.sel { background: #111; } }
input { @if $ring { outline: 1px solid; } &:focus { border-color: red; } }
` }), []);
  assert.deepEqual(found({ 'a.scss': '.a { @include box;\n  .b { color: #888; background: #fff; }\n  &-c { color: #888; background: #fff; }\n}\n' }), ['40:a.scss:2', '40:a.scss:3']);
});

test('a file whose brackets do not match is named and skipped', () => {
  const out = lint({ 'a.scss': '.a { width: calc(1px; }\n.b { transition: all .2s; }\n' }, /skipped .*a\.scss, its brackets do not match/);
  assert.deepEqual(out.findings, []);
});

test('deeply nested selector lists end quickly', () => {
  const list = [...'abcdefgh'].map((c) => `&-${c}`).join(', ');
  assert.deepEqual(found({ 'a.scss': `.x { ${`${list} { `.repeat(7)}color: red;${' }'.repeat(8)}\n` }), []);
});

test('plain CSS nesting keeps its own reading', () => {
  const [f] = lint({ 'a.css': '.a, .b { &-x { width: 100vw; } }\n' }).findings.filter((x) => x.gate === '34');
  assert.match(f.evidence, /:is\(\.a, \.b\)-x/);
});

test('a faulty rule after a url or a data address is still read', () => {
  assert.deepEqual(found({ 'a.scss': '.a { background: url(http://x.test/a.png); }\n.b { background: url("data:x;y{"); }\n.c { width: 100vw; }\n' }), ['34:a.scss:3']);
});

test('every line keeps its number', () => {
  for (const src of [FAULTS, '$s: 0 1px red,\n  0 2px blue;\n.a {\n  box-shadow: $s;\n  margin: f(\n    1,\n    2);\n}\n.b { c: d }\n', '.a {\n  /* x\n y */ b: "#{$c}"\n}\n', '@if a {\n b {\n } }\n@else {\n}\n.z { a: b }']) {
    const count = (t) => t.split('\n').length;
    assert.equal(count(scssToCss(src)), count(src));
  }
});

test('SCSS next to a page only removes findings that need every style', () => {
  const page = '<!doctype html><html lang="en"><head><title>Orders</title></head><body><button class="x">Save</button></body></html>\n';
  const css = '.x { width: 100vw; }\n';
  const alone = found({ 'a.html': page, 'a.css': css });
  const mixed = found({ 'a.html': page, 'a.css': css, 'b.scss': '.y { color: red; }\n' });
  assert.ok(alone.some((f) => f.startsWith('26a')));
  assert.ok(!mixed.some((f) => f.startsWith('26')));
  const linked = found({ 'a.html': page.replace('</head>', '<link rel="stylesheet" href="a.css"></head>'), 'a.css': css, 'b.scss': '.y { color: red; }\n' });
  assert.ok(linked.some((f) => f.startsWith('26a')));
  assert.ok(mixed.includes('34:a.css:1'));
  assert.deepEqual(mixed.filter((f) => !alone.includes(f)), []);
});

test('the result says that SCSS was read in a limited way, and only then', () => {
  assert.match(lint({ 'a.scss': '.a { color: red; }\n' }).summary.scss, /1 \.scss file/);
  assert.equal('scss' in lint({ 'a.css': '.a { color: red; }\n' }).summary, false);
});
