# Worktrees — Layout, Rules, and When to Suggest Them

Applies when `manifest.json#repo.type` is `bare-git-worktrees`.

## The layout

```
<container>/            ← common parent
  .bare/                ← the bare repo (info/exclude ignores `.agent` everywhere)
  agents/               ← THE harness — a worktree on the dedicated `agents` branch
  main/                 ← a worktree        main/.agent        -> ../agents
  feat-search/          ← a worktree        feat-search/.agent -> ../agents
```

The central `agents/` dir is itself a git worktree checked out to the orphan `agents`
branch: the harness is committed, versioned, and pushable — but lives on no feature
branch, so it can never merge-conflict with code. Every worktree's `.agent` is a symlink
to it; harness commands work identically from any worktree and all read/write the same
files.

## The central-harness rule (inviolable)

- The harness exists ONCE. Never copy `.agent`/`agents` content into a worktree, never
  commit `.agent` on a feature branch, never merge the `agents` branch into anything.
- Harness edits made from ANY worktree are immediately visible in ALL worktrees. Write
  them once, through `.agent/`, and assume other agents read them live.
- **Commit harness changes on their own branch**: `git -C .agent add -A && git -C .agent
  commit` (the commit workflow includes this; `harness doctor` nudges when the central
  worktree is dirty). Push `agents` like any branch to share the harness.
- A missing or broken `.agent` link is repaired by running `harness install` inside that
  worktree (idempotent). `harness doctor` flags broken links (`worktree-agent-central`).
- Migrating a legacy worktree that still has an in-tree `.agent` directory:
  `harness promote` — first run seeds the `agents` branch from the local copy and commits
  it; later runs park the stale copy at `.agent.pre-central` for review. Either way the
  tracked `.agent` is staged for removal from that feature branch.

## Worktree use is developer-directed

The developer decides when worktrees are used. You never create one unprompted — you
SUGGEST one (with the reason) when the scope on the table warrants it:

- A high-level plan covering MANY independent features in an agent-implemented project —
  suggest parallel agents, one worktree + branch per feature.
- A low-impact, self-contained feature in a project where the developer implements most
  code — suggest delegating it to an agent in a side worktree so the developer's checkout
  stays untouched until merge.
- A complex feature whose changes split into groups with NO dependencies between them —
  suggest one worktree per group. Dependent groups stay in one worktree; sequencing beats
  merging.

If the developer accepts, create with `harness worktree <feature>` — it makes
`<container>/<feature>` on branch `<feature>`, links `.agent`, records it in
`manifest.json#repo.worktrees`, and opens a tmux window when inside tmux. Finish by
merging the branch as the project prefers, then `git worktree remove <path>` and delete
the manifest entry.

## Coordinating with agents in other worktrees

The central harness is the shared bus — use it deliberately:

- **Before starting:** check `manifest.json#repo.worktrees` and recent
  `docs/session-log/` entries to see what other worktrees/agents are touching; note
  your own worktree + branch in your session-log entry.
- **Claim work** in `docs/tasks.md` (move the task to In Progress) so parallel agents
  don't collide on the same feature.
- **Broad refactors:** if another worktree's branch overlaps the files you must rewrite,
  flag it to the developer instead of racing — merges of overlapping refactors are the
  developer's call.
- Platform-specific channels (tmux windows, agent hubs) may exist, but the harness docs
  are the channel every agent is guaranteed to see.
