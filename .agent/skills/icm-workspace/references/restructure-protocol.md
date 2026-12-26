# Restructure Protocol — Safe Migration Into a Workspace

Turn an existing, organically-grown folder into a workspace without losing anything a
live process still depends on. Each step is gated by a check before the next begins;
steps 1 and 4 are inquiry only — never modify before understanding live referrers.

## 1. Inventory before touching
List the tree. For each area note what it is, when it was last touched, and what refers
to it. Never delete or move in this pass.

## 2. Find the hidden form
Ask the owner (or infer and confirm): what is the repeating unit here? Where does work
enter and leave? The mess usually contains a real pipeline, library, or map that grew
without a skeleton — extract it, don't replace it.

## 3. Classify every file into one of five roles
- **Catalog** — identity and routing; becomes or feeds `AGENTS.md` and index files. An
  existing `CLAUDE.md`, `GEMINI.md`, or similar becomes a one-line pointer once its
  content has a home in `AGENTS.md` or a shelf, at step 6.
- **Contract** — how a step works; becomes a `CONTEXT.md`.
- **Factory** — stable reference; goes to `_shared/`.
- **Product** — run-specific artifacts; goes to a stage's `output/` or a record folder.
- **Dead** — stale, duplicated, or superseded; propose `_archive/`, never delete, and
  only once step 4 finds nothing that depends on it.

## 4. Find what points at each file before proposing a move
Apparent disuse is not proof. Check links inside the workspace, sibling `../` paths,
symlinks, and consumers outside it: other repos, configs, scheduled jobs, agent configs
that hardcode a path. Nothing in the tree names the outside consumers, so ask the owner.
**A file with a live referrer is held, or moved only if every referrer is updated in the
same change.**

## 5. Propose before moving
Present the target tree and a migration map (old path, new path, role, referrers found).
Get approval against step 4's findings. This is a check in a method built on checks:
honor it.

## 6. Migrate: copy, verify, then remove
Confirm the workspace is tracked or backed up first. Before any copy or rename, check
whether the destination already exists case-folded: **on Windows and macOS, renaming a
file to CONTEXT.md silently overwrites an existing context.md, and a file inventory will
not show the collision; surface every hit at the approval gate.** **Copy to the new
home, verify parity (file count and content hash; for zipped office formats, compare the
unzipped content), then remove the original, leaving a link where anything referred to
it.** Write the entry file and contracts, and dedupe toward one home per fact. If the
structure will be reused, keep the blank template apart from this filled-in deployment.

## 7. Validate with the walk test
Load `references/walk-test.md` and run its 8-item cold read before calling the
restructure done.
