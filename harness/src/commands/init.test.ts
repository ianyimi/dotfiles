import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gitInit, mkHarnessHome, mkTmpProject, rmHarnessHome, rmProject, runCli } from "../../test/helpers.ts";
import { loadManifest } from "../lib/manifest.ts";

/** Writes phase data to a temp file and runs write-phase against it. */
async function writePhase(dir: string, phase: number, data: unknown) {
  const dataPath = join(dir, `.phase-${phase}.json`);
  writeFileSync(dataPath, JSON.stringify(data));
  return runCli({ argv: ["init", "write-phase", String(phase), "--data", dataPath], cwd: dir });
}

const SAMPLE = {
  1: { project: "sample-app", description: "A sample app", language: "typescript", repo_type: "standard" },
  2: { purpose: "Testing the harness", team: "solo" },
  3: { domains: ["backend", "testing"] },
  4: { tech_stack_md: "# Tech Stack\n\n- `yaml` — parsing" },
  5: {
    dev_processes_md: "# Dev Processes\n\n| `bun run build` | Build |",
    env_vars: [{ name: "DATABASE_URL", desc: "Postgres connection string", required: true }],
  },
  6: { dependencies: [{ package: "yaml", version: "2.9.0", repo: "github.com/eemeli/yaml" }] },
  7: {
    platforms: { active: ["omp", "claude"] },
    workflow: {
      default_tier: "low-care",
      importance: "medium",
      developer_implements: false,
      post_implement_polish: false,
      commit_mode: "message-only",
    },
    modules: {
      specs: true, tasks: true, session_log: true, roadmap: false, design: false,
      decisions: true, research: true, env_manifest: true, naming_conventions: false,
    },
  },
  8: { naming_conventions_md: "" },
  9: { mission_md: "# Mission\n\nShip the sample." },
} as const;

