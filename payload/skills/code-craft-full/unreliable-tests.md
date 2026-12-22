# Tests that fail sometimes

A test that passes on the second run is not fixed. Find out why it fails.

1. Run it alone many times, then with its neighbors. Note when it fails.
2. Find the cause:

| Sign | Likely cause | Fix |
| --- | --- | --- |
| fails on a slow or busy machine | a fixed wait | wait for the condition, with a time limit and a clear message |
| fails only together with others | shared files, data or settings | each test makes its own and cleans up |
| fails in another order | needs what an earlier test left | set up inside the test |
| fails at some hours or dates | the real clock | give the code a fixed time |
| fails with changing values | random input or unsorted results | fix the seed; compare without order |
| fails without network | a real outside service | a local stand-in |

3. The fault can be in the code. If two things really race there, fix the code, not the test.
4. Make it fail on purpose first, for example with a longer delay. Then fix it, and run it at least 20 times under that condition.
5. Never: a longer fixed wait, automatic repeats, skipping it, a weaker check. If the user wants it skipped for now, say what is unprotected.
<!-- if part:skill-systematic-debugging -->

More: `condition-based-waiting.md` and `find-polluter.sh` in the `systematic-debugging` skill.
<!-- endif -->
