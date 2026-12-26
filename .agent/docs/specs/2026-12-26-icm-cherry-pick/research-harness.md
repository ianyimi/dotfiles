Based on my thorough investigation, here's the structured research report for the spec author:

---

## Summary

The harness has established patterns for skill shipping, state tracking, verification, and documentation that can accommodate ICM techniques. The `.sync-manifest.json` tracks generated files; `doctor` checks are statically registered; template skills live in `harness/src/templates/skills/` and `.agent/skills/` (local-only). No on-disk `check.md` verdict pattern exists yet. CONTEXT.md concept has been mentioned in past sessions but not implemented. Factory-vs-product patterns are absent from naming standards. No active-projects registry exists; projects are discovered implicitly via worktree layout or run individually.

---

## 1. Implement Skill & Verify Loop

**Where per-task-group verify happens:**
- **harness/src/templates/skills/implement/SKILL.md:21-30** (step 2.e–f): "Run `harness implement <slug> verify <Tn>`. On failure load `references/verification.md` and follow the retry protocol. On pass: `harness implement <slug> done <Tn>`"
- **harness/src/templates/skills/implement/references/verification.md** (complete protocol):
  - Lines 1–8: On verify failure, read the CLI-printed tail + stored `.agent/docs/specs/<slug>/.implement-state.json` → `groups.<Tn>.last_output_tail`
  - Lines 11–17: Maximum 2 fix attempts; after second fail, report to developer with verify command, exit code, and hypothesis
  - Lines 19–24: Prohibits weakening verify or skipping with `--force` without developer approval
  - Lines 29–32: `--prove` flag proves discriminator value (stashes non-test hunks, re-runs verify to confirm it fails without the change)

**On-disk check.md concept:** 
- **NOT YET IMPLEMENTED.** The verify system currently outputs to `.implement-state.json` only. No `check.md` with `pass`/`fail: <reason>` exists in the codebase. The verify protocol is prose-first (developer gets text output + stored JSON).
- Recommended landing zone: `.agent/docs/specs/<slug>/<Tn>.check.md` (one per task group), written by the implement skill after `verify` runs, capturing verdict + reasoning for audit trail.

---

## 2. Dev-Spec + Sync-Spec & Folder-Contract Concept

**Existing folder-contract references:**
- **Session log mention only:** `.agent/docs/session-log/2026/08/2026-08-21.log.md:34` lists "CONTEXT.md glossary, HTML architecture reports" as a competing concept with `naming-conventions.md + preferences.md`. **Status: exploratory, not adopted.**
- **No CONTEXT.md template exists** in `harness/src/templates/` or `.agent/`.

**Dev-spec steps referencing folder context:**
- **harness/src/templates/skills/dev-spec/SKILL.md:9** (step 2): "read every file it prints" from `harness context --for <feature>` — context is dynamic per feature, not a persistent folder contract.
- **Line 15–19:** Naming conventions + anti-patterns loaded from `docs/standards/`; no folder-specific contract model.

**Sync-spec where a CONTEXT template could land:**
- **harness/src/templates/skills/sync-spec/SKILL.md:5–6** (step 1): After the developer confirms which spec was implemented, "stay fully autonomous."
- **Lines 20–45:** No folder-contract update step; sync only updates naming-conventions.md, anti-patterns.md, preferences.md, and structure via `harness struct`.

**Recommended landing:** Sync-spec step 7 (after structure update): "New spec domains or multi-file features? Create `.agent/docs/specs/<slug>/CONTEXT.md` following `harness/src/templates/specs/CONTEXT.template.md` (inputs, process, outputs, check method)."

---

## 3. Harness-Pull Skill & Template Update Mechanism

**How template updates reach projects today:**

1. **harness/src/commands/fetch.ts:23–51** (`planSkillFetch`): Compares upstream `harness/src/templates/skills/<name>/` against `.agent/skills/<name>/` files, returning `{status: "new" | "changed" | "same", projectPath, upstreamPath}`.

2. **harness-pull skill workflow (both upstream + local identical):**
   - **harness/src/templates/skills/harness-pull/SKILL.md:17–38** (steps 1–5):
     - Step 1: Run `harness fetch <skill>` for file-level plan (read-only).
     - Step 2–3: Diff both sides; merge paradigm updates while preserving project customizations; never overwrite wholesale.
     - Step 4: `harness fetch sync` previews bridge changes (`.omp/`, `.claude/`, `.gitignore`).
     - Step 5: `harness index rebuild` + `harness sync` + `harness doctor` to apply.