describe("init scaffold", () => {
  test("creates the full skeleton on empty-project and is idempotent", async () => {
    const dir = mkTmpProject({ fixture: "empty-project" });
    gitInit({ dir });
    const first = await runCli({ argv: ["install"], cwd: dir });
    expect(first.code).toBe(0);
    for (const p of [
      ".agent/AGENTS.md",
      ".agent/.setup-progress.md",
      ".agent/docs/tasks.md",
      ".agent/dependencies/.gitignore",
      ".agent/dependencies/registry.md",
      ".agent/skills/init/SKILL.md",
      ".agent/skills/init/references/phases.md",
    ]) {
      expect(existsSync(join(dir, p))).toBe(true);
    }
    expect(readFileSync(join(dir, ".agent/AGENTS.md"), "utf8")).toContain("Harness Not Initialized");

    // Pre-init bootstrap bridge: /init visible in OMP, /harness-init in Claude Code, guard on.
    expect(readFileSync(join(dir, ".omp/prompts/harness-init.md"), "utf8")).toContain("Invoke the `init` skill");
    expect(readFileSync(join(dir, ".claude/commands/harness-init.md"), "utf8")).toContain("Invoke the `init` skill");
    expect(readFileSync(join(dir, ".omp/config.yml"), "utf8")).toContain("disabledProviders");
    expect(readFileSync(join(dir, ".claude/CLAUDE.md"), "utf8").startsWith("@.agent/AGENTS.md")).toBe(true);
    const { readlinkSync } = await import("node:fs");
    expect(readlinkSync(join(dir, ".omp/skills"))).toBe("../.agent/skills");
    expect(readlinkSync(join(dir, ".claude/skills"))).toBe("../.agent/skills");
    expect(readFileSync(join(dir, ".gitignore"), "utf8")).toContain(".omp/");
    expect(JSON.parse(readFileSync(join(dir, ".agent/.sync-manifest.json"), "utf8")).entries.length).toBeGreaterThan(0);

    const second = await runCli({ argv: ["install"], cwd: dir });
    expect(second.stdout).toBe("nothing to create — scaffold already complete");

    // Deleting one file and re-running restores only it.
    rmSync(join(dir, ".agent/docs/tasks.md"));
    const third = await runCli({ argv: ["install"], cwd: dir });
    expect(third.stdout).toBe("created: .agent/docs/tasks.md");
    rmProject({ dir });
  });

  test("bootstraps a nested project inside an already-initialized outer project", async () => {
    const outer = mkTmpProject({ fixture: "empty-project" });
    gitInit({ dir: outer });
    await runCli({ argv: ["install"], cwd: outer });

    // install anchors to cwd — it must NOT resolve up to the outer .agent/ and no-op.
    const nested = join(outer, "sub", "project");
    mkdirSync(nested, { recursive: true });
    const r = await runCli({ argv: ["install"], cwd: nested });
    expect(r.code).toBe(0);
    expect(existsSync(join(nested, ".agent/.setup-progress.md"))).toBe(true);
    expect(r.stdout).not.toContain("nothing to create");
    rmProject({ dir: outer });
  });

  test("--refresh-skills re-copies default skills, drops stale files, keeps project-authored skills", async () => {
    const dir = mkTmpProject({ fixture: "empty-project" });
    gitInit({ dir });
    await runCli({ argv: ["install"], cwd: dir });

    const commitSkill = join(dir, ".agent/skills/commit/SKILL.md");
    const original = readFileSync(commitSkill, "utf8");
    writeFileSync(commitSkill, "# locally edited\n");
    writeFileSync(join(dir, ".agent/skills/commit/stale-ref.md"), "gone from template\n");
    mkdirSync(join(dir, ".agent/skills/my-own-skill"), { recursive: true });
    writeFileSync(join(dir, ".agent/skills/my-own-skill/SKILL.md"), "# mine\n");

    // Plain install never touches an existing copy…
    await runCli({ argv: ["install"], cwd: dir });
    expect(readFileSync(commitSkill, "utf8")).toBe("# locally edited\n");

    // …--refresh-skills restores it wholesale and removes files gone from the template.
    const r = await runCli({ argv: ["install", "--refresh-skills"], cwd: dir });
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("refreshed: .agent/skills/commit/");
    expect(readFileSync(commitSkill, "utf8")).toBe(original);
    expect(existsSync(join(dir, ".agent/skills/commit/stale-ref.md"))).toBe(false);
    expect(readFileSync(join(dir, ".agent/skills/my-own-skill/SKILL.md"), "utf8")).toBe("# mine\n");
    rmProject({ dir });
  });

  test("--refresh-skill <name> refreshes only that skill; unknown names and flag combos error", async () => {
    const dir = mkTmpProject({ fixture: "empty-project" });
    gitInit({ dir });
    await runCli({ argv: ["install"], cwd: dir });

    const commitSkill = join(dir, ".agent/skills/commit/SKILL.md");
    const debugSkill = join(dir, ".agent/skills/debug/SKILL.md");
    const original = readFileSync(commitSkill, "utf8");
    writeFileSync(commitSkill, "# edited commit\n");
    writeFileSync(debugSkill, "# project-customized debug\n");

    const r = await runCli({ argv: ["install", "--refresh-skill", "commit"], cwd: dir });
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("refreshed: .agent/skills/commit/");
    expect(r.stdout).not.toContain("skills/debug");
    expect(readFileSync(commitSkill, "utf8")).toBe(original);
    expect(readFileSync(debugSkill, "utf8")).toBe("# project-customized debug\n"); // untouched

    const bad = await runCli({ argv: ["install", "--refresh-skill", "nope"], cwd: dir });
    expect(bad.code).not.toBe(0);
    expect(bad.stderr).toContain("not a harness default skill");
    expect(bad.stderr).toContain("commit"); // lists what IS available

    const both = await runCli({ argv: ["install", "--refresh-skills", "--refresh-skill", "commit"], cwd: dir });
    expect(both.code).not.toBe(0);
    expect(both.stderr).toContain("not both");
    rmProject({ dir });
  });
});

