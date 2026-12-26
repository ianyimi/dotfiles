---
name: icm-workspace
description: Build a new ICM workspace (folder structure as the agent's architecture) from
  a dialogue, or safely restructure a messy existing folder into one. Triggers on "ICM this",
  "build me a workspace", "restructure this folder", "/icm-workspace". Two modes: Build
  (interview, form, scaffold, contracts, walk test) and Restructure (inventory, classify,
  find referrers, propose, copy-verify-remove). Every step ends at a check a person or script
  can read off the disk.
harness_model_role: slow
---

# ICM Workspace

A workspace is a folder whose structure IS the agent architecture: no orchestration code,
just a five-layer context hierarchy an agent walks top-down. `AGENTS.md` (where am I) routes
to a root `CONTEXT.md` (where do I go), which routes to a stage or record `CONTEXT.md` (what
do I do, the control point), which names `references/` (what rules apply) and `output/`
(what am I working with). Three shapes compose every workspace: a **sequence** (numbered
stages, each feeding the next), a **shelf** (a folder of same-shaped items copied from one
template), and a **catalog** (a routing file holding no content of its own).

## Preflight
1. Ambiguous whether this is a new workspace or an existing folder to fix? Ask before
   picking a mode.
2. Skip `harness doctor` / manifest checks here — a workspace may live outside this
   project's `.agent/` tree entirely.

## Factory vs. product
Every workspace splits cleanly into what is stable and what is per-run. **Factory**
(unchanged run to run) lives under underscore folders — `_shared/`, `_templates/`,
`_tools/`, `_meta/` — which sort to the top because they describe the workspace, not the
work. **Product** (new each run) lives in `stages/*/output/` or a record's own folder.
Keep them apart: a rule that drifted into `output/`, or a draft that leaked into
`_shared/`, is the most common way a workspace rots.

## Build mode
1. **Interview.** The structure is already in how the owner describes the work — surface
   theirs, don't impose one. Ask a few at a time: What is the repeating unit of work (an
   episode, a client, a report)? Walk me through one run, start to finish — where do you
   stop and check something before continuing? What stays the same every run (voice,
   rules, schema) vs. what is new every run? What does "done" look like — what artifact
   leaves the workspace? Who else touches this, and what do they need to find without
   asking? Pauses become stage boundaries; "I always check X before Y" becomes a check;
   "it always has to sound like Z" becomes factory reference material.
2. **Pick the form.** Picking a shape for the work? Load `references/forms.md` — the
   five-forms table (Pipeline, Record library, Knowledge bundle, Context map, System map)
   with full Pipeline and Record library skeleton trees to copy from.
3. **Scaffold the smallest structure.** Copy starters from `references/templates.md`.
   Create only the stages or records that exist today — no speculative depth, no empty
   "misc" buckets. Three real stages beat seven imagined ones.
4. **Write the contracts.** Writing AGENTS.md, a CONTEXT.md, or a record's frontmatter?
   Load `references/templates.md` for the exact shape, including the stage contract's
   "Do NOT load" section — the one place context exclusion is explicit instead of left to
   agent judgment.
5. **Validate.** Finished a Build pass? Load `references/walk-test.md` and run its 8-item
   cold read before calling the workspace done.

## Restructure mode
Safely turn an existing, organically-grown folder into a workspace without losing anything
a live process still depends on. Restructuring an existing folder? Load
`references/restructure-protocol.md` for the full safety protocol — its referrer gate,
case-folding warning, and copy-verify-remove sequence are the load-bearing details; the
steps below are the shape:
1. **Inventory before touching.** List the tree; note what each area is, when it was last
   touched, and what refers to it. Nothing moves or deletes in this pass.
2. **Find the hidden form.** Ask the owner (or infer and confirm) what the repeating unit
   is and where work enters and leaves — the mess usually hides a real pipeline or library.
3. **Classify every file** as Catalog, Contract, Factory, Product, or Dead (full
   definitions in the reference).
4. **Find every referrer before proposing a move.**
5. **Propose before moving** — present the target tree and migration map; get approval.
6. **Migrate: copy, verify, then remove** — never a bare move.
7. **Validate.** Load `references/walk-test.md` and run its 8-item cold read.
