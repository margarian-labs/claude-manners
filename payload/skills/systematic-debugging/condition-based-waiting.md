# Condition-Based Waiting

## Overview

Flaky tests often guess at timing with arbitrary delays. This creates race conditions where tests pass on fast machines but fail under load or in CI.

**Core principle:** Wait for the actual condition you care about, not a guess about how long it takes.

## When to Use

```dot
digraph when_to_use {
    "Test uses a fixed wait or sleep?" [shape=diamond];
    "Testing timing behavior?" [shape=diamond];
    "Document WHY timeout needed" [shape=box];
    "Use condition-based waiting" [shape=box];

    "Test uses a fixed wait or sleep?" -> "Testing timing behavior?" [label="yes"];
    "Testing timing behavior?" -> "Document WHY timeout needed" [label="yes"];
    "Testing timing behavior?" -> "Use condition-based waiting" [label="no"];
}
```

**Use when:**
- Tests have arbitrary delays (a fixed wait or sleep)
- Tests are flaky (pass sometimes, fail under load)
- Tests timeout when run in parallel
- Waiting for async operations to complete

**Don't use when:**
- Testing actual timing behavior (debounce, throttle intervals)
- Always document WHY if using arbitrary timeout

## Core Pattern

```
// ❌ BEFORE: Guessing at timing
wait 50 ms
result = get_result()
expect result to exist

// ✅ AFTER: Waiting for condition
wait_until(result exists, limit 5 s)
result = get_result()
expect result to exist
```

## Quick Patterns

| Scenario | Pattern |
|----------|---------|
| Wait for event | `wait_until(an event "done" arrived)` |
| Wait for state | `wait_until(state is ready)` |
| Wait for count | `wait_until(at least 5 items)` |
| Wait for file | `wait_until(file exists)` |
| Complex condition | `wait_until(ready and value above 10)` |

## Implementation

Generic polling function:
```
function wait_until(condition, description, limit = 5 seconds)
  start = now
  repeat
    result = condition()
    if result: return it
    if now - start > limit: fail "timed out waiting for <description>"
    wait 10 ms
```

## Common Mistakes

**❌ Polling too fast:** Polling every 1 ms - wastes CPU
**✅ Fix:** Poll every 10ms

**❌ No timeout:** Loop forever if condition never met
**✅ Fix:** Always include timeout with clear error

**❌ Stale data:** Cache state before loop
**✅ Fix:** Call getter inside loop for fresh data

## When Arbitrary Timeout IS Correct

```
// Tool ticks every 100ms - need 2 ticks to verify partial output
wait_until(tool started)
wait 200 ms   two ticks of 100 ms, known from the tool's settings
// 200ms = 2 ticks at 100ms intervals - documented and justified
```

**Requirements:**
1. First wait for triggering condition
2. Based on known timing (not guessing)
3. Comment explaining WHY

## Real-World Impact

From debugging session (2025-10-03):
- Fixed 15 flaky tests across 3 files
- Pass rate: 60% → 100%
- Execution time: 40% faster
- No more race conditions