describe("init write-phase", () => {
  test("phase 4 writes tech-stack.md with verified_at frontmatter", async () => {
    const dir = mkTmpProject({ fixture: "ts-monorepo" });
    gitInit({ dir });
    await runCli({ argv: ["install"], cwd: dir });
    const r = await writePhase(dir, 4, SAMPLE[4]);
    expect(r.code).toBe(0);
    const text = readFileSync(join(dir, ".agent/docs/product/tech-stack.md"), "utf8");
    expect(text).toMatch(/^---\nverified_at: [0-9a-f]{40}\n---\n\n# Tech Stack/);
    rmProject({ dir });
  });

  test("phase 7 before phase 1 → init-incomplete", async () => {
    const dir = mkTmpProject({ fixture: "ts-monorepo" });
    await runCli({ argv: ["install"], cwd: dir });
    const r = await writePhase(dir, 7, SAMPLE[7]);
    expect(r.code).toBe(2);
    expect(r.stderr).toContain("requires phase 1");
    rmProject({ dir });
  });

  test("invalid data shape → usage error naming the key", async () => {
    const dir = mkTmpProject({ fixture: "ts-monorepo" });
    await runCli({ argv: ["install"], cwd: dir });
    const r = await writePhase(dir, 1, { project: "x" });
    expect(r.code).toBe(2);
    expect(r.stderr).toContain("`description`");
    rmProject({ dir });
  });

  test("full 1→9 + finish yields a loadable manifest and post-init AGENTS.md", async () => {
    const dir = mkTmpProject({ fixture: "ts-monorepo" });
    gitInit({ dir });
    await runCli({ argv: ["install"], cwd: dir });
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9] as const) {
      const r = await writePhase(dir, n, SAMPLE[n]);
      expect(r.code).toBe(0);
    }
    const finish = await runCli({ argv: ["init", "finish"], cwd: dir });
    expect(finish.code).toBe(0);
    expect(finish.stdout).toContain("harness initialized for sample-app");
    expect(finish.stdout).toContain("setup-report.md");

    // 09: guide + setup report written; report reflects the confirmed config; no stray tokens.
    const guide = readFileSync(join(dir, ".agent/docs/harness-guide.md"), "utf8");
    expect(guide).toContain("# Agent Harness Guide — sample-app");
    expect(guide).toContain("Where knowledge goes");
    expect(guide).not.toContain("{{");
    const report = readFileSync(join(dir, ".agent/docs/setup-report.md"), "utf8");
    expect(report).toContain("# Harness Setup Report — sample-app");
    expect(report).toContain("- **Standards domains**: backend, testing");
    expect(report).toContain("## What discovery found");

    // The guide is maintained, not regenerated: a hand edit survives a re-finish.
    writeFileSync(join(dir, ".agent/docs/harness-guide.md"), `${guide}\nHAND EDIT\n`);
    writeFileSync(join(dir, ".agent/.setup-progress.md"), readFileSync(join(dir, ".agent/AGENTS.md"), "utf8")); // fake progress to re-run finish
    const progressTemplate = [
      "# Harness Setup Progress",
      ...Array.from({ length: 9 }, (_, i) => `- [x] Phase ${i + 1} — X`),
      "- [ ] Phase 10 — Generate + Sync",
      "## Collected Data",
    ].join("\n");
    writeFileSync(join(dir, ".agent/.setup-progress.md"), progressTemplate);
    await runCli({ argv: ["init", "finish"], cwd: dir });
    expect(readFileSync(join(dir, ".agent/docs/harness-guide.md"), "utf8")).toContain("HAND EDIT");

    const { manifest } = loadManifest({ root: dir });
    expect(manifest.project).toBe("sample-app");
    expect(manifest.standards_domains).toEqual(["backend", "testing"]);
    expect(manifest.dependencies).toEqual([{ package: "yaml", version: "2.9.0", repo: "github.com/eemeli/yaml" }]);
    expect(manifest.workflow.commit_mode).toBe("message-only");

    expect(existsSync(join(dir, ".agent/.setup-progress.md"))).toBe(false);
    const agents = readFileSync(join(dir, ".agent/AGENTS.md"), "utf8");
    expect(agents).toContain("# sample-app — Agent Context");
    expect(agents).toContain("## Agent Directives");

    // env manifest got the 03-compatible table shape.
    const env = readFileSync(join(dir, ".agent/env.manifest.md"), "utf8");
    expect(env).toContain("| VAR | required | description |");
    expect(env).toContain("| DATABASE_URL | yes | Postgres connection string |");

    // Standards domain folders exist with README stubs.
    expect(readFileSync(join(dir, ".agent/docs/standards/backend/README.md"), "utf8")).toBe("# backend standards\n");

    // Doctor and state now run clean end-to-end on the initialized project.
    const doctor = await runCli({ argv: ["doctor"], cwd: dir });
    expect(doctor.code).toBe(0);
    const state = await runCli({ argv: ["state"], cwd: dir });
    expect(state.code).toBe(0);
    expect(state.stdout).toContain("# Project State");
    rmProject({ dir });
  });

  test("finish before completing phases lists the missing ones", async () => {
    const dir = mkTmpProject({ fixture: "ts-monorepo" });
    await runCli({ argv: ["install"], cwd: dir });
    await writePhase(dir, 1, SAMPLE[1]);
    const r = await runCli({ argv: ["init", "finish"], cwd: dir });
    expect(r.code).toBe(2);
    expect(r.stderr).toContain("phases not completed: 2, 3, 4, 5, 6, 7, 8, 9");
    rmProject({ dir });
  });

  test("status marks phases with recorded data", async () => {
    const dir = mkTmpProject({ fixture: "ts-monorepo" });
    await runCli({ argv: ["install"], cwd: dir });
    await writePhase(dir, 1, SAMPLE[1]);
    const r = await runCli({ argv: ["init", "status"], cwd: dir });
    expect(r.stdout).toContain("- [x] Phase 1 — Project Identity");
    expect(r.stdout).toContain("- [ ] Phase 2 — Project Purpose + Team");
    rmProject({ dir });
  });
});

