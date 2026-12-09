# Two accounts: steps

The sync tool follows this file after the person said yes to: "Do you use more than one Claude account on this PC and want them signed in at the same time?". On a no, nothing is set up. Two accounts only.

The tool already asked for the values (labels, emails, the shell flag, default `-P`, the second folder, default `.claude-personal`). Do not ask again.

## What gets installed

All files are in `~/.claude/claude-manners/tools/two-accounts/`; the wrapper files are already filled with the flag and folder.
- `wrapper.bash`: a block in `~/.bashrc` (a `claude` function for Git Bash).
- `wrapper.ps1`: a block in `$PROFILE.CurrentUserAllHosts`, for each PowerShell the person uses.
- `sync-second-profile.mjs`: creates the second folder, links the shared folders (junctions), copies `settings.json` and `keybindings.json`, mirrors MCP servers.
- `accounts.sh`: account labels and emails (the tool also installs the always-on text and skill).

## Definition of done

- [ ] The marker block is in `~/.bashrc` (if Git Bash is used) and in each PowerShell profile used. Plain `claude` still works there.
- [ ] The second folder has its junctions; a second sync run prints `[second profile] no changes`.
- [ ] The person is logged in to the second account; `/status` shows its email.

## Hard rules

- Ask before every change.
- Back up every file before changing it, into `~/.claude/claude-manners/backups/<yyyy-mm-dd>-two-accounts/`, path relative to `~`. Start every command that backs up with these two lines, then call `bk <path>`:
  ```bash
  B="$HOME/.claude/claude-manners/backups/$(date +%F)-two-accounts"
  bk() { local p h d; p=$(cygpath -u "$1"); h=$(cygpath -u "$HOME"); [ -e "$p" ] || return 0; [ -d "$p" ] && { echo "bk: $p is a folder, use mv" >&2; return 1; }; d="$B/${p#$h/}"; [ -e "$d" ] && return 0; mkdir -p "$(dirname "$d")" && cp -p "$p" "$d"; }
  ```
- Never open or edit `.credentials.json`. From a `.claude.json` read only `.oauthAccount.emailAddress`, never print the rest. Never change a login.
- Never delete a folder that holds a login or still contains junctions. Move it into the backup, junctions removed first (see Rollback).
- Your Bash tool keeps no variables between calls. In Git Bash, `cmd` switches need a double slash: `cmd //c dir //AL "<path>"`.
- If anything differs from these steps, stop and ask.

## Step 1 - Preflight (read-only)

- `node --version` (required; if missing, stop). `where.exe claude` and `claude --version` (note the version for Step 4).
- Home folder: `[ "$(cygpath -m ~)" = "$(cygpath -m "$USERPROFILE")" ] && echo same || echo DIFFERENT`. On `DIFFERENT` stop and ask.
- Ask which of Git Bash, PowerShell 7 (`pwsh`) and Windows PowerShell 5.1 (`powershell`) the person uses. Step 4 runs for each.
- For each PowerShell used: the profile path `pwsh -NoProfile -Command '$PROFILE.CurrentUserAllHosts'` (never guess it) and `Get-ExecutionPolicy -List`. The profile loads only under RemoteSigned, Unrestricted or Bypass. A policy set by MachinePolicy or UserPolicy: stop and ask. Restricted or AllSigned: ask before `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned -Force`.
- `CLAUDE_CONFIG_DIR`: `echo "${CLAUDE_CONFIG_DIR:-unset}"`, the User and Machine environment (`powershell -NoProfile -Command "[Environment]::GetEnvironmentVariable('CLAUDE_CONFIG_DIR','User')"`, same with `'Machine'`), and `grep -n CLAUDE_CONFIG_DIR` in `~/.bashrc` and the PowerShell profiles. If set globally, plain `claude` would not open the main profile: ask to remove it (User variable with `SetEnvironmentVariable(..., $null, 'User')`; a Machine variable needs admin, the person does it; a profile line: `bk` the file, delete the line), then ask for a new terminal and start again.
- Any `claude` alias or function in `~/.bashrc` and the PowerShell profiles. One in a `CurrentUserCurrentHost` profile overrides our block: ask.

## Step 2 - Inventory of an existing second folder (read-only)

`ls -d ~/.claude*`. For each folder report its login email (`jq -r '.oauthAccount.emailAddress // empty' <file>`; `~/.claude.json` for the main one, `<folder>/.claude.json` for another), whether `projects`, `plugins` and `skills` are real folders or junctions (`cmd //c dir //AL "$USERPROFILE\\<folder>"`), and its own `settings.json`.

If the second folder does not exist, go on. If it exists with its own login, stop and ask:
- (a) Adopt it. Its name must be the chosen second folder (form `.claude-<letters, digits, _ or ->`); for another name stop and report. Without the file `<folder>/.accounts-setup-done` the sync exits with 2.
  - `bk` its `settings.json`, `keybindings.json`, `CLAUDE.md` and `.claude.json`. Tell the person that `settings.json` and `keybindings.json` there are replaced at every start. Ask whether to merge rules from its `CLAUDE.md` into `~/.claude/CLAUDE.md` first.
  - Merge its real `projects`, `file-history`, `plans`, `tasks` and `skills` content into the matching `~/.claude` folders without overwriting (ask on a name clash). Move those folders and `plugins` into the backup.
  - Then create `<folder>/.accounts-setup-done`.
