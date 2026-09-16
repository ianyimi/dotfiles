import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gitInit } from "../../test/helpers.ts";
import { detectBareLayout, ensureAgentExcluded, ensureCentralWorktree } from "./bareLayout.ts";

/**
 * Real bare clone at <container>/.bare with one linked worktree at <container>/dev.
 * Paths are realpath'd — git records resolved paths (macOS /var → /private/var).
 */
function mkBareWorktreeLayout(): { container: string; bare: string; worktree: string } {
  const seed = mkdtempSync(join(tmpdir(), "harness-seed-"));
  gitInit({ dir: seed });
  const container = realpathSync(mkdtempSync(join(tmpdir(), "harness-bare-")));
  const bare = join(container, ".bare");
  execFileSync("git", ["clone", "--bare", "-q", seed, bare], { stdio: "pipe" });
  const worktree = join(container, "dev");
  execFileSync("git", ["-C", bare, "worktree", "add", "-q", worktree], { stdio: "pipe" });
  rmSync(seed, { recursive: true, force: true });
  return { container, bare, worktree };
}

describe("detectBareLayout", () => {
  test("linked worktree of a bare repo → container + common git dir", () => {
    const { container, bare, worktree } = mkBareWorktreeLayout();
    const layout = detectBareLayout({ root: worktree });
    expect(layout).not.toBeNull();
    expect(layout?.container).toBe(container);
    expect(layout?.gitCommonDir).toBe(bare);
    rmSync(container, { recursive: true, force: true });
  });

  test("standard repo (.git directory) → null", () => {
    const dir = mkdtempSync(join(tmpdir(), "harness-std-"));
    gitInit({ dir });
    expect(detectBareLayout({ root: dir })).toBeNull();
    rmSync(dir, { recursive: true, force: true });
  });

  test("no .git at all → null", () => {
    const dir = mkdtempSync(join(tmpdir(), "harness-none-"));
    expect(detectBareLayout({ root: dir })).toBeNull();
    rmSync(dir, { recursive: true, force: true });
  });

  test("submodule-style gitdir (…/modules/…) → null", () => {
    const dir = mkdtempSync(join(tmpdir(), "harness-sub-"));
    writeFileSync(join(dir, ".git"), "gitdir: /super/.git/modules/sub\n");
    expect(detectBareLayout({ root: dir })).toBeNull();
    rmSync(dir, { recursive: true, force: true });
  });

  test("relative gitdir resolves against the worktree root", () => {
    const container = mkdtempSync(join(tmpdir(), "harness-rel-"));
    mkdirSync(join(container, ".bare", "worktrees", "dev"), { recursive: true });
    mkdirSync(join(container, "dev"));
    writeFileSync(join(container, "dev", ".git"), "gitdir: ../.bare/worktrees/dev\n");
    const layout = detectBareLayout({ root: join(container, "dev") });
    expect(layout?.container).toBe(container);
    expect(layout?.gitCommonDir).toBe(join(container, ".bare"));
    rmSync(container, { recursive: true, force: true });
  });
});

describe("ensureAgentExcluded", () => {
  test("appends .agent once; idempotent across calls", () => {
    const { container, bare } = mkBareWorktreeLayout();
    ensureAgentExcluded({ gitCommonDir: bare });
    ensureAgentExcluded({ gitCommonDir: bare });
    const lines = readFileSync(join(bare, "info", "exclude"), "utf8").split("\n");
    expect(lines.filter((l) => l.trim() === ".agent")).toHaveLength(1);
    rmSync(container, { recursive: true, force: true });
  });

  test("creates info/exclude when absent", () => {
    const dir = mkdtempSync(join(tmpdir(), "harness-excl-"));
    rmSync(join(dir, "info"), { recursive: true, force: true });
    ensureAgentExcluded({ gitCommonDir: dir });
    expect(readFileSync(join(dir, "info", "exclude"), "utf8")).toBe(".agent\n");
    rmSync(dir, { recursive: true, force: true });
  });
});

describe("ensureCentralWorktree", () => {
  test("creates an orphan agents-branch worktree; attaches the branch on re-create; exists is a no-op", () => {
    const { container, bare } = mkBareWorktreeLayout();
    const central = join(container, "agents");

    expect(ensureCentralWorktree({ central, gitCommonDir: bare })).toBe("created-orphan");
    expect(existsSync(join(central, ".git"))).toBe(true); // a real worktree, not a plain dir
    // The orphan branch is unborn until its first commit — assert via the worktree's HEAD.
    expect(execFileSync("git", ["symbolic-ref", "HEAD"], { cwd: central, encoding: "utf8" }).trim()).toBe(
      "refs/heads/agents",
    );
    expect(ensureCentralWorktree({ central, gitCommonDir: bare })).toBe("exists");

    // Clone-migration path: dir gone but branch survives → attach, content restored.
    writeFileSync(join(central, "manifest.json"), "{}\n");
    execFileSync("git", ["add", "-A"], { cwd: central, env: process.env, stdio: "pipe" });
    execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "seed"], { cwd: central, stdio: "pipe" });
    execFileSync("git", ["worktree", "remove", "--force", central], { cwd: bare, stdio: "pipe" });
    expect(existsSync(central)).toBe(false);
    expect(ensureCentralWorktree({ central, gitCommonDir: bare })).toBe("attached");
    expect(readFileSync(join(central, "manifest.json"), "utf8")).toBe("{}\n");
    rmSync(container, { recursive: true, force: true });
  });
});
