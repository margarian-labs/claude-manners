// Reads SCSS as plain CSS for sloplint. Whatever it cannot work out becomes UNKNOWN, never a guess,
// and every line keeps its number.
export const UNKNOWN = 'var(--$)';
export const OPEN = '--scss-open';

const HOLE = '\u0001';
const LOST = '\u0002';
const HELD = '\u0003';
const MATH = new Set(['calc', 'min', 'max', 'clamp']);
const PLAIN = new Set(('rgb rgba hsl hsla hwb lab lch oklab oklch color color-mix light-dark var env calc min max clamp url '
  + 'linear-gradient radial-gradient conic-gradient repeating-linear-gradient repeating-radial-gradient repeating-conic-gradient '
  + 'cubic-bezier steps linear translate translatex translatey translatez translate3d scale scalex scaley scalez scale3d '
  + 'rotate rotatex rotatey rotatez rotate3d skew skewx skewy matrix matrix3d perspective blur brightness contrast drop-shadow '
  + 'grayscale hue-rotate invert opacity saturate sepia minmax repeat fit-content attr counter counters image-set format local '
  + 'circle ellipse inset polygon path').split(' '));

const lines = (t) => t.replace(/[^\n]/g, '');
const norm = (name) => name.replace(/_/g, '-');
const arithmetic = (t) => /[+*]|\s[-%]\s|[=<>]/.test(t);

function clean(src) {
  const out = src.split('');
  const fill = (a, b, ch) => { for (let k = a; k < b && k < out.length; k++) if (out[k] !== '\n') out[k] = ch; };
  const stack = [];
  let braces = 0;
  let broken = false;
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '#' && src[i + 1] === '{') {
      let depth = 0;
      let j = i + 1;
      do { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; j++; } while (j < src.length && depth > 0);
      fill(i, j, HOLE);
      i = j;
    } else if (c === '/' && src[i + 1] === '*') {
      const e = src.indexOf('*/', i + 2);
      const j = e < 0 ? src.length : e + 2;
      fill(i, j, ' ');
      i = j;
    } else if (c === '/' && src[i + 1] === '/' && stack.at(-1) !== 'url') {
      const e = src.indexOf('\n', i);
      const j = e < 0 ? src.length : e;
      fill(i, j, ' ');
      i = j;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < src.length && src[j] !== c && src[j] !== '\n') {
        if (src[j] === '\\') j++;
        else if (src[j] === '#' && src[j + 1] === '{') out[j] = HOLE;
        else if (/[;{}()$]/.test(src[j])) out[j] = ' ';
        j++;
      }
      i = j + 1;
    } else {
      if (c === '(') stack.push(/url$/i.test(src.slice(Math.max(0, i - 3), i)) ? 'url' : '(');
      else if (c === ')') broken ||= !stack.pop();
      else if (stack.length && /[;{}]/.test(c)) out[i] = ' ';
      else if (c === '{') braces++;
      else if (c === '}') broken ||= --braces < 0;
      i++;
    }
  }
  return broken || braces || stack.length ? null : out.join('');
}

