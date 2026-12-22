# What to test

Rules for one good test are in `~/.claude/claude-manners/scripts/writing-good-tests.md`. This file is about choosing.

1. List the behaviors that changed, in words a user would use. Each one gets a test.
2. Then ask what would hurt most if it broke: money, lost data, access, a result nobody checks by eye. Test there first.
3. Test at the lowest level that can show the break. Use a wider test when the risk is between the parts.
4. A bug fix gets one test with the input that broke it.
5. No test for: plain pass-through code, the framework itself, exact wording, private details.

## Edges, take only those that can happen

| Kind | Try |
| --- | --- |
| Amount | none, one, many, exactly the limit, one past it |
| Text | empty, only spaces, very long, other alphabets |
| Numbers | zero, negative, rounding, largest value |
| Time | midnight, month end, clock change, other time zone |
| Order | already sorted, reversed, duplicates |
| Repeats | the same call twice, two calls at once |
| Failure | missing, no permission, timeout, stops halfway |

Before you finish, break the code once on purpose: turn a comparison around or return nothing. If no test fails, one is missing. Put the code back.
