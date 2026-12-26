---
status: draft
spec_id: 2026-12-26-icm-cherry-pick
touches:
  - harness/src/checks/brokenLinks.*
  - harness/src/checks/index.ts
  - harness/src/commands/implement.*
  - harness/src/templates/skills/icm-workspace/**
  - harness/src/templates/skills/implement/**
  - harness/src/templates/templates.test.ts
  - .agent/skills/icm-workspace/**
  - .agent/skills/implement/SKILL.md
  - .agent/skills/harness-rollout/**
  - .agent/docs/product/active-projects.yml
  - .agent/docs/harness-changelog.md
prompt_version: 1
---

# 2026-12-26-icm-cherry-pick — Spec

## Overview

Cherry-pick four techniques from RinDig/icm-architect (MIT, Van Clief & McDermott,
arXiv:2603.16021) into the upstream harness, plus two skills. The harness already embodies
most ICM invariants (routing entry file, budgets, on-disk state, doctor-as-walk-test); this
spec adopts the four it lacks — link-resolution checking, on-disk check verdicts, the
folder-contract/walk-test protocol, and factory-vs-product framing — and ships ICM's
Build/Restructure capability as a new template skill so any project can run business
workspaces (record libraries, pipelines) inside the existing workflow. A main-repo-only
rollout skill fans updates across the developer's active projects.

## Design Decisions

1. Reimplement `links.py` as a TypeScript doctor check — the harness is Bun/TS; no Python
   runtime dependency, and doctor is already the scripted walk test.
2. `check.md` verdicts are written by the CLI inside `harness implement verify`, never by
   agent prose — one deterministic writer, verdicts exist on fail as well as pass.
3. Workspace file templates ship as fenced blocks in one reference file, not an asset
   tree — the skill budget machinery (≤150/≤120 lines) then validates them like any skill.
4. Factory-vs-product naming is taught inside the icm-workspace skill, not a new standards
   file — a second convention beside naming standards is prohibited.
5. `harness-rollout` and the registry are main-repo-only (`.agent/skills/`, mechanically
   outside `harness fetch`) — the project roster is developer-private.
6. Project-data migration is opt-in per project behind ICM's own approval gate — outside
   referrers (configs, jobs, other repos) are invisible to the tree; the owner is the gate.

Rejected (recorded so the next cherry-pick doesn't re-litigate):

- R1. Numbered-stage restructure of `.agent/docs/` — paradigm, not technique; `harness
  state`/`struct` already carry status and structure.
- R2. The ~8k-token per-step budget rule — doctor budgets already encode it, calibrated.
- R3. `quotes.py` quote-integrity checking — knowledge-bundle-specific; adopt on demand.
- R4. Vendoring ICM files wholesale — every adopted line is rewritten in harness voice;
  verbatim only where phrasing is the technique (referrer gate, copy-verify-remove,
  case-folding warning).

## Out of Scope

- Restructuring source trees of code projects (vexcms `src/` etc.) — ICM applies to the
  docs/process layer; code layout belongs to language/framework conventions.
- Automatic data migration during harness-pull.
- Shipping harness-rollout or the registry to projects.
- Multi-user sharing/permission layers (Drive, platform ACLs).

## Edge cases

- broken-links: example links inside fenced code blocks must not be flagged (the wrong
  implementation regex-scans the whole file); the colocated test pins a fenced-block case.
- broken-links: `file.md#heading` resolves on the file part; `#anchor`-only, `http(s)`,
  and `mailto:` links are skipped.
- check.md: written on FAIL as well as pass (the wrong implementation only writes on
  success, losing the audit trail exactly when it matters); re-runs overwrite.
- check.md: verdict filename derives from the validated group id (`T\d+`), never raw input.
- rollout: a missing project path or failed project records and continues — one bad
  registry entry must not block later projects.
- rollout bootstrap: tmuxinator roots without a `.agent/` install (`~/Downloads`,
  Obsidian vaults) appear in the pick list unselected, never pre-selected; duplicate
  roots across yml files collapse to one candidate.
- rollout bootstrap: the shipped registry is `projects: []` — non-empty would suppress
  the first-run prompt forever; the Verify grep matches the `projects:` key either way.
- restructure mode: on macOS/Windows a rename to `CONTEXT.md` silently overwrites an
  existing `context.md`; the protocol surfaces case-folded collisions at the approval gate.
- mirror step: forgetting `references/` leaves dangling pointers in the mirrored SKILL.md —
  Step 1's broken-links check fails on it (`harness doctor`).

## Implementation

### Step 1 — Doctor check: broken-links
Why: ICM invariant 8 (one home per fact, every link resolves) is the scriptable half of
the walk test; today nothing catches a dangling relative link in `.agent/docs/` or
`.agent/skills/`.

- [ ] `harness/src/checks/brokenLinks.ts` — new file [agent]

Matches the `DoctorCheck` interface (`harness/src/commands/doctor.ts`):

```ts
export interface DoctorCheck {
  id: string;
  severity: "error" | "warn" | "info";
  appliesWhen(props: { ctx: CheckContext }): boolean;
  run(props: { ctx: CheckContext }): CheckFinding[];
}
```

```ts
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { DoctorCheck } from "../commands/doctor.ts";
import { walk } from "../lib/fsx.ts";
import { P } from "../lib/paths.ts";

/** Link targets the project generates rather than authors — never checked for existence. */
const GENERATED_BASENAMES = new Set(["directory-structure.md", "index.yml"]);
const LINK_RE = /\[[^\]]*\]\(([^)]+)\)/g;

