import { describe, expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gitInit, mkTmpProject, rmProject, runCli } from "../../test/helpers.ts";

function setVerification(dir: string, verification: unknown): void {
  const p = join(dir, ".agent", "manifest.json");
  const m = JSON.parse(readFileSync(p, "utf8"));
  m.verification = verification;
  writeFileSync(p, `${JSON.stringify(m, null, 2)}\n`);
}

describe("check", () => {
  test("no verification block → no checks configured, exit 0", async () => {
    const dir = mkTmpProject({ fixture: "initialized" });
    const r = await runCli({ argv: ["check"], cwd: dir });
    expect(r.code).toBe(0);
    expect(r.stdout).toBe("no checks configured");
    rmProject({ dir });
  });

  test("schema validation: bad scope rejected at manifest load", async () => {
    const dir = mkTmpProject({ fixture: "initialized" });
    setVerification(dir, { checks: [{ name: "x", command: "true", scope: "bogus" }] });
    const r = await runCli({ argv: ["check"], cwd: dir });
    expect(r.code).toBe(2);
    expect(r.stderr).toContain("manifest-invalid");
    expect(r.stderr).toContain("scope");
    rmProject({ dir });
  });

  test("scope filtering: repo mode runs only scope:repo checks", async () => {
    const dir = mkTmpProject({ fixture: "initialized" });
    setVerification(dir, {
      checks: [
        { name: "repo-check", command: "echo repo-ran", scope: "repo" },
        { name: "diff-check", command: "echo diff-ran", scope: "diff" },
        { name: "files-check", command: "echo files-ran", scope: "files" },
      ],
    });
    const r = await runCli({ argv: ["check"], cwd: dir });
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("repo-check: pass");
    expect(r.stdout).not.toContain("diff-ran");
    expect(r.stdout).not.toContain("files-ran");
    rmProject({ dir });
  });

  test("{files} substitution in files mode", async () => {
    const dir = mkTmpProject({ fixture: "initialized" });
    setVerification(dir, { checks: [{ name: "lint", command: "echo {files}", scope: "files" }] });
    const r = await runCli({ argv: ["check", "--files", "a.ts,b.ts"], cwd: dir });
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("echo a.ts b.ts");
    expect(r.stdout).toContain("lint: pass");
    rmProject({ dir });
  });

  test("--diff with no commits / empty diff → nothing to check, exit 0", async () => {
    const dir = mkTmpProject({ fixture: "initialized" });
    setVerification(dir, { checks: [{ name: "diff-check", command: "true", scope: "diff" }] });
    gitInit({ dir });
    const r = await runCli({ argv: ["check", "--diff"], cwd: dir });
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("nothing to check");
    rmProject({ dir });
  });

  test("--diff with a changed file: scope:diff substitutes {files}, scope:repo always runs, scope:files excluded", async () => {
    const dir = mkTmpProject({ fixture: "initialized" });
    setVerification(dir, {
      checks: [
        { name: "diff-check", command: "echo {files}", scope: "diff" },
        { name: "repo-check", command: "true", scope: "repo" },
        { name: "files-check", command: "true", scope: "files" },
      ],
    });
    gitInit({ dir });
    writeFileSync(join(dir, "src", "new.ts"), "export const x = 1;\n");
    const r = await runCli({ argv: ["check", "--diff"], cwd: dir });
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("echo src/new.ts");
    expect(r.stdout).toContain("repo-check: pass");
    expect(r.stdout).not.toContain("files-check");
    rmProject({ dir });
  });

  test("failing check: exit FINDINGS with only the last 20 lines of output", async () => {
    const dir = mkTmpProject({ fixture: "initialized" });
    setVerification(dir, {
      checks: [{ name: "boom", command: 'for i in $(seq 1 25); do echo "line-$i"; done; exit 1', scope: "repo" }],
    });
    const r = await runCli({ argv: ["check"], cwd: dir });
    expect(r.code).toBe(1);
    const stdoutLines = r.stdout.split("\n");
    expect(stdoutLines).not.toContain("line-1");
    expect(stdoutLines).not.toContain("line-5");
    expect(stdoutLines).toContain("line-6");
    expect(stdoutLines).toContain("line-25");
    expect(r.stdout).toContain("boom: FAIL (exit 1)");
    rmProject({ dir });
  });

  test("--fast filters to fast:true checks only", async () => {
    const dir = mkTmpProject({ fixture: "initialized" });
    setVerification(dir, {
      checks: [
        { name: "quick", command: "echo quick-ran", scope: "files", fast: true },
        { name: "slow", command: "echo slow-ran", scope: "files" },
      ],
    });
    const r = await runCli({ argv: ["check", "--fast", "--files", "a.ts"], cwd: dir });
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("quick: pass");
    expect(r.stdout).not.toContain("slow-ran");
    rmProject({ dir });
  });

  test("--files with an empty list → nothing to check, exit 0", async () => {
    const dir = mkTmpProject({ fixture: "initialized" });
    setVerification(dir, { checks: [{ name: "x", command: "true", scope: "files" }] });
    const r = await runCli({ argv: ["check", "--files", ""], cwd: dir });
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("nothing to check");
    rmProject({ dir });
  });
});
