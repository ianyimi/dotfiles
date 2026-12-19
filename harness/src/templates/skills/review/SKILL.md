---
name: review
description: Deep code review — spec-driven after implementation, or standalone over the
  uncommitted/developer diff. Triggers on "run review", "review the code", "/review",
  "review my changes", "did I miss anything", or after harness implement completes (loop
  mode, called by the implement skill, never invoked standalone mid-loop). Checks error
  handling, codepath coverage, spec edge cases, slop, and diff minimality. Never edits in
  loop mode; standalone mode fixes only after the developer replies to a plan of action.
harness_model_role: slow
---

# Review

## Preflight
1. If `.agent/manifest.json` is missing → stop; tell the user to run `harness init`.
2. Run `harness doctor`. Fix 🔴 errors before proceeding.
3. Run `harness state` and read the output.

## Steps
1. **Select mode.**
   - *Spec-driven*: run `harness review <slug>`. Its stdout is your packet: spec edge
     cases, `touches[]` globs, checklist path, depth hint, `harness check --diff` results.
   - *Standalone diff*: run `harness review --diff [base]`. Packet = changed-file list +
     check results + checklist path — no spec sections; the diff itself is the contract.
   - *Loop mode*: the implement skill spawns you with the spec + cumulative diff +
     `harness check --diff` output ONLY (never implementer transcripts). Do not run
     `harness review` yourself — the caller's message is the complete packet. Return the
     findings list and verdict `clean | findings`; NEVER edit anything in this mode.
2. Load `references/review-checklist.md`. Depth hint `high` → every section; `medium`/
   `low` → BLOCKING sections + "Slop & diff minimality" only.
3. **Ground before judging.** Read every file the packet names IN FULL, plus its immediate
   contracts: types it implements, callers (LSP references for exported symbols — missed
   callsites are findings), sibling implementations of the same pattern, covering tests.
   Spec mode: read spec.md's Design Decisions, Out of Scope, and Edge cases — every hunk
   must trace to one of them (R-8). Load `docs/standards/anti-patterns.md`,
   `preferences.md`, `naming-conventions.md`, `harness context --for "<topic>"`.
4. **Verify with tools, not opinions.** The packet's `harness check` results are evidence,
   not the whole check — also run the narrowest project checks that cover the touched
   files (tests, type checker, lint) and quote actual output. A failing check is a
   confirmed finding.
5. **Find, then refute (R-6).** Every finding needs `file:line` + the evidence that
   produced it. Before reporting, try to refute each one: re-read the referenced code,
   check whether a guard or test elsewhere already handles it. A finding you cannot pin to
   file:line + evidence, or that refutes cleanly, is dropped — tally dropped findings at
   the end, never present them as live items.
6. **Run the checklist** against every file in scope: error handling, codepath coverage,
   spec edge cases, design smells, silly mistakes, slop & diff minimality (and, spec mode
   only, suggested improvements).
7. **Report** in the checklist's output format, ending in a numbered Plan of action: one
   item per surviving finding (BLOCKING, WARN, suggestion alike), the real fix (never a
   waiver or a TODO), the files it touches, how it is verified. An item needing a new spec
   or a developer decision says so with options and a recommendation.
8. **Mode-dependent ending:**
   - *Spec-driven / standalone*: present the plan and wait for the developer's reply
     ("fix all" or a list of numbers). On reply, fix the chosen items, run each item's
     verification, report results. Items the developer explicitly defers go to the
     `tasks.md` inbox. Never edit before the reply.
   - *Loop mode*: do not wait, do not fix. Return the findings list (same file:line +
     evidence shape) and the verdict `clean` (zero surviving findings) or `findings`
     (the list) to the caller.
