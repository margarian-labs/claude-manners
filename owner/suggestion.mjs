import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BUILD_SITE = path.join(HERE, 'build-site.mjs');

export const MARKER = '<!-- claude-manners-suggestion v1 -->';
export const DIFF_START = '<!-- claude-manners-diff:start -->';
export const DIFF_END = '<!-- claude-manners-diff:end -->';
export const MAX_BODY = 65536;
export const LABEL = 'suggestion';

const BOT_NAME = 'claude-manners-bot';
const ALLOWED = [/^payload\/.+$/, /^catalog\/[^/]+\.json$/, /^owner\/site\/story\.json$/];
const PROTECTED = new Set(['catalog/sync-engine.json']);
const SITE_PAGES = ['docs/index.html', 'docs/details.html'];
const SAFE_PATH = /^[A-Za-z0-9._/-]+$/;
const PAYLOAD_REF = /^payload\/[A-Za-z0-9._/-]+$/;
const OK_MODES = new Set(['000000', '100644', '100755']);
const LOGIN = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
const REPO = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;
const BRANCH = /^[A-Za-z0-9._/-]{1,100}$/;
const SAFE_ENV = ['PATH', 'HOME', 'USERPROFILE', 'LANG', 'LC_ALL', 'TMPDIR', 'TEMP', 'TMP', 'SystemRoot', 'windir', 'COMSPEC', 'PATHEXT'];
const DASHES = new RegExp(`[${String.fromCharCode(0x2014)}${String.fromCharCode(0x2013)}]`, 'g');
const dropControl = (s) => [...s].filter((c) => { const n = c.codePointAt(0); return !(n < 9 || n === 11 || n === 12 || (n >= 14 && n < 32) || n === 127 || n === 0x2028 || n === 0x2029 || (n >= 0x202a && n <= 0x202e) || (n >= 0x2066 && n <= 0x2069)); }).join('');

const refuse = (reason, details = '') => ({ ok: false, reason, details });
const firstLines = (s, n = 8) => String(s ?? '').trim().split('\n').slice(0, n).map((l) => l.slice(0, 200)).join('\n');
const cleanEnv = () => Object.fromEntries(SAFE_ENV.filter((k) => process.env[k] !== undefined).map((k) => [k, process.env[k]]));

export const plain = (s) => dropControl(String(s).replace(DASHES, '-'));
const oneLine = (s) => plain(s).replace(/\s+/g, ' ').trim();

