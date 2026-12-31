# Changes

## v2026.12.31.4 - 2026-12-31

- The status line refreshes about twice as fast on Windows and looks the same. It starts jq once instead of 12 times and uses far fewer helper programs.

## v2026.12.31.3 - 2026-12-31

- A small part that fails on Opus at low effort now gets one try at medium effort before it is redesigned.
- When the same part raises a third question, it gets a better brief, not a stronger model.
- The worker for Jira, GitLab and similar services chooses what goes into a summary. What it creates, changes or deletes there still comes only from the brief.

## v2026.12.31.2 - 2026-12-31

- Reviews now count deletion as risky code, so a change that deletes data gets the stronger review.
- Clearer orchestration rules: a piece across 3 or more linked files goes to Sonnet at high effort, a small review goes to the reviewer and not to a worker, and `opus-worker` asks when a safety check seems to be missing.
- The check of this repo finds more ways to write a model version, and no longer stops on shell lines such as `claude 2>/dev/null`.

## v2026.12.31.1 - 2026-12-31

- Orchestration gives work to other models than before. Sonnet is now the main worker: it writes the code, normal tests and docs, and does the research. Haiku does only mechanical jobs: finding, copying, running commands, git steps, written-out edits, and simple tests or small docs by a pattern.
- New agent `opus-worker` for small parts only: tricky code, merges with conflicts, risky code such as login, money or deletion, and parts Sonnet failed. It runs at low or medium effort, never higher.
- Sonnet and Opus workers now make small choices themselves, such as helper names. They still stop and ask about design, scope, public interfaces and behavior.
- A part that fails moves one step up: Haiku, Sonnet, Opus. If Opus fails too, the main session redesigns the part.
- A stream of mostly risky work can get a sub-orchestrator on Opus at medium effort. Workflows follow the same split.
- The check of this repo now fails when a text names a model with a version number.

## v2026.12.29.1 - 2026-12-29

- claude-manners no longer names a model version anywhere. It uses only the model name, such as Opus or Fable, so a new version needs no update here.

## v2026.12.25.1 - 2026-12-25

- New flag `-pn`: Claude sends one push notification when the task is done, or when it stops because it is blocked, failed or needs you. When a task gets a plan, Claude asks once whether you want that push. A push on your phone needs Remote Control, otherwise it is a desktop notification. Suggested by @GorNazaryan.
- You can change a suggestion you already sent. Edit its issue, or ask your Claude to do it: the bot adds the new code to the same pull request, updates the title and description, and asks the owner to review it again. If the new version cannot be used, the pull request stays as it was and the bot says why.

## v2026.12.22.5 - 2026-12-22

- Orchestration now covers Claude Code workflows. Claude says when a normal session, orchestration or a workflow fits, and suggests a workflow once, with the number of agents, the models and a rough cost.
- Every stage of a workflow gets its own model and effort. Simple steps run on Haiku, checks on Sonnet, and the hard judgment stays with the main session.
- New check: a workflow script that leaves out a model or an effort does not start. Claude is told what to add. Your own saved workflows are checked too.
- Before each run Claude shows the stages with their models, efforts and a rough cost, and you are asked, also in bypass mode. Your own "always allow" rule for workflows still counts.
- Ready-made workflows such as /deep-research choose their own models. Claude says so.
- No workflow starts while you are away, unless you said yes to it in the questions before you left.
- If you turned workflows off, they stay off.
- After a run, Claude can list which model and effort each workflow agent really used.

## v2026.12.22.4 - 2026-12-22

- New setup screens. "Recommended" installs the base and the Minimum of every pack in one go. "Choose my packs" asks on one screen how much you want of each: None, Minimum or Full. "Pick every part" walks through 11 questions instead of 14. The last screen lists every part by pack with the token cost, and nothing is written before your yes.
- Four packs: Behavior (how Claude talks and works), Code, UI/UX and Security. Orchestration, planning, handoffs and the status line are the base that every Recommended setup gets.
- New pack: Code, for any language. Minimum adds the skill Code craft: it tests what changed, runs the affected tests and checks its own change before it says done. Full adds guides for refactoring, for what to test and for unreliable tests, test-first work, pull request texts, and a deep review that Claude offers once and runs only after your yes.
- In our small trials with three languages, all 12 runs with Code craft wrote useful tests for the new code, against 2 of 6 without it. It made no clear difference in finding existing helpers.
- Orchestration costs about 850 tokens in every session instead of about 1,180. No rule was dropped: some of its text moved to files that Claude opens when a job needs them.
- Already set up? You keep everything you have. The next sync asks only about the packs you have not decided on. Later, say "sync my setup, change my packs" to change a level, or "sync my setup, show extras" to see what is not installed.
- The debugging and test-first skills no longer use examples for one language only. They now ask for the affected tests instead of the whole suite, and for a second check only where it is needed.
- The guide page shows the base, the four packs and the extras.

