---
status: done
spec_id: 2026-12-14-review-loop-and-verification
touches:
  - "harness/src/**"
  - ".agent/skills/**"
  - ".agent/docs/**"
prompt_version: 1
---

# 2026-12-14-review-loop-and-verification — Spec

## Overview

Adopts radar report R-1..R-11 + R-13 (`.agent/docs/research/harness-radar/2026-12-14.md`);
R-12 rejected by the developer. Centerpiece: polish + critique merge into one `review`
skill; the implement skill ends with an autonomous review loop (fresh-context reviewer →
main-agent triage → fixes routed to original workers → re-review until clean). A new
`harness check` command gives every consumer — implement, review, generated hooks, the
developer — the same deterministic check ladder for agent-written and developer-written code.

## Design Decisions

1. **Review loop lives in the implement skill, review skill stays loop-free.** The reviewer
   must never see implementer transcripts; orchestration belongs to the caller.
2. **Main agent is gatekeeper, not fixer** (OMP): it triages findings against the spec's
   Design Decisions / Out of Scope / Edge cases and existing guarantees (passing Verifies,
   spec decisions); accepted findings route to the ORIGINAL group worker; guarantee-removing
   or scope-growing fixes become open items, never silent edits. Claude Code (serial): the
   main agent applies accepted fixes itself per group under the same triage rules.
3. **Termination:** reviewer returns zero actionable findings. Safety valves: a finding
   unfixed after two rounds → open item with attempted fixes; a round producing only
   already-triaged findings → loop ends. No fixed round cap.
4. **Final report** (single message): spec deviations, per-round finding→fix→verification,
   dropped findings with refutation reasons, open items (options + recommendation; also
   appended to the tasks inbox).
5. **`workflow.review: "auto" | "ask" | "off"`** replaces `post_implement_polish`.
   Missing `review` defaults to `"ask"`; legacy `post_implement_polish` is read as
   `true→"auto"`, `false→"ask"` with a deprecation warning. `off` is explicit opt-out only.
6. **Importance gate removed from the CLI** (`polish-disabled` gone). Depth hint in the
   packet: high → full checklist; medium/low → BLOCKING sections + slop section only.
7. **`verification` manifest block, all optional:**
   `{ checks: [{ name, command, scope: "repo"|"diff"|"files", fast?: bool }], hooks?: bool,
   deny?: string[] }`. `{files}` in `command` is replaced by the space-joined file list
   (files scope). Unknown block absent → `harness check` prints "no checks configured",
   exit 0 (hooks stay no-ops on unconfigured projects).
8. **Hooks translate failure to the blocking exit code and fire only when relevant**
   (Claude Code treats exit 1 as non-blocking; exit 2 blocks): TaskCompleted/Stop run
   `harness check --diff`; hook script exits 2 with the failure tail on stderr only when
   checks ran and failed. PostToolUse(Edit|Write) runs `harness check --fast --files
   <path>` as feedback (exit 0 always, output shown). OMP: `tool_result` additionalContext
   feedback on edits; `tool_call` deny blocks; no blocking end-of-turn event (unverified)
   → feedback-only.
9. **Deny baseline** (sync-generated when `verification.hooks`): read of `.env*`,
   `~/.ssh/**`; commands `git reset --hard`, `git push --force*`, `git clean -f*`;
   project additions via `verification.deny[]`. Rationale: reversibility (Hallie 5:32).
10. **`--prove`** stashes non-test hunks (`git stash push -- <non-test paths>`), runs the
    group's verify, REQUIRES failure, restores (`stash pop`) before reporting. Dirty-tree
    safe: operates only on the paths the group touched; pop failure is a hard error with
    recovery instructions printed.
11. **Findings→rules** (R-9): sync-spec proposes a lint/ast-grep rule for any review
    finding class seen ≥2×; anti-pattern entries gain optional `enforced_by: <check name>`.
