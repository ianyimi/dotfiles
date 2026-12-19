# Spec Format — spec.md Layout

Frontmatter (written by `harness spec new`, keep all four keys):
`status` (draft → in-progress → done via sync-spec), `spec_id` (= directory name, never edit),
`touches` (globs of paths this spec changes — fill during step 10), `prompt_version`.

## Required sections, in order

1. `# <spec_id> — Spec` — title line.
2. `## Overview` — 3–6 lines: what this spec covers and why now.
3. `## Design Decisions` — numbered; every decision carries a one-line why. Decisions made in
   the interview land here, not in prose scattered through the spec.
4. `## Out of Scope` — the explicit exclusion list from the interview. Binding.
5. `## Edge cases` — one bullet per case, in the developer's words or yours; review parses
   this section to check every case landed in the code. A spec with no edge cases still
   writes the heading with a one-line "none — <why>".
6. `## Implementation` — one `### Step <n> — <title>` per task group, mirroring spec-tasks.md
   exactly (same ids, same titles). Each group contains:
   - `- [ ]` checkboxes for every file created/modified and every command run
   - a `[dev]` or `[agent]` tag ([dev] = developer implements, [agent] = boilerplate)
   - code blocks: full code for boilerplate/types/tests, guided stubs where the developer
     implements (see code-rules.md)
   - `Done when:` — name the most plausible WRONG implementation of this step (the bug an
     agent would actually ship) and the exact check that fails on it (R-4) — this is what
     makes `Verify:` discriminating instead of a smoke test
   - `Verify:` — the command that proves the group works; its output must change between
     the wrong implementation and the right one, not just between "runs" and "crashes"
7. `## Verification` — run the project's build + test; fix failures before done.
8. `## Probe Findings` — ONLY when probes were requested (references/probes.md): one line
   per load-bearing claim — verdict (proven / corrected / disproven), evidence, design
   impact. Written before the spec is presented.

## Rules

- Tests are colocated in the same task group as the code they test — never pooled at the end.
- Every step leaves build + test green (see build-order.md).
- The spec is a living document: sync-spec aligns it with reality after implementation.
