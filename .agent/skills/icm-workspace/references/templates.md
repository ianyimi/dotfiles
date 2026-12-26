# Templates — Copyable Starters

Fill every `{placeholder}`; drop any optional line a workspace doesn't need rather than
leaving it blank. These four cover every workspace this skill builds — route by what
you're writing, not by reading top to bottom.

## Entry file (`AGENTS.md`)

```markdown
# {Workspace name}

{One sentence: what this workspace is and what leaves it.}

## Where things live

| Folder | What it holds |
|---|---|
| `stages/` | the pipeline, in execution order |
| `_shared/` | factory: rules and reference that never change per run |
| `_templates/` | blank starters: new work is a copy, not a blank page |
| `_tools/` | scripts the stages call |

## Route by what just happened

| If | Go to | Then stop at |
|---|---|---|
| starting a new run | [01_{name}](stages/01_{name}/CONTEXT.md) | the stage's check |
| {previous stage} passed its check | next numbered stage | the stage's check |
| asked for status | scan `stages/*/output/` and any `check.md` | report what exists |

## The one rule

Nothing moves to the next stage until the last one's check passes.
```

## Root contract (`CONTEXT.md`)

```markdown
# {Workspace name} - the pipeline

The flow in one line: {plan it, make it, check it, ship it, in your workspace's words}.

| Stage | Job |
|---|---|
| `01_{name}` | {five words} |
| `02_{name}` | {five words} |

Each stage's own `CONTEXT.md` holds its inputs, outputs and check.

Factory (stable, every run): `_shared/{voice.md, rules.md, ...}`
Product (new each run): each stage's `output/`
```

## Stage contract (`stages/NN_{name}/CONTEXT.md`) — the control point

```markdown
# {NN}_{stage-name} - {the job in five words}

One job: {the single thing this stage does}.

## Inputs
- Working (this run): `../{prev-stage-folder}/output/{file}`
- Reference (every run): `../../_shared/{rules-file}.md`
- Reference (every run): `references/{stage-specific-guide}.md`

Do NOT load: {anything an eager agent would wrongly pull in — other stages'
references, prior runs, the whole `_shared/` folder}.

## Process
1. If an input is missing or empty, stop and say which.
2. {Transform, following the reference constraints.}
3. {Hard limits worth restating: length, count, format.}

## Outputs
- `{artifact}.md` -> `output/`

## Check
{Who or what checks, as one concrete act. A check that isn't a person writes
`check.md` beside the output, first line `pass` or `fail: <why>`.}
```

## Record frontmatter

```markdown
---
status: briefed
type: {record type, e.g. client}
created: {date}
---
```