## v2026.12.22.3 - 2026-12-22

- Fixed: with a Claude config folder other than `~/.claude`, nine hooks looked for their script in `~/.claude` and did not run. They now use the script next to them. In the usual folder nothing changes.
- Fixed: after an update of the sync tool, the status showed the old tool version until the next sync.
- Fixed: when you remove a part that others need, the answer names all of them at once, also indirect ones, with the full list to remove. Before, it named one at a time.
- The guide page shows the UI/UX and Security packs side by side: what Minimum and Full add, what they cost in every session, and the outside tools apart. It reads the same list as the setup.

## v2026.12.22.2 - 2026-12-22

- New: a security pack for the apps you build. Setup asks how much you want, like it does for UI/UX: none, Minimum or Full. Nothing is added without an answer.
- Minimum adds the skill App security: 13 checks for the worst holes, from login and leaked keys to payments, uploads and outdated packages. Claude follows them when it writes such code, and offers the full check once before a launch. It reports first, worst first, and fixes only what you approve. It never shows any part of a found key.
- Full adds 10 more checks, a deeper check of a whole app, and a check of skills, plugins and MCP servers before you install them.
- Full also offers two outside tools, each installed only after its own yes. Anthropic's Claude Security scanner adds up to about 2,300 tokens to every session, and its scan needs Claude Code workflows turned on. NVIDIA's SkillSpector is a download of about 58 MB and needs uv.
- The check finds common holes. It is no guarantee that an app is safe.
- Setup no longer promises parts that cannot be installed on your PC: the Full option names them and says what is missing.

## v2026.12.22.1 - 2026-12-22

- UI craft full pack: the final review's script now also reads SCSS files. What comes from mixins, other files, maps or functions is skipped, not guessed. The focus ring, reduced motion and wrapping buttons still need a look by eye in SCSS projects, and styles inside `.ts` files are not read.
- UI craft full pack: one new rule for other languages. Changing upper and lower case follows the language, so a Turkish i becomes İ.
- The setup now says what the full pack really adds (nine files for the UI craft skill) and what it costs when used (about 5,300 tokens). It said 0 before.
- "Never ask again" now says so when it could not read the newest list of parts, instead of calling a part unknown.

## v2026.12.17.2 - 2026-12-17

- Claude now decides by itself when to plan. A task with 3 or more files, or an unclear or risky one, runs the planner agent first; a small, clear one starts right away. Claude shows the plan in short and starts, without asking for approval.
- Claude no longer enters plan mode by itself. `-p`, Shift+Tab and /plan work as before, with your approval.
- New hook behind that rule: it blocks Claude's edit of a 3rd file, and the start of sub-orchestrators, until a planner has finished. Write "no plan" to skip it. It does not see edits made by workers or through the shell, and it is off in headless `claude -p` runs.
- On hard and critical tasks the second opinion now leads 3 or 4 fresh critics. Each looks at the plan from its own angle, and one designs its own solution without knowing the plan. The lead checks what they say and gives one verdict.
- The Angular Material guide is gone from the UI craft full pack. Every guide in it now fits any stack.

## v2026.12.17.1 - 2026-12-17

- UI craft now has its own path for improving an existing screen. Claude names the 3 to 5 biggest problems first, then may move, merge and regroup parts. Features, data, brand colours and the component library stay. Before, the skill told Claude to leave the layout as it was.
- The main file is about half as long: ten rules, most important first. The small rules moved to a checklist for the end, and weak or repeated ones are gone.
- New in UI craft: weak and better layouts for lists, forms, detail pages, dashboards, settings and the app frame.
- The final review now starts with one question: is the screen visibly better than before?

## v2026.12.15.2 - 2026-12-15