12. **Prompt audit** (R-10) is a light pass over the skills this spec already touches plus
    obvious emphasis chains elsewhere; it never changes behavior, only drops dead emphasis.
13. **R-12 rejected by developer:** the main agent trusts worker verify results; the loop's
    own `harness check --diff` is the only independent re-check.
14. **vex note:** projects with customized polish merge via `/harness-pull`; the review
    skill carries a "Project additions" marker section so local checklist extensions
    (layout-stability, check:vercel) survive merges.

## Out of Scope

- R-12 (orchestrator re-runs worker verifies) — developer rejected.
- Full mutation testing / diff coverage as defaults — documented as optional check
  examples only (R-13).
- OS sandbox configuration, cloud sessions, cross-model review — platform features.
- Shipping lint/tool configs to projects — projects choose their own tools.
- Auto-applying review fixes in standalone `--diff` mode — plan-of-action + developer
  reply, as today.

## Edge cases

- `harness check --diff` with no commits / empty diff → "nothing to check", exit 0.
- `verification` absent → check exits 0 with notice; sync emits no gate hooks.
- Review loop round 1 returns zero findings → no loop, report still lists spec deviations.
- Reviewer finding without file:line + evidence → dropped by the refutation pass, recorded.
- `--prove` on a group whose verify is `manual` or prose-only → refused with explanation.
- `stash pop` conflict during `--prove` → hard error, instructions printed, state file
  records attempt as fail.
- Claude Code Stop hook firing on a session with no code diff → hook exits 0 (no checks ran).
- Legacy manifest with `post_implement_polish` → mapped per D5, warning emitted once.

## Implementation

### Step T1 — `harness check` + verification schema [agent]
- [x] `harness/src/lib/manifest.ts`: add optional `verification` to `HarnessManifest` +
      validation (checks[] shape, scope enum, deny[] strings, hooks bool) per D7.
- [x] `harness/src/commands/check.ts` (new): `runChecks({root, mode, files, fast, stdout})`
      — mode repo|diff|files; `--diff [base]` resolves changed files via
      `git diff --name-only [base]` + staged + untracked; filters checks by scope/fast;
      spawns via same pattern as implement verify (300s timeout, env passthrough); prints
      per-check pass/fail + 20-line failure tail; returns EXIT.OK only if all pass; D7/D8
      empty cases.
- [x] `harness/src/commands/check.test.ts`: schema validation, scope filtering, {files}
      substitution, empty-diff exit 0, failure exit + tail.
- [x] `harness/src/cli.ts`: register `check` with help.
Verify: `cd harness && bun test src/commands/check.test.ts src/lib/manifest.test.ts`

### Step T2 — polish → review command [agent]
- [x] `git mv` `commands/polish.ts` → `commands/review.ts`; rename fn
      `buildReviewPacket`; drop `polish-disabled` gate; add depth hint from importance
      (D6); packet checklist path → `.agent/skills/review/references/review-checklist.md`;
      append `harness check` results section to the packet (run `runChecks` mode diff,
      non-fatal).
- [x] `--diff [base]` mode: packet = changed-file list + check results + checklist path
      (no spec sections) for reviewing developer-written code.
- [x] `lib/manifest.ts`: `workflow.review` per D5 (+ legacy mapping + warning).
- [x] `cli.ts`: `review` command (keep `polish` as hidden alias printing a rename notice
      for one release? NO — clean cutover, remove `polish`).
- [x] rename/extend `commands/polish.test.ts` → `review.test.ts`.
Verify: `cd harness && bun test src/commands/review.test.ts src/lib/manifest.test.ts src/cli.test.ts`

### Step T3 — `verify <Tn> --prove` [agent]
- [x] `commands/implement.ts`: `--prove` flag per D10; test-path heuristic = paths matching
      `*.test.*`, `*.spec.*`, `__tests__/`, `tests/` among the group's checked files;
      refuse when no non-test paths or verify is manual/prose; record
      `prove: "red"|"stayed-green"` in state file; stayed-green prints a finding line and
      exits non-zero.