export function parse(body) {
  if (typeof body !== 'string' || body.trim() === '') return refuse('The issue body is empty.');
  if (body.length > MAX_BODY) return refuse(`The issue body is longer than ${MAX_BODY} characters. Split the change into smaller suggestions.`);
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  const find = (marker, from) => lines.findIndex((l, i) => i >= from && l.trimEnd() === marker);
  const mark = find(MARKER, 0);
  if (mark < 0) return refuse('The suggestion marker line is missing.');
  const start = find(DIFF_START, mark + 1);
  if (start < 0) return refuse('The diff start marker is missing.');
  let end = -1;
  for (let i = lines.length - 1; i > start && end < 0; i--) if (lines[i].trimEnd() === DIFF_END) end = i;
  if (end < 0) return refuse('The diff end marker is missing.');

  const inner = lines.slice(start + 1, end);
  while (inner.length && inner[0].trim() === '') inner.shift();
  while (inner.length && inner[inner.length - 1].trim() === '') inner.pop();
  const open = /^(~{3,}|`{3,})[ \t]*[A-Za-z0-9_-]*[ \t]*$/.exec(inner[0] ?? '');
  if (!open) return refuse('The diff must sit inside a code fence (a line of ~~~~~diff) between the markers.');
  const closing = (inner.length > 1 ? inner[inner.length - 1] : '').trimEnd();
  if (closing.length < open[1].length || [...closing].some((c) => c !== open[1][0])) return refuse('The closing code fence of the diff is missing.');
  const diffLines = inner.slice(1, -1);
  if (diffLines.every((l) => l.trim() === '')) return refuse('The diff is empty.');

  const head = lines.slice(mark + 1, start);
  const w = head.findIndex((l) => l.trimEnd() === '## What changes');
  if (w < 0) return refuse('The "## What changes" section is missing.');
  const y = head.findIndex((l, i) => i > w && l.trimEnd() === '## Why');
  if (y < 0) return refuse('The "## Why" section is missing.');
  const whatChanges = head.slice(w + 1, y).join('\n').trim();
  const why = head.slice(y + 1).join('\n').trim();
  if (!whatChanges) return refuse('The "## What changes" section is empty.');
  if (!why) return refuse('The "## Why" section is empty.');
  return { ok: true, diff: `${diffLines.join('\n')}\n`, whatChanges, why };
}

export function pathProblem(p) {
  if (typeof p !== 'string' || p === '') return 'empty path';
  if (p.startsWith('/') || /^[A-Za-z]:/.test(p)) return 'absolute path';
  if (!SAFE_PATH.test(p)) return 'the path has characters other than letters, digits, ".", "_", "-" and "/"';
  const parts = p.split('/');
  if (parts.some((s) => s === '' || s === '.' || s === '..')) return 'the path has an empty, "." or ".." part';
  if (parts.some((s) => /^\.git/i.test(s) || /\.$/.test(s))) return 'the path names a git file or ends with a dot';
  if (SITE_PAGES.includes(p)) return 'the bot rebuilds the guide pages itself, so they must not be in the diff';
  if (PROTECTED.has(p)) return 'this file installs the sync tool on every PC; only the owner changes it';
  if (!ALLOWED.some((re) => re.test(p))) return 'not an allowed path (allowed: payload/**, catalog/*.json, owner/site/story.json)';
  return null;
}

export function parseRaw(out) {
  const t = out.split('\0');
  const entries = [];
  for (let i = 0; i < t.length; i++) {
    if (!t[i].startsWith(':')) continue;
    const [srcMode, dstMode, , , status] = t[i].slice(1).split(' ');
    const n = /^[RC]/.test(status) ? 2 : 1;
    entries.push({ srcMode, dstMode, status, paths: t.slice(i + 1, i + 1 + n) });
    i += n;
  }
  return entries;
}

export function binaryPaths(numstat) {
  return numstat.split('\0').filter(Boolean).map((r) => r.split('\t')).filter((f) => f[0] === '-' && f[1] === '-').map((f) => f.slice(2).join('\t'));
}

export function inspect(entries, binary) {
  const problems = [];
  for (const e of entries) {
    const name = e.paths.join(' -> ');
    if (!/^[AMDRT]/.test(e.status)) problems.push(`${name}: change type ${e.status} is not allowed`);
    for (const m of [e.srcMode, e.dstMode]) if (!OK_MODES.has(m)) problems.push(`${name}: file mode ${m} is not allowed (plain files only: no symlinks, no submodules)`);
    for (const p of e.paths) {
      const why = pathProblem(p);
      if (why) problems.push(`${p}: ${why}`);
    }
  }
  for (const p of binary) problems.push(`${p}: binary file (text files only)`);
  return problems;
}

function git(repoDir, args, { input, env } = {}) {
  const r = spawnSync('git', args, { cwd: repoDir, encoding: 'utf8', input, env: env ?? process.env, maxBuffer: 1 << 26, timeout: 120000, windowsHide: true });
  return { ok: r.status === 0, out: r.stdout ?? '', err: r.error ? String(r.error.message) : (r.stderr ?? '') };
}

function gitOut(repoDir, args, opts) {
  const r = git(repoDir, args, opts);
  if (!r.ok) throw new Error(`git ${args[0]} failed: ${firstLines(r.err, 3)}`);
  return r.out;
}

export function resetTree(repoDir) {
  git(repoDir, ['reset', '-q', '--hard', 'HEAD']);
  git(repoDir, ['clean', '-fdq']);
}

/*
 * The diff text is never trusted. It is applied first and the RESULT is read back from git,
 * because only the resulting index tells the real paths, modes and file types (renames,
 * mode lines and a/ b/ headers can disagree with what the diff text suggests).
 */
export function applyAndCheck(repoDir, diff, base = 'the current main branch') {
  if (gitOut(repoDir, ['status', '--porcelain']).trim()) return refuse('The working tree is not clean.');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'suggestion-diff-'));
  try {
    const file = path.join(dir, 'change.diff');
    fs.writeFileSync(file, diff);
    const applied = git(repoDir, ['apply', '--3way', '--index', file]);
    if (!applied.ok) {
      resetTree(repoDir);
      return refuse(`The diff could not be applied to ${base} (a conflict, changed context, a bad path, or text that is not a diff). Make the change again on ${base} and send it again.`, firstLines(applied.err));
    }
    const entries = parseRaw(gitOut(repoDir, ['diff', '--cached', '--raw', '-M', '-z', '--no-abbrev']));
    const binary = binaryPaths(gitOut(repoDir, ['diff', '--cached', '--numstat', '--no-renames', '-z']));
    if (!entries.length) {
      resetTree(repoDir);
      return refuse('The diff changes nothing.');
    }
    const problems = inspect(entries, binary);
    if (problems.length) {
      resetTree(repoDir);
      return refuse('The diff touches files or file types that suggestions may not change.', problems.slice(0, 15).join('\n'));
    }
    return { ok: true, files: stagedFiles(repoDir) };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export function stagedFiles(repoDir, filter) {
  return gitOut(repoDir, ['diff', '--cached', '--name-only', '-z', ...(filter ? [`--diff-filter=${filter}`] : [])]).split('\0').filter(Boolean);
}

export function catalogProblems(repoDir, files) {
  const out = [];
  const list = (x) => (Array.isArray(x) ? x : []);
  for (const f of files.filter((n) => /^catalog\/[^/]+\.json$/.test(n))) {
    let e;
    try { e = JSON.parse(fs.readFileSync(path.join(repoDir, f), 'utf8')); } catch { out.push(`${f}: not valid JSON`); continue; }
    if (!e || typeof e !== 'object' || Array.isArray(e)) { out.push(`${f}: must be a JSON object`); continue; }
    for (const r of [...list(e.files).map((x) => x?.src), ...list(e.settings), ...list(e.rules)]) {
      if (typeof r !== 'string' || !PAYLOAD_REF.test(r) || r.split('/').some((s) => s === '.' || s === '..' || s === '')) out.push(`${f}: ${JSON.stringify(r)?.slice(0, 80)} must be a path inside payload/`);
    }
  }
  if (files.includes('owner/site/story.json')) {
    try { JSON.parse(fs.readFileSync(path.join(repoDir, 'owner', 'site', 'story.json'), 'utf8')); } catch { out.push('owner/site/story.json: not valid JSON'); }
  }
  return out;
}

export function regenerateSite(repoDir, script = BUILD_SITE) {
  const bad = catalogProblems(repoDir, stagedFiles(repoDir, 'AMR'));
  if (bad.length) return refuse('A catalog or story file in the diff is not valid.', bad.slice(0, 15).join('\n'));
  const r = spawnSync(process.execPath, [script, '--repo', repoDir], { cwd: repoDir, env: cleanEnv(), encoding: 'utf8', maxBuffer: 1 << 26, timeout: 120000, windowsHide: true });
  if (r.status !== 0) return refuse('The guide page could not be rebuilt with this change.', firstLines(`${r.stderr}\n${r.stdout}`));
  const pages = SITE_PAGES.filter((p) => fs.existsSync(path.join(repoDir, p)));
  if (pages.length) gitOut(repoDir, ['add', '--', ...pages]);
  return { ok: true, files: stagedFiles(repoDir) };
}

export function subject(title, number) {
  const short = oneLine(title).replace(/^suggestion\s*:\s*/i, '');
  const text = `Suggestion: ${short || `issue #${number}`}`;
  const chars = [...text];
  return chars.length > 72 ? `${chars.slice(0, 69).join('').trimEnd()}...` : text;
}

export const commitMessage = (title, number, login) => `${subject(title, number)}\n\nSuggested by ${login} in issue #${number}.\n`;

export function fenced(text, max = 3000) {
  let t = plain(text).replace(/\r\n?/g, '\n').trim();
  if (t.length > max) t = `${t.slice(0, max).trimEnd()}\n[shortened, the full text is in the issue]`;
  const run = Math.max(0, ...(t.match(/`+/g) ?? []).map((s) => s.length));
  const fence = '`'.repeat(Math.max(3, run + 1));
  return `${fence}text\n${t}\n${fence}`;
}

export function prBody({ whatChanges, why, number, login, files }) {
  const shown = files.slice(0, 40).map((f) => `  - \`${f}\``);
  if (files.length > 40) shown.push(`  - and ${files.length - 40} more`);
  return [
    '## In plain words', '',
    'What changes:', '', fenced(whatChanges), '',
    'Why:', '', fenced(why), '',
    '## For the review', '',
    `Closes #${number}`, '',
    `Suggested by @${login} in #${number}`, '',
    `- Files (${files.length}):`, ...shown,
    '- A bot opened this pull request from the suggestion issue. It checked that only allowed paths changed, that every file is plain text, and that the diff applies to main, then rebuilt the guide pages.',
    '- Checks start only after you approve the run on the Checks tab, because a bot opened this pull request.',
    '', 'Checklist:',
    '- [ ] I read every line of the diff. Hooks, settings and tools run on every PC that syncs.',
    '- [ ] Checks are green.',
    '- [ ] No personal data and no em or en dashes.',
    '',
  ].join('\n');
}

export const branchFor = (number) => `suggest/issue-${number}`;

export function authArgs(env = process.env) {
  if (!env.GH_TOKEN) return [];
  return ['-c', 'credential.helper=', '-c', 'credential.helper=!f() { echo username=x-access-token; echo "password=$GH_TOKEN"; }; f'];
}

export function realGh(args) {
  const r = spawnSync('gh', args, { encoding: 'utf8', maxBuffer: 1 << 26, timeout: 120000, windowsHide: true });
  if (r.error || r.status !== 0) throw new Error(`gh ${args.slice(0, 2).join(' ')} failed: ${firstLines(r.error ? r.error.message : r.stderr, 3)}`);
  return r.stdout;
}

function facts(event) {
  const i = event?.issue ?? {};
  const f = { number: i.number, title: i.title ?? '', body: i.body ?? '', login: i.user?.login, id: i.user?.id, repo: event?.repository?.full_name, base: event?.repository?.default_branch };
  if (!Number.isSafeInteger(f.number) || f.number < 1) throw new Error('the event has no valid issue number');
  if (!REPO.test(f.repo ?? '')) throw new Error('the event has no valid repository name');
  if (!BRANCH.test(f.base ?? '') || f.base.includes('..')) throw new Error('the event has no valid default branch');
  return f;
}

function openSuggestionBy(gh, repo, login) {
  const prs = JSON.parse(gh(['pr', 'list', '--repo', repo, '--state', 'open', '--limit', '1000', '--json', 'number,headRefName,body']));
  for (const pr of prs) {
    if (!String(pr.headRefName).startsWith('suggest/issue-')) continue;
    const found = [...String(pr.body ?? '').matchAll(/^Suggested by @([A-Za-z0-9-]+) in #(\d+)$/gm)].pop();
    if (found && found[1].toLowerCase() === login.toLowerCase()) return { pr: pr.number, issue: Number(found[2]) };
  }
  return null;
}

function openPullRequest(gh, repo, branch) {
  const prs = JSON.parse(gh(['pr', 'list', '--repo', repo, '--state', 'open', '--head', branch, '--limit', '1000', '--json', 'number,url,headRefName,isCrossRepository']));
  return prs.find((pr) => pr.headRefName === branch && !pr.isCrossRepository);
}

function readSuggestion(f) {
  const parsed = parse(f.body);
  if (parsed.ok && (!LOGIN.test(f.login ?? '') || !Number.isSafeInteger(f.id) || f.id < 1)) return refuse('Only GitHub user accounts can send suggestions.');
  return parsed;
}

function postRefusal(gh, f, tmp, { reason, details }, intro, next) {
  const file = path.join(tmp, 'comment.md');
  fs.writeFileSync(file, [intro, '', `Reason: ${reason}`, '', ...(details ? [fenced(details, 1500), ''] : []), next, ''].join('\n'));
  gh(['issue', 'comment', String(f.number), '--repo', f.repo, '--body-file', file]);
  return { outcome: 'refused', reason };
}

function committer(repoDir) {
  const get = (key, fallback) => git(repoDir, ['config', '--get', key]).out.trim() || fallback;
  return { name: get('user.name', BOT_NAME), email: get('user.email', `${BOT_NAME}@users.noreply.github.com`) };
}

function commitEnv(repoDir, f) {
  const { name, email } = committer(repoDir);
  return {
    ...process.env,
    GIT_AUTHOR_NAME: f.login,
    GIT_AUTHOR_EMAIL: `${f.id}+${f.login}@users.noreply.github.com`,
    GIT_COMMITTER_NAME: name,
    GIT_COMMITTER_EMAIL: email,
  };
}

export function handleOpened({ event, repoDir, gh = realGh, auth = [], buildScript = BUILD_SITE }) {
  const f = facts(event);
  const branch = branchFor(f.number);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'suggestion-run-'));
  const remote = (args) => git(repoDir, [...auth, ...args]);
  const remoteOut = (args) => gitOut(repoDir, [...auth, ...args]);
  const prevRef = git(repoDir, ['symbolic-ref', '-q', '--short', 'HEAD']).out.trim() || git(repoDir, ['rev-parse', 'HEAD']).out.trim();
  let onBranch = false;

  const decline = (refusal) => {
    if (onBranch) {
      resetTree(repoDir);
      git(repoDir, ['checkout', '-q', prevRef]);
      git(repoDir, ['branch', '-D', branch]);
    }
    return postRefusal(gh, f, tmp, refusal, 'Thanks for the suggestion. The bot could not turn it into a pull request.', 'This issue stays open so the owner can still read it. To try again, fix the problem and open a new suggestion issue.');
  };

  try {
    const parsed = readSuggestion(f);
    if (!parsed.ok) return decline(parsed);
    const open = openSuggestionBy(gh, f.repo, f.login);
    if (open && open.issue !== f.number) return decline(refuse(`You already have an open suggestion pull request (#${open.pr}). To change it, edit issue #${open.issue}. To send another one, wait until the owner merges or closes it.`));

    remoteOut(['fetch', '--no-tags', 'origin', f.base]);
    if (remoteOut(['ls-remote', '--heads', 'origin', `refs/heads/${branch}`]).trim()) return decline(refuse('A branch for this issue already exists.'));
    gitOut(repoDir, ['checkout', '-q', '-b', branch, '--no-track', `origin/${f.base}`]);
    onBranch = true;

    const applied = applyAndCheck(repoDir, parsed.diff);
    if (!applied.ok) return decline(applied);
    const site = regenerateSite(repoDir, buildScript);
    if (!site.ok) return decline(site);

    const messageFile = path.join(tmp, 'commit.txt');
    fs.writeFileSync(messageFile, commitMessage(f.title, f.number, f.login));
    gitOut(repoDir, ['commit', '-q', '-F', messageFile], { env: commitEnv(repoDir, f) });
    remoteOut(['push', 'origin', `refs/heads/${branch}:refs/heads/${branch}`]);

    const bodyFile = path.join(tmp, 'pr.md');
    fs.writeFileSync(bodyFile, prBody({ whatChanges: parsed.whatChanges, why: parsed.why, number: f.number, login: f.login, files: site.files }));
    let url;
    try {
      url = gh(['pr', 'create', '--repo', f.repo, '--base', f.base, '--head', branch, '--title', subject(f.title, f.number), '--body-file', bodyFile]).trim();
    } catch (e) {
      remote(['push', 'origin', '--delete', `refs/heads/${branch}`]);
      throw e;
    }
    try { gh(['label', 'create', LABEL, '--repo', f.repo, '--color', '1D76DB', '--description', 'A change suggested through an issue, turned into a pull request by the bot']); } catch { }
    try {
      gh(['issue', 'edit', String(f.number), '--repo', f.repo, '--add-label', LABEL]);
      gh(['pr', 'edit', url, '--repo', f.repo, '--add-label', LABEL]);
    } catch (e) {
      console.error(`could not add the ${LABEL} label: ${e.message}`);
    }
    return { outcome: 'opened', branch, url, files: site.files };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

export function handleEdited({ event, repoDir, gh = realGh, auth = [], buildScript = BUILD_SITE }) {
  const { number, repo } = facts(event);
  const live = { ...event, issue: { ...JSON.parse(gh(['api', `repos/${repo}/issues/${number}`])), number } };
  if (live.issue.state !== 'open') return handleClosed({ event: live, repoDir, auth });
  const f = facts(live);
  const branch = branchFor(number);
  const pr = openPullRequest(gh, repo, branch);
  if (!pr) return { outcome: 'no open pull request to update' };

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'suggestion-run-'));
  const decline = (refusal, next = 'To try again, fix the problem and edit this issue again.') =>
    postRefusal(gh, f, tmp, refusal, `The bot could not update pull request #${pr.number} from this edit. The pull request stays as it was.`, next);

  try {
    const refs = [f.base, branch].map((b) => `+refs/heads/${b}:refs/remotes/origin/${b}`);
    gitOut(repoDir, [...auth, 'fetch', '--no-tags', 'origin', ...refs]);
    const tip = gitOut(repoDir, ['rev-parse', `refs/remotes/origin/${branch}`]).trim();
    const start = gitOut(repoDir, ['merge-base', `refs/remotes/origin/${f.base}`, tip]).trim();
    const committers = gitOut(repoDir, ['log', '--format=%ce', `${start}..${tip}`]).trim().split('\n');
    if (committers.some((email) => email !== committer(repoDir).email)) return decline(refuse('Someone else already changed the pull request by hand, so the bot no longer updates it.'), `Write what you want to change as a comment on pull request #${pr.number}.`);

    const parsed = readSuggestion(f);
    if (!parsed.ok) return decline(parsed);
    gitOut(repoDir, ['checkout', '-q', '--detach', start]);
    const applied = applyAndCheck(repoDir, parsed.diff, `commit ${start}, where this pull request starts`);
    if (!applied.ok) return decline(applied);
    const site = regenerateSite(repoDir, buildScript);
    if (!site.ok) return decline(site);

    const tree = gitOut(repoDir, ['write-tree']).trim();
    const codeChanged = tree !== gitOut(repoDir, ['rev-parse', `${tip}^{tree}`]).trim();
    if (codeChanged) {
      const commit = gitOut(repoDir, ['commit-tree', tree, '-p', tip], { input: commitMessage(f.title, number, f.login), env: commitEnv(repoDir, f) }).trim();
      const noteFile = path.join(tmp, 'note.md');
      fs.writeFileSync(noteFile, `Issue #${number} was edited, so the bot adds commit ${commit} on top of ${tip}. A review done before this commit no longer counts: read the whole diff again before you merge.\n`);
      gh(['pr', 'comment', String(pr.number), '--repo', repo, '--body-file', noteFile]);
      gitOut(repoDir, [...auth, 'push', 'origin', `${commit}:refs/heads/${branch}`]);
    }

    const bodyFile = path.join(tmp, 'pr.md');
    fs.writeFileSync(bodyFile, prBody({ whatChanges: parsed.whatChanges, why: parsed.why, number, login: f.login, files: site.files }));
    gh(['pr', 'edit', String(pr.number), '--repo', repo, '--title', subject(f.title, number), '--body-file', bodyFile]);
    return { outcome: codeChanged ? 'updated' : 'description updated', branch, url: pr.url, files: site.files };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

export function handleClosed({ event, repoDir, auth = [] }) {
  const f = facts(event);
  const branch = branchFor(f.number);
  const heads = gitOut(repoDir, [...auth, 'ls-remote', '--heads', 'origin', `refs/heads/${branch}`]);
  if (!heads.trim()) return { outcome: 'no branch to delete' };
  gitOut(repoDir, [...auth, 'push', 'origin', '--delete', `refs/heads/${branch}`]);
  return { outcome: 'branch deleted', branch };
}

async function main(argv) {
  let repoDir = path.resolve(HERE, '..');
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--repo') repoDir = path.resolve(argv[++i]);
    else { console.error('usage: suggestion.mjs [--repo dir]  (reads the event from GITHUB_EVENT_PATH)'); return 2; }
  }
  const eventPath = process.env.GITHUB_EVENT_PATH;
  if (!eventPath) { console.error('GITHUB_EVENT_PATH is not set'); return 2; }
  let event;
  try { event = JSON.parse(fs.readFileSync(eventPath, 'utf8')); } catch { console.error('cannot read the event file'); return 2; }
  process.env.GIT_TERMINAL_PROMPT = '0';
  const auth = authArgs();
  try {
    const result = event.action === 'opened' ? handleOpened({ event, repoDir, auth })
      : event.action === 'edited' ? handleEdited({ event, repoDir, auth })
        : event.action === 'closed' ? handleClosed({ event, repoDir, auth })
          : { outcome: `ignored action ${String(event.action).slice(0, 40)}` };
    console.log(result.outcome + (result.url ? `: ${result.url}` : '') + (result.reason ? `: ${result.reason}` : ''));
    return 0;
  } catch (e) {
    console.error(String(e.message || e).slice(0, 500));
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(await main(process.argv.slice(2)));