- UI craft: the forms guide now starts with ready styles, so fields line up, gaps hold on phones and hidden buttons stay hidden. Test builds had shown all three faults.
- Dashboards and phone screens: labels are not cut off, a row does not repeat itself, repeated row buttons are calm, and the person's own booking or order stands out.

## v2026.12.15.1 - 2026-12-15

- The first install and every update now ask how much UI/UX help you want: none, Minimum (UI craft) or Full (UI craft with nine extra guides, Readable pages, Real Design and Design MD). People who already have some of these parts see "Keep what I have", and "Never ask again" marks the parts they do not have.
- New part UI craft: full pack. It adds guides for mobile, websites, desktop apps, dashboards, artifacts, components, motion, UX laws and a final review to the UI craft skill.
- UI craft has new general rules (states, contrast, tap size, no sideways scroll) and now offers up to three matching design skills or guides before a new screen, a redesign or after a complaint. Small changes go ahead and name the rules they used.
- Plain writing also flags the filler words "quiet" and "real".
- Real Design no longer picks the themes Halftone, Carnival, Cobalt and Newsprint on its own. It uses them when you ask for them by name.
- "Never ask again" now also works for a part that is new in the release you are about to install.

## v2026.12.14.3 - 2026-12-14

- Every sync now ends with a table of what changed: for each part added, removed or changed, what Claude Code did before and what it does now. When a part replaced your own setting, Before shows your old value.
- Two part lines are shorter: Send an idea, a bug or a fix, and Video analysis.

## v2026.12.14.2 - 2026-12-14

- The first install question now has four options: Core Recommendations, Core Recommendations + optionals, Let me pick everything, and Show details. It asks you to read the list above it first. "Core only" is gone.
- "Core Recommendations + optionals" installs the same set, then asks only about the parts you do not have yet.
- The Compaction window is now part of the core check, not a part in the list. It asks only when a saved setting makes Claude Code compact later than about 400K, and says why that uses your limit faster.
- New recommended part jq: the status line shows exact token counts. The setup offers to install jq with winget, brew or apt, and skips this when jq is already there.
- Session names asks which folders hold your projects and offers the ones it finds on your PC. No more typing a JSON list.
- The Bypass mode question shows "confirm" in quotes, so it is clear what to type.

## v2026.12.14.1 - 2026-12-14

- "sync my setup" now shows what it is about to add inside the question itself. Before, the list was written above the question and could be off screen when the question opened.
- New parts in a release come with three choices: install all, go one by one, or skip. Parts that need their own question, such as Bypass mode or a part with a condition, are always asked one by one.
- Parts you never added are now asked about at each sync, with skip, go one by one, or never ask again. Before, a part you did not pick was never offered again.
- A part you mark "never" stays listed in your rule file but is marked so Claude does not suggest it. "sync my setup, add <part>" still adds it, and "sync my setup, ask me again about parts" clears every mark.

## v2026.12.13.7 - 2026-12-13

- Handoff finds the target session by its id even when it has no transcript yet, which is the usual case for a fresh session that has not been sent a message. It reads the session's live file, which holds the exact name other sessions use to reach it, and matches by start time only as a last resort.
- A handoff now names both sessions, this one and the target, in its message and in its report to you.

## v2026.12.13.6 - 2026-12-13

- Orchestration costs less and finishes sooner. An audit of a long overnight job found most of its extra tokens and hours in a few places, and each now has a rule.
- Sub-orchestrators keep their prompt cache for an hour instead of five minutes. Before, every wait for a worker longer than five minutes made one rewrite its whole context: about a fifth of that job's cost.
- Reviews use one scale: must-fix (a security hole, data loss or a wrong deletion, a crash, a stated feature that does not work, a failing build or test) or should-fix. Only must-fix findings start a fix round; should-fix ones go to a follow-up list and never block a merge.
- A re-review reads only the fix. When two fix rounds still leave a must-fix, patching stops and the lead redesigns that piece once.
- Haiku now writes code off the risk paths from a spec (functions, behavior and the tests to pass), and runs the full checks and the waits on slow builds. Sonnet is kept for risk-path code, conflict merges and parts Haiku failed, and each Sonnet brief says why.
- Fix rounds run only the affected tests; the full checks run once per part before the merge.
- The progress line counts expected effort, not steps, and names the biggest item left.

## v2026.12.13.5 - 2026-12-13