- [x] tests in `commands/implement.test.ts`.
Verify: `cd harness && bun test src/commands/implement.test.ts`

### Step T4 — bridge hooks + deny rules [agent]
- [x] `platforms/claude.ts`: when ctx manifest `verification.hooks`, settings fragment
      gains PostToolUse(Edit|Write) feedback hook, TaskCompleted + Stop blocking hooks
      (inline `sh -c` translating failure → exit 2 with tail on stderr, exit 0 when no
      checks ran, per D8); permissions.deny from baseline D9 + `verification.deny`.
- [x] `platforms/omp.ts`: extend generated hook file: `tool_call` deny blocks (D9),
      `tool_result` edit feedback via additionalContext (D8).
- [x] golden tests updated in both `.test.ts` (with + without verification block).
Verify: `cd harness && bun test src/platforms/`

### Step T5 — review skill templates [agent]
- [x] `templates/skills/review/SKILL.md` (new; harness_model_role: slow): preflight;
      mode select (spec packet via `harness review <slug>` | diff via `harness review
      --diff`); grounding rules from critique step 2–4 (read files in full, LSP refs,
      standards, verify with tools); finder/refutation protocol (R-6): findings need
      file:line + evidence, verifier tries to refute each, unconfirmed → dropped/WARN;
      output = polish report format ending in vex's numbered Plan of action; standalone
      mode waits for developer reply; loop mode (called by implement) returns the
      findings list + verdict `clean | findings` and NEVER edits.
- [x] `templates/skills/review/references/review-checklist.md`: polish checklist BLOCKING
      sections + design smells + suggestions + NEW "Slop & diff minimality [BLOCKING]"
      section (R-8: every hunk traces to a spec step/edge case; unrequested tests;
      defensive try/catch on non-throwing code; error-hiding fallbacks; compat
      shims/aliases; narrating comments; duplicate helpers — grep first; speculative
      params) + critique silly-mistake catalog as "Silly mistakes [BLOCKING]" + plan-of-
      action rules + `<!-- Project additions below — preserved by harness-pull -->` marker
      (D14).
- [x] delete `templates/skills/polish/`, `templates/skills/critique/`.
- [x] `templates/templates.test.ts`: no change needed — it asserts a fixed core-skill list
      (init, dev-spec, sync-spec, commit, debug, document, research, learn) that never
      named polish or critique.
Verify: spec-tasks T5 line.

### Step T6 — implement review loop [agent]
- [x] `templates/skills/implement/SKILL.md`: step 3 becomes: all groups done → if
      `workflow.review` ≠ off, load `references/review-loop.md` and run the loop (auto:
      unattended; ask: present round-1 findings before fixing); then tasks move + commit
      handoff. Add to Steps c: "Change only what the step requires — every hunk must trace
      to a spec step" (R-8).
