I have comprehensively read the ICM Architect repository. Here is the structured report:

---

# ICM Architect Research Report
## Approved Scope Items 1–5

### **CORE MECHANISM**

ICM (Interpretable Context Methodology) replaces orchestration code with **folder structure as agent architecture**. The five-layer context hierarchy (from `references/core.md`):

| Layer | File | Question | Role | Size |
|---|---|---|---|---|
| L0 | `AGENTS.md` | Where am I? | routing | 300–800 tokens |
| L1 | root `CONTEXT.md` | Where do I go? | routing | 200–500 tokens |
| L2 | stage `CONTEXT.md` | What do I do? | **control point** | 200–500 tokens |
| L3 | `references/`, `_shared/` | What rules apply? | factory (stable) | 500–2k tokens |
| L4 | `output/`, artifacts | What am I working with? | product (per-run) | varies |

**Three primitives** compose all ICM forms:
- **Sequence**: numbered folders (`01_`, `02_`, ...); each stage's `output/` feeds the next stage's input.
- **Shelf**: a folder of same-shaped files, copied from one template (e.g., `records/`, `concepts/`).
- **Catalog**: a small routing file storing no content (`AGENTS.md`, `CONTEXT.md`, generated indexes).

Each step **ends at a check** where a person, script, or small model judges before proceeding. A check that isn't a person writes `check.md` beside the output: `pass` or `fail: <why>` on the first line.

---

## **ITEM 1: CONTEXT.md FOLDER-CONTRACT TEMPLATE**

### Root `CONTEXT.md` template (Pipeline form)
```markdown
# {Workspace name} - the pipeline

The flow in one line: {plan it, make it, check it, ship it, in your workspace's words}.

| Stage | Job |
|---|---|
| `01_{name}` | {five words} |
| `02_{name}` | {five words} |
| `03_{name}` | {five words} |

Each stage's own `CONTEXT.md` holds its inputs, outputs and check.

Factory (stable, every run): `_shared/{voice.md, rules.md, ...}`
Product (new each run): each stage's `output/`

Status is whatever exists: a stage is complete when its `output/` holds an artifact and any `check.md` there says pass. A placeholder that only keeps the empty folder in git does not count.
```

### Stage `CONTEXT.md` template (the control point)
```markdown
# {NN}_{stage-name} - {the job in five words}

One job: {the single thing this stage does}.

## Inputs
- Working (this run): `../{prev-stage-folder}/output/{file}` (the previous folder's real name; renumbering the pipeline means editing this path)
- Reference (every run): `../../_shared/{rules-file}.md`
- Reference (every run): `references/{stage-specific-guide}.md`
- Example (optional): `examples/` (one real input and one good output from a run worth matching)

Do NOT load: {anything an eager agent would wrongly pull in: other stages' references, prior runs, the whole `_shared/` folder}.

## Process
1. If an input is missing or empty, stop and say which.
2. {Transform, following the reference constraints. A step that is code names its command, run from the workspace root: Run `python _tools/{script}.py {args}`.}
3. {Hard limits worth restating: length, count, format.}

## Outputs
- `{artifact}.md` -> `output/`

{For a shelf of notes instead of a stage: the notes this folder holds and the sections each must carry, from `_meta/schema.md`.}

## Check
{Who or what checks, as one concrete act: a person reads it aloud / `_tools/{script}.py` confirms the totals / a small model answers {question}. A check that isn't a person writes `check.md` beside the output, first line `pass` or `fail: <why>`. Edit the output in place; the next stage reads whatever is here.}
```

**Key novelty**: The "Do NOT load" section explicitly gates irrelevant context; L2's "Inputs" is the **control surface** that makes context selection auditable rather than left to agent judgment. L3 reference paths are exact backticked paths to prevent duplication.

---

## **ITEM 2: ON-DISK CHECK VERDICTS (check.md)**

From `references/core.md`:

> "A check that isn't a person writes `check.md` beside the output, first line `pass` or `fail: <why>`; a fail stops the run there. The stop is the point: a wrong turn caught here is not amplified downstream."

