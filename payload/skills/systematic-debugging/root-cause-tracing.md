# Root Cause Tracing

## Overview

Bugs often manifest deep in the call stack (git init in wrong directory, file created in wrong location, database opened with wrong path). Your instinct is to fix where the error appears, but that's treating a symptom.

**Core principle:** Trace backward through the call chain until you find the original trigger, then fix at the source.

## When to Use

```dot
digraph when_to_use {
    "Bug appears deep in stack?" [shape=diamond];
    "Can trace backwards?" [shape=diamond];
    "Fix at symptom point" [shape=box];
    "Trace to original trigger" [shape=box];
    "BETTER: Also add defense-in-depth" [shape=box];

    "Bug appears deep in stack?" -> "Can trace backwards?" [label="yes"];
    "Can trace backwards?" -> "Trace to original trigger" [label="yes"];
    "Can trace backwards?" -> "Fix at symptom point" [label="no - dead end"];
    "Trace to original trigger" -> "BETTER: Also add defense-in-depth";
}
```

**Use when:**
- Error happens deep in execution (not at entry point)
- Stack trace shows long call chain
- Unclear where invalid data originated
- Need to find which test/code triggers the problem

## The Tracing Process

### 1. Observe the Symptom
```
Error: repository created in the source folder
```

### 2. Find Immediate Cause
**What code directly causes this?**
```
run "git init" in project_folder
```

### 3. Ask: What Called This?
```
create_worktree(project_folder)
  → called by start_workspace()
  → called by create_session()
  → called by the test of create_project()
```

### 4. Keep Tracing Up
**What value was passed?**
- `project_folder` is empty; an empty folder means the current folder; that is the source code

### 5. Find Original Trigger
**Where did empty string come from?**
```
context = test_setup()   gives temp_folder = ""
create_project("name", context.temp_folder)   read before setup ran
```

## Adding Stack Traces

When you can't trace manually, add instrumentation:

```
function git_init(folder)
  write to the error stream: "DEBUG git init", folder, current folder, call stack
  run "git init" in folder
```

**Critical:** write to the error stream in tests. A logger may be silent there.

**Run and capture:**
```
<the project's test command>, then search its output for "DEBUG git init"
```

**Analyze stack traces:**
- Look for test file names
- Find the line number triggering the call
- Identify the pattern (same test? same parameter?)

## Finding Which Test Causes Pollution

If something appears during tests but you don't know which test:

Use the bisection script `find-polluter.sh` in this directory:

```
bash ./find-polluter.sh '<unwanted file>' '<test file pattern>' '<command that runs one test file>'
```

Runs tests one-by-one, stops at first polluter. See script for usage.

## Real Example: Empty project_folder

**Symptom:** `.git` created in `project_folder` (source code)

**Trace chain:**
1. `git init` runs in the current folder ← empty folder parameter
2. create_worktree called with empty project_folder
3. create_session() passed empty string
4. Test accessed `context.temp_folder` before setup ran
5. test_setup() returns `{ temp_folder: '' }` initially

**Root cause:** Top-level variable initialization accessing empty value

**Fix:** reading the folder before setup now fails with a clear error

**Also added defense-in-depth:**
- Layer 1: create_project() validates directory
- Layer 2: start_workspace() validates not empty
- Layer 3: in tests, refuse git init outside the temp folder
- Layer 4: Stack trace logging before git init

## Key Principle

```dot
digraph principle {
    "Found immediate cause" [shape=ellipse];
    "Can trace one level up?" [shape=diamond];
    "Trace backwards" [shape=box];
    "Is this the source?" [shape=diamond];
    "Fix at source" [shape=box];
    "Add a second check where it is needed" [shape=box];
    "Bug impossible" [shape=doublecircle];
    "NEVER fix just the symptom" [shape=octagon, style=filled, fillcolor=red, fontcolor=white];

    "Found immediate cause" -> "Can trace one level up?";
    "Can trace one level up?" -> "Trace backwards" [label="yes"];
    "Can trace one level up?" -> "NEVER fix just the symptom" [label="no"];
    "Trace backwards" -> "Is this the source?";
    "Is this the source?" -> "Trace backwards" [label="no - keeps going"];
    "Is this the source?" -> "Fix at source" [label="yes"];
    "Fix at source" -> "Add a second check where it is needed";
    "Add a second check where it is needed" -> "Bug impossible";
}
```

**NEVER fix just where the error appears.** Trace back to find the original trigger.

## Stack Trace Tips

**In tests:** write to the error stream, a logger may be off
**Before operation:** Log before the dangerous operation, not after it fails
**Include context:** Directory, current folder, environment variables, timestamps
**Capture stack:** use the language's own way to print the current call stack

## Real-World Impact

From debugging session (2025-10-03):
- Found root cause through 5-level trace
- Fixed at source (getter validation)
- Added 4 layers of defense
- 1847 tests passed, zero pollution