/**
 * Blanks out fenced code blocks (``` … ```) so example links inside them are never
 * flagged. Keeps the same line count so offsets stay meaningful for callers.
 *
 * @param props.text - Raw markdown.
 * @returns Text with fenced-block lines replaced by empty lines.
 */
function stripFencedBlocks(props: { text: string }): string {
  const lines = props.text.split("\n");
  const kept: string[] = [];
  let inFence = false;
  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      inFence = !inFence;
      kept.push("");
      continue;
    }
    kept.push(inFence ? "" : line);
  }
  return kept.join("\n");
}

/**
 * Pulls out relative link targets worth resolving: drops http(s)/mailto links, pure
 * anchor links (`#section`), other URL schemes (`omp://`, `local://`, …), and links to
 * known-generated files.
 *
 * @param props.text - Markdown with fenced blocks already stripped.
 * @returns Href strings (anchor fragment removed) that should resolve on disk.
 */
function extractCheckableLinks(props: { text: string }): string[] {
  const hrefs: string[] = [];
  for (const match of props.text.matchAll(LINK_RE)) {
    const href = (match[1] ?? "").trim();
    if (href === "" || href.startsWith("#")) continue;
    if (/^[a-z][a-z0-9+.-]*:/i.test(href)) continue; // any URL scheme, not just http/mailto
    const withoutAnchor = href.split("#")[0] as string;
    if (withoutAnchor === "") continue;
    const base = withoutAnchor.split("/").pop() ?? "";
    if (GENERATED_BASENAMES.has(base)) continue;
    hrefs.push(withoutAnchor);
  }
  return hrefs;
}

