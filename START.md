# START: set up claude-manners on this PC

You are Claude Code, and the person opened you inside a clone of this repo. Follow these steps in order. Ask every question with AskUserQuestion. Plain, short English. Do not change anything outside what a step says.

claude-manners is a guest in the person's own Claude Code folder. It keeps its files in its own folder, never edits a file it did not create, writes nothing the person has not seen and approved, and all of it comes off cleanly.

## If the person installed an older claude-manners

There is no upgrade from the older version. Before this install they must say "remove claude-manners" in their current install, which uses the old version's own remove step. Wait until that is done, then start again from step 1 of this file.

## 1. Check the PC

Run each check with Bash and tell the person what is missing. If anything is missing, stop and say how to fix it. Do not install anything yourself.

| Needed | Check | If missing |
|---|---|---|
| Windows 10 or 11, macOS or Linux | `uname -s` prints something starting with `MINGW` or `MSYS` (Windows), or `Darwin` (macOS), or `Linux` | This setup is for Windows, macOS and Linux |
| Git | `git --version` | Windows: install Git for Windows (Git Bash) from git-scm.com, then reopen Claude Code. macOS: run `xcode-select --install` or install Git with Homebrew. Linux: install git with your package manager |
| Node 18 or newer | `node --version` prints v18 or higher | Install Node LTS from nodejs.org |
| Claude Code | `claude --version` | Install Claude Code, then reopen it |
| The sync tool can start Claude Code | `node -e "import('./sync/lib/conditions.mjs').then((m) => { const r = m.defaultRun('claude', ['--version']); console.log(r.error ? r.error.message : r.stdout.trim()); process.exit(r.error ? 1 : r.status); })"` prints the version | Show the person the message and stop: the sync tool could not start Claude Code the way it is installed |
| Access to this repo | `git fetch --tags` inside this clone finishes without an error | Check your internet connection and that this clone came from https://github.com/margarian-labs/claude-manners.git |

- On macOS, tell the person that macOS support is beta: it is tested by automatic checks but not yet on a real Mac, so they should report anything that breaks.
- Optional: `jq --version`. The status line works without jq but cannot show the token count. Do not install it here: the jq part in Core Recommendations offers the install command after the person says yes.
- Hooks run with the `node` that is on the PATH Claude Code starts with. If `node --version` works in a terminal but not inside Claude Code, say so and stop: the PATH needs fixing first.
- WSL: tell the person to start Claude Code from a Linux folder (for example after `cd ~`), not from `/mnt/c/Users/<name>`. There Claude Code also reads their Windows `.claude/settings.json` as project settings, and its hooks fail inside Linux.

## 2. Install the sync tool

First tell the person what this step does: it installs the sync tool and the claude-manners-sync skill, nothing else. Read the `card` in `catalog/sync-engine.json` and say what it is (`card.what`) and what it costs (`card.cost`), including `card.cost.tokens_always_on`. If its `value` is null, say the cost is not measured yet.

Then ask with AskUserQuestion: "Install the sync tool? It writes the sync tool into <your Claude config folder>/claude-manners and the claude-manners-sync skill into <your Claude config folder>/skills, and remembers where this clone is. Nothing else changes. A backup of anything it replaces is kept." Options: Yes, No. Run the command below only after a yes. After a no, stop and say that nothing was changed.

From the root of this clone, run:

```
node sync/sync.mjs bootstrap --repo . --json
```

It installs only the sync tool and the claude-manners-sync skill into your Claude config folder, and remembers where this clone is. It changes nothing else. A backup of anything it replaces is kept.

If it exits with code 2, read `questions`, ask the person, and run it again with the answer. If it exits with 1, show the error and stop.

## 3. Start the skill

Tell the person: "The sync tool is installed. I will now show you what claude-manners is and what I can add. Nothing is written until you say yes."

Then invoke the `claude-manners-sync` skill. If it is not listed yet (it was installed during this session), read `<your Claude config folder>/skills/claude-manners-sync/SKILL.md` with the Read tool instead and follow it here; do not ask the person to restart. Follow it. The person sees this, in three layers:

1. **Everyone, about 20 seconds.**
   - A short intro: what claude-manners is, that it is a guest in their Claude Code folder, that nothing is written without approval, and that it all comes off cleanly.
   - A list of everything Core Recommendations adds, then one question that asks you to read it first, with four options: "Core Recommendations", "Core Recommendations + optionals", "Let me pick everything" or "Show details". The core is installed for everyone and is not a question; it includes the Compaction window check, which asks only when a saved setting makes Claude Code compact later than about 400K. Core Recommendations adds Orchestration, Clarify, Away mode, Tidy, Short and direct answers, Planner for big tasks, Notify sessions on this PC, Compaction recovery, Compaction summary template, Handoff, Systematic debugging, Status line and jq (so the status line shows exact token counts). The Update notice is on in every choice, and on Windows Core Recommendations also adds Readable text in any language; the confirm question lists them all. "Core Recommendations + optionals" installs the same, then asks about the optional parts.
   - For Core Recommendations and Core Recommendations + optionals, one more question: how much UI/UX help you want. None, Minimum (UI craft, the core design rules) or Full (UI craft with nine extra guides, Readable pages, Real Design and Design MD).
   - Then the same for security: None, Minimum (13 checks for the worst holes in the apps you build) or Full (10 more checks, a deeper check, a check of skills before you install them, and two outside tools, each with its own yes).
   - One confirm question that lists every part it will add, one line each, inside the question itself. Every file and setting it will touch is one click away. One yes applies everything.
   - A short "try first" note: `-d` for discussion only, `-p` for a plan with questions first, `-o` to orchestrate a big task (with Planning).
2. **Optional details.** "Show details" opens the card of each part. "Let me pick everything" walks through the 14 questions, each part a short card with the recommended ones ticked. The Design and Security questions start with the same None, Minimum or Full choice, and a fourth option to pick single parts.
3. **Later.** The index in the always-on core may suggest a part the person did not install, once, at the moment it would help.

When the install is done, the skill gives a short report.

## Later

- Update: say "sync my setup".
- Add a part: say "sync my setup, add <part>".
- Go back: say "roll back my last sync", or "go back to version <tag>".
- Remove everything claude-manners installed: say "remove claude-manners".
- Suggest a change, an idea or a bug: say "suggest this to claude-manners" (needs the Contribute part).
