# Verification Protocol

## On `verify <Tn>` failure
1. Read the failure tail the CLI printed — the same text is in
   `.agent/docs/specs/<slug>/checks/<Tn>.check.md` (first line `fail: <reason>`, then the
   command, exit code, and tail) and in `.implement-state.json` →
   `groups.<Tn>.last_output_tail`. The `.check.md` file is the one safe to open after the
   session ends: it is the on-disk verdict, not transient stdout.
2. Form a single hypothesis before editing anything. Fix, then re-run `verify <Tn>`.
3. **Maximum 2 fix attempts.** After the second failed retry, stop and report to the
   developer: the verify command, exit code, last output tail, what you tried, and your
   current hypothesis. Wait for direction. Do not touch other task groups meanwhile.

## What never happens
- `done <Tn>` after a failed verify. The CLI blocks it; do not reach for `--force` yourself.
  `--force --reason "…"` is typed only when the developer explicitly says to skip, and the
  reason is their words, recorded in the state file and session log.
- Weakening a Verify command (or a test it runs) to make it pass. That is deviation from the
  spec — ask first.

## Timeouts
Verify commands are killed after 300s and recorded as failures. If the command is genuinely
long-running, tell the developer; they may split the group or mark it `Verify: manual`.

## `verify <Tn> --prove`
Proves a verify actually discriminates: stashes the group's non-test hunks, re-runs the
verify (it MUST fail — a pass means the test doesn't cover the change), restores the
stash, then reports. Refused when there are no non-test paths to stash or the verify is
`manual`/prose-only. A `stash pop` conflict is a hard error with recovery instructions —
never silently drop the stash.

## `Verify: manual`
Present the group's steps and what "verified" means for them. After the developer confirms,
run `verify <Tn> --confirmed` — never before.
