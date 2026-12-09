# Compact instructions (applied to every compaction, manual and auto)

Write the summary so the next context can go on with the work without asking the user anything again. The reader has tools but remembers nothing of this conversation. The user's own words win over any summary of them.

Start the summary with this line, copied as is (do not fill in or guess a session id):
`Exact detail: the full history of this session, also from before each compaction, is in the transcript named at the end of this summary. Grep it, never read it whole. Every user message and answer, word for word: node ~/.claude/claude-manners/scripts/extract-user-messages.mjs --session "$CLAUDE_CODE_SESSION_ID" --out <scratchpad>/user-messages.md`

Then write these five sections, in this order, with these headings. If room runs short, shorten from the last section up. Never shorten section 1.

## 1. User instructions still in force
- Word for word, with no paraphrase: every instruction, rule, preference, correction, decision and answer to a question that still applies, also those sent while Claude was working. Say how long each lasts (this task, or the rest of the conversation).
- Drop what is done or superseded. Do not copy every message forever: the exact words stay in the transcript and the recovery message points to them.
- Never copy a secret, password or token: write "[secret removed]".

## 2. Current task and next steps
- The task and its goal, in two lines.
- Next steps as an ordered list. Step 1 is concrete enough to start without asking: the file, the command, the expected result.

## 3. Decisions
- Each one: the decision, a one-line reason, who made it, what it rules out. Mark a replaced one "superseded".

## 4. Status
- Done, running (with how to check it), half done (with what is missing), not started. Keep paths, branches, commands, ids and error messages exactly.

## 5. Tried and failed
- What was tried and why it failed, so it is not retried.

Use plain hyphens only, never long dashes. Plain short words. Skip pleasantries and tool chatter.
