---
status: draft
spec_id: 2026-12-26-icm-cherry-pick
touches: []
prompt_version: 1
---

# 2026-12-26-icm-cherry-pick — Tasks

Source: RinDig/icm-architect (MIT, arXiv:2603.16021). Techniques adopted; paradigm
(numbered-stage restructure of `.agent/`) rejected — see spec.md Design Decisions.

## Step 1 — Doctor check: broken-links
Why: ICM invariant 8 (one home per fact, every link resolves) is the scriptable half of
the walk test; today nothing catches a dangling relative link in `.agent/docs/` or
`.agent/skills/`.
Verify: cd harness && bun test src/checks/brokenLinks.test.ts
- [x] harness/src/checks/brokenLinks.ts — scan `.agent/docs/**/*.md` + `.agent/skills/**/*.md` for relative markdown links that do not resolve; skip http(s)/mailto, pure anchors, fenced code blocks, `_archive/`, generated files (directory-structure.md, index.yml targets)
- [x] harness/src/checks/brokenLinks.test.ts — colocated; covers: broken link flagged, fenced-block link ignored, anchor-only ignored, http ignored
- [x] harness/src/checks/index.ts — register check

## Step 2 — Implement loop: on-disk check verdicts
Why: ICM invariant 6 — status lives on disk; a verdict file beside the spec makes every
task-group verification auditable after the session, and a `fail:` file is the stop.
Verify: cd harness && bun test src/commands/implement.test.ts
- [x] harness/src/commands/implement.ts — `verify <Tn>` writes `.agent/docs/specs/<slug>/checks/<Tn>.check.md`, first line `pass` or `fail: <reason>`, then command + exit code + output tail; overwrite on re-run; written on BOTH pass and fail
- [x] harness/src/commands/implement.test.ts — verdict file written on pass and on fail; re-run overwrites
- [x] harness/src/templates/skills/implement/SKILL.md + references/verification.md — mention the verdict file as the audit trail (adapt to template-side content)
- [x] .agent/skills/implement/SKILL.md — same mention, ported onto local (diverged) content

## Step 3 — New template skill: icm-workspace
Why: ships ICM Build/Restructure for business workspaces (record library, pipeline) to
every project via `harness fetch`; this is the Lyceum capability inside the existing harness.
Verify: cd harness && bun test src/templates/templates.test.ts
- [x] harness/src/templates/skills/icm-workspace/SKILL.md (≤150 lines) — two modes (Build: dialogue → form → smallest scaffold → contracts → walk test; Restructure: inventory → classify → find referrers → propose → copy-verify-remove), factory-vs-product rule, rewritten in harness voice
- [x] references/forms.md (≤120) — five forms table; Pipeline + Record library skeletons in full
- [x] references/restructure-protocol.md (≤120) — 7-step safety protocol incl. referrer gate, approval gate, case-folding collision warning, never-delete (`_archive/`)
- [x] references/walk-test.md (≤120) — 8-item cold-read protocol
- [x] references/templates.md (≤120) — copyable fenced templates: entry AGENTS.md, root CONTEXT.md, stage CONTEXT.md (with "Do NOT load" section), record frontmatter
- [x] harness/src/templates/templates.test.ts — register icm-workspace in embedded-skills list

## Step 4 — Mirror to .agent/ + sync
Why: the main repo dogfoods its own templates; a change that stays in templates/ is
invisible here until pulled.
Verify: harness doctor
- [x] .agent/skills/icm-workspace/ — mirror of Step 3 (identical at creation)
- [x] harness index rebuild && harness sync — run after mirroring

## Step 5 — Main-repo-only rollout skill + registry
Why: one command fans harness-pull (and the opt-in ICM migration offer) across every
active project; the registry is itself a tiny record shelf that survives roster changes.
Verify: grep -q "MAIN REPO ONLY" .agent/skills/harness-rollout/SKILL.md && grep -q "projects:" .agent/docs/product/active-projects.yml
- [x] .agent/docs/product/active-projects.yml — shipped empty (`projects: []`); first rollout run bootstraps it
- [x] .agent/skills/harness-rollout/SKILL.md — MAIN REPO ONLY; registry empty → bootstrap from ~/.config/tmuxinator/*.yml `root:` paths (dedupe, drop missing, pick-list with `.agent/`-bearing roots pre-selected, write chosen entries), then loop registry: per project run harness fetch (report), offer /harness-pull, offer icm-workspace restructure (opt-in, never automatic); missing path → report and continue; update registry timestamps; append one changelog line per rollout
- [x] .agent/docs/harness-changelog.md — one line per adoption from this spec (source repo + trigger)
