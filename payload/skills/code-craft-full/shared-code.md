# Refactoring and shared code

## Refactoring: same behavior, better shape

1. Refactor only when asked, or when the change cannot be made cleanly without it. Say so first.
2. Before the first edit, have tests that hold today's behavior, odd results included. Missing ones: write them first and see them pass on the old code.
3. One kind of step at a time: move, rename, split or join. Run the affected tests after each.
4. Never mix a refactoring with a behavior change in one commit.
5. An old behavior looks wrong? Keep it and report it. Someone may depend on it.

## Changing code with several callers

1. Write the list: caller, what it needs, still right after the change?
2. Look beyond direct calls: names in text, config, templates, stored data, scheduled jobs, other programs that use this one.
3. Choose the smallest safe way:
   - every caller wants the new behavior: change it, and test one caller of each kind
   - some do: add a separate function or a clearly named option, and leave the default alone
   - callers you cannot see: add the new way, keep the old one working, tell the user
4. Changing a stored or sent format: new code reads old data, and old code must survive new data until every part is updated.
5. Remove the old way only when a search shows no caller, and say what you searched.