- (b) Move it into the backup and start fresh (junctions first, see Rollback).

## Step 3 - Decisions

1. Main login: `jq -r '.oauthAccount.emailAddress // empty' ~/.claude.json` must be the main email. If not, the person runs `/login` in a plain `claude` window (you cannot). Re-check.
2. The flag must not be a real Claude Code flag: check `claude --help` (case-sensitive; `-p` and `-w` are real). On a clash, stop and ask.

## Step 4 - Install

Three machine steps, in this order. Ask before each. Each is backed up first and repeatable (a rerun replaces the block).

**Inserting a block** into a file `F` from a block file:
1. `bk "$F"`. For a PowerShell profile also `head -c2 "$F" | od -An -tx1`; on `ff fe` (UTF-16) stop and ask.
2. Remove an old block: `sed -i '/^# >>> claude accounts >>>/,/^# <<< claude accounts <<</d' "$F"`.
3. `[ -s "$F" ] && [ -n "$(tail -c1 "$F")" ] && printf '\n' >> "$F"; printf '\n' >> "$F"; cat <block file> >> "$F"`.

**1. Git Bash** (if used): insert `~/.claude/claude-manners/tools/two-accounts/wrapper.bash` into `~/.bashrc` (create it if missing). `bash -lic 'type -t claude'` must print `function`; if not, ask, then add `[ -f ~/.bashrc ] && . ~/.bashrc` to the first existing of `~/.bash_profile`, `~/.bash_login`, `~/.profile` (else create `~/.bash_profile`) and note it in the report. `bash -lic 'claude --version'` must match Step 1.

**2. PowerShell**, once for each PowerShell used: insert `~/.claude/claude-manners/tools/two-accounts/wrapper.ps1` into the `CurrentUserAllHosts` path from Step 1 (create folder and file if missing). `pwsh -Command "(Get-Command claude).CommandType"` must print `Function` and `pwsh -Command "claude --version"` must match Step 1 (same with `powershell`). If a check fails, remove the block and ask.

**3. Second folder**: `node ~/.claude/claude-manners/tools/two-accounts/sync-second-profile.mjs --profile-dir <second folder>`. Expect `[second profile] created <folder>, linked projects, ...` and no warning. On `claude executable not found, MCP not synced (set CLAUDE_ACCOUNTS_CLAUDE_BIN)`: ask, then `setx CLAUDE_ACCOUNTS_CLAUDE_BIN "C:\full\path\to\claude.exe"` (a real `claude.exe`, never `claude.cmd`; none found: stop and ask).

Tell the person: no flag runs the real `claude`; the flag (case-sensitive) runs the sync, then starts claude on the second folder.

## Step 5 - Second login (the person does this)

1. Open a NEW terminal, so the wrapper loads.
2. Run `claude <flag>`, then `/login` and sign in with the other account. Accept the folder trust prompt.
3. Run `/status`, check it shows the other email, then exit.

Wait for the confirmation.

## Step 6 - Verify (each must pass; show the output)

a) `grep -c '# >>> claude accounts >>>' ~/.bashrc` prints 1; the same in each PowerShell profile used.
b) `bash -lic 'type -t claude'` prints `function`; PowerShell `(Get-Command claude).CommandType` prints `Function`.
c) The sync command of Step 4 prints `[second profile] no changes` and exits 0. `warning: local MCP skipped, <path> not found` is harmless (list it). Any other warning: stop and ask.
d) `cmd //c dir //AL "$USERPROFILE\\<second folder>"` lists the junctions into `.claude`.
e) Both `.oauthAccount.emailAddress` fields differ. Second empty: back to Step 5. Equal (ignore case): stop and report.
f) `claude <flag>` opens the second account and `/status` shows its email (Step 5).

## Step 7 - Report

A short table (step, result), the files changed with their backups, anything skipped or failed.

## Rollback (only if the person asks)

1. Remove the marker block from `~/.bashrc` and each PowerShell profile (the `sed -i` of Step 4), a `.bashrc` source line and `CLAUDE_ACCOUNTS_CLAUDE_BIN` if this setup added them.
2. Remove the junctions in the second folder one by one: `cmd //c rmdir "$USERPROFILE\\<second folder>\\<name>"`. Confirm with `cmd //c dir //AL` that none is left. The folder and its login stay.
3. Tell the person to open new terminals; open ones still have the old function.

**Never delete a folder that still contains junctions. A recursive delete can empty the shared folders in `~/.claude`.**

## Daily use

- Shared through junctions: `projects` (sessions, `/resume`, memory), `file-history`, `plans`, `tasks`, `skills`, `plugins`, `channels`, `ide`, and `agents`, `commands`, `rules`, `output-styles` when present.
- Per account: login, plan and limits, `.claude.json`, up-arrow history, claude.ai connectors and artifacts, cloud sessions, org policies.
- Edit settings and MCP servers in the main profile only. The sync copies them at every start of `claude <flag>`; edits in the second profile are overwritten.
- From a second-profile session, install with `env -u CLAUDE_CONFIG_DIR claude ...` (`claude plugin ...`, `claude mcp add ...`) so it lands in the main profile.
- Resuming a session from the other account uses the current account's limits.
- In PowerShell, quote a `--` (`'--'`) in claude commands: a bare one is dropped.
- cmd.exe and IDE extensions open the main profile only. A failure from the other account is likely the account split.