**Rule (from SKILL.md invariant 6):**
> "Every step ends at a check (Horvitz, Shneiderman). Each output is a plain file a person can open, edit and save. Nothing moves on until it passes the check its stage names under `## Check`."

**Status detection** (from SKILL.md, the walk test):
> "Can you state status purely from what exists on disk, including any `check.md` verdicts?"

A workspace is queried by scanning `stages/*/output/` for files and any `check.md` verdicts. No external state; if a `check.md` does not exist or is unmarked, the step is in progress.

---

## **ITEM 3: FACTORY VS. PRODUCT NAMING + LINK-RESOLUTION DOCTOR CHECK**

### Factory/Product Split

From `references/core.md`:

> "L3 vs L4 is the factory/product split. L3 is the recipe (voice.md, design-system.md, schema.md); L4 is the ingredients and the dish (research-output.md, draft.md)."

**Convention**:
- **Factory** (stable, every run): `_shared/`, `_meta/`, `references/`, `_templates/`, `_tools/`
- **Product** (new each run): `stages/*/output/`, record folders, working artifacts
- **Underscore folders** sort to the top and are about the workspace, not of the work: `_shared/`, `_templates/`, `_tools/`, `_meta/`, `_archive/`

### One Home Per Fact (Core Library Rule)

From `references/core.md`:
> "One home per fact; a link beats a copy. Duplication is how structures rot."

### links.py: What It Validates

**Script location**: `scripts/links.py` (copy to `_tools/`; run from anywhere: `python -I _tools/links.py [ROOT] [--skip FOLDER ...] [--graph FILE]`)

**Validation checks** (from the script docstring and code):
1. **Markdown links**: `[text](path)` — must resolve to existing files
2. **Frontmatter paths**: `consumes:` / `produces:` fields — must be valid paths
3. **Import statements**: `@AGENTS.md` (one-line pointers) — must resolve
4. **Backticked input paths**: under `## Inputs` heading, in list items (`- `...`` syntax)
   - **Reference inputs** (marked "reference" or "every-run"): must exist
   - **Working inputs** (this run): pass if folder exists, even if the run hasn't created the file yet
5. **Skips**: `node_modules/`, `_archive/`, `_templates/`, `raw/`, fenced code blocks, web links (`http://...`), anchors (`#anchor`), `{placeholders}`

**Output** (exit 1 if broken):
```
path/to/file.md: missing/broken/path
path/to/file.md: input `backticked/path`
N files, M links and inputs checked, K broken
```