/** Dangling relative markdown links under .agent/docs and .agent/skills → warn (ICM invariant 8). */
const check: DoctorCheck = {
  id: "broken-links",
  severity: "warn",
  appliesWhen: () => true,
  run: ({ ctx }) => {
    const findings = [];
    for (const dir of [P.docs, P.skills]) {
      const abs = join(ctx.root, dir);
      if (!existsSync(abs)) continue;
      for (const relFile of walk({ root: abs, prune: ["_archive"] })) {
        if (!relFile.endsWith(".md")) continue;
        const file = `${dir}/${relFile}`;
        const text = readFileSync(join(ctx.root, file), "utf8");
        const clean = stripFencedBlocks({ text });
        for (const href of extractCheckableLinks({ text: clean })) {
          const targetAbs = resolve(dirname(join(ctx.root, file)), href);
          if (!existsSync(targetAbs)) {
            findings.push({ message: `${file}: broken link to ${href}`, hint: "fix or remove the link" });
          }
        }
      }
    }
    return findings;
  },
};
export default check;
```

- [ ] `harness/src/checks/brokenLinks.test.ts` — colocated [agent]

```ts
import { describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { mkTmpProject, rmProject, runCli } from "../../test/helpers.ts";

const findings = (stdout: string) =>
  (JSON.parse(stdout) as Array<{ id?: string; level: string; message: string }>).filter(
    (i) => i.id === "broken-links" && i.level !== "ok",
  );

describe("broken-links check", () => {
  test("flags a dangling relative link; fenced-block, anchor-only, and http links are ignored", async () => {
    const dir = mkTmpProject({ fixture: "initialized" });
    mkdirSync(join(dir, ".agent/docs/notes"), { recursive: true });
    writeFileSync(
      join(dir, ".agent/docs/notes/a.md"),
      [
        "# Notes",
        "",
        "See [missing](./ghost.md) for details.",
        "",
        "Also see [#section](#section) and [site](https://example.com).",
        "",
        "```md",
        "[fenced](./also-ghost.md)",
        "```",
        "",
      ].join("\n"),
    );
    const f = findings((await runCli({ argv: ["doctor", "--json"], cwd: dir })).stdout);
    expect(f).toEqual([
      {
        level: "warn",
        id: "broken-links",
        message: ".agent/docs/notes/a.md: broken link to ./ghost.md",
        hint: "fix or remove the link",
      },
    ]);
    rmProject({ dir });
  });

  test("a link that resolves to a real file → no findings", async () => {
    const dir = mkTmpProject({ fixture: "initialized" });
    mkdirSync(join(dir, ".agent/docs/notes"), { recursive: true });
    writeFileSync(join(dir, ".agent/docs/notes/target.md"), "# Target\n");
    writeFileSync(join(dir, ".agent/docs/notes/a.md"), "See [target](./target.md).\n");
    expect(findings((await runCli({ argv: ["doctor", "--json"], cwd: dir })).stdout)).toEqual([]);
    rmProject({ dir });
  });
});
```

- [ ] `harness/src/checks/index.ts` — register check [agent]

```diff
 import agentsMdDirectivesOverBudget from "./agentsMdDirectivesOverBudget.ts";
 import antiPatternsOverBudget from "./antiPatternsOverBudget.ts";
+import brokenLinks from "./brokenLinks.ts";
 import contextCoverage from "./contextCoverage.ts";
@@
 export const CHECKS: DoctorCheck[] = [
   preferencesOverBudget,
   antiPatternsOverBudget,
   skillOverBudget,
   agentsMdDirectivesOverBudget,
   staleCommands,
   stalePackages,
   openSpecsStale,
   decisionsInconsistent,
   namingViolations,
   structureStale,
   indexStale,
   envVarsUndocumented,
   shimsStale,
   contextRulesStale,
   staleDependencies,
   contextCoverage,
   worktreeAgentCentral,
+  brokenLinks,
 ];
```

(Insert the `brokenLinks` import alphabetically between `antiPatternsOverBudget` and
`contextCoverage`; append `brokenLinks` as the last entry in `CHECKS`, matching the
registry's append-only convention noted in its header comment.)

Done when: the naive wrong implementation checks `existsSync` against the raw href
without stripping fenced code blocks or resolving relative to the *linking file's*
directory (e.g. resolving against `ctx.root` instead) — it either flags the fenced-block
example link as broken (false positive) or fails to flag `./ghost.md` from a nested file
because it checked `.agent/docs/ghost.md` instead of `.agent/docs/notes/ghost.md`. The
colocated test's exact fixture structure (link inside `notes/`, fenced example in the
same file) fails under that implementation.
Verify: cd harness && bun test src/checks/brokenLinks.test.ts

### Step 2 — Implement loop: on-disk check verdicts
Why: ICM invariant 6 — status lives on disk; a verdict file beside the spec makes every
task-group verification auditable after the session, and a `fail:` file is the stop.

- [ ] `harness/src/commands/implement.ts` [agent] — add a `writeCheckVerdict` helper and call
  it from the two `implementVerify` exit points that are NOT `--prove` and NOT the manual-skip
  path (the pass/fail write only happens once the group actually ran or was confirmed, mirroring
  the existing `loaded.state.groups[group.id]` writes right above each `return`).

  Anchor 1 — the manual-confirmed pass, `recordManualPass` (implement.ts:323–336):
  ```ts
  const recordManualPass = (): number => {
    const prev = loaded.state.groups[group.id];
    loaded.state.groups[group.id] = {
      attempts: (prev?.attempts ?? 0) + 1,
      last_result: "pass",
      last_exit_code: null,
      last_output_tail: [],
      ...(prev?.forced !== undefined ? { forced: prev.forced } : {}),
    };
    loaded.state.updated = now;
    saveImplementState({ specDir: loaded.specDir, state: loaded.state });
    props.stdout(`${group.id} verify: manual — confirmed`);
    return EXIT.OK;
  };
  ```

  Anchor 2 — the real command run, pass/fail branch (implement.ts:376–393):
  ```ts
  const prev = loaded.state.groups[group.id];
  loaded.state.groups[group.id] = {
    attempts: (prev?.attempts ?? 0) + 1,
    last_result: pass ? "pass" : "fail",
    last_exit_code: exitCode,
    last_output_tail: tail,
    ...(prev?.forced !== undefined ? { forced: prev.forced } : {}),
  };
  loaded.state.updated = now;
  saveImplementState({ specDir: loaded.specDir, state: loaded.state });

  for (const line of tail) props.stdout(line);
  if (pass) {
    props.stdout(`${group.id} verify: pass`);
    return EXIT.OK;
  }
  props.stdout(`${group.id} verify: FAIL (exit ${exitCode}) — done is blocked until verify passes`);
  return EXIT.FINDINGS;
  ```

  New helper, placed next to `gitErrorDetail` (after implement.ts:207, before the
  `implementVerify` JSDoc at implement.ts:209):
  ```ts
  /**
   * Writes the on-disk check verdict beside the spec: `.agent/docs/specs/<slug>/checks/<Tn>.check.md`.
   * First line is `pass` or `fail: <reason>`, then the command that ran, its exit code, and the
   * output tail — the audit trail a person can open without re-running anything. Overwrites on
   * every call: only the latest verdict for a group matters (ICM invariant 6, status lives on
   * disk). `writeFileAtomic` creates the `checks/` directory as needed.
   *
   * @param props.specDir - The spec's directory (`loaded.specDir`).
   * @param props.groupId - Group id, e.g. "T1".
   * @param props.pass - Whether the check passed.
   * @param props.reason - Required when `pass` is false; becomes the `fail: <reason>` first line.
   * @param props.command - The command string shown to the developer (or "manual" for a
   *   confirmed manual group).
   * @param props.exitCode - The process exit code, or `null` for manual/no-command verdicts.
   * @param props.tail - Output tail lines (empty for manual groups).
   */
  function writeCheckVerdict(props: {
    specDir: string;
    groupId: string;
    pass: boolean;
    reason?: string;
    command: string;
    exitCode: number | null;
    tail: string[];
  }): void {
    const verdictLine = props.pass ? "pass" : `fail: ${props.reason ?? "verify failed"}`;
    const lines = [
      verdictLine,
      "",
      `Command: ${props.command}`,
      `Exit code: ${props.exitCode === null ? "n/a" : props.exitCode}`,
      "",
      "Output tail:",
      ...(props.tail.length > 0 ? props.tail : ["(none)"]),
    ];
    writeFileAtomic({
      path: join(props.specDir, "checks", `${props.groupId}.check.md`),
      content: `${lines.join("\n")}\n`,
    });
  }
  ```

  Call site 1 (inside `recordManualPass`, right before `return EXIT.OK;`):
  ```ts
    writeCheckVerdict({ specDir: loaded.specDir, groupId: group.id, pass: true, command: "manual", exitCode: null, tail: [] });
    props.stdout(`${group.id} verify: manual — confirmed`);
    return EXIT.OK;
  };
  ```

  Call site 2 (replacing the `for (const line of tail) …` block through both returns):
  ```ts
  for (const line of tail) props.stdout(line);
  if (pass) {
    writeCheckVerdict({ specDir: loaded.specDir, groupId: group.id, pass: true, command: shown, exitCode, tail });
    props.stdout(`${group.id} verify: pass`);
    return EXIT.OK;
  }
  writeCheckVerdict({
    specDir: loaded.specDir,
    groupId: group.id,
    pass: false,
    reason: `exit ${exitCode}`,
    command: shown,
    exitCode,
    tail,
  });
  props.stdout(`${group.id} verify: FAIL (exit ${exitCode}) — done is blocked until verify passes`);
  return EXIT.FINDINGS;
  ```
  Note: `shown` is already computed above call site 2 at implement.ts:347
  (`const shown = parsed.commands.length > 0 ? parsed.commands.join(" && ") : "(no shell command found — manual check only)";`) —
  reuse it rather than recomputing.

- [ ] `harness/src/commands/implement.test.ts` [agent] — add a new `describe` block after the
  existing `"implement verify + done — full loop"` block (implement.test.ts:86–162), following
  the same `setup()` / `readState` / `runCli` pattern used throughout the file:
  ```ts
  describe("implement verify — on-disk check verdict (ICM invariant 6)", () => {
    const checkPath = (specDir: string, groupId: string) => join(specDir, "checks", `${groupId}.check.md`);

    test("pass writes checks/T1.check.md with pass + command + exit code + tail", async () => {
      const { dir, specDir } = setup();
      const v = await runCli({ argv: ["implement", "demo-feature", "verify", "T1"], cwd: dir });
      expect(v.code).toBe(0);
      const verdict = readFileSync(checkPath(specDir, "T1"), "utf8");
      expect(verdict.split("\n")[0]).toBe("pass");
      expect(verdict).toContain('Command: bun -e "console.log(\'t1 ok\')"');
      expect(verdict).toContain("Exit code: 0");
      expect(verdict).toContain("t1 ok");
      rmProject({ dir });
    });

    test("fail writes checks/T1.check.md with fail: <reason> first line", async () => {
      const { dir, specDir } = setup();
      writeFileSync(tasksPath(specDir), DEMO_SPEC_TASKS.replace(`bun -e "console.log('t1 ok')"`, `bun -e "process.exit(1)"`));
      const v = await runCli({ argv: ["implement", "demo-feature", "verify", "T1"], cwd: dir });
      expect(v.code).toBe(1);
      const verdict = readFileSync(checkPath(specDir, "T1"), "utf8");
      expect(verdict.split("\n")[0]).toBe("fail: exit 1");
      expect(verdict).toContain("Exit code: 1");
      rmProject({ dir });
    });

    test("re-run overwrites the verdict file instead of appending", async () => {
      const { dir, specDir } = setup();
      writeFileSync(tasksPath(specDir), DEMO_SPEC_TASKS.replace(`bun -e "console.log('t1 ok')"`, `bun -e "process.exit(1)"`));
      await runCli({ argv: ["implement", "demo-feature", "verify", "T1"], cwd: dir });
      expect(readFileSync(checkPath(specDir, "T1"), "utf8").split("\n")[0]).toBe("fail: exit 1");
      writeFileSync(tasksPath(specDir), DEMO_SPEC_TASKS);
      await runCli({ argv: ["implement", "demo-feature", "verify", "T1"], cwd: dir });
      const verdict = readFileSync(checkPath(specDir, "T1"), "utf8");
      expect(verdict.split("\n")[0]).toBe("pass");
      rmProject({ dir });
    });

    test("manual group confirmed writes checks/T3.check.md with pass, command manual", async () => {
      const { dir, specDir } = setup();
      await runCli({ argv: ["implement", "demo-feature", "verify", "T3", "--confirmed"], cwd: dir });
      const verdict = readFileSync(checkPath(specDir, "T3"), "utf8");
      expect(verdict.split("\n")[0]).toBe("pass");
      expect(verdict).toContain("Command: manual");
      rmProject({ dir });
    });
  });
  ```

- [ ] `harness/src/templates/skills/implement/SKILL.md` [agent] — append one sentence to step
  2.e (SKILL.md:33–34), naming the verdict file as the audit trail. Anchor (quote the exact
  surrounding lines to locate the edit):
  ```
     b. Explore the current codebase state, especially files written by prior groups.
     c. Implement every step in order, following the spec exactly. All names must follow
        naming-conventions.md. Change only what the step requires — every hunk must trace
        to a spec step or edge case (R-8). Never deviate from the spec without asking.
     d. Steps tagged `[dev]` are the developer's: never write them — stop, say exactly what to
        implement, and wait for confirmation before continuing.
     e. Run `harness implement <slug> verify <Tn>`. On failure load
        `references/verification.md` and follow the retry protocol.
     f. On pass: `harness implement <slug> done <Tn>`, then continue to the next group.
  ```
  New text for step e (full replacement line, same list position):
  ```
     e. Run `harness implement <slug> verify <Tn>`. It writes
        `.agent/docs/specs/<slug>/checks/<Tn>.check.md` — `pass` or `fail: <reason>` on the
        first line, the audit trail for this group's check, overwritten on every re-run. On
        failure load `references/verification.md` and follow the retry protocol.
  ```

- [ ] `harness/src/templates/skills/implement/references/verification.md` [agent] — add the
  verdict file as the first line a developer or agent reads on failure. Anchor
  (verification.md:1–5, quoted in full):
  ```
  # Verification Protocol

  ## On `verify <Tn>` failure
  1. Read the failure tail the CLI printed (also stored in
     `.agent/docs/specs/<slug>/.implement-state.json` → `groups.<Tn>.last_output_tail`).
  ```
  New text for item 1 (full replacement, same list position):
  ```
  1. Read the failure tail the CLI printed — the same text is in
     `.agent/docs/specs/<slug>/checks/<Tn>.check.md` (first line `fail: <reason>`, then the
     command, exit code, and tail) and in `.implement-state.json` →
     `groups.<Tn>.last_output_tail`. The `.check.md` file is the one safe to open after the
     session ends: it is the on-disk verdict, not transient stdout.
  ```

- [ ] `.agent/skills/implement/SKILL.md` [agent] — same mention, ported onto the local
  (diverged, shorter) copy. Anchor (SKILL.md:33–35, quoted in full — note this copy has no
  OMP/Pi sequential-subagent block, so "step e" sits at the same line numbers as upstream
  before divergence):
  ```
     e. Run `harness implement <slug> verify <Tn>`. On failure load
        `references/verification.md` and follow the retry protocol.
     f. On pass: `harness implement <slug> done <Tn>`, then continue to the next group.
  ```
  New text for step e (full replacement line, same list position — identical wording to the
  template-side change above, since this is the same sentence in both copies):
  ```
     e. Run `harness implement <slug> verify <Tn>`. It writes
        `.agent/docs/specs/<slug>/checks/<Tn>.check.md` — `pass` or `fail: <reason>` on the
        first line, the audit trail for this group's check, overwritten on every re-run. On
        failure load `references/verification.md` and follow the retry protocol.
  ```

Done when: the most plausible wrong implementation writes the verdict only inside
`implementVerify`'s manual branch, or only on pass, or appends instead of overwriting (all three
are easy slips since the function has three separate return points and `writeFileAtomic` doesn't
truncate by default on every caller's assumption). The new "fail writes checks/T1.check.md"
test fails against a pass-only implementation (no file exists after a failing verify, or exit
code shows the wrong value), and the "re-run overwrites" test fails against an append
implementation (the first line stays `fail: exit 1` after a passing re-run, or the file grows
to contain both verdicts concatenated).
Verify: cd harness && bun test src/commands/implement.test.ts

### Step 3 — New template skill: icm-workspace [agent]

Why: ships ICM Build/Restructure for business workspaces (record library, pipeline) to
every project via `harness fetch`; this is the Lyceum capability inside the existing harness.

- [ ] `harness/src/templates/skills/icm-workspace/SKILL.md` (67 non-empty lines, budget ≤150; `harness_model_role: slow`): two modes (Build: dialogue → form → smallest scaffold → contracts → walk test; Restructure: inventory → classify → find referrers → propose → copy-verify-remove) as numbered steps, factory-vs-product rule stated inline, trigger phrases "ICM this" / "build me a workspace" / "restructure this folder" in the description frontmatter.

````markdown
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

````

- [ ] `harness/src/templates/skills/icm-workspace/references/forms.md` (47 non-empty lines, budget ≤120): five-forms table (Pipeline, Record library, Knowledge bundle, Context map, System map) plus the Pipeline and Record library skeleton trees in full.

`````markdown
# Forms — Picking a Workspace Shape