- Compaction window fix: when you had a larger window before claude-manners set its old fixed 400K, an update brought that larger window back (for example 600K) instead of switching to Claude Code's default. It now switches to the default, about 400K, and removing claude-manners still brings your earlier size back.
- An install or update no longer finishes silently while a saved window above 400K is unanswered. It stops and asks whether to switch to Claude Code's default or keep your size.

## v2026.12.13.4 - 2026-12-13

- "check progress" no longer reports an agent as stalled when it was stopped long ago. An agent that never finished and has been quiet for over an hour (change it with `--gone`) now shows as "gone" and does not count as a stall. The watchdog still flags a real stall after 10 quiet minutes.
- The orchestration film on the guide page now ends with the lead's report of who worked on the task.

## v2026.12.13.3 - 2026-12-13

- The orchestration watchdog no longer crashes with "Maximum call stack size exceeded" when a watched folder holds a very large tree, such as git worktrees. It now looks 5 levels deep, skips node_modules, .git and target, and is much faster on big folders.

## v2026.12.13.2 - 2026-12-13

- Orchestration no longer stalls without a word. Claude Code moves a worker's command to the background after 3 minutes, and a worker could wait for it forever while the lead waited on the worker.
- Workers now run long commands (tests, builds, CI watches) through a new tool, orch-watch, which checks on them in calls under 100 seconds, so none is moved. If one still is, the worker reports it at once.
- While the lead waits on agents, a watchdog wakes it after 10 quiet minutes, and it finds the cause and fixes it.
- Say "check progress" during a job to see each agent's last activity, the running test processes and a one-line verdict.
- At the end of an orchestrated job, the report lists who worked on it: how many planners, second opinions, sub-orchestrators, Haiku, Sonnet and MCP workers, and Sonnet and Opus reviewers ran, with model and effort.

## v2026.12.13.1 - 2026-12-13

- Core + recommended now also installs Away mode, Tidy, Short and direct answers, Plan mode for big tasks and Notify sessions on this PC. Your next update offers them, ticked.
- Before anything is written, the install lists every part it will add, one line each, inside the question.
- Compaction window is now a check: if a saved setting makes Claude Code compact later than 400K tokens, it explains the cost and offers to switch back to Claude Code's default. A fixed 400K set by the old version goes back to the default.
- After a change, the sync can tell your other open sessions on this PC. It asks first.
- Part cards and the guide page show an estimated token cost per session.
- The guide page shows what Core + recommended installs and how to install on Windows, macOS and Linux.
- The Contribute part is now called "Send an idea, a bug or a fix to claude-manners".

## v2026.12.12.6 - 2026-12-12

- You can send a fix to claude-manners, not only an idea or a bug. Say "suggest this to claude-manners" and choose to send a fix: your Claude makes the change, runs the checks and files a suggestion issue, and a bot turns it into a pull request with you as the author. No fork needed. Only the owner merges, after review.

## v2026.12.12.5 - 2026-12-12

- claude-manners now runs on Linux and macOS as well as Windows. macOS is beta: it is tested by automatic checks, not yet on a real Mac.
- Hook scripts are executable on Linux and macOS.
- A part's checks now get up to 5 minutes, so the Away mode self-test no longer times out on slower PCs.
- The status line works with the older bash and the date and wc tools that macOS ships.
- Away mode and Two accounts no longer require Windows; Two accounts has steps for zsh and bash.

## v2026.12.12.4 - 2026-12-12

- The guide page has Copy buttons on the install commands, and "Follow START.md" now sits in its own box. The film's pause and replay controls are small buttons in its top bar.

## v2026.12.12.3 - 2026-12-12

- The guide page shows the Margarian Labs mark as its browser tab icon and the Margarian Labs logo in its footer. The README ends with the logo too.

## v2026.12.12.2 - 2026-12-12

- The guide page FAQ answers "What does orchestration cost?" in plain words.

## v2026.12.12.1 - 2026-12-12

