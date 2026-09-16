# bare-worktree-central-harness — Tasks

## T1 — bareLayout lib
Why: one tested primitive for detection/link/exclude keeps init, worktree, and doctor consistent.
Verify: `bun test src/lib/bareLayout.test.ts`

## T2 — init auto-detection + finish block
Why: setup must stay one command; the manifest and AGENTS.md must reflect the layout without extra questions.
Verify: `bun test src/commands/init.test.ts`

## T3 — worktreeAdd link propagation
Why: every harness-created worktree must see the central harness instantly — no drift window.
Verify: `bun test src/commands/worktree.test.ts`

## T4 — doctor check worktree-agent-central
Why: broken/missing links and legacy in-tree installs must surface with a repair hint.
Verify: `bun test src/checks/worktreeAgentCentral.test.ts`

## T5 — worktree knowledge templates
Why: agents need the when/how of worktrees and the central-harness rule in every project.
Verify: template test + manual read

## T6 — dev-spec probes
Why: opt-in verification of load-bearing spec claims by built code, with bugs/learnings reported back.
Verify: manual read; skill budget green

## T7 — verification
Why: prove the whole flow on a real bare repo, not fixtures alone.
Verify: `cd harness && bun test` + temp-dir smoke
