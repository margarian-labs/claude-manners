# Compact instructions (applied to every compaction, manual and auto)

Write the summary so the next context can go on with the work without asking the user anything again. The reader has tools but remembers nothing of this conversation. The user's own words win over any summary of them.

Start the summary with this line, copied as is (do not fill in or guess a session id):
`Exact detail: the full history of this session, also from before each compaction, is in the transcript named at the end of this summary. Grep it, never read it whole. Every user message and answer, word for word: node ~/.claude/claude-manners/scripts/extract-user-messages.mjs --session "$CLAUDE_CODE_SESSION_ID" --out <scratchpad>/user-messages.md`

Then write these ten sections, in this order, with these headings. Write "none" under a section with nothing in it. If room runs short, shorten from the last section up. Never shorten sections 1 and 7.

## 1. User instructions still in force
- Word for word, with no paraphrase: every instruction, rule, preference, correction, decision and answer to a question that still applies, also those sent while Claude was working. Say how long each lasts (this task, or the rest of the conversation).
- Drop what is done or superseded. Do not copy every message forever: the exact words stay in the transcript and the recovery message points to them.
- Never copy a secret, password or token: write "[secret removed]".

## 2. Current task and next steps
- The task and its goal, in two lines. When the work was split into parts, the progress as `<x>% done, <y>% left`.
- Next steps as an ordered list. Step 1 is concrete enough to start without asking: the file, the command, the expected result.

## 3. Rules that do not come back whole
- Skills used in this session come back cut short after a compaction (the start is kept). Name each skill still in use. For a long one the work still needs (for example orchestration or away-mode), write "invoke it again before the next step".
- In short form, with where each came from: rules from nested CLAUDE.md files, path-scoped rules and hook reminders that still apply.
- Bans and git or branch rules the user gave in chat: one line each, pointing to section 1.

## 4. Decisions
- Each one: the decision, a one-line reason, who made it, what it rules out. Mark a replaced one "superseded".

## 5. Where everything is
- One line each, absolute paths: plan, job folder, briefs, logs, outputs, worktrees, branches, scripts.
- Files whose exact content matters, as `path:line`: only a few recently changed files come back after a compaction.
- Keep identifiers exactly: PR and ticket keys, commit shas, commands, URLs, ids, numbers, error messages.

## 6. Status
- Done, running (with how to check it), half done (with what is missing), not started.

## 7. Agents and background work
- Every agent started and not yet accepted, one line each: its description name (for example MO-W3 or SO1), its agent id, its state (running, finished but result not checked, stopped with a QUESTION), what it delivers, where its brief is, how its result will be checked.
- Answers still owed to a worker or a sub-orchestrator.
- Shells and monitors still running, and what each is for.
- Left behind and still to clean up: servers, worktrees, branches, containers, temp files.
- Background agents keep running through a compaction and report after it: their results are still to come and still to be checked.

## 8. Open items and still owed
- Waiting on the user, open questions, blocked items.
- Still owed: results not yet told to the user, the user's to-dos.

## 9. Facts and findings
- Measured numbers and verified facts, each with its source (file, command, page), so they are not worked out again.

## 10. Tried and failed
- What was tried and why it failed, so it is not retried.

Before you finish, check three things: the next context can start step 1 of section 2 without asking the user; every user answer and instruction still in force is in section 1; every running or unchecked agent is in section 7.

Use plain hyphens only, never long dashes. Plain short words. Skip pleasantries and tool chatter.
