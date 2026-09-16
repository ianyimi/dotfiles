# Probes — Verify Spec Claims by Building Them

Opt-in per spec request. Triggers: any phrasing about probing the solution or proving
assumptions with code — "probe a solution", "use probes to verify", "verify the
assumptions with test code". Once triggered, no claim the design rests on may reach the
final spec as unproven prose.

## What counts as a load-bearing claim

- A library/API behaves as the spec assumes (signatures, semantics, limits, errors)
- Two components integrate the way the design requires (formats, protocols, auth)
- An approach satisfies a constraint (performance, concurrency, memory, platform)
- Existing project code does what the spec believes it does

## Protocol

1. **List the claims** (typically 3–8). For each: what breaks if it is false? A claim
   already proven by an existing project test is cited, not re-probed.
2. **Prove by building.** Write minimal probe code that builds the REAL slice — real
   dependency, real API, real data shape; never a mock of the thing being probed — and
   run it. A probe that cannot fail proves nothing.
3. **Prefer a subagent for the build.** Dispatch an implementation subagent per claim
   cluster with: the claim list, the relevant spec section, and explicit direction to
   build the probes, run them, and REPORT BACK (a) a verdict per claim, (b) every bug
   encountered on the way — in dependencies, existing code, or the assumptions
   themselves, and (c) learnings that should reshape the spec. Pick its model per
   `manifest.json#models` (dynamic → cheapest adequate tier for the probe's difficulty).
4. **Record findings** in spec.md under `## Probe Findings`: one line per claim —
   verdict (`proven` / `corrected: <what changed>` / `disproven`), evidence (probe
   command or test path), design impact. A disproven claim means the design is fixed
   BEFORE the spec is presented — a spec built on a disproven assumption is fiction.
5. **Surface bugs loudly.** Real bugs found in existing project code go to the developer
   in the spec presentation (and `docs/tasks.md`), never buried in findings.
6. **Keep or kill probe code.** A probe defending a lasting contract graduates into the
   spec's test plan (its task group); scratch probes are deleted. Nothing half-alive
   gets committed.