- [x] `templates/skills/implement/references/review-loop.md` (new): the approved protocol —
      spawn fresh review subagent (spec + cumulative diff + `harness check --diff` output
      ONLY); triage per D2 (gatekeeper rules, guarantee test, routing to original workers
      via agent://, Claude-serial variant); termination per D3; final report per D4;
      open items → tasks inbox.
Verify: spec-tasks T6 line.

### Step T7 — dev-spec upgrades [agent]
- [x] `references/spec-format.md`: `## Edge cases` required section (after Out of Scope),
      one bullet per case, review parses it; group format gains `Done when:` — the
      discriminating check: name the most plausible WRONG implementation and the check
      that fails on it (R-4); Verify shows actual output.
- [x] `references/interview.md`: edge-case phase asks "what is the most plausible wrong
      implementation of this?".
- [x] `references/build-order.md`: Verify lines must be discriminating (pointer to
      spec-format wording).
- [x] `dev-spec/SKILL.md` step 3: write the Edge cases section.
Verify: spec-tasks T7 line.

### Step T8 — learning loop, prompt audit, routing [agent]
- [x] `templates/skills/sync-spec/SKILL.md`: pattern-extraction step gains R-9 rule
      (finding class seen ≥2× → propose lint/ast-grep rule appended to
      `verification.checks`; prose only when not expressible; `enforced_by:` on AP lines).
- [x] `templates/skills/harness-config/SKILL.md`: add `workflow.review` toggle + "model
      tier changed → run a prompt audit over skills" note (R-10).
- [x] `platforms/claude.ts` CLAUDE_MD routing: polish line → review ("review / polish /
      check the code → review/SKILL.md"), drop critique line if present.
- [x] `.agent/skills/harness-cherry-pick/SKILL.md` workflow string: "dev-spec → implement
      (review loop) → sync-spec → commit". `harness-radar/SKILL.md` carried no such string
      (its hand-off step names dev-spec only) — left unchanged.
- [x] Prompt-audit pass (D12) over touched template skills; optional check examples
      (diff-cover, Stryker/mutmut/cargo-mutants) documented in review-checklist tail (R-13).
- [x] `templates/skills/implement/references/verification.md`: mention `--prove`.
Verify: spec-tasks T8 line.

### Step T9 — .agent mirror + finalize [agent]
- [x] Port T5–T8 template changes onto `.agent/skills/` copies (preserve local divergence
      in implement/commit/debug; delete `.agent/skills/polish` + `critique`).
- [x] `.agent/manifest.json`: `post_implement_polish` → `review: "ask"`.
- [x] `harness index rebuild`, `harness sync`, full `cd harness && bun test`,
      `harness doctor`; changelog entry; radar report Decisions section filled
      (adopted R-1..11,13; R-12 rejected-by-developer).
Verify: spec-tasks T9 line.

## Verification

`cd harness && bun test` green; `harness doctor` no 🔴/⚠️ beyond pre-existing INFO;
`harness sync` clean.

## Implementation notes

Synced 2026-12-14 against the built code.

- **sync.ts fix (T4, not in the plan):** `planSync` merged `.claude/settings.json` from the
  static `CLAUDE_SETTINGS_FRAGMENT`, so `verification.hooks` would never have reached disk.
  It now calls `claudeSettingsFragment({ verification: ctx.manifest.verification })`;
  `CLAUDE_SETTINGS_FRAGMENT` survives only as the pre-init bootstrap default (no manifest yet).
- **`harness check` details (T1):** `--files` takes a comma-separated list. Diff mode runs
  `scope: "diff"` and `scope: "repo"` checks; files mode runs only `scope: "files"`; repo
  mode only `scope: "repo"`. A scope/`--fast` filter that leaves nothing prints "no checks
  configured" and exits 0, like an absent block. Checks get the harness runtime's bin dir
  prepended to `PATH`.
- **`--prove` (T3):** "paths the group touched" = backtick-quoted path-like spans in the
  group's step text (no real edit tracking exists); only paths that exist on disk are
  stashed, with `--include-untracked`. The verdict lives in a new `GroupState.prove` field
  (`implementState.ts`), separate from `last_result`, which keeps reflecting the real,
  unstashed verify. A stash that cannot be created is also refused (`prove-refused`).
- **spec-tasks Verify lines:** first written as backticked `` `cd … && bun test …` `` spans,
  which the verify parser treats as manual notes; rewritten as plain whole-line commands.
  The parser is unchanged.
- **Follow-on in the same session (outside this spec, developer request after T9):** the
  commit skill gained step 2 "Sync the implemented spec first (automatic)" — an
  `in-progress` spec whose `touches`/`.implement-state.json` match the dirty paths is
  synced autonomously before clustering; the old high-care "consider running sync-spec"
  reminder step was removed. sync-spec step 1 skips its confirmation when the commit skill
  calls it. Template + `.agent/` copies, bridge shims resynced.
