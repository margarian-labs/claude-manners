import { resolveConditions } from './conditional.mjs';

const PLACEHOLDER = /\{\{([A-Za-z_][A-Za-z0-9_]*)\}\}/g;
const WHOLE = /^\{\{([A-Za-z_][A-Za-z0-9_]*)\}\}$/;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const missing = (v) => v === undefined || v === null;

export const valueText = (v) => (Array.isArray(v) ? v.join(', ') : String(v));

function coerceNumber(def, raw) {
  const n = typeof raw === 'number' || (typeof raw === 'string' && raw.trim()) ? Number(raw) : NaN;
  if (!Number.isFinite(n)) throw new Error(`value ${def.key}: "${raw}" is not a number`);
  if (def.whole && !Number.isInteger(n)) throw new Error(`value ${def.key}: ${n} is not a whole number`);
  if (typeof def.min === 'number' && n < def.min) throw new Error(`value ${def.key}: ${n} is below the minimum ${def.min}`);
  if (typeof def.max === 'number' && n > def.max) throw new Error(`value ${def.key}: ${n} is above the maximum ${def.max}`);
  return n;
}

function coerceList(def, raw) {
  let items = raw;
  if (typeof raw === 'string') {
    const t = raw.trim();
    if (t.startsWith('[')) {
      try {
        items = JSON.parse(t);
      } catch {
        throw new Error(`value ${def.key}: "${raw}" is not a valid JSON list`);
      }
    } else {
      return t.split(',').map((x) => x.trim()).filter(Boolean);
    }
  }
  if (!Array.isArray(items) || items.some((x) => typeof x !== 'string')) throw new Error(`value ${def.key}: expected a list of strings`);
  return items;
}

export function coerceValue(def, raw) {
  if (def.type === 'number') return coerceNumber(def, raw);
  if (def.type === 'list') return coerceList(def, raw);
  return String(raw);
}

export function mergedValues(entry, given) {
  const defs = entry.values || [];
  const out = {};
  for (const d of defs) out[d.key] = d.default;
  for (const [k, v] of Object.entries(given || {})) {
    if (missing(v)) continue;
    const def = defs.find((d) => d.key === k);
    out[k] = def ? coerceValue(def, v) : v;
  }
  return out;
}

export function fillText(text, values) {
  return text.replace(PLACEHOLDER, (m, k) => {
    if (missing(values[k])) throw new Error(`no value for ${m}`);
    return valueText(values[k]);
  });
}

export function fillTyped(node, values) {
  if (typeof node === 'string') {
    const m = WHOLE.exec(node);
    if (!m) return node.includes('{{') ? fillText(node, values) : node;
    if (missing(values[m[1]])) throw new Error(`no value for ${node}`);
    return values[m[1]];
  }
  if (Array.isArray(node)) return node.map((x) => fillTyped(x, values));
  if (isObj(node)) return Object.fromEntries(Object.entries(node).map(([k, x]) => [k, fillTyped(x, values)]));
  return node;
}

const nested = (pointer, value) =>
  pointer
    .split('/')
    .slice(1)
    .map((t) => t.replace(/~1/g, '/').replace(/~0/g, '~'))
    .reduceRight((acc, t) => ({ [t]: acc }), value);

export function settingValueFragments(entry, values) {
  const out = [];
  for (const def of entry.values || []) {
    const target = def.target;
    const v = values[def.key];
    if (!target || typeof target.setting !== 'string' || missing(v)) continue;
    if (Array.isArray(v) && !v.length) continue;
    const value = Array.isArray(v) && target.map_to !== undefined ? Object.fromEntries(v.map((item) => [item, target.map_to])) : v;
    out.push({ key: def.key, pointer: target.setting, fragment: nested(target.setting, value) });
  }
  return out;
}

export function renderAlwaysOn(entry, rawText, values, chosen) {
  return fillText(resolveConditions(rawText, chosen, `${entry.id} always_on`), values);
}
