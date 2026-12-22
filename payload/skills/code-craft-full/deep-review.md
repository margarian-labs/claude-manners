# Deep review

A fresh agent reads the change. Every problem it reports needs proof.

## The offer

Offer it before a pull request, or after a big change: more than about 300 changed lines, shared code with several callers, or code that can lose data. One line, once per change: "Do you want a deep review first? A fresh agent reads the change and every problem comes with proof."

Do not offer it when the user typed `/ship` or `/code-review` (both review the change), when a running plan already has a review of this diff, or after a no. If nobody can answer, do not run it; say in the report that it did not run.

## The review

1. **Scope.** Name the base, the head and the uncommitted files. List new files git does not track yet: a review of the diff can miss them.
2. **The reader.** Take the first one that exists:
   - The `code-review` skill of Claude Code. Give it the scope and the untracked files as its target. Never add `--fix` or `--comment`, and never `ultra`: that one runs in the cloud and can cost extra.
<!-- if part:orchestration -->
   - The `reviewer` agent, one for about every 500 changed lines, with the brief below.
<!-- endif -->
   - Any fresh agent, told to read only, with the brief below.
   - No agents here: read the diff again yourself, and say that no fresh reader was used.
3. **The brief.** The request in the user's words, the scope, the project's rule files. Not your reasons and not your doubts. Look for: wrong results, broken callers, lost data, hidden errors, two things at the same time, changed behavior without a test. For each problem: `path:line`, the line itself, the input or steps that break it, what happens then.
4. **Proof.** Try to show each problem yourself with the smallest test or command, on local data only.
   - Proven: it ran and failed as described. Keep the output.
   - Only read: it cannot run here. Say why, and name the lines that lead to it.
   - Wrong: drop it, and count it.
   Remove trial files afterwards.

## The report

Worst first: what goes wrong for whom, `path:line`, the proof, the fix. Then one line each: only read, dropped, not reviewed. No finding is a guarantee; say so once. Ask which ones to fix and change nothing before the answer.

After a fix, the test that showed the problem passes and stays in the project if it has tests. Check only the fix again, not the whole change.
<!-- if part:skill-security -->

This is not a security check. Login, data, payments and uploads follow the `app-security` skill.
<!-- endif -->
