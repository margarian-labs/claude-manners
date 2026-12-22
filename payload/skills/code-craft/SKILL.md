---
name: code-craft
description: Use when writing, changing, fixing or refactoring code in a project, or when adding or repairing tests: what to reuse, who else uses the code, which tests to write and run, and a last check of the change. Not for questions about code, one-line edits, finding the unknown cause of a bug, or a security check.
---

# Code craft

The project decides style, tools and commands. Take its test command from its docs, build files or CI files. Never guess one.

## Before you edit

1. **Look for what exists, in this order:** the project, the standard library, the platform, a package that is already installed. Only then write new code. Search for what the code does, not only for the name you would give it: rounding, dates, parsing, retries. If something close does not fit, say why in one line.
2. **Find everyone who uses it.** Before you change what existing code returns, accepts or does, list every caller. Search the name in code, tests, config and templates. Decide for each caller: is the new behavior right there? If one needs the old behavior, give the new behavior its own narrow way in and leave the shared default alone.

## A bug

Name the cause in one sentence, with its line, before you fix it. Fix it there, not where it shows. Then search for the same mistake nearby and report what you find.
<!-- if part:skill-systematic-debugging -->
Cause not clear: use the `systematic-debugging` skill first, then come back here.
<!-- endif -->

## Tests

1. **Each changed behavior has a test that fails without the change.** Prove it: run the test before you change the code, or take the change out by hand for one run. Never use a git command that can drop uncommitted work.
2. **Risky new logic always gets a test, also when nobody asked:** money, permissions, dates, parsing, things that run at the same time, deletion. The "no tests in the project" rule below still holds.
3. **Work out expected values by hand** from the request. Never copy them from what the code printed.
4. **Test the edges that can really happen:** nothing, one, exactly at the limit and just past it, the same thing twice, bad input, a failure halfway. If the request does not say what an edge should do, follow what the project does elsewhere and say what you chose.
5. **Run the affected tests:** those of the changed code and of its callers. Run the whole suite only when the user or the project asks, and say that it did not run.
6. **A failing test is information.** Never skip it, delete it, loosen it or repeat it until it passes. If you did not cause the failure, report it by name.
7. **No tests in the project:** do not add a test framework. Check with a one-off run and say so.

## Check your own change

Read the whole diff once more, new files too, as if someone else wrote it:
- Is every caller from your list still right?
- Which input breaks it? Try that input.
- When a step fails, does the caller find out, or is the error lost?
- Is anything left over: debug output, unused code, a change nobody asked for?

Fix what you find. Run the format, lint, type and build checks the project has, and the affected tests again. Then report in a few lines: what changed, which tests ran with their result, what you did not check.
<!-- if part:skill-code-full -->

## More, open when needed

| File in `references/` | Open it |
| --- | --- |
| `shared-code.md` | refactoring, or changing code with several callers |
| `what-to-test.md` | many cases, or unclear what deserves a test |
| `unreliable-tests.md` | a test passes sometimes and fails sometimes |
| `deep-review.md` | before a pull request or after a big change |
<!-- endif -->
