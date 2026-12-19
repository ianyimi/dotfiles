# Review Checklist

A semantic audit: is the code actually correct, complete, and no bigger than it needs to
be? Not a style review.

Every finding is **BLOCKING** (correctness, spec violation, or unrefuted silly mistake —
must be fixed or explicitly waived by the developer) or **WARN** (judgment call — listed,
never blocks). Section headers carry the default severity; individual findings may be
downgraded with a one-line reason.

## Error handling completeness [BLOCKING]
- Every async operation has a catch/error boundary
- Network errors are handled gracefully (not silently swallowed)
- Invalid input produces a clear user-facing error, not a crash
- Loading and empty states are explicitly handled (not just the happy path)

## Codepath coverage [BLOCKING]
- What happens when a list is empty?
- What happens when a required resource is missing or deleted?
- What happens when the user has no permissions?
- What happens when two users act on the same resource simultaneously?

## Edge cases from the spec [BLOCKING]
- Were all edge cases listed in the spec's "## Edge cases" section actually implemented?
- Are there any `throw new Error("Not implemented")` stubs still in the code?

## Slop & diff minimality [BLOCKING]
Every hunk in the diff must trace to a spec step or edge case (R-8). Flag, with file:line:
- Unrequested tests, helpers, or config added beyond what the spec step calls for
- Defensive `try`/`catch` wrapped around code that cannot throw
- Error-hiding fallbacks (swallow-and-default instead of surfacing the failure)
- Compatibility shims, aliases, or re-exports kept "just in case" after a clean rename
- Narrating comments that restate the next line instead of explaining a non-obvious why
- Duplicate helpers — grep for an existing one before trusting a new one is needed
- Speculative parameters / config knobs with no current caller

## Silly mistakes [BLOCKING]
Each of these ships constantly — hunt for them explicitly:
- Async handler computes a result but never `return`s it.
- Guard gated on the wrong condition — presence of *data* instead of presence of *config*
  (fail-open for unauthenticated/unconfigured paths). Check every guard's negative space:
  who reaches the operation when the condition is false?
- Early exit inside a loop that aggregates (merge/OR/AND semantics inverted by returning
  on the first element's result).
- Dead code: helpers written but never wired at the call site; leftover debug/no-op
  statements; unreachable stub comments after a `throw`.
- `!x` conflating `false` with `undefined`/`null` where they mean different things.
- Required context not threaded: a function gained a param but one caller doesn't pass it.
- Type-level (typed languages): generic defaults that create index signatures, constraints
  on map-shaped `infer`s, literal widening from missing `const`/`as const`, casts that
  paper over a contract change.
- Doc drift: doc comments/`@param`/`@example` contradicting the current signature or
  behavior; error messages with wrong paths/names.
- Tests not updated for an API change (or worse: updated to pass without testing the new
  behavior).

## Design smells (baseline) [WARN]
A structural-quality floor from Fowler's catalog. Project standards
(`docs/standards/`) always override this baseline — check them first; the baseline only
fills gaps the standards don't cover. Flag, with file:line:
- Mysterious Name — name requires reading the body to understand
- Duplicated Code — same logic in ≥2 places (extract or point at the existing helper)
- Feature Envy — function mostly manipulates another module's data
- Data Clumps — same group of values passed around together (wants a type)
- Primitive Obsession — domain concept passed as bare string/number
- Repeated Switches — same discriminator switched on in ≥2 places
- Shotgun Surgery — one logical change forced edits across many files
- Divergent Change — one file edited for many unrelated reasons
- Speculative Generality — abstraction with a single implementation and no second in sight
- Message Chains — `a.b().c().d()` reaching through interfaces
- Middle Man — module that only delegates
- Refused Bequest — implements an interface but stubs half of it

## Suggested improvements (lightweight only, spec mode) [WARN]
Small, low-risk improvements that improve UX without architectural changes — suggestions
only. Examples: a missing loading indicator on a slow operation, a keyboard shortcut that
would be natural given the UI, an error message that could be more informative, a missing
confirmation dialog before a destructive action. Never suggest new features, architectural
changes, or anything requiring a new spec — those go to the `tasks.md` inbox.

## Output format (exactly this shape)

    Review complete for spec: collections-ui

    ## Error Handling
    ✅ FilterPanel — empty state handled
    ⚠️  BulkDeleteButton — no confirmation dialog before deletion of >1 item

    ## Codepath Coverage
    ✅ Empty collection — renders "No items" state
    ⚠️  Concurrent edit — no conflict detection on save

    ## Spec Edge Cases
    ✅ All 3 edge cases from spec implemented

    ## Slop & Diff Minimality
    ✅ Every hunk traces to a spec step

    ## Silly Mistakes
    ✅ None found

    ## Design Smells
    ⚠️  Data Clumps — (userId, collectionId, itemId) passed together in 4 call sites
        → src/hooks/useCollection.ts:12 — wants a CollectionRef type

    0 blocking. 3 warnings. 1 finding dropped by refutation.

    ## Plan of action
    1. [WARN] BulkDeleteButton — add a confirmation dialog before deleting >1 item
       Files: src/components/BulkDeleteButton.tsx (+ test)
       Verify: unit test for confirm/cancel; browser: select 2 rows, delete, dialog shows
    2. [WARN] Concurrent edit — needs a decision: (a) reuse the stale-write guard on this
       save path, (b) last-write-wins documented. Recommend (a).
       Files: … Verify: …
    3. [WARN] Data Clumps — introduce CollectionRef and pass it at the 4 call sites
       Files: src/hooks/useCollection.ts, … Verify: typecheck + existing tests

    Reply "fix all", or list the numbers to fix. Only items you say to defer go to the
    tasks.md inbox.

Every finding (BLOCKING, WARN, suggestion) gets exactly one plan item with the ideal fix —
the real resolution, never a waiver, a TODO, or "add to inbox". Loop mode: emit the
findings list and verdict only, skip the Plan of action and the reply prompt.

## Optional checks (project-chosen, not defaults)
Wire these into `manifest.json#verification.checks` when the project wants them — they are
never assumed present: diff coverage (`diff-cover`), mutation testing
(`Stryker`/`mutmut`/`cargo-mutants`).

<!-- Project additions below — preserved by harness-pull -->