Every workspace is built from the same three primitives (sequence, shelf, catalog); the
form just names which combination fits the work in front of you.

| Form | Built from | Reach for it when |
|---|---|---|
| **Pipeline** | a sequence | the same steps run again, a deliverable each run |
| **Record library** | a shelf of records, each with a status line | the unit is a record that accumulates (a person, client, session) |
| **Knowledge bundle** | shelves of linked notes, often filled by a sequence from sources | the product IS the knowledge: how someone thinks, or the ideas a later artifact will be built from |
| **Context map** | shelves of teams, processes and data, linked by `consumes:` / `produces:` | the subject is an organization |
| **System map** | shelves of nouns and verbs plus an impact index, filled by a gated sequence | the tree is one later agents will edit |

Mixed case? A record can recurse — a single record folder may internally be its own mini
Pipeline or Knowledge bundle. Start from whichever form matches the OUTER repeating unit;
nest the rest.

## Pipeline skeleton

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

Each stage's own `CONTEXT.md` holds its inputs, outputs, and check — renumbering the
pipeline means editing the next stage's input path, nothing else.

## Record library skeleton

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

A new record is a copy of `_templates/record-template/`, never a blank page — the
template IS the schema. Each record states its own status in one line (`status:` in its
`CONTEXT.md` frontmatter); the statuses form a small lifecycle (`briefed → active →
archived`). `records/_index.md` is generated from them, never hand-edited. A naming
convention can double as an id scheme (`ht10-second-brain`: type + counter + slug).

