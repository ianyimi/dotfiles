---
status: done
spec_id: 2026-08-31-bare-worktree-central-harness
touches:
  - harness/src/lib/bareLayout.ts
  - harness/src/lib/bareLayout.test.ts
  - harness/src/commands/init.ts
  - harness/src/commands/init.test.ts
  - harness/src/commands/worktree.ts
  - harness/src/commands/promote.ts
  - harness/src/commands/promote.test.ts
  - harness/src/cli.ts
  - harness/src/templates/skills/commit/SKILL.md
  - .agent/skills/commit/SKILL.md
  - harness/src/commands/worktree.test.ts
  - harness/src/checks/worktreeAgentCentral.ts
  - harness/src/checks/worktreeAgentCentral.test.ts
  - harness/src/checks/index.ts
  - harness/src/templates/skills/shared-references/worktrees.md
  - harness/src/templates/agent/AGENTS.worktrees.md
  - harness/src/templates/agent/harness-guide.md
  - harness/src/templates/skills/dev-spec/SKILL.md
  - harness/src/templates/skills/dev-spec/references/probes.md
  - harness/src/templates/skills/dev-spec/references/spec-format.md
  - harness/src/templates/skills/implement/SKILL.md
  - harness/src/templates/skills/init/references/phases.md
  - harness/src/templates/skills/init/references/inference.md
  - .agent/skills/dev-spec/SKILL.md
  - .agent/skills/dev-spec/references/probes.md
prompt_version: 1
---

# 2026-08-31-bare-worktree-central-harness — Spec

## Overview

Bare-repo + worktree projects currently install `.agent/` inside each worktree checkout,
so the harness gets committed per-branch: agents editing it mid-session cause drift
between worktrees and recurring merge conflicts on harness files. This spec centralizes
the harness for bare-worktree repos into ONE visible `agents/` folder at the worktree
container, auto-detected by `harness install`, and teaches agents (via templates) when
and how to use worktrees. It also adds an opt-in "probe" protocol to dev-spec: verify a
spec's load-bearing claims with built test code before the spec is finalized.

## Design Decisions

1. **Central dir is `agents/` at the worktree container** (`dirname(worktree)`) — the
   same parent where `harness worktree` already creates sibling worktrees (D08-5).
   Visible (not dot-hidden) so it's discoverable next to worktree dirs.
2. **Worktrees reach it through a relative symlink `.agent -> ../agents`** — zero changes
   to `paths.ts`/`P` constants, every command and platform bridge keeps the `.agent`
   contract; a central-mode project is indistinguishable from a standard one to all
   existing code.
