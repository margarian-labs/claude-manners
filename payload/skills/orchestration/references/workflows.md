# Workflows (MO only)
A workflow is a script that Claude Code runs in the background: it starts the agents, keeps their results and returns one answer. You still cut the work, choose model and effort, and answer for the result. SKILL.md sections 1 to 8 apply; this file adds only what differs. The `workflow-authoring` skill has the script reference.

## Which one
| | Normal session | Orchestration | Workflow |
|---|---|---|---|
| Fits | A small task, or steps that need the user | Different parts; the next step depends on what you read | The same steps over about 10 or more items, a loop until a check passes, or many sources checked against each other |
| Who picks the next step | You | You, after each result | The script; it cannot ask anything |

- Mixed task: orchestrate it, and run only the wide, uniform part as a workflow.
- No Workflow tool in your list: workflows are off, so orchestrate. If one clearly fits, say once that Dynamic workflows in `/config` turns them on for the next session.

## Suggest it, get the yes
1. Suggest once, in one line: the reason, number of agents, models, rough cost, and a pilot. "The same check over 60 files fits a workflow: about 90 to 120 agents, Haiku and Sonnet, about $31 to $46 at API prices. Pilot on 5 files first?" Wait for a yes. If the user asked for a workflow (own words, `ultracode`, a workflow command), go to step 2.
2. Show the stage table, the most agents it can start and the cost range. Then call Workflow: the permission prompt is the yes for this run, so do not ask again in chat. It shows only the description and the phases, so give every phase a `detail` with its agents, model and effort. In a voice session no prompt appears: ask in chat first.
- `-away`: ask it as the last question of the round before the user leaves (see the `away-mode` skill). That yes covers only the workflow in the question and its pilot. Without it, orchestrate; no workflow starts later.
- Cost of one full-size agent at API prices: Haiku about $0.04, Sonnet $0.50, Opus $1.60. Small items cost less. Low end: nothing steps up. High end: everything does. It counts toward the plan's limits.
- Named workflows (`/deep-research`, a plugin's scan) pick their own models. Say so. For a narrow question a few Haiku lookups are cheaper.
- `ultracode` removes Claude Code's own large-run warning. The table and the yes still apply; suggest `/effort ultracode off` when the task is done.

## Stages, model, effort
Before you write the script, cut the work into stages, rate each one (SKILL.md section 3) and fill this table. The script must match it.

| Stage | Agents | Agent type | Model | Effort | Why |
|---|---|---|---|---|---|
| List and rate | 1 | `haiku-worker` | haiku | low | Names and a fixed rule |
| Read: easy | 1 per file | `haiku-worker` | haiku | medium | Exact quotes, a clear question |
| Read: normal | 1 per file | `sonnet-worker` | sonnet | medium | Several places to judge |
| Read: risky | 1 per file | `sonnet-worker` | sonnet | high | Risk path |
| Check | 1 per file with findings | `reviewer` | sonnet | medium, risky high | Judges a claim |
| Conclude | 0 | you | | | The hard judgment |

| Kind of stage | Model, effort |
|---|---|
| List, extract, sort by a given rule | haiku low |
| Look up with quotes, a written-out change | haiku medium |
| Long mechanical extraction | haiku high |
| Error-prone reading | sonnet high |
| Code from a spec | sonnet medium; high for several linked files |
| Small but tricky code; risk-path code | `opus-worker`: opus low; medium |
| Find bugs, check findings, compare sources | sonnet medium; high on risk paths |
| A judgment too hard for that | you; a `reviewer` on opus high only for a few named items |

- One model and effort for stages of different kinds is a mistake: it wastes usage on the easy ones or loses quality on the hard ones.
- Name both on every `agent()` call, also with `agentType`: the call wins over the agent's file. A hook stops a script that does not.
- Name an `agentType` too. An agent without one starts with 35,000 tokens or more before it does anything; `haiku-worker` and `sonnet-worker` start with about 12,000, `reviewer` with about 7,000.
- Items differ too: let the first stage rate them, and pick from one map (`LEVEL` below) with a fallback row, because an unknown level would run on the session's model. A failed or unsure item goes up one step (Haiku to Sonnet, Sonnet to Opus `medium`, Opus `low` to `medium`), once, never in a loop. The example stops at Sonnet and returns the rest as failed.
- Plan for fewer than 5 agents unless the table shows why more are needed, and put the limit in the script.

## Prompts and quality
- Each prompt is a full brief (SKILL.md section 7, for Haiku also section 5): one job, exact path, what to report, what not to touch, and "say unsure instead of guessing". The agent cannot ask, so leave no choice of design, scope or behavior open.
- Give every result that the script uses a `schema`, with a field for "unsure".
- A fresh agent checks findings and tries to prove them wrong. It gets the claim in full words and the path, not the first agent's reasoning.
- Agents that edit: one owner per file, or `isolation: 'worktree'`.
- An agent that was stopped or failed gives `null`. Return failed, unchecked and skipped items by name; never drop them with `filter(Boolean)`.
- Then you check: open the real files for every must-fix and a sample of the rest, clean ones too. Tell the user what was not covered.

## Pilot, stop, resume
- Over about 10 items: run 3 to 5 mixed items first. Check them by hand, compare the real cost, fix prompts and levels, then ask for the full run.
- `/workflows` shows the run; `x` stops it. Stop it when results are bad or the cost passes the range.
- Resume in the same session: `scriptPath` plus `resumeFromRunId`. Finished agents keep their results up to the first changed prompt; everything after it runs again.
- After the run compare the table with what really ran: `node "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/claude-manners/tools/orch-watch.mjs" team` lists the workflow agents with the model and effort from their own logs. Tell the user about any difference.

## Example
Pass `args: { root, maxFiles }`. Most agents: 1 + 3 x maxFiles.
```js
export const meta = {
  name: 'missing-timeouts',
  description: 'Find network calls without a timeout and check each finding',
  phases: [
    { title: 'List', detail: '1 agent, haiku low' },
    { title: 'Read', detail: '1 per file, easy files haiku medium, normal sonnet medium, risky sonnet high; an unsure easy file goes to sonnet medium' },
    { title: 'Check', detail: '1 per file with findings, sonnet medium, risky files high' },
  ],
}
const LEVEL = {
  easy: { agentType: 'haiku-worker', model: 'haiku', effort: 'medium' },
  normal: { agentType: 'sonnet-worker', model: 'sonnet', effort: 'medium' },
  risky: { agentType: 'sonnet-worker', model: 'sonnet', effort: 'high' },
}
const STEP_UP = { easy: 'normal' }
const obj = (properties) => ({ type: 'object', required: Object.keys(properties), properties })
const arr = (items) => ({ type: 'array', items })
const text = { type: 'string' }, flag = { type: 'boolean' }, line = { type: 'integer' }
const FILES = obj({ files: arr(obj({ path: text, level: { enum: Object.keys(LEVEL) } })) })
const FOUND = obj({ sure: flag, findings: arr(obj({ line, quote: text })) })
const VERDICTS = obj({ verdicts: arr(obj({ line, real: flag, why: text })) })

phase('List')
const { files } = await agent(
  `List every source file under ${args.root} that makes a network call. Level: easy = one call, normal = several, risky = login or payment code. Change nothing.`,
  { label: 'list', agentType: 'haiku-worker', model: 'haiku', effort: 'low', schema: FILES })

const read = (path, level) => agent(
  `Read only ${path}. Report each network call without a timeout: line and exact quote. sure = false if you could not read or judge all of it. Change nothing.`,
  { ...(LEVEL[level] ?? LEVEL.risky), label: `read ${path}`, phase: 'Read', schema: FOUND }).catch(() => null)

const todo = files.slice(0, args.maxFiles)
const done = await pipeline(todo, async ({ path, level }) => {
  let found = await read(path, level)
  if (!found?.sure && STEP_UP[level]) found = await read(path, STEP_UP[level])
  if (!found?.sure) return { path, status: 'failed' }
  if (!found.findings.length) return { path, status: 'clean' }
  const check = await agent(
    `Claim: each of these network calls in ${path} has no timeout. Open the file and try to prove each claim wrong. Judge nothing else. Calls: ${JSON.stringify(found.findings)}`,
    { label: `check ${path}`, phase: 'Check', agentType: 'reviewer', model: 'sonnet', effort: level === 'risky' ? 'high' : 'medium', schema: VERDICTS }).catch(() => null)
  return { path, status: check ? 'checked' : 'unchecked', findings: found.findings, verdicts: check?.verdicts }
})
return { results: todo.map((f, i) => done[i] ?? { path: f.path, status: 'failed' }), skipped: files.slice(args.maxFiles) }
```