describe("init — bare worktree layout", () => {
  /** Bare clone at <container>/.bare + linked worktree at <container>/dev (realpath'd). */
  function mkBareWorktree(): { container: string; worktree: string } {
    const seed = mkTmpProject({ fixture: "empty-project" });
    gitInit({ dir: seed });
    const container = realpathSync(mkdtempSync(join(tmpdir(), "harness-init-bare-")));
    execFileSync("git", ["clone", "--bare", "-q", seed, join(container, ".bare")], { stdio: "pipe" });
    execFileSync("git", ["-C", join(container, ".bare"), "worktree", "add", "-q", join(container, "dev")], { stdio: "pipe" });
    rmProject({ dir: seed });
    return { container, worktree: join(container, "dev") };
  }

  test("install centralizes: agents/ + .agent link + shared exclude; idempotent", async () => {
    const { container, worktree } = mkBareWorktree();
    const first = await runCli({ argv: ["install"], cwd: worktree });
    expect(first.code).toBe(0);
    expect(first.stdout).toContain(`central harness: ${join(container, "agents")}`);
    expect(lstatSync(join(worktree, ".agent")).isSymbolicLink()).toBe(true);
    expect(readlinkSync(join(worktree, ".agent"))).toBe("../agents");
    // Content lands centrally, readable through the link.
    expect(existsSync(join(container, "agents", "docs", "tasks.md"))).toBe(true);
    expect(existsSync(join(worktree, ".agent", "docs", "tasks.md"))).toBe(true);
    // The link is git-ignored via the SHARED exclude — never tracked, never a conflict.
    expect(readFileSync(join(container, ".bare", "info", "exclude"), "utf8")).toContain(".agent");
    const second = await runCli({ argv: ["install"], cwd: worktree });
    expect(second.stdout).toContain("nothing to create — scaffold already complete");
    rmProject({ dir: container });
  });

  test("legacy real .agent dir in a worktree → untouched, migration note, no central dir", async () => {
    const { container, worktree } = mkBareWorktree();
    mkdirSync(join(worktree, ".agent"));
    const r = await runCli({ argv: ["install"], cwd: worktree });
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("in-tree install");
    expect(lstatSync(join(worktree, ".agent")).isSymbolicLink()).toBe(false);
    expect(existsSync(join(container, "agents"))).toBe(false);
    rmProject({ dir: container });
  });

  test("phase 7 live detection sets repo.type; finish appends the Worktrees block", async () => {
    const { container, worktree } = mkBareWorktree();
    await runCli({ argv: ["install"], cwd: worktree });
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9] as const) {
      // Phase 1 says "standard" — the filesystem fact must win in phase 7.
      expect((await writePhase(worktree, n, SAMPLE[n])).code).toBe(0);
    }
    const finish = await runCli({ argv: ["init", "finish"], cwd: worktree });
    expect(finish.code).toBe(0);
    const { manifest } = loadManifest({ root: worktree });
    expect(manifest.repo?.type).toBe("bare-git-worktrees");
    const agents = readFileSync(join(worktree, ".agent/AGENTS.md"), "utf8");
    expect(agents).toContain("## Worktrees");
    expect(readFileSync(join(worktree, ".agent/docs/setup-report.md"), "utf8")).toContain("- **Repo**: bare + worktrees");
    rmProject({ dir: container });
  });
});