3. **The harness is tracked on its own orphan `agents` branch** (v2 — superseding "never
   tracked"): central `agents/` is a git worktree of the same bare repo checked out to
   `CENTRAL_BRANCH = "agents"`. Committed, versioned, pushable — yet on no feature
   branch, so it can never merge-conflict with code. The `.agent` symlink stays untracked
   via `<git-common-dir>/info/exclude` (shared by all worktrees, unlike a committed
   `.gitignore` which itself conflicts).
4. **Detection = `.git` is a regular FILE whose `gitdir:` path contains `/worktrees/`**.
   Submodule `.git` files point into `/modules/` → excluded. `harness install` applies
   the central layout automatically; setup stays one command.
5. **Phase 7 manifest assembly ORs live detection into `repo.type`** so the manifest is
   correct even if the interview answered "standard" by mistake.
6. **`worktreeAdd` propagates the link**: when the current root's `.agent` is a symlink,
   every new worktree gets its own `.agent` link to the same central dir. Legacy in-tree
   installs (real `.agent` dir) are untouched — backwards compatible.
7. **Repair path is `harness install`** (idempotent): re-running it in a worktree with a
   missing link recreates the link and no-ops on content. A doctor check surfaces broken
   or missing links; an info-level hint suggests migration for legacy in-tree installs.
8. **Probes are opt-in at spec time** — trigger phrases ("probe the solution", "use
   probes to verify"). Claims are proven by building code, preferably via an
   implementation subagent instructed to report back bugs + learnings; results land in a
   `## Probe Findings` spec section that the implement skill reads first.
9. **`ensureCentralWorktree` attaches or creates**: an existing `agents` branch (cloned
   repo) is checked out; otherwise `git worktree add --orphan` (git ≥ 2.42) creates it.
   On git failure it degrades to a plain untracked dir with a warning — setup never
   blocks.
10. **`harness promote` migrates legacy in-tree installs**: first worktree promoted seeds
    the `agents` branch (content moved, `repo.type` stamped, seed commit); later
    worktrees park their stale copy at `.agent.pre-central` for review. Both stage
    `git rm -r --cached .agent` on the current branch and link centrally. Idempotent on
    already-linked worktrees.
11. **Worktree use is developer-directed**: agents suggest a worktree when scope warrants
    (many independent features; low-impact side feature; independent change groups) and
    never create one unprompted. Harness commits happen on the `agents` branch
    (`git -C .agent …`); the commit skill sweeps that worktree, and doctor nudges when
    it is dirty.

## Out of Scope

- Windows support for the symlink (harness targets POSIX).
- Cross-worktree agent messaging infrastructure — coordination happens through the shared
  central docs (tasks.md, session-log/, specs) and tmux; documented, not built.
- Native per-group subagent dispatch in the implement skill.

## Implementation

### T1 — bareLayout lib [agent]
- [x] `harness/src/lib/bareLayout.ts`: `detectBareLayout` (parse `.git` file →
  `{ container, gitCommonDir }` | null), `centralAgentsDir`, `ensureAgentLink`
  (relative symlink, idempotent), `ensureExcluded` (append `.agent` to
  `<common>/info/exclude`, idempotent).
- [x] `harness/src/lib/bareLayout.test.ts`: real bare repo + worktree via git CLI;
  null for standard repos and submodule-style gitdirs; link + exclude idempotency.
- Verify: `bun test src/lib/bareLayout.test.ts`

### T2 — init auto-detection + finish block [agent]
- [x] `initScaffold`: detect bare layout before creating dirs → mkdir central
  `agents/`, create `.agent` link, exclude it, report; legacy real `.agent` dir in a
  bare layout → info hint, no changes.
- [x] `initWritePhase` case 7: `repo.type = "bare-git-worktrees"` when phase-1 said so
  OR live detection fires.
- [x] `initFinish`: append `agent/AGENTS.worktrees.md` to AGENTS.md and add a setup
  report bullet when `repo.type === "bare-git-worktrees"`.
- Verify: `bun test src/commands/init.test.ts`

### T3 — worktreeAdd link propagation [agent]
- [x] After `git worktree add`: root `.agent` is a symlink → create
  `<target>/.agent` linking to the same central dir (realpath), report it.
- Verify: `bun test src/commands/worktree.test.ts`

### T4 — doctor check [agent]
- [x] `harness/src/checks/worktreeAgentCentral.ts` (`worktree-agent-central`, warn):
  applies when `repo.type === "bare-git-worktrees"`; real-dir root `.agent` → info
  migration hint; registered worktrees whose `.agent` is missing or resolves elsewhere
  → warn with `harness install` repair hint. Registered in `checks/index.ts`.
- Verify: `bun test src/checks/worktreeAgentCentral.test.ts`

### T5 — worktree knowledge templates [agent]
- [x] `templates/skills/shared-references/worktrees.md`: layout, the central-harness
  rule, when to use worktrees (parallel agent features; low-impact side features in
  high-importance projects; grouping independent complex changes), how
  (`harness worktree`), cross-worktree coordination via central docs.
- [x] `templates/agent/AGENTS.worktrees.md`: short `## Worktrees` directive block.
- [x] `templates/agent/harness-guide.md`: worktrees pointer line.
- [x] `templates/skills/init/references/phases.md` + `inference.md`: note that install
  auto-detects and phase 1 confirms.
- Verify: manual read; `bun test src/templates/templates.test.ts`

### T6 — dev-spec probes [agent]
- [x] `templates/skills/dev-spec/SKILL.md`: probe trigger in description + new step.
- [x] `templates/skills/dev-spec/references/probes.md`: the probe protocol.
- [x] `templates/skills/dev-spec/references/spec-format.md`: optional
  `## Probe Findings` section.
- [x] `templates/skills/implement/SKILL.md`: read Probe Findings first when present.
- [x] Mirror the dev-spec changes into `.agent/skills/dev-spec/`.
- Verify: manual read; doctor skill budget stays green.

### T7 — verification [agent]
- [x] `cd harness && bun test` green.
- [x] Real end-to-end smoke: bare clone + worktree in a temp dir, `harness install`
  → central `agents/`, symlink, exclude; `harness worktree feat-x` → linked worktree.
- Verify: commands above.

### T8 — tracked central worktree (v2) [agent]
- [x] `bareLayout.ts`: `CENTRAL_BRANCH = "agents"` + `ensureCentralWorktree`
  (attach existing branch | `worktree add --orphan` | plain-dir fallback) + tests
  (orphan HEAD ref, exists no-op, remove→attach round trip).
- [x] `initScaffold` creates the central via `ensureCentralWorktree`, reports the mode,
  warns on plain-dir fallback; in-tree note now points at `harness promote`.
- [x] Doctor: info "central harness has uncommitted changes" when the central is a git
  worktree with dirty status (+ test with commit clearing it).
- Verify: `bun test src/lib/bareLayout.test.ts src/checks/worktreeAgentCentral.test.ts`

### T9 — harness promote (v2) [agent]
- [x] `harness/src/commands/promote.ts` + CLI wiring: seed-or-park migration, staged
  `.agent` removal, central link, exclude, `repo.type` stamp, seed commit on the
  `agents` branch. Errors: not-worktree-repo, nothing-to-promote, promote-collision,
  backup-exists, git-failed.
- [x] `promote.test.ts`: first-worktree seed (commit, staged deletion, link), second
  worktree parks `.agent.pre-central`, no-op on linked, standard repo errors.
- Verify: `bun test src/commands/promote.test.ts`

### T10 — v2 docs [agent]
- [x] `worktrees.md`: tracked `agents` branch, commit-there rule, developer-directed
  suggestion policy, `harness promote` migration.
- [x] `AGENTS.worktrees.md` + `harness-guide.md` + init `phases.md`: same updates.
- [x] `commit/SKILL.md` (template + local): sweep `git -C .agent status`; harness
  bookkeeping becomes its own `agents`-branch ledger entry.
- [x] Mirror worktrees.md/phases.md into `.agent/`; hand-merge commit skill (local
  hardening preserved).
- Verify: manual read; full suite green.

## Probe Findings

Probes were not requested for this spec; claims verified directly by the T1/T7 tests
(real git bare repo + worktree fixtures, no mocks).

## Verification

`cd harness && bun test` plus the T7 end-to-end smoke on a real bare-repo layout.