- Setup now shows each part as a small card before you choose: its name, why you would want it, and what it adds (skills, agents, hooks, settings). The cards come before the install choice, before each "Let me pick" question, and before the final "Install". The full card is still one click away under "Show details".
- The install question now has one short line per choice, and the summary before "Install" shows the chosen parts as cards. The full list of files, hooks and settings is one click away under "Show every file and setting".
- The recommended set is now orchestration and the parts that keep long sessions on track: Orchestration, Clarify, Compaction recovery, Compaction summary template, Compaction window, Handoff, Systematic debugging and Status line. "Core + recommended" installs them, and "Let me pick" ticks them; you can untick any.
- "Core + recommended" and "Core only" install after one short yes, because you already saw their cards. "Let me pick" shows the cards of your picks before that yes.
- The first install no longer needs a restart after the sync tool is installed: Claude reads the new skill and goes on in the same session.
- If you installed earlier, the next "sync my setup" offers the parts that became recommended once, ticked, and installs nothing without your yes.
- The guide page is now two pages. The overview shows better habits for Claude Code: a film of the full orchestration flow (plan, second opinion, your approval, sub-orchestrators and workers, reports back up), the other parts as small drawn tiles, and three install steps. "What's inside" has the recommended pack and every part with what it adds and costs.
- The README is a short summary that points to the guide page.
- The guide page uses the Margarian Labs crimson as its accent.
- The orchestration card now says plainly that it uses more tokens in total, and that each step goes to the model that fits it.

## v2026.12.11.7 - 2026-12-11

- Claude now suggests orchestration when a task fits. With Orchestration installed, the rule file has a short section: after a quick look at the code, when a task splits into parallel parts, touches several files or modules, or needs a careful review of a big diff, Claude suggests it once, in one line with the reason. It starts only after your yes or `-o`. Before, the hint lived only inside the orchestration skill, which loads only after `-o`, so Claude never offered it.
- "Let me pick" now ticks Orchestration by default. You can untick it. "Core + recommended" already included it.

## v2026.12.11.6 - 2026-12-11

- Hooks no longer run in voice sessions (`CLAUDE_VOICE` set). The away mode, session id, session names and auto-approve hooks now skip them, as the update check already did.
- Orchestration reads the weekly usage from the file the status line writes (`claude-manners/state/usage-weekly.txt`). Before, it named an old path, so a job's weekly stop point found no usage.
- An MCP server that was already on your PC before a part wanted to add it is now remembered as kept. "sync my setup" no longer lists that part as not up to date on every run. The server is still left as it is, and removing the part still does not remove it.

## v2026.12.11.5 - 2026-12-11

- `verify` works again when the sync tool runs from Git Bash. The `MSYS_NO_PATHCONV=1` that v2026.12.11.4 added to the sync recipe was passed on to the hook checks that `verify` runs, so they could not find their scripts. The sync tool now clears it once it has read its arguments.
- Owner tooling: the pre-push hook asks for a version tag only on pushes to main, so other branches can be pushed. The checks and the privacy scan still run on every push.

## v2026.12.11.4 - 2026-12-11

- Permission lists in settings.json, such as `permissions.deny`, are now changed item by item. Orchestration adds `Agent(general-purpose)` to your own deny list instead of replacing it, and removing Orchestration takes out only that item. Before, a deny list of your own made Orchestration ask to replace it, and an update could skip the rule without a word. An existing install keeps working. To switch it to the new way, remove Orchestration and add it back once ("sync my setup, remove orchestration", then "sync my setup, add orchestration").
- "Let me pick" no longer asks about away mode's extra tools. You can still set them with `--values EXTRA_WRAP_UP=...`.
- Git Bash on Windows: a settings pointer such as `/statusLine` that Git Bash turned into a Windows path now stops with a clear error instead of being skipped. The sync recipe runs with `MSYS_NO_PATHCONV=1`, so this should not happen.
- Orchestrated jobs no longer stall when a worker finishes after its sub-orchestrator has paused. The main session now passes the worker's result on and wakes the sub-orchestrator, and workers run long commands in the foreground.
- The mcp-worker agent can no longer edit files: Edit, Write and NotebookEdit are taken away. It keeps its MCP tools.
- The reviewer's read-only hook allows file names with non-English letters, and no longer allows `git status`, which can rewrite the git index while other workers use the same checkout.
- The guide page lists Orchestration as a part you start, not one that works on its own.
- Leftover mentions of general-purpose agents in the orchestration and clarify skills now name the setup's own agents.

## v2026.12.11.3 - 2026-12-11