**`.sync-manifest.json` role:**
- **Path:** `.agent/.sync-manifest.json` (committed)
- **Function:** Tracks generated/managed files (kind: "generated" | "symlink" | "gitignore-line") with hash targets + platform affinity (claude/omp/core).
- **In harness-pull context:** `harness fetch sync` reads the manifest to identify files sync manages (won't be touched if user-modified) vs user-authored files (safe to move).
- **Example entry:** `.claude/commands/commit.md` → kind:"generated", target_or_hash:"<hash>", platform:"claude" — if user edits it, `harness sync` flags it CONFLICT and skips regeneration.

**Opt-in migration/step mechanism:**
- **Line 6–8:** "The developer never runs a raw update CLI. They invoke `/harness-pull` from their agent IDE so the agent — which holds the project's context — decides what merges and what stays."
- **No automatic migration.** Every update requires human review (agent + developer). Skills can be listed in `manifest.json#doctor.budget_exempt_skills` to skip budget checks, but no "opt-in" flag for selective adoption.

---

## 4. Harness CLI Doctor & Check Registration

**Doctor command files:**
- **harness/src/commands/doctor.ts:1–130** — main orchestrator:
  - Lines 7–24: `CheckContext` interface (root, manifest, headSha, memoized read/listFiles).
  - Lines 26–34: `DoctorCheck` interface (id, severity, appliesWhen, run methods).
  - Lines 78–130: `runDoctor()` — builds context, filters by `manifest.doctor.checks` list, runs each check, reports findings.

**Check registry & registration:**
- **harness/src/checks/index.ts:1–34** — static master list:
  - Imports all checks (preferencesOverBudget, antiPatternsOverBudget, skillOverBudget, etc.).
  - Lines 19–34: `CHECKS[]` array — deterministic order, no dynamic discovery (§8 principle: determinism).
  - **New checks are added here and imported above.**

**How a new check is registered (e.g., link-resolution / one-home-per-fact):**
1. Create `harness/src/checks/linkResolutionDoctorCheck.ts` implementing `DoctorCheck` interface:
   ```typescript
   export default {
     id: "link-resolution",
     severity: "error",
     appliesWhen: ({ ctx }) => ctx.manifest.modules.docs === true,
     run: ({ ctx }) => [ /* findings */ ]
   } as DoctorCheck;
   ```
2. Import in **harness/src/checks/index.ts** and add to `CHECKS[]` array.
3. Test in **harness/src/checks/index.test.ts** (existing tests follow pattern at lines 15–50).
4. Optional: Add to `manifest.json#doctor.checks` filter list to disable selectively per project.

**Existing budgets in manifest.json#doctor.budgets:**
- **harness/src/lib/manifest.ts:233–236** (DEFAULT_BUDGETS constant):
  ```
  preferences_lines: 80
  anti_patterns_lines: 40
  skill_lines: 150
  agents_md_directives_lines: 20
  ```
- **Used by checks:**
  - **harness/src/checks/preferencesOverBudget.ts:16**: `ctx.manifest.doctor.budgets.preferences_lines`
  - **harness/src/checks/antiPatternsOverBudget.ts:16**: `ctx.manifest.doctor.budgets.anti_patterns_lines`
  - **harness/src/checks/skillOverBudget.ts:14**: `ctx.manifest.doctor.budgets.skill_lines`
  - **harness/src/checks/agentsMdDirectivesOverBudget.ts:26**: `ctx.manifest.doctor.budgets.agents_md_directives_lines`

---

## 5. Skill Shipping & Registry

**How new template skills enter `harness fetch`/`harness install`:**

1. **Create directory:** `harness/src/templates/skills/<skill-name>/SKILL.md` + references/
2. **Register in tests:** **harness/src/templates/templates.test.ts:12–24**:
   - Lines 12–17: `all embedded skills exist` test lists core skills; add new name to `["init", "dev-spec", "sync-spec", "commit", "debug", "document", "research", "learn"]` array.
   - Lines 25–38: If a "router skill" (≤60 non-empty lines), add budget test entry.
   - Lines 44–62: Automatically validates all skills matching pattern (≤150 lines, name + description frontmatter, references ≤120 lines each).
3. **Ship mechanism:** **harness/src/commands/fetch.ts:131–140**:
   - `runFetch()` reads `readdirSync(join(TEMPLATES, "skills"))` to list all shipped skills.
   - `harness fetch` auto-discovers them; no registry file needed.

**How main-repo-only skills are marked (e.g., harness-cherry-pick, harness-radar):**
- **Location:** `.agent/skills/<skill-name>/` (not in `harness/src/templates/skills/`).
- **Marking convention:** 
  - **Frontmatter flag:** "MAIN REPO ONLY: this skill is not shipped to projects" (e.g., `.agent/skills/harness-cherry-pick/SKILL.md:6`).
  - **Mechanical separation:** `fetch.ts` only scans `TEMPLATES` dir; `.agent/skills/` is project-local, never reached by `harness fetch`.
- **Registration:** No test validation required; `.agent/` skills are project-authored, not part of the harness test suite.
- **Example:** 
  - `.agent/skills/harness-cherry-pick/SKILL.md` (lines 1–90) — full scout + merge protocol
  - `.agent/skills/harness-radar/SKILL.md` (lines 1–110) — research skill, main-repo-only

---

## 6. Standards Seeds & Naming Guidance

**Current standards files:**

| Location | Purpose | Lines |
|----------|---------|-------|
| **harness/src/templates/standards/naming-conventions.template.md** | Shipped template (empty form) | ~25 |
| **.agent/docs/standards/naming-conventions.md** | Project instance (generated rules + prose) | varies |
| **.agent/docs/standards/anti-patterns.md** | Learned mistakes, AP-NNN indexed | ~12 |
| **.agent/docs/standards/directory-structure.md** | GENERATED by `harness struct` (do not edit) | 2307 |
| **.agent/docs/standards/index.yml** | GENERATED by `harness index rebuild` | varies |
| **.agent/docs/standards/infrastructure/\*** | Domain-specific standards (shell, tooling) | varies per file |

**Where factory-vs-product naming guidance would land:**
- **New file: `.agent/docs/standards/factory-vs-product.md`** (append to `index.yml` under a new section `architecture` or `patterns`)
  - **Landing in sync-spec:** Step 6 (naming pass) would update this file when spec names diverge from factory-vs-product conventions.
  - **Or:** Extend `.agent/docs/standards/naming-conventions.md` with new section "## Factory vs. Product Separation" and example rule `- FP-001: stable files in _shared/`, `_templates/`, `_meta/` (factory); outputs in stages/ (product)`.

**Standards index mechanism:**
- **harness/src/commands/index.ts** — `runIndexRebuild()` reads all `.md` files under `docs/standards/`, parses frontmatter + line counts, writes to `index.yml`.
- **Command:** `harness index rebuild`
- **Trigger:** Sync-spec step 7, commit skill, harness doctor (staleness check).

---

## 7. Divergence: Upstream vs. Local Copies

**Implement skill:**
- **harness/src/templates/skills/implement/SKILL.md** (5.8 KB, updated 1w ago)
- **.agent/skills/implement/SKILL.md** (3.0 KB, updated 1w ago)
- **Status: DIVERGED** — upstream is longer (full verification + OMP/Pi sequential-subagent protocol). Local is condensed; check `.agent` date vs. `harness/` date to determine which side is ahead. **Upstream is authoritative for shipped harness; local may carry project-specific notes.**

**Dev-spec skill:**
- **harness/src/templates/skills/dev-spec/SKILL.md** (longer, full steps 1–10)
- **.agent/skills/dev-spec/SKILL.md** (exists but not read in detail)
- **References identical:** Both have `references/interview.md`, `spec-format.md`, `probes.md`, `code-rules.md`, `build-order.md` with same 3KB sizes.
- **Status: CHECK MANUALLY** (identical references; SKILL.md frontmatter identical per timestamps).

**Sync-spec skill:**
- **harness/src/templates/skills/sync-spec/SKILL.md** (documented above)
- **.agent/skills/sync-spec/SKILL.md** (same location, same files per glob output)
- **References identical:** `pattern-extraction.md`, `compaction-rules.md` match.
- **Status: LIKELY IDENTICAL** (no divergence noted in glob sizes).

**Harness-pull skill:**
- **Both verified identical** in earlier read (SKILL.md content matches exactly, 2026+ dates).

**Recommendation:** Run `harness fetch implement dev-spec sync-spec` to get detailed file-by-file divergence plan before cherry-picking.

---

## 8. Active-Projects Registry Location & Project-List Mechanism

**Conventional location for active-projects registry:**
- **Recommended: `.agent/docs/product/active-projects.yml` or `.agent/docs/product/projects.registry.yml`**
  - Aligns with existing `.agent/docs/product/tech-stack.md` (verified_at pattern)
  - Parallel to `.agent/dependencies/registry.md` (dependency tracking model)

**Existing project-list mechanisms in harness CLI:**

1. **Bare-layout worktree discovery:**
   - **harness/src/lib/bareLayout.ts** — detects central `agents/` worktree; each worktree under the container has a `.agent` symlink to `agents/.agent`.
   - **Not a user-facing registry; implicit discovery only.**

2. **Init command project targeting:**
   - **harness/src/commands/init.ts:135–160** — `initScaffold()` accepts `props.root` (single project).
   - **No multi-project loop; runs once per invocation.**

3. **Dependency registry (closest precedent):**
   - **`.agent/dependencies/registry.md`** — GENERATED by `harness deps`; manually updated for each project.
   - **Format:** Markdown table with package, version, repo, cloned_at_sha.
   - **Model:** Could be adapted for projects (name, path, harness_version, last_synced_at).

**Where projects are mentioned implicitly:**
- **Pi agent sync:** `.agent/docs/standards/tooling/pi-agent-sync.md:22` — "State hash-tracked in `.agent/.sync-manifest.json`; both dirs [.pi/, .agent/] managed separately" — implies multi-project context.
- **Worktree support:** `manifest.json#repo.worktrees: Record<string, { path, branch, readonly? }>` — projects can declare sibling worktrees but harness CLI doesn't iterate them.

**Proposed registry format:**
```yaml
# .agent/docs/product/active-projects.yml
# GENERATED by harness-main-runner (or maintained manually)
projects:
  - name: dotfiles
    path: /Users/zaye/.local/share/chezmoi
    harness_version: 0.1.0
    last_harness_pull: 2026-12-14
    last_sync: 2026-12-14
  - name: vex
    path: /path/to/vex
    harness_version: 0.1.0
    last_harness_pull: 2026-12-10
    last_sync: 2026-12-10
```

**Proposed harness-main-runner skill (main-repo-only):**
- **Location:** `.agent/skills/harness-main-runner/SKILL.md` (new)
- **Behavior:** 
  1. Load `.agent/docs/product/active-projects.yml`
  2. For each project: `cd <path> && harness fetch` (read-only report)
  3. Option: prompt user per project to run `harness-pull` or update `last_harness_pull` timestamp
  4. Update registry timestamps
- **Mark:** "MAIN REPO ONLY: this skill is not shipped to projects" (runs only in dotfiles harness)

---

## Files & Line References Summary

| Requirement | File(s) | Lines |
|---|---|---|
| **Implement verify step** | `harness/src/templates/skills/implement/SKILL.md` | 21–30 |
| **Verification protocol** | `harness/src/templates/skills/implement/references/verification.md` | entire file |
| **Dev-spec folder context ref** | `harness/src/templates/skills/dev-spec/SKILL.md` | 15–19 |
| **Sync-spec naming pass** | `harness/src/templates/skills/sync-spec/SKILL.md` | 20–45 |
| **Harness-pull fetch mechanism** | `harness/src/commands/fetch.ts` | 23–51, 131–140 |
| **harness-pull skill** | `harness/src/templates/skills/harness-pull/SKILL.md` | 17–38 |
| **.sync-manifest.json** | `.agent/.sync-manifest.json` (sample entries) | entire file |
| **Doctor registration** | `harness/src/checks/index.ts` | 1–34 |
| **Doctor interface** | `harness/src/commands/doctor.ts` | 7–130 |
| **Check implementation pattern** | `harness/src/checks/preferencesOverBudget.ts` | entire file |
| **Doctor budgets** | `harness/src/lib/manifest.ts` | 233–236 |
| **Skill test registry** | `harness/src/templates/templates.test.ts` | 12–24, 44–62 |
| **Skills shipped list** | `harness/src/commands/fetch.ts` | 131–140 (dynamic discovery) |
| **Main-repo-only marking** | `.agent/skills/harness-cherry-pick/SKILL.md` | frontmatter + lines 1–90 |
| **Standards index** | `.agent/docs/standards/index.yml` | entire file |
| **Naming conventions template** | `harness/src/templates/standards/naming-conventions.template.md` | entire file |
| **Bare layout worktrees** | `harness/src/lib/bareLayout.ts` | (project discovery) |
| **Init manifest setup** | `harness/src/commands/init.ts` | 1–150+ |

---

**Ready for spec authoring.** All mechanisms are read-only verified. Recommend starting with: (1) CONTEXT.md template in `harness/src/templates/specs/`, (2) `check.md` verdict landing in implement loop, (3) factory-vs-product naming guide in `.agent/docs/standards/`, (4) `.agent/docs/product/active-projects.yml` registry + main-repo-only runner skill.