describe("init scaffold --template (07)", () => {
  test("unknown template aborts before any writes", async () => {
    const home = mkHarnessHome();
    const dir = mkTmpProject({ fixture: "empty-project" });
    gitInit({ dir });
    const r = await runCli({ argv: ["install", "--template", "nope"], cwd: dir });
    expect(r.code).toBe(2);
    expect(r.stderr).toContain("not found");
    expect(existsSync(join(dir, ".agent"))).toBe(false);
    rmProject({ dir });
    rmHarnessHome({ dir: home });
  });

  test("staging never overwrites an existing Collected Data block", async () => {
    const home = mkHarnessHome();
    const tplDir = join(home, "templates", "stager");
    const { mkdirSync } = await import("node:fs");
    mkdirSync(tplDir, { recursive: true });
    writeFileSync(
      join(tplDir, "template.json"),
      JSON.stringify({
        schema_version: "1.0",
        name: "stager",
        saved_at: "2026-08-07",
        saved_at_sha: "",
        source_project: "x",
        harness_version: "0.1.0",
        prefilled: { "3": { domains: ["from-template"] } },
      }),
    );
    const dir = mkTmpProject({ fixture: "ts-monorepo" });
    await runCli({ argv: ["install"], cwd: dir });
    await writePhase(dir, 3, { domains: ["hand-entered"] });
    const before = readFileSync(join(dir, ".agent/.setup-progress.md"), "utf8");
    await runCli({ argv: ["install", "--template", "stager"], cwd: dir });
    const after = readFileSync(join(dir, ".agent/.setup-progress.md"), "utf8");
    expect(after).toContain('"hand-entered"');
    expect(after).not.toContain('"from-template"');
    expect(after).toContain(before.slice(before.indexOf("### Phase 3"))); // original block byte-unchanged
    rmProject({ dir });
    rmHarnessHome({ dir: home });
  });

  test("full prefilled flow lands in manifest.harness.template with re-resolved versions", async () => {
    const home = mkHarnessHome();
    const tplDir = join(home, "templates", "round-trip");
    const { mkdirSync } = await import("node:fs");
    mkdirSync(tplDir, { recursive: true });
    writeFileSync(
      join(tplDir, "template.json"),
      JSON.stringify({
        schema_version: "1.0",
        name: "round-trip",
        saved_at: "2026-08-07",
        saved_at_sha: "",
        source_project: "x",
        harness_version: "0.1.0",
        prefilled: {
          "3": { domains: ["backend"] },
          "6": { dependencies: [{ package: "yaml", repo: "github.com/eemeli/yaml" }] },
          "7": SAMPLE[7],
        },
      }),
    );
    const dir = mkTmpProject({ fixture: "ts-monorepo" });
    gitInit({ dir });
    await runCli({ argv: ["install", "--template", "round-trip"], cwd: dir });
    await writePhase(dir, 1, SAMPLE[1]);
    // The staged phase-6 block has no versions — the skill re-resolves before submitting.
    await writePhase(dir, 6, { dependencies: [{ package: "yaml", repo: "github.com/eemeli/yaml", version: "9.9.9" }] });
    await writePhase(dir, 7, SAMPLE[7]);
    for (const n of [2, 3, 4, 5, 8, 9] as const) await writePhase(dir, n, SAMPLE[n]);
    await runCli({ argv: ["init", "finish"], cwd: dir });
    const { manifest } = loadManifest({ root: dir });
    expect(manifest.harness.template).toBe("round-trip");
    expect(manifest.dependencies[0]?.version).toBe("9.9.9");
    rmProject({ dir });
    rmHarnessHome({ dir: home });
  });
});