`````

- [ ] `harness/src/templates/skills/icm-workspace/references/restructure-protocol.md` (42 non-empty lines, budget ≤120): the 7-step safety protocol, keeping verbatim the referrer-gate sentence (step 4), the copy-verify-remove sentence (step 6), and the macOS/Windows case-folding warning (step 6) — phrasing is the technique.

````markdown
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

````

- [ ] `harness/src/templates/skills/icm-workspace/references/walk-test.md` (21 non-empty lines, budget ≤120): the 8-item cold-read protocol, reworded to point at the harness's own broken-link doctor check (Step 1 of this spec) instead of `links.py`.

````markdown
# Walk Test — Cold-Read Validation

Walk the finished workspace cold, as an agent with no memory of building it. Run every
item; a form-specific extra test (noted in that form's section of `references/forms.md`,
when one exists) runs in addition to these eight, never instead of them.

1. **Entry.** Open the root. Can you answer *where am I* and *where do I go for the
   current task* within the entry file plus at most two more reads?
2. **Contract.** Pick any working folder. Does its contract name exact input paths, the
   job, the output, and the check?
3. **Status from disk.** Can you state status purely from what exists on disk, including
   any `check.md` verdicts? No external state file, no memory of the conversation.
4. **Routing stays empty.** Is any routing file (`AGENTS.md`, a `CONTEXT.md`) carrying
   content instead of pointers? Move the content to a shelf; leave a pointer.
5. **One home per fact.** Is any fact stored in two places? Pick one home; link from the
   other.
6. **Links resolve.** Run the harness's broken-link doctor check (or, with none
   available, follow every link and contract input path you can reach by hand). After a
   restructure, it shows every link and contract input inside the tree still resolves;
   consumers outside the tree are the owner's list from restructure step 4.
7. **Token budget.** Does one contract plus its inputs stay under about 8,000 tokens?
8. **Explained breaks.** Is every broken invariant explained where it breaks — not left
   for the next reader to rediscover?

````

- [ ] `harness/src/templates/skills/icm-workspace/references/templates.md` (64 non-empty lines, budget ≤120): copyable fenced templates — entry `AGENTS.md`, root `CONTEXT.md`, stage `CONTEXT.md` (with its "Do NOT load" section), record frontmatter.

`````markdown
# Templates — Copyable Starters