- Automatic compaction now starts at 400,000 tokens (was 600,000) for everyone who never picked a value. The main session re-reads its whole context on every turn, so a smaller context cuts usage, by about 14% on the owner's last 10 days. To keep 600,000, say "sync my setup" and set the value `AUTO_COMPACT_WINDOW` to 600000.
- The compaction summary template is back to ten sections. Besides your instructions, the task, decisions, status and what failed, it again keeps the agents still running and their ids, where everything is, open items, facts already checked, and which skills to load again (skills come back cut short after a compaction). It ends with a self-check.
- Orchestration: the main session loads the orchestration skill again after a compaction, and gives a short progress line (at most 2 sentences, with done and left percentages) on every task.
- Sub-orchestrators compact at 350,000 tokens (was 200,000). Agents they start were compacting mid-task at about 167,000 tokens, which made reviewers forget what they had already read.
- Lower effort where it did not buy quality: planner medium (high for critical tasks), second-opinion medium (high for critical tasks), sonnet-worker medium or high, Sonnet reviewer medium or high, Opus reviewer high (was xhigh). Second-opinion now audits strictly and trusts no claim it did not check.
- Workers, and the planner, keep long command output out of their context: it goes to a log or through tail or grep, and they read the exit code, the failing lines and the end.

## v2026.12.11.2 - 2026-12-11

- Orchestration adds an mcp-worker agent: a Haiku worker for steps that need MCP tools such as Jira. Before, those steps ran on general-purpose agents, which start with much more context.
- Orchestration now denies general-purpose agents in your settings, so every spawn uses one of the setup's roles. Built-in agents such as Explore and web-fetch still work.
- With orchestration installed, the rule file adds two lines: the main session keeps its own reads small (line ranges, grep, head), and when a task is done and the next one is new, it suggests once to start that one in a new session.

## v2026.12.11.1 - 2026-12-11

- In Orchestration, Haiku workers now do most of the work from exact, written-out steps. Sonnet is kept for critical parts: risk-path code that cannot be written out ahead, merge conflicts and parts Haiku failed.
- A worker that meets a decision its brief does not make now stops and asks with a QUESTION line instead of guessing. The answer goes to a fresh worker.
- Sub-orchestrators now start from 4 worker parts (was 8) and run at effort high (was xhigh).
- Claude may now suggest orchestration for any task that fits, not only very big ones. It still starts only after your yes or -o.
- A new read-only reviewer agent reads a diff or pull request for bugs. It reports each changed file as read or not read and says how it checked each claim. A hook allows only a short list of read-only commands, such as git diff and git log. It is a safety net, not a sandbox.
- The orchestration skill has a new section on reviews: part sizes, coverage, risk paths and what may be approved.
- Core rule 1 again says no praise or filler.
- Start a new Claude Code session after this update, so the reviewer's read-only hook is active.

## v2026.12.09.4 - 2026-12-09

- The README shows two short examples, orchestration (-o) and away mode (-away), as a small part of what the setup does.

## v2026.12.09.3 - 2026-12-09

- The README shows the guest promises as a checklist and daily use as chat examples.

## v2026.12.09.2 - 2026-12-09

- The README is rewritten: what claude-manners is, what it promises, and how to install, update, roll back and remove it.
- Before you say yes, the install summary is now shown in full, word for word.
- Hooks point at the folder claude-manners is installed in, also when that is not ~/.claude.
- The "try it first" note suggests -o when Planning is installed, and the summary no longer lists parts that have nothing to install.
- Hook state is kept next to the hook scripts.

## v2026.12.09.1 - 2026-12-09

- If you installed an earlier claude-manners, say "remove claude-manners" in the old setup before you pull this version: this release changes where everything lives.
- Everything claude-manners adds now lives in its own folder, claude-manners/, inside your Claude folder.
- One rule file, rules/claude-manners.md, replaces the many rule files of before. It is rebuilt from the parts you chose.
- Your settings file is changed only through recorded merges, so every change can be undone.
- Installing asks one set of questions: Core + recommended, Core only, or Let me pick. Each of the 13 questions comes with cards that explain what a part does and what it costs.
- You see one summary of everything that will happen and give one yes.
- Updating shows this list first and changes nothing until you say yes.
- Removing claude-manners takes off everything it recorded and puts back what it replaced from backup.
- A short notice tells you when a new version is out. It is on by default and you can turn it off.
- This list of changes per release replaces the proposal cards of before.
- Settings:
  - statusLine: set only when you pick the status line, your own is backed up and restored on removal
  - hooks: added next to yours, removed again on uninstall