export function scssValue(value, vars, prop = '') {
  const pad = (t) => t + '\n'.repeat(Math.max(0, lines(value).length - lines(t).length));
  if (value.includes(HOLE)) return pad(UNKNOWN);
  if (prop.startsWith('--')) return /\$|var\([^)]*,/.test(value) ? pad(UNKNOWN) : value;
  if (/\$[\w-]+\s*\/|\/\s*-?\$/.test(value)) return pad(UNKNOWN);
  const held = [];
  const hold = (t) => HELD + (held.push(t) - 1) + HELD;
  let s = value
    .replace(/"[^"\n]*"|'[^'\n]*'/g, hold)
    .replace(/[\w-]+\.\$[\w-]+/g, LOST)
    .replace(/(-?)\$([\w-]+)/g, (m, minus, name) => (!minus && vars.has(norm(name)) ? vars.get(norm(name)).replace(/"[^"\n]*"|'[^'\n]*'/g, hold) : LOST));
  for (let m; (m = /([\w.-]*)\(([^()]*)\)/.exec(s));) {
    const name = m[1].toLowerCase();
    const known = PLAIN.has(name) && !(name === 'var' && m[2].includes(',')) && !m[2].includes(LOST) && (name === 'url' || MATH.has(name) || !arithmetic(m[2]))
      && !(/^(?:rgb|hsl)a?$/.test(name) && /#|^\s*[a-z]/i.test(m[2]));
    s = s.slice(0, m.index) + (known ? hold(m[0]) : LOST) + s.slice(m.index + m[0].length);
  }
  const glued = new RegExp(`[^\\s,]${LOST}|${LOST}[^\\s,!]`);
  if (/[()]/.test(s) || arithmetic(s) || glued.test(s) || /^\s*null\s*$/.test(s)) return pad(UNKNOWN);
  const back = new RegExp(`${HELD}(\\d+)${HELD}`, 'g');
  while (s.includes(HELD)) s = s.replace(back, (m, n) => held[n]);
  return pad(s.replaceAll(LOST, UNKNOWN));
}

// Returns null when the brackets do not match: nothing after the fault can be trusted
export function scssToCss(source) {
  const src = clean(source.replace(/\r\n?/g, '\n').replace(/[\u0001-\u0003]/g, ' '));
  if (src === null) return null;
  const vars = new Map();
  const sets = {};
  for (const m of src.matchAll(/\$([\w-]+)\s*:/g)) sets[norm(m[1])] = (sets[norm(m[1])] || 0) + 1;
  const lastImport = src.lastIndexOf('@import');
  const mark = `${OPEN}:1;`;

  const statement = (text, at, top) => {
    const m = /^(\s*)([^:]*?)(\s*:)([\s\S]*)$/.exec(text);
    if (/^\s*@/.test(text)) return mark + lines(text);
    if (!m) return (text.trim() ? mark : '') + lines(text);
    const name = /^\$([\w-]+)$/.exec(m[2]);
    if (name) {
      const key = norm(name[1]);
      const value = scssValue(m[4], vars).trim().replace(/\s+/g, ' ');
      if (top && sets[key] === 1 && at > lastImport && !value.includes('!') && !value.includes(UNKNOWN)) vars.set(key, value);
      return lines(text);
    }
    if (/[$\u0001]/.test(m[2])) return mark + lines(text);
    return `${m[1]}${m[2]}${m[3]}${scssValue(m[4], vars, m[2])};`;
  };

  const kindOf = (head) => {
    const word = (/^\s*@([\w-]+)/.exec(head) || [])[1]?.toLowerCase();
    const unclear = /[$\u0001]/.test(head);
    if (word === 'include') return /\busing\s*\(/.test(head) ? 'gone' : 'mixin';
    if (/^(?:media|supports|layer|container)$/.test(word)) return unclear ? 'unclear' : 'at';
    if (word) return !unclear && /^(?:-webkit-)?keyframes$|^font-face$/.test(word) ? 'rule' : 'gone';
    return unclear || /(?:^|[\s,>+~])%[\w-]/.test(head) || /^\s*[\w-]+\s*:(?:\s|$)/.test(head) ? 'gone' : 'rule';
  };

  const partsOf = (start, end) => {
    const parts = [];
    let i = start;
    while (i < end) {
      let j = i;
      while (j < end && !/[;{}]/.test(src[j])) j++;
      const text = src.slice(i, j);
      if (src[j] !== '{' || j >= end) {
        parts.push({ text, at: i });
        i = j + 1;
        continue;
      }
      let depth = 1;
      let k = j + 1;
      while (k < end && depth > 0) { if (src[k] === '{') depth++; else if (src[k] === '}') depth--; k++; }
      parts.push({ text, kind: kindOf(text), a: j + 1, b: k - 1 });
      i = k;
    }
    return parts;
  };

  // What a mixin sets on a rule also holds for its states and nested media, so those are marked open too
  function walk(start, end, top = false, inherited = false) {
    const parts = partsOf(start, end);
    const open = !top && (inherited || parts.some((p) => /^(?:gone|mixin)$/.test(p.kind) || (!p.kind && /^\s*@/.test(p.text))));
    return (inherited ? mark : '') + parts.map((p) => {
      if (!p.kind) return statement(p.text, p.at, top);
      if (p.kind === 'gone') return mark + lines(p.text) + lines(src.slice(p.a, p.b));
      if (p.kind === 'mixin') return `${mark}${lines(p.text)}@media (scss){${walk(p.a, p.b, false, true)}}`;
      const body = walk(p.a, p.b, false, open && (p.kind !== 'rule' || /&(?![\w-])/.test(p.text)));
      return p.kind === 'unclear' ? `${lines(p.text)}@media (scss){${body}}` : `${p.text}{${body}}`;
    }).join('');
  }
  return walk(0, src.length, true);
}
