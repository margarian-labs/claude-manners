# Defense-in-Depth Validation

## Overview

When you fix a bug caused by invalid data, adding validation at one place feels sufficient. But that single check can be bypassed by different code paths, refactoring, or mocks.

**Core principle:** Add a second check only where another path can reach the same code, or where the damage is severe.

## Why Multiple Layers

Single validation: "We fixed the bug"
Multiple layers: "We made the bug impossible"

Different layers catch different cases:
- Entry validation catches most bugs
- Business logic catches edge cases
- Environment guards prevent context-specific dangers
- Debug logging helps when other layers fail

## The Four Layers

### Layer 1: Entry Point Validation
**Purpose:** Reject obviously invalid input at API boundary

```
function create_project(name, folder)
  if folder is empty: fail "folder cannot be empty"
  if folder does not exist: fail "folder does not exist: <folder>"
  if folder is not a directory: fail "not a directory: <folder>"
```

### Layer 2: Business Logic Validation
**Purpose:** Ensure data makes sense for this operation

```
function start_workspace(project_folder)
  if project_folder is empty: fail "project folder is required"
```

### Layer 3: Environment Guards
**Purpose:** Prevent dangerous operations in specific contexts

```
function git_init(folder)
  if running in tests and folder is outside the temp folder
    fail "refusing git init outside the temp folder: <folder>"
```

### Layer 4: Debug Instrumentation
**Purpose:** Capture context for forensics

```
function git_init(folder)
  log at debug level: folder, current folder, call stack
```

## Applying the Pattern

When you find a bug:

1. **Trace the data flow** - Where does bad value originate? Where used?
2. **Map all checkpoints** - List every point data passes through
3. **Add validation where the core principle asks for it** - Entry, business, environment, debug
4. **Test each layer** - Try to bypass layer 1, verify layer 2 catches it

## Example from Session

Bug: Empty `project_folder` caused `git init` in source code

**Data flow:**
1. Test setup → empty string
2. `create_project(name, '')`
3. `start_workspace('')`
4. `git init` runs in the current folder

**Four layers added:**
- Layer 1: `create_project()` validates not empty/exists/writable
- Layer 2: `start_workspace()` validates project_folder not empty
- Layer 3: `create_worktree()` refuses git init outside the temp folder in tests
- Layer 4: Stack trace logging before git init

**Result:** All 1847 tests passed, bug impossible to reproduce

## Key Insight

All four layers were necessary here. During testing, each layer caught bugs the others missed:
- Different code paths bypassed entry validation
- Mocks bypassed business logic checks
- Edge cases on different platforms needed environment guards
- Debug logging identified structural misuse

**One check is not always enough.** Add a second check only where another path can reach the same code, or where the damage is severe.