Fill every `{placeholder}`; drop any optional line a workspace doesn't need rather than
leaving it blank. These four cover every workspace this skill builds — route by what
you're writing, not by reading top to bottom.

## Entry file (`AGENTS.md`)

```markdown
# {Workspace name}

{One sentence: what this workspace is and what leaves it.}

## Where things live

| Folder | What it holds |
|---|---|
| `stages/` | the pipeline, in execution order |
| `_shared/` | factory: rules and reference that never change per run |
| `_templates/` | blank starters: new work is a copy, not a blank page |
| `_tools/` | scripts the stages call |

## Route by what just happened

| If | Go to | Then stop at |
|---|---|---|
| starting a new run | [01_{name}](stages/01_{name}/CONTEXT.md) | the stage's check |
| {previous stage} passed its check | next numbered stage | the stage's check |
| asked for status | scan `stages/*/output/` and any `check.md` | report what exists |

## The one rule

Nothing moves to the next stage until the last one's check passes.
```

## Root contract (`CONTEXT.md`)

```markdown
# {Workspace name} - the pipeline

The flow in one line: {plan it, make it, check it, ship it, in your workspace's words}.

| Stage | Job |
|---|---|
| `01_{name}` | {five words} |
| `02_{name}` | {five words} |

Each stage's own `CONTEXT.md` holds its inputs, outputs and check.

Factory (stable, every run): `_shared/{voice.md, rules.md, ...}`
Product (new each run): each stage's `output/`
```

## Stage contract (`stages/NN_{name}/CONTEXT.md`) — the control point

```markdown
# {NN}_{stage-name} - {the job in five words}

One job: {the single thing this stage does}.

## Inputs
- Working (this run): `../{prev-stage-folder}/output/{file}`
- Reference (every run): `../../_shared/{rules-file}.md`
- Reference (every run): `references/{stage-specific-guide}.md`

Do NOT load: {anything an eager agent would wrongly pull in — other stages'
references, prior runs, the whole `_shared/` folder}.

## Process
1. If an input is missing or empty, stop and say which.
2. {Transform, following the reference constraints.}
3. {Hard limits worth restating: length, count, format.}

## Outputs
- `{artifact}.md` -> `output/`

## Check
{Who or what checks, as one concrete act. A check that isn't a person writes
`check.md` beside the output, first line `pass` or `fail: <why>`.}
```

## Record frontmatter

```markdown
---
status: briefed
type: {record type, e.g. client}
created: {date}
---
```

`````

- [ ] `harness/src/templates/templates.test.ts` — register `icm-workspace` in the `all embedded skills exist` array (the generic per-skill budget/frontmatter loop below it, lines 47–73, already auto-discovers any directory under `skills/` that has a `SKILL.md`, so this edit documents the expected skill roster rather than gating the new files' own tests).

```diff
--- a/harness/src/templates/templates.test.ts
+++ b/harness/src/templates/templates.test.ts
@@ -16,7 +16,8 @@
   test("all embedded skills exist", () => {
-    for (const name of ["init", "dev-spec", "sync-spec", "commit", "debug", "document", "research", "learn"]) {
+    for (const name of [
+      "init", "dev-spec", "sync-spec", "commit", "debug", "document", "research", "learn",
+      "icm-workspace",
+    ]) {
       expect(skillDirs).toContain(name);
     }
   });

```

Done when: the per-skill loop in `templates.test.ts` passes for `icm-workspace` with no
weakening of the shared assertions. The most plausible wrong implementation is drafting
`references/forms.md` and `references/templates.md` by pasting the ICM research prose,
both tables, and all four templates without trimming — both easily cross 120 non-empty
lines once the full Pipeline/Record-library trees and four fenced templates are included
verbatim — or letting `SKILL.md`'s frontmatter `name` drift from the directory name while
copying the `dev-spec/SKILL.md` pattern. Either bug fails a concrete assertion:
`expect(lineCount(join(refsDir, ref))).toBeLessThanOrEqual(120)` for the budget case, or
`expect(data["name"]).toBe(skill.name)` for the frontmatter case — the correct
implementation (counts stated above: 67/47/42/21/64, all under budget; `name:
icm-workspace`) passes both, and the test output on a wrong implementation names the exact
file and line count that broke.

Verify: cd harness && bun test src/templates/templates.test.ts

### Step 4 — Mirror to .agent/ + sync

- [ ] [agent] `.agent/skills/icm-workspace/` — byte-identical mirror of Step 3's five files (SKILL.md + 4 references)
- [ ] [agent] Run `harness index rebuild`
- [ ] [agent] Run `harness sync`

The main repo dogfoods its own templates; `harness fetch` never reaches `.agent/`, so the
mirror is manual at creation time. Future divergence is handled like every other skill
(either side may move ahead; harness-pull merges).

Done when: the most plausible wrong implementation mirrors `SKILL.md` alone and forgets
`references/` — the skill's pointers then dangle. Step 1's `broken-links` doctor check
fails on exactly that (unresolved relative links in `.agent/skills/icm-workspace/SKILL.md`),
and `skill-over-budget` confirms the mirrored SKILL.md is seen at all.

Verify: harness doctor

### Step 5 — Main-repo-only rollout skill + registry

- [ ] [agent] `.agent/docs/product/active-projects.yml` — registry shipped empty so the first rollout run bootstraps it
- [ ] [agent] `.agent/skills/harness-rollout/SKILL.md` — MAIN REPO ONLY loop over the registry, with first-run bootstrap from tmuxinator roots
- [ ] [agent] `.agent/docs/harness-changelog.md` — one line per adoption from this spec

`.agent/docs/product/active-projects.yml` (full content):

```yaml
# Active projects — hand-maintained registry for /harness-rollout.
# One entry per project with a harness install (.agent/). Empty list → harness-rollout
# bootstraps candidates from ~/.config/tmuxinator/*.yml roots on its first run; add or
# remove entries by hand afterward. harness-rollout updates last_harness_pull per run.
projects: []
```

`.agent/skills/harness-rollout/SKILL.md` (full content):

```markdown
---
name: harness-rollout
description: Roll harness updates across every active project. Triggers on
  "/harness-rollout", "update all my projects", "run harness-pull everywhere",
  "roll out the harness". Iterates .agent/docs/product/active-projects.yml; per project
  runs the fetch report, offers harness-pull, and offers an opt-in icm-workspace
  restructure. MAIN REPO ONLY: this skill is not shipped to projects.
harness_model_role: slow
---

# Harness Rollout

Fan harness updates out to every registered project, one at a time, with a per-project
approval gate. The registry is the roster; editing it is how projects enter and leave.

## Steps

1. Read `.agent/docs/product/active-projects.yml`. Missing or empty → bootstrap it:
   a. Collect candidate roots: `grep -h '^root:' ~/.config/tmuxinator/*.yml`, expand `~`,
      strip trailing slashes, dedupe, drop paths absent on disk.
   b. Present the candidates as a pick list (structured question tool when available),
      pre-selecting every root that contains a `.agent/` directory; the developer can
      select others or add paths the list missed.
   c. Write the chosen entries to the registry (`name` = tmuxinator file stem without
      the `project-`/`zaye-` prefix, `path`, `last_harness_pull: never`), then continue.
2. For each project, in registry order:
   a. Path absent on disk → record `skipped: path missing`, continue with the next.
   b. Run `cd <path> && harness fetch` — read-only report of new/changed skills.
   c. Report empty → record `up to date`, continue.
   d. Changes → show the fetch report; on approval run the harness-pull skill inside
      that project (merge per its rules — never a wholesale overwrite).
   e. Offer the icm-workspace Restructure mode for the project's business folders.
      Opt-in, never automatic; when accepted, its own approval gate still applies.
   f. Write today's date into the project's `last_harness_pull`.
3. Present a summary table: project, action taken, skip/failure reason.
4. Append one line to `.agent/docs/harness-changelog.md`: date, `harness-rollout`,
   projects touched.

## Rules

- A failing project ends that project's run, not the loop — carry the failure to the
  summary and continue.
- Restructuring project data requires the per-project approval; offering is the skill's
  job, deciding is the developer's.
- The registry is hand-maintained after bootstrap and private to this repo; never ship
  or generate it on later runs.
```

Changelog entry appended to `.agent/docs/harness-changelog.md` (adapt date/format to the
existing entries in the file):

```markdown
- 2026-12-26 — cherry-pick from RinDig/icm-architect (MIT): broken-links doctor check
  (invariant 8), implement verify check.md verdicts (invariant 6), icm-workspace template
  skill (Build/Restructure + walk test), harness-rollout main-repo skill + active-projects
  registry. Trigger: developer request after Van Clief video KLRIjQHptxo. Rejected:
  numbered-stage .agent restructure, 8k-token rule, quotes.py (see spec Design Decisions).
```

Done when: the most plausible wrong implementation makes the rollout loop abort on the
first missing path or failed project (one bad entry would then block every later project);
the skill text must mandate record-and-continue, and the Verify command proves the two
load-bearing markers exist.

Verify: grep -q "MAIN REPO ONLY" .agent/skills/harness-rollout/SKILL.md && grep -q "projects:" .agent/docs/product/active-projects.yml


## Verification

- `cd harness && bun test` — full suite green (checks, implement, templates registration).
- `harness doctor` — 0 errors; broken-links active; mirrored skill within budgets.
