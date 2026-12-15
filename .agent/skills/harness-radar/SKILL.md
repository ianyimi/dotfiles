---
name: harness-radar
description: Research new paradigms and techniques for building software with coding agents,
  then return a tiered integration plan for THIS upstream harness and ask which items to
  adopt, showing how the developer's workflow changes with each. Triggers on
  "/harness-radar", "research new agent paradigms", "what's new in agentic coding",
  "scan for harness improvements". MAIN REPO ONLY: this skill is not shipped to projects.
harness_model_role: slow
---

# Harness Radar

Periodic scan of how people get agents to write correct, low-slop code — and a decision
packet for the developer. The developer picks; nothing is edited from the review turn.
For mining one specific external repo, use `harness-cherry-pick` instead.

**The two layers — every adoption lands in BOTH** (same rule as harness-cherry-pick):
`harness/src/templates/` (the upstream `harness fetch` ships) and `.agent/` (this repo's
dogfood clone). Port onto each side's actual content; never blind-copy.

## Preflight
1. Run `harness doctor`; fix 🔴 errors. Run `harness state`.
2. Read `.agent/docs/harness-guide.md` and `shared-references/writing-for-agents.md`.

## Steps

1. **Baseline + recency window.** Read, in this order:
   - `.agent/docs/research/harness-radar/LAST_RUN` — one line, `YYYY-MM-DD`, the date the
     last radar finished. It sets the window: research covers `LAST_RUN` → today, and a
     finding older than `LAST_RUN` is in scope only if no prior report covers it. File
     missing (first run)? Window is the last 6 months; say so in the report.
   - Every prior radar report in that directory (newest first). Its **Rejected** list is
     settled — re-raise an item only with NEW evidence dated after `LAST_RUN`, and say what
     changed. Its **Deferred** items are re-offered.
   - `.agent/docs/harness-changelog.md` — what already landed, and the date of the last
     harness update. Anything adopted since `LAST_RUN` outside the radar counts as known.
   - The current workflow: frontmatter + Steps of every skill in
     `harness/src/templates/skills/`, plus the harness CLI surface (`harness --help`) and the
     platform bridges in `harness/src/platforms/` (hooks, settings it already generates).
   Write a 10-line "current workflow" digest; every research packet carries it.
2. **Research fan-out.** Spawn read-only scouts in ONE parallel batch, one per slice. Each
   gets the digest, the window (`LAST_RUN` → today), and the output contract below.
   Findings dated before the window start are dropped unless step 1 marked them uncovered;
   undated findings are dropped.
   - *Verification & review*: deterministic gates (hooks, CI, lint/type/dead-code), test
     quality (mutation, property-based, test-the-test), review agents (fresh context,
     bug-refutation passes), runtime/browser checks.
   - *Anti-slop & code quality*: slop catalogs, minimal-diff rules, deletion passes,
     style anchoring, rules encoded as linters instead of prose.
   - *Context & skills*: AGENTS.md/skill pruning, progressive disclosure, prompt audits
     after model upgrades, learning loops (corrections → rules).
   - *Orchestration & autonomy*: orchestrator/worker splits, long unattended runs,
     best-of-N, parallel worktrees/cloud sessions, risk-tiered human review.
   - *Platform releases*: changelogs for every platform in `manifest.json#platforms.active`
     (Claude Code, OMP, …) — new hook events, settings, tools the bridges could use.
   Output contract per finding: name · mechanism (≤2 lines) · concrete tool/command ·
   evidence grade (`measured` / `practitioner-consensus` / `anecdote` / `vendor-claim`) ·
   primary-source URL + date. Primary sources first (vendor engineering blogs, tool docs,
   named practitioners, conference talks with transcripts); a finding without a URL is
   dropped. Video sources: fetch the transcript (talk pages often host one); if none
   exists, ask the developer for it rather than summarizing from the title.
3. **Map to the harness.** For each surviving finding, classify:
   - *Technique* — slots into an existing skill, reference, check, or bridge.
   - *Workflow shift* — changes what the developer does or when (allowed, but it must name
     the exact before/after of the developer's loop).
   - *Prune* — an instruction the current models no longer need (follow-the-emphasis
     detours, restated defaults, discoverable facts). Pruning is a first-class result.
   - *Reject* — duplicates an existing convention, needs a parallel state system, or has
     only anecdote/vendor-claim evidence for a costly change. A second convention beside an
     existing one is PROHIBITED.
   Prefer enforcement in tools over prose: a check the CLI, a hook, or a linter runs beats
   a sentence the agent may skip. Open every URL you will cite: a dead link or a page that
   does not say what the scout claimed drops the finding (scouts misattribute).
4. **Write the report** to `.agent/docs/research/harness-radar/YYYY-MM-DD.md` with
   frontmatter `window_start`, `window_end` (today), `prior_report`; then sources
   consulted, one entry per item (format below), and **Rejected** with one-line reasons.
   Then overwrite `LAST_RUN` with today's date — the research window is now covered, even
   if the developer decides later.
5. **Present and ask.** Show the plan in chat, tiered: Tier 1 (high value, low cost),
   Tier 2 (worth it, bigger change), Prune, Rejected. Then ask with the structured question
   tool (`ask` / `AskUserQuestion`; else a numbered list): one checkbox per Tier 1/Tier 2/
   Prune item, Tier 1 and Prune pre-checked. One follow-up question at most, only for an
   item with two genuinely different implementations.
6. **Record the decision** in the report: adopted / deferred / rejected-by-developer per
   item; items the developer never answered are deferred. Deferred items are re-offered
   next run; developer rejections join **Rejected**.
7. **Hand off.** Adopted items → run the dev-spec skill over them (doc edits carry their
   full drafted content; one task group per target file cluster; `Verify:` lines are single
   executable shell commands), then the implement skill. After implementation: run
   `cd harness && bun test`, `harness index rebuild`, `harness sync`, `harness doctor`;
   append to `.agent/docs/harness-changelog.md`; remind the developer that projects take
   the changes with `/harness-pull` (or `harness install --refresh-skill <name>`).

## Report item format

    ### R-<n>. <name>  [Tier 1 | Tier 2 | Prune]
    - What: <mechanism, ≤2 lines>
    - Evidence: <grade> — <URL> (<date>)
    - Lands in: <template paths> (+ `.agent/` mirror) | CLI: <command/check> | bridge: <hook>
    - Workflow before → after: <what the developer does today> → <what they do after>
    - Cost: <S/M/L> — <files/CLI changes, new tools to install>
    - Not taken: <the parts deliberately left out, and why>

## Rules
- Research is read-only: never vendor external files; every adopted line is rewritten in
  this harness's voice (`shared-references/writing-for-agents.md`).
- Completion: every slice reported back, every finding classified, the report written,
  and the developer's selection recorded. Edits start only after the selection.
- Mind budgets: SKILL.md ≤ 150 lines (`manifest.json#doctor.budgets`).
