# Review Loop — Final-Phase Protocol

Runs once, after every task group is `done`. The review skill itself is loop-free (D1) —
it never sees implementer transcripts and never knows about rounds; this file is the only
place the loop logic lives, owned by the caller (you).

## Round structure

1. **Spawn a fresh review subagent** (no implementer context). Give it exactly: the spec
   (spec.md + spec-tasks.md), the cumulative diff since the spec's base commit, and
   `harness check --diff` output. Nothing else — no implementer summaries, no prior round
   history. Ask for loop mode: findings list + verdict `clean | findings`.
2. **Zero findings → done.** No loop ran; still write the final report (below) listing
   spec deviations only.

## Triage (gatekeeper, not fixer — D2)

The main agent is the gatekeeper. For every finding:
- Check it against the spec's Design Decisions, Out of Scope, and Edge cases, and against
  guarantees already proven (passing `Verify:` lines, ratified spec decisions).
- **Accepted** (a real gap inside the spec's contract) → route the fix to the ORIGINAL
  group worker that owns the touched files:
  - OMP (parallel subagents): message the worker with `agent://<id>` carrying the finding
    verbatim (file:line, evidence, suggested fix shape). It applies the fix and re-runs its
    own verify. Unrecoverable worker → spawn a replacement pointed at `history://<id>`,
    same as the mid-implementation revival rule.
  - Claude Code (serial, no persistent subagents): apply the fix yourself, under the same
    gatekeeper rules — the spec and Verify lines are the gate, not a second opinion.
- **Rejected** (removes a proven guarantee, or grows scope beyond the spec) → NEVER a
  silent edit. Becomes an open item: record the finding, why it's out of the gate, and the
  options (fix as a spec amendment / defer / already covered elsewhere).

## Termination (D3)

- A finding unfixed after **two rounds** (raised, "fixed", still present) → open item with
  every attempted fix, not a third attempt.
- A round whose findings are ALL already-triaged (same file:line + evidence as a prior
  round, accepted-and-fixed or rejected) → loop ends; nothing new to act on.
- No cap on the number of rounds otherwise — keep going while rounds produce genuinely new,
  accepted, fixable findings.
- After a round's fixes land: re-run `harness check --diff` yourself (D13 — the loop's own
  independent re-check; worker verify results are trusted, never re-run) before spawning
  the next review round.

## Final report (single message, D4)

One message, after the loop ends, covering:
1. **Spec deviations** — anything implemented differently from spec.md, noted even with
   zero review findings.
2. **Per-round log** — each round's finding → fix → verification, in order.
3. **Dropped findings** — every finding the refutation pass or the gatekeeper rejected,
   with the reason.
4. **Open items** — unresolved findings with fix options and a recommendation. Also append
   each one to the `tasks.md` inbox (`harness tasks add`) so it isn't lost.
