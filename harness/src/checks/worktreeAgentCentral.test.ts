import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gitInit, runCli } from "../../test/helpers.ts";

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "test", "fixtures");

const findings = (stdout: string) =>
  JSON.parse(stdout).filter((i: { id?: string; level: string }) => i.id === "worktree-agent-central" && i.level !== "ok");

/** Central layout: agents/ = initialized fixture .agent, dev worktree linked to it. */
function mkCentral(props: { worktrees?: Record<string, { path: string; branch: string }> }): {
  container: string;
  project: string;
} {
  const container = realpathSync(mkdtempSync(join(tmpdir(), "harness-central-")));
  const agents = join(container, "agents");
  cpSync(join(FIXTURES, "initialized", ".agent"), agents, { recursive: true });
  const manifestPath = join(agents, "manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  manifest.repo = { type: "bare-git-worktrees", ...(props.worktrees !== undefined ? { worktrees: props.worktrees } : {}) };
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  const project = join(container, "dev");
  mkdirSync(project);
  symlinkSync("../agents", join(project, ".agent"));
  return { container, project };
}

describe("worktree-agent-central", () => {
  test("linked root + linked worktrees → clean; skipped entirely on standard repos", async () => {
    const { container, project } = mkCentral({ worktrees: { feat: { path: "../feat", branch: "feat" } } });
    mkdirSync(join(container, "feat"));
    symlinkSync("../agents", join(container, "feat", ".agent"));
    const r = await runCli({ argv: ["doctor", "--json"], cwd: project });
    expect(findings(r.stdout)).toEqual([]);
    rmSync(container, { recursive: true, force: true });
  });

  test("worktree missing its link / missing entirely → warn with repair hints", async () => {
    const { container, project } = mkCentral({
      worktrees: { feat: { path: "../feat", branch: "feat" }, gone: { path: "../gone", branch: "gone" } },
    });
    mkdirSync(join(container, "feat")); // exists but no .agent link
    const f = findings((await runCli({ argv: ["doctor", "--json"], cwd: project })).stdout);
    expect(f).toHaveLength(2);
    expect(f.map((i: { message: string }) => i.message).sort()).toEqual([
      "worktree feat: .agent is missing",
      "worktree gone missing at ../gone",
    ]);
    expect(f.find((i: { message: string }) => i.message.includes("feat")).hint).toContain("harness install");
    rmSync(container, { recursive: true, force: true });
  });

  test("legacy in-tree .agent on a bare layout → info migration hint", async () => {
    const container = realpathSync(mkdtempSync(join(tmpdir(), "harness-legacy-")));
    const project = join(container, "dev");
    cpSync(join(FIXTURES, "initialized"), project, { recursive: true });
    const manifestPath = join(project, ".agent", "manifest.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    manifest.repo = { type: "bare-git-worktrees" };
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
    // Hand-crafted worktree marker — enough for detectBareLayout, no git needed.
    mkdirSync(join(container, ".bare", "worktrees", "dev"), { recursive: true });
    rmSync(join(project, ".git"), { recursive: true, force: true });
    writeFileSync(join(project, ".git"), "gitdir: ../.bare/worktrees/dev\n");
    const f = findings((await runCli({ argv: ["doctor", "--json"], cwd: project })).stdout);
    expect(f).toHaveLength(1);
    expect(f[0].level).toBe("info");
    expect(f[0].message).toContain("real directory");
    expect(f[0].hint).toContain("../agents");
    rmSync(container, { recursive: true, force: true });
  });

  test("tracked central worktree with uncommitted changes → info nudge; clean after commit", async () => {
    const container = realpathSync(mkdtempSync(join(tmpdir(), "harness-central-git-")));
    const seed = join(container, "seed");
    mkdirSync(seed);
    writeFileSync(join(seed, "f.txt"), "x\n");
    gitInit({ dir: seed });
    const bare = join(container, ".bare");
    execFileSync("git", ["clone", "--bare", "-q", seed, bare], { stdio: "pipe" });
    const agents = join(container, "agents");
    execFileSync("git", ["-C", bare, "worktree", "add", "--orphan", "-b", "agents", agents], { stdio: "pipe" });
    cpSync(join(FIXTURES, "initialized", ".agent"), agents, { recursive: true, force: true });
    const manifestPath = join(agents, "manifest.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    manifest.repo = { type: "bare-git-worktrees" };
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
    const project = join(container, "dev");
    mkdirSync(project);
    symlinkSync("../agents", join(project, ".agent"));

    const f = findings((await runCli({ argv: ["doctor", "--json"], cwd: project })).stdout);
    expect(f).toHaveLength(1);
    expect(f[0].level).toBe("info");
    expect(f[0].message).toBe("central harness has uncommitted changes");
    expect(f[0].hint).toContain("git -C ../agents add -A");

    execFileSync("git", ["add", "-A"], { cwd: agents, stdio: "pipe" });
    execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "seed"], { cwd: agents, stdio: "pipe" });
    expect(findings((await runCli({ argv: ["doctor", "--json"], cwd: project })).stdout)).toEqual([]);
    rmSync(container, { recursive: true, force: true });
  });
});
