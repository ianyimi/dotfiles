import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, lstatSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gitInit } from "../../test/helpers.ts";
import { Reporter } from "../lib/output.ts";
import { promote } from "./promote.ts";

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "test", "fixtures");

const GITENV = {
  ...process.env,
  GIT_AUTHOR_NAME: "test",
  GIT_AUTHOR_EMAIL: "test@test",
  GIT_COMMITTER_NAME: "test",
  GIT_COMMITTER_EMAIL: "test@test",
};

function git(cwd: string, args: string[]): string {
  return execFileSync("git", args, { cwd, env: GITENV, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

function mkReporter(): { reporter: Reporter; lines: string[] } {
  const lines: string[] = [];
  return { reporter: new Reporter({ json: false, write: (s) => lines.push(s) }), lines };
}

/** Bare layout whose `dev` worktree carries a COMMITTED in-tree .agent (the legacy shape). */
function mkLegacyLayout(): { container: string; bare: string; dev: string } {
  const seed = mkdtempSync(join(tmpdir(), "harness-promote-seed-"));
  cpSync(join(FIXTURES, "initialized", ".agent"), join(seed, ".agent"), { recursive: true });
  gitInit({ dir: seed });
  const container = realpathSync(mkdtempSync(join(tmpdir(), "harness-promote-")));
  const bare = join(container, ".bare");
  execFileSync("git", ["clone", "--bare", "-q", seed, bare], { env: GITENV, stdio: "pipe" });
  const dev = join(container, "dev");
  execFileSync("git", ["-C", bare, "worktree", "add", "-q", dev], { env: GITENV, stdio: "pipe" });
  rmSync(seed, { recursive: true, force: true });
  return { container, bare, dev };
}

describe("harness promote", () => {
  test("first worktree seeds the agents branch: moved, committed, staged removal, linked", () => {
    const { container, bare, dev } = mkLegacyLayout();
    const { reporter, lines } = mkReporter();
    expect(promote({ root: dev, reporter })).toBe(0);
    reporter.flush();
    const out = lines.join("\n");

    // Central worktree on the agents branch, holding the harness, with the seed commit.
    const agents = join(container, "agents");
    expect(existsSync(join(agents, "manifest.json"))).toBe(true);
    expect(git(bare, ["branch", "--list", "agents"])).not.toBe("");
    expect(git(agents, ["log", "--format=%s"])).toBe("chore: promote harness to central agents branch");
    expect(git(agents, ["status", "--porcelain"])).toBe("");

    // repo.type stamped before the seed commit.
    expect(JSON.parse(readFileSync(join(agents, "manifest.json"), "utf8")).repo.type).toBe("bare-git-worktrees");

    // The worktree now links centrally; the tracked copy is a staged deletion.
    expect(lstatSync(join(dev, ".agent")).isSymbolicLink()).toBe(true);
    expect(realpathSync(join(dev, ".agent"))).toBe(realpathSync(agents));
    expect(git(dev, ["ls-files", "--", ".agent"])).toBe("");
    expect(git(dev, ["diff", "--cached", "--name-only"])).toContain(".agent/manifest.json");
    expect(readFileSync(join(bare, "info", "exclude"), "utf8")).toContain(".agent");
    expect(out).toContain("staged removal");
    rmSync(container, { recursive: true, force: true });
  });

  test("second worktree: central wins, local copy parked at .agent.pre-central", () => {
    const { container, bare, dev } = mkLegacyLayout();
    promote({ root: dev, reporter: mkReporter().reporter });
    const feat = join(container, "feat");
    execFileSync("git", ["-C", bare, "worktree", "add", "-q", "-b", "feat", feat, "dev"], { env: GITENV, stdio: "pipe" });
    const { reporter, lines } = mkReporter();
    expect(promote({ root: feat, reporter })).toBe(0);
    reporter.flush();
    expect(lines.join("\n")).toContain(".agent.pre-central");
    expect(existsSync(join(feat, ".agent.pre-central", "manifest.json"))).toBe(true);
    expect(lstatSync(join(feat, ".agent")).isSymbolicLink()).toBe(true);
    expect(git(feat, ["ls-files", "--", ".agent"])).toBe("");
    // The agents branch kept its single seed commit — no second write.
    expect(git(join(container, "agents"), ["log", "--oneline"]).split("\n")).toHaveLength(1);
    rmSync(container, { recursive: true, force: true });
  });

  test("already linked → ok no-op; standard repo → not-worktree-repo", () => {
    const { container, dev } = mkLegacyLayout();
    promote({ root: dev, reporter: mkReporter().reporter });
    const { reporter, lines } = mkReporter();
    expect(promote({ root: dev, reporter })).toBe(0);
    reporter.flush();
    expect(lines.join("\n")).toContain("nothing to promote");
    rmSync(container, { recursive: true, force: true });

    const std = mkdtempSync(join(tmpdir(), "harness-promote-std-"));
    cpSync(join(FIXTURES, "initialized"), std, { recursive: true });
    gitInit({ dir: std });
    expect(() => promote({ root: std, reporter: mkReporter().reporter })).toThrow(/bare-repo \+ worktrees/);
    rmSync(std, { recursive: true, force: true });
  });
});