**Novel aspect**: It distinguishes **reference inputs** (strict: must exist) from **working inputs** (lenient: folder must exist, file may be next stage's output), encoding the data-flow assumption directly into validation.

---

## **ITEM 4: WALK-TEST ORIENTATION CHECKS**

From `SKILL.md`, the method's validation protocol:

> "Walk it cold, as an agent with no memory:
> 1. Open the root. Can you answer *where am I* and *where do I go for the current task* within the entry file plus at most two more reads?
> 2. Pick any working folder. Does its contract name exact input paths, the job, the output, and the check?
> 3. Can you state status purely from what exists on disk, including any `check.md` verdicts?
> 4. Is any routing file carrying content? Move it to a shelf; leave a pointer.
> 5. Is any fact stored in two places? Pick one home; link from the other.
> 6. Does `python -I _tools/links.py` pass (or, with no Python, does every link you follow resolve)? After a restructure, it shows every link and contract input inside the tree still resolves; consumers outside it are the owner's list from step 4.
> 7. Does one contract plus its inputs stay under about 8,000 tokens?
> 8. Is every broken invariant explained where it breaks?"

**Form-specific walks** (each form's reference adds its own test):

- **System map walk test** (from `references/system-map.md`):
  ```
  1. Open the subject's entry file. Is the map one hop away?
  2. Open `map/AGENTS.md`. Can it say what the colliding names mean without opening a card?
  3. Open one object card. Does it cite source, state the why, and give a first-order waterfall?
  4. From `effects/CONTEXT.md`, can it name what a stated change hits and what it does not?
  5. Follow one `See` link. Does it land on source, not another essay?
  6. Does the entry file, a hub and one card stay under about 8,000 tokens?
  ```

- **Bundle from sources walk test** (from `references/bundle-from-sources.md`):
  ```
  1. Open `AGENTS.md`. Can it say what artifacts exist and where to start?
  2. Open one plan. Can it list the spine and the speaker's best lines without opening a raw source?
  3. Do `quotes.py` and `links.py` pass, with no stub left in any `_index.md`?
  4. Open one concept. Does the unmarked paragraph say only what the quoted lines say? Anything beyond them sits under Note.
  5. Does any plan answer an Open item itself?
  6. Does one plan plus the concepts it names stay under about 8,000 tokens?
  ```

---

## **ITEM 5: ICM WORKSPACE SKILL — BUILD & RESTRUCTURE MODES**

### **Build Mode** (from SKILL.md, structured dialogue → workspace)

**Step 1: Extract structure from dialogue**
> "The structure is already in how the person describes the work: surface theirs, don't impose one. Ask, a few at a time:
> - What is the repeating unit of work? (an episode, a client, a report, a person, a team?)
> - Walk me through one run, start to finish. Where do you stop and check something before continuing?
> - What stays the same every run (voice, rules, brand, schema) vs. what is new every run?
> - What does "done" look like: what artifact leaves the workspace?
> - Who else touches this, and what do they need to find without asking you?"

**Their pauses become stage boundaries. Their "I always check X before Y" become checks. Their "it always has to sound like / follow Z" becomes factory reference material.**

**Step 2: Pick the form** (from `references/forms.md`):

| Form | Built from | Reach for it when |
|---|---|---|
| **Pipeline** | a sequence | the same steps run again, a deliverable each run |
| **Record library** | a shelf of records with a status line each | the unit is a record that accumulates (person, client, session) |
| **Knowledge bundle** | shelves of linked notes, often filled by a sequence from sources | the product is the knowledge: how someone thinks, or the ideas an artifact will be built from |
| **Context map** | shelves of teams, processes and data, linked by `consumes:` / `produces:` | the subject is an organization |
| **System map** | shelves of nouns and verbs plus an impact index, filled by a gated sequence | a tree later agents will edit |

**Step 3: Scaffold the smallest structure**
> "Copy starters from `assets/templates/` and the scripts you need from `scripts/` into `_tools/`. Do not create folders for stages that don't exist yet, empty "misc" buckets, or speculative depth. Three real stages beat seven imagined ones."

**Step 4: Write the contracts** (root `AGENTS.md`, each stage/shelf `CONTEXT.md`, inputs as exact backticked paths split into working vs reference)

**Step 5: Validate with the walk test**

### **Restructure Mode** (from SKILL.md, audit existing folder → safe migration)

**Safety protocol** (verbatim steps from SKILL.md):

> **Step 1. Inventory before touching.** List the tree. For each area note what it is, when it was last touched, and what refers to it. Never delete or move in this pass.

> **Step 2. Find the hidden form.** Ask the owner (or infer and confirm): what is the repeating unit here? Where does work enter and leave? The mess usually contains a real pipeline, library, or map that grew without a skeleton: extract it, don't replace it.

> **Step 3. Classify every file** into one of five roles:
> - **Catalog**: identity and routing (becomes or feeds `AGENTS.md` and index files; an existing `CLAUDE.md`, `GEMINI.md` or similar becomes a one-line pointer once its content has a home in `AGENTS.md` or a shelf, at step 6)
> - **Contract**: how a step works (becomes a `CONTEXT.md`)
> - **Factory**: stable reference (goes to `_shared/`)
> - **Product**: run-specific artifacts (goes to a stage's `output/` or a record folder)
> - **Dead**: stale, duplicated, or superseded (propose `_archive/`, never delete), and only once step 4 finds nothing that depends on it

> **Step 4. Find what points at each file before proposing a move.** Apparent disuse is not proof. Check links inside the workspace, sibling `../` paths, symlinks, and consumers outside it: other repos, configs, scheduled jobs, agent configs that hardcode a path. Nothing in the tree names the outside consumers, so ask the owner. A file with a live referrer is held, or moved only if every referrer is updated in the same change.

> **Step 5. Propose before moving.** Present the target tree and a migration map (old path, new path, role, referrers found). Get approval against step 4's findings. This is a check in a method built on checks: honor it.

> **Step 6. Migrate: copy, verify, then remove.** Confirm the workspace is tracked or backed up first. Before any copy or rename, check whether the destination already exists case-folded: on Windows and macOS, renaming a file to `CONTEXT.md` silently overwrites an existing `context.md`, and a file inventory will not show the collision; surface every hit at the approval gate. Copy to the new home, verify parity (file count and content hash; for zipped office formats, compare the unzipped content), then remove the original, leaving a link where anything referred to it. Write the entry file and contracts, and dedupe toward one home per fact. If the structure will be reused, keep the blank template apart from this filled-in deployment.

> **Step 7. Validate with the walk test.**

**Key safety features**:
- Steps 1 & 4 are **inquiry only**: never modify before understanding live referrers.
- Step 5 is an **explicit approval gate**: migration map presented, owner approves.
- Step 6 uses **copy-verify-remove**, not move: preserves audit trail and catches case-folding collisions on macOS/Windows.
- Each step is **gated by a check** before proceeding.

---

## **ENTRY.md ROOT ENTRY TEMPLATE** (Item 1 reference form)

```markdown
# {Workspace name}

{One sentence: what this workspace is and what leaves it.}

## Where things live

| Folder | What it holds |
|---|---|
| `stages/` | the pipeline, in execution order |
| `_shared/` | factory: rules and reference that never change per run |
| `_templates/` | blank starters: new work is a copy, not a blank page |
| `_tools/` | scripts the stages call; `links.py` checks every link and input path |
| `setup/` | one-time factory configuration |

## Route by what just happened

| If | Go to | Then stop at |
|---|---|---|
| starting a new run | [01_{name}](stages/01_{name}/CONTEXT.md) | the stage's check |
| {previous stage} passed its check | next numbered stage | the stage's check |
| asked for status | scan `stages/*/output/` and any `check.md` | report what exists |
| setting up for a new user | [questionnaire](setup/questionnaire.md) | answers written to `_shared/` |

## The one rule

Nothing moves to the next stage until the last one's check passes.
```

---

## **NOVEL TECHNIQUE: QUOTES VALIDATION (quotes.py)**

From `scripts/quotes.py` — checking quotes against raw transcripts:

> "A quote is `"verbatim line" (key position)` where
>   - key names a file in sources/raw/
>   - position a timestamp or range for transcripts (12:30, 1:02:15, 12:30-13:05), or a page or page range for documents (page 2, p2, pp 4-5)"

**Validation rules**:
1. Every quote must be found verbatim in its source, within one paragraph of its cited position.
2. Cuts (`...` inside a quote) are checked in order; each piece must appear.
3. **Negation safety**: a cut that drops a negation (`not`, `never`, `no`, ...) is an error — meaning can flip.
4. Keep-out phrases (from `_meta/keep-out.txt`) fail anywhere outside `sources/raw/` and `_meta/`, even in frontmatter and indexes.
5. Every bullet under "In their words" heading must carry a cited quote.

**Novel aspect**: It **enforces quote integrity by script**, catching both typos and meaning-flipping cuts automatically, not just by review. Paraphrases are not checked (reviewer's job); quotes are.

---

## **RECORD LIBRARY FORM** (Item 2 reference — Shelf pattern)

From `references/forms.md`, Record library structure:

```
workspace/
├─ AGENTS.md               identity + routing
├─ CONTEXT.md              the record shape and its lifecycle
├─ _shared/                factory: the method, rules, shared knowledge
├─ _templates/
│  └─ record-template/     the stamp: every record starts as a copy of this
├─ _tools/index.py
└─ records/
   ├─ _index.md            generated: one line per record, with its status
   ├─ acme-corp/           each record the same internal shape
   └─ jane-doe/
```

**Defining moves**:
> "A new record is a copy, not a blank page. The template *is* the schema.
> Each record states its own status in one line (`status:` in the frontmatter of the record's `CONTEXT.md`), and the statuses form a small lifecycle (`briefed → active → archived`). `records/_index.md` is generated from them: `python -I _tools/index.py records`.
> Naming convention doubles as an id scheme (`ht10-second-brain`: type + counter + slug).
> Records can recurse: each record may internally be a mini knowledge bundle or pipeline."

---

## **WHAT IS NOVEL VS. GENERIC FILLER**

**Genuinely novel** (borrowable techniques):
1. **L2 as control surface**: the stage's `CONTEXT.md` is the place where inputs are made **explicit and editable**, not hidden in a prompt. This is a design insight, not a template detail.
2. **Factory/product split baked into naming**: `_shared/` vs. `stages/*/output/` is not just organization; it's a **data-flow invariant** you can walk and reason about.
3. **One home per fact + links.py enforcement**: the rule is old; the script that **prevents drift** by failing broken links is the novelty.
4. **Quote integrity by script**: checking for negation-flipping cuts, verifying every quote against timestamps, enforcing in frontmatter — this is specific to knowledge bundles built from sources.
5. **Restructure step 4 (find referrers before moving)**: most tools move first, audit later. ICM queries first; it's a gate. The callout on Windows/macOS case-folding collisions is rare in tooling.
6. **Walk test as a **form's own validation protocol** — not a code test, but a cold-read protocol that any agent (or person) can run without knowledge of the workspace's internals.

**Generic filler** (standard wisdom):
- "Numbered folders for sequence" (Unix, Dijkstra)
- "Factory vs. product" (continuous delivery, 12-factor app)
- "Every step has a check" (Horvitz, Shneiderman)
- "Plain text, linkable, queryable" (Kernighan, Pike)
- "One function, one job" (Parnas)
- "Copy a template instead of blank page" (standard scaffolding)

---

## **RECORD LIBRARY & PIPELINE FORM SKELETONS**

### Pipeline form (from `references/forms.md`):

```
workspace/
├─ AGENTS.md               identity + routing table
├─ CONTEXT.md              the pipeline in one screen
├─ stages/
│  ├─ 01_research/   {CONTEXT.md, references/, output/}
│  ├─ 02_script/     {CONTEXT.md, references/, output/}
│  └─ 03_production/ {CONTEXT.md, references/, output/}
├─ _shared/                factory: voice.md, design-system.md
├─ _tools/                 scripts the stages call
└─ setup/questionnaire.md  configures the factory once
```

### Record Library form (from `references/forms.md`):

```
workspace/
├─ AGENTS.md               identity + routing
├─ CONTEXT.md              the record shape and its lifecycle
├─ _shared/                factory: the method, rules, shared knowledge
├─ _templates/
│  └─ record-template/     the stamp: every record starts as a copy of this
├─ _tools/index.py
└─ records/
   ├─ _index.md            generated: one line per record, with its status
   ├─ acme-corp/           each record the same internal shape
   └─ jane-doe/
```

---

## **SUMMARY: WHAT TO CHERRY-PICK**

| Approved Item | Cherry-pick | Adaptation notes |
|---|---|---|
| 1. CONTEXT.md folder-contract | The two templates + the "Do NOT load" gating pattern | Verbatim templates; the gating rule is the novelty |
| 2. check.md on-disk verdicts | Rule that checks write `pass` or `fail: <why>` to disk; status = what exists | Implement in harness: stage must write `check.md` to `output/` before proceeding |
| 3. factory/product + links resolver | Naming convention (`_shared/` vs. `output/`); links.py logic (reference strict, working lenient) | Reimplement `links.py` checks in harness doctor; skip the Python copy |
| 4. walk-test checks | The 8-step cold-read protocol (generic form) + each form's specific test | Implement as harness validation loop; a human or cold agent walks it |
| 5. Build/Restructure modes | Step sequences, Restructure step 4 (find referrers), step 5 (approve before move) | Use verbatim Restructure steps; build a harness workflow around them |

---

**End of research report.**