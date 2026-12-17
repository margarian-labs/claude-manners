const GIT_SUB = /^(diff|show|log|ls-files|rev-parse|blame|grep|cat-file|merge-base|branch)$/;
const TOOLS = /^(cat|head|tail|wc|ls|od|file)$/;
const GIT_LONG_BAD = ['--output', '--ext-diff', '--textconv', '--filters', '--exec', '--open-files-in-pager', '--show-signature', '--help', '--remerge-diff', '--diff-merges'];
const BRANCH_OK = ['--show-current', '-a', '-r', '--list'];
const BAD_CHARS = /[^\x20-\x7e\p{L}\p{M}\p{N}]|[;&|`$()<>{}*?[\]\\]/u;
const ALLOWED = 'one command: git [-C dir] diff, show, log, ls-files, rev-parse, blame, grep, merge-base, cat-file -p|-t|-s, branch (no arguments or --show-current, -a, -r, --list); cat, head, tail, wc, ls, od, file. Plain words only: no ; & | ` $ ( ) < > { } * ? [ ] backslash or line break; double quotes only around a whole word; only 2>&1 or 2>/dev/null at the very end';

function hit(a, longs, shorts = '') {
  const n = a.split('=')[0];
  if (n.startsWith('--')) return n.length > 2 && longs.some((o) => o.startsWith(n));
  return n.startsWith('-') && [...n.slice(1)].some((c) => shorts.includes(c));
}

function gitOk(a) {
  const k = a[0] === '-C' ? 2 : 0;
  const sub = a[k] || '';
  const rest = a.slice(k + 1);
  if (!GIT_SUB.test(sub)) return false;
  if (sub === 'branch') return rest.every((x) => BRANCH_OK.includes(x));
  if (sub === 'cat-file') return rest.length === 2 && ['-p', '-t', '-s'].includes(rest[0]) && !rest[1].startsWith('-');
  return !rest.some((x) => hit(x, GIT_LONG_BAD, 'O') || /%[-+ ]?G/.test(x));
}

function toolOk(cmd, args) {
  if (!TOOLS.test(cmd)) return false;
  if (cmd === 'file') return !args.some((x) => hit(x, ['--compile', '--uncompress', '--uncompress-noreport'], 'CzZ'));
  if (cmd === 'tail') return !args.some((x) => x.startsWith('+') || hit(x, ['--follow'], 'fF'));
  return true;
}

function check(cmd) {
  const s = String(cmd).replace(/ 2>(?:&1|\/dev\/null)$/, '');
  if (BAD_CHARS.test(s)) return 'a character that is not allowed here';
  const w = [];
  for (const t of s.split(' ')) {
    if (!t) continue;
    if (/["']/.test(t)) {
      if (!/^"[^"']*"$/.test(t)) return `${t} mixes quotes into a word`;
      w.push(t.slice(1, -1));
    } else w.push(t);
  }
  if (!w.length) return null;
  if (w.some((x) => /\/\//.test(x) || /(^|[=:])~/.test(x))) return 'a // path or a ~ path';
  const ok = w[0] === 'git' ? gitOk(w.slice(1)) : toolOk(w[0], w.slice(1));
  return ok ? null : `${s.trim()} is not an allowed command`;
}

module.exports = { check };

if (require.main === module) {
  let data = '';
  process.stdin.on('data', (c) => (data += c));
  process.stdin.on('end', () => {
    let i = null;
    try {
      i = JSON.parse(data);
    } catch {}
    if (i && typeof i.tool_name === 'string' && i.tool_name !== 'Bash') return;
    const cmd = i && i.tool_input && i.tool_input.command;
    const why = typeof cmd === 'string' ? check(cmd) : 'the hook input has no Bash command';
    if (!why) return;
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: `this agent is read-only: ${why}. Allowed: ${ALLOWED}.` } }) + '\n');
  });
}
