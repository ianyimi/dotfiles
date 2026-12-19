import { describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gitInit, mkTmpProject, rmProject, runCli } from "../../test/helpers.ts";
import { seedDemoSpec } from "../../test/specFixture.ts";

function setImportance(dir: string, value: string): void {
  const p = join(dir, ".agent", "manifest.json");
  const m = JSON.parse(readFileSync(p, "utf8"));
  m.workflow.importance = value;
  writeFileSync(p, `${JSON.stringify(m, null, 2)}\n`);
}

function setVerification(dir: string, verification: unknown): void {
  const p = join(dir, ".agent", "manifest.json");
  const m = JSON.parse(readFileSync(p, "utf8"));
  m.verification = verification;
  writeFileSync(p, `${JSON.stringify(m, null, 2)}\n`);
}

const PACKET_GOLDEN_HIGH = `Review packet for spec: demo-feature

## Edge cases (from spec.md)
- Empty item list renders the "No items" state
- Store rejects duplicate ids with a clear error

## Files to review (frontmatter touches[])
- src/demo/**

## Depth (workflow.importance: high)
Full checklist

## Checklist
.agent/skills/review/references/review-checklist.md

## harness check --diff
no checks configured

Run the review skill against this packet. The CLI does no code analysis (D12).`;

const PACKET_GOLDEN_MEDIUM = PACKET_GOLDEN_HIGH.replace(
  "## Depth (workflow.importance: high)\nFull checklist",
  "## Depth (workflow.importance: medium)\nBLOCKING sections + slop section only",
);

describe("review", () => {
  test("importance high → golden packet (full checklist)", async () => {
    const dir = mkTmpProject({ fixture: "initialized" });
    seedDemoSpec({ dir });
    setImportance(dir, "high");
    const r = await runCli({ argv: ["review", "demo-feature"], cwd: dir });
    expect(r.code).toBe(0);
    expect(r.stdout).toBe(PACKET_GOLDEN_HIGH);
    rmProject({ dir });
  });

  test("importance medium (default fixture) → golden packet (BLOCKING + slop only, D6)", async () => {
    const dir = mkTmpProject({ fixture: "initialized" });
    seedDemoSpec({ dir });
    const r = await runCli({ argv: ["review", "demo-feature"], cwd: dir });
    expect(r.code).toBe(0);
    expect(r.stdout).toBe(PACKET_GOLDEN_MEDIUM);
    rmProject({ dir });
  });

  test("spec missing → spec-not-found (no importance gate — D6 removed it)", async () => {
    const dir = mkTmpProject({ fixture: "initialized" });
    const r = await runCli({ argv: ["review", "ghost"], cwd: dir });
    expect(r.code).toBe(2);
    expect(r.stderr).toContain("spec-not-found");
    rmProject({ dir });
  });

  test("missing Edge cases section degrades gracefully", async () => {
    const dir = mkTmpProject({ fixture: "initialized" });
    const specDir = seedDemoSpec({ dir });
    const specPath = join(specDir, "spec.md");
    writeFileSync(specPath, readFileSync(specPath, "utf8").replace("## Edge cases", "## Something else"));
    const r = await runCli({ argv: ["review", "demo-feature"], cwd: dir });
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('(spec.md has no "## Edge cases" section — review the spec manually)');
    rmProject({ dir });
  });

  test("harness check --diff results appended to the packet, non-fatal on failure", async () => {
    const dir = mkTmpProject({ fixture: "initialized" });
    seedDemoSpec({ dir });
    setVerification(dir, { checks: [{ name: "lint", command: "echo checked:{files}; exit 1", scope: "diff" }] });
    gitInit({ dir });
    mkdirSync(join(dir, "src", "demo"), { recursive: true });
    writeFileSync(join(dir, "src", "demo", "extra.ts"), "export const x = 1;\n");
    const r = await runCli({ argv: ["review", "demo-feature"], cwd: dir });
    expect(r.code).toBe(0); // packet building itself never fails on check results (non-fatal)
    expect(r.stdout).toContain("## harness check --diff");
    expect(r.stdout).toContain("checked:src/demo/extra.ts");
    expect(r.stdout).toContain("lint: FAIL (exit 1)");
    rmProject({ dir });
  });
});

describe("review --diff", () => {
  test("no commits / empty diff → no changed files, exit 0", async () => {
    const dir = mkTmpProject({ fixture: "initialized" });
    gitInit({ dir });
    const r = await runCli({ argv: ["review", "--diff"], cwd: dir });
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("Review packet: diff mode\n");
    expect(r.stdout).toContain("(no changed files)");
    expect(r.stdout).toContain("no checks configured");
    rmProject({ dir });
  });

  test("changed files listed; no spec sections", async () => {
    const dir = mkTmpProject({ fixture: "initialized" });
    gitInit({ dir });
    writeFileSync(join(dir, "src", "components", "NewThing.tsx"), "export const x = 1;\n");
    const r = await runCli({ argv: ["review", "--diff"], cwd: dir });
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("## Changed files");
    expect(r.stdout).toContain("- src/components/NewThing.tsx");
    expect(r.stdout).not.toContain("## Edge cases");
    expect(r.stdout).not.toContain("## Depth");
    rmProject({ dir });
  });

  test("--diff <base> is passed through to the base arg", async () => {
    const dir = mkTmpProject({ fixture: "initialized" });
    gitInit({ dir });
    const r = await runCli({ argv: ["review", "--diff", "HEAD"], cwd: dir });
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("Review packet: diff mode (base: HEAD)");
    rmProject({ dir });
  });
});
