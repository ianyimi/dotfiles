import { describe, expect, test } from "bun:test";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gitInit, mkTmpProject, rmProject, runCli } from "../../test/helpers.ts";
import { DEMO_SPEC_TASKS, seedDemoSpec } from "../../test/specFixture.ts";

function setup(): { dir: string; specDir: string } {
  const dir = mkTmpProject({ fixture: "initialized" });
  return { dir, specDir: seedDemoSpec({ dir }) };
}
const tasksPath = (specDir: string) => join(specDir, "spec-tasks.md");
const statePath = (specDir: string) => join(specDir, ".implement-state.json");
const readState = (specDir: string) => JSON.parse(readFileSync(statePath(specDir), "utf8"));

const STATUS_GOLDEN = `Spec: demo-feature — 3 task groups, 0/5 steps done

ID  Title                 Steps  Verify                         State
T1  Scaffold demo module  0/2    bun -e "console.log('t1 ok')"  next
T2  Wire list rendering   0/2    bun -e "process.exit(0)"       pending
T3  Manual smoke          0/1    manual                         pending`;

describe("implement status", () => {
  test("golden table; bare subcommand defaults to status", async () => {
    const { dir } = setup();
    const r = await runCli({ argv: ["implement", "demo-feature", "status"], cwd: dir });
    expect(r.code).toBe(0);
    expect(r.stdout).toBe(STATUS_GOLDEN);
    const bare = await runCli({ argv: ["implement", "demo-feature"], cwd: dir });
    expect(bare.stdout).toContain(STATUS_GOLDEN);
    rmProject({ dir });
  });
  test("unknown slug → spec-not-found, exit 2", async () => {
    const { dir } = setup();
    const r = await runCli({ argv: ["implement", "nope", "status"], cwd: dir });
    expect(r.code).toBe(2);
    expect(r.stderr).toContain("spec-not-found");
    rmProject({ dir });
  });
});

const NEXT_T1_GOLDEN = `# demo-feature — T1: Scaffold demo module

Why: every later group imports from these files.
Verify: bun -e "console.log('t1 ok')"

## Steps
- [ ] 1. Create \`src/demo/types.ts\` with the \`DemoItem\` interface
- [ ] 2. Create \`src/demo/store.ts\` + \`src/demo/store.test.ts\`

## Spec section (from spec.md)
## T1 — Scaffold demo module
Create \`types.ts\` (interface \`DemoItem { id: string; label: string }\`) and \`store.ts\`
(\`createDemoStore(props: { items: DemoItem[] })\`).

## Context files (harness context --for "Scaffold demo module")
(none — no context rules matched)

## Conventions
Read .agent/docs/standards/naming-conventions.md before writing any code.`;

describe("implement next", () => {
  test("golden packet for first open group", async () => {
    const { dir } = setup();
    const r = await runCli({ argv: ["implement", "demo-feature", "next"], cwd: dir });
    expect(r.code).toBe(0);
    expect(r.stdout).toBe(NEXT_T1_GOLDEN);
    rmProject({ dir });
  });
  test("--from targets a specific group", async () => {
    const { dir } = setup();
    const r = await runCli({ argv: ["implement", "demo-feature", "next", "--from", "T2"], cwd: dir });
    expect(r.stdout).toContain("# demo-feature — T2: Wire list rendering");
    expect(r.stdout).toContain('Verify: bun -e "process.exit(0)"');
    rmProject({ dir });
  });
  test("dep note appears iff registry.md has entries", async () => {
    const { dir } = setup();
    appendFileSync(join(dir, ".agent", "dependencies", "registry.md"), "\n| convex | 1.17.0 | github.com/x/y | abc |\n");
    const r = await runCli({ argv: ["implement", "demo-feature", "next"], cwd: dir });
    expect(r.stdout).toContain("## Dependency sources");
    expect(r.stdout).toContain(".agent/dependencies/registry.md");
    rmProject({ dir });
  });
});

describe("implement verify + done — full loop", () => {
  test("next → verify pass → done ticks boxes, updates state, logs; resume from T2", async () => {
    const { dir, specDir } = setup();
    const v = await runCli({ argv: ["implement", "demo-feature", "verify", "T1"], cwd: dir });
    expect(v.code).toBe(0);
    expect(v.stdout).toContain("t1 ok");
    expect(v.stdout).toContain("T1 verify: pass");
    let st = readState(specDir);
    expect(st.groups.T1).toMatchObject({ attempts: 1, last_result: "pass", last_exit_code: 0 });
    const d = await runCli({ argv: ["implement", "demo-feature", "done", "T1"], cwd: dir });
    expect(d.code).toBe(0);
    const tasks = readFileSync(tasksPath(specDir), "utf8");
    expect(tasks).toContain("- [x] 1. Create `src/demo/types.ts`");
    expect(tasks).toContain("- [x] 2. Create `src/demo/store.ts`");
    expect(tasks).toContain("- [ ] 1. Create `src/demo/render.ts`"); // T2 untouched
    st = readState(specDir);
    expect(typeof st.updated).toBe("string");
    // session log got a line (path: .agent/docs/session-log/YYYY/MM/YYYY-MM-DD.log.md)
    const now = new Date();
    const y = String(now.getFullYear());
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const day = `${y}-${m}-${String(now.getDate()).padStart(2, "0")}`;
    const log = readFileSync(join(dir, ".agent", "docs", "session-log", y, m, `${day}.log.md`), "utf8");
    expect(log).toContain("implement demo-feature: T1 done");
    // resume: status shows T1 done, T2 next; next emits T2
    const s = await runCli({ argv: ["implement", "demo-feature", "status"], cwd: dir });
    expect(s.stdout).toContain("T1  Scaffold demo module  2/2");
    expect(s.stdout).toMatch(/T2 {2}Wire list rendering.*next/);
    const n = await runCli({ argv: ["implement", "demo-feature", "next"], cwd: dir });
    expect(n.stdout).toContain("# demo-feature — T2: Wire list rendering");
    rmProject({ dir });
  });

  test("failed verify blocks done; --force needs and logs a reason", async () => {
    const { dir, specDir } = setup();
    writeFileSync(tasksPath(specDir), DEMO_SPEC_TASKS.replace(`bun -e "console.log('t1 ok')"`, `bun -e "process.exit(1)"`));
    const v = await runCli({ argv: ["implement", "demo-feature", "verify", "T1"], cwd: dir });
    expect(v.code).toBe(1);
    expect(v.stdout).toContain("T1 verify: FAIL (exit 1)");
    expect(readState(specDir).groups.T1).toMatchObject({ last_result: "fail", last_exit_code: 1 });
    const d1 = await runCli({ argv: ["implement", "demo-feature", "done", "T1"], cwd: dir });
    expect(d1.code).toBe(2);
    expect(d1.stderr).toContain("verify-not-passed");
    const d2 = await runCli({ argv: ["implement", "demo-feature", "done", "T1", "--force"], cwd: dir });
    expect(d2.code).toBe(2);
    expect(d2.stderr).toContain("force-reason-required");
    const d3 = await runCli({
      argv: ["implement", "demo-feature", "done", "T1", "--force", "--reason", "flaky sandbox"],
      cwd: dir,
    });
    expect(d3.code).toBe(0);
    expect(readState(specDir).groups.T1.forced.reason).toBe("flaky sandbox");
    expect(readFileSync(tasksPath(specDir), "utf8")).toContain("- [x] 1. Create `src/demo/types.ts`");
    rmProject({ dir });
  });

  test("done without any verify is blocked", async () => {
    const { dir } = setup();
    const d = await runCli({ argv: ["implement", "demo-feature", "done", "T2"], cwd: dir });
    expect(d.code).toBe(2);
    expect(d.stderr).toContain("never run");
    rmProject({ dir });
  });

  test("manual group: verify needs --confirmed", async () => {
    const { dir, specDir } = setup();
    const v1 = await runCli({ argv: ["implement", "demo-feature", "verify", "T3"], cwd: dir });
    expect(v1.code).toBe(1);
    expect(v1.stdout).toContain("manual verification required for T3");
    const v2 = await runCli({ argv: ["implement", "demo-feature", "verify", "T3", "--confirmed"], cwd: dir });
    expect(v2.code).toBe(0);
    expect(readState(specDir).groups.T3).toMatchObject({ last_result: "pass", last_exit_code: null });
    const d = await runCli({ argv: ["implement", "demo-feature", "done", "T3"], cwd: dir });
    expect(d.code).toBe(0);
    rmProject({ dir });
  });
});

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

describe("implement verify — markdown Verify: text (2026-10-18-run-recovery regression)", () => {
  test("backtick commands + cwd hint run for real; prose never reaches the shell", async () => {
    const { dir, specDir } = setup();
    mkdirSync(join(dir, "sub"), { recursive: true });
    writeFileSync(join(dir, "sub", "marker.txt"), "x");
    const verifyLine =
      "Verify: `node -e \"process.exit(require('fs').existsSync('marker.txt') ? 0 : 1)\"` (from `sub`) passes; " +
      "open `/workflows/volunteer-engagement` and confirm the button moved.";
    const text = `${DEMO_SPEC_TASKS}\n## T4 — Cwd + prose demo\nWhy: regression for the markdown Verify parser.\n${verifyLine}\n\n- [ ] 1. n/a\n`;
    writeFileSync(tasksPath(specDir), text);

    const v = await runCli({ argv: ["implement", "demo-feature", "verify", "T4"], cwd: dir });
    expect(v.stdout).toContain("T4 verify command: node -e");
    expect(v.stdout).toContain("(cwd: sub)");
    expect(v.stdout).toContain("T4 verify note (manual check): passes; open `/workflows/volunteer-engagement` and confirm the button moved.");
    expect(v.stdout).not.toContain("command not found");
    expect(v.stdout).toContain("T4 verify: pass");
    expect(v.code).toBe(0);
    expect(readState(specDir).groups.T4).toMatchObject({ last_result: "pass", last_exit_code: 0 });
    rmProject({ dir });
  });

  test("two backtick-quoted commands on one Verify line chain with && and run from the hinted cwd", async () => {
    const { dir, specDir } = setup();
    mkdirSync(join(dir, "sub"), { recursive: true });
    writeFileSync(join(dir, "sub", "run.js"), "process.exit(0);\n");
    const text =
      `${DEMO_SPEC_TASKS}\n## T5 — Two commands\nWhy: regression — several backtick-quoted commands on one Verify line.\n` +
      "Verify: `node run.js` (from `sub`) passes; `node run.js` still passes.\n\n- [ ] 1. n/a\n";
    writeFileSync(tasksPath(specDir), text);

    const v = await runCli({ argv: ["implement", "demo-feature", "verify", "T5"], cwd: dir });
    expect(v.stdout).toContain("T5 verify command: node run.js && node run.js");
    expect(v.stdout).toContain("(cwd: sub)");
    expect(v.stdout).toContain("T5 verify: pass");
    expect(v.code).toBe(0);
    rmProject({ dir });
  });

  test("no command-shaped backtick span behaves like manual: requires --confirmed", async () => {
    const { dir, specDir } = setup();
    const text =
      `${DEMO_SPEC_TASKS}\n## T6 — Pure manual, markdown-flavored\nWhy: regression — prose-only Verify text with no real command.\n` +
      "Verify: open `/settings` and confirm the toggle is on.\n\n- [ ] 1. n/a\n";
    writeFileSync(tasksPath(specDir), text);

    const v1 = await runCli({ argv: ["implement", "demo-feature", "verify", "T6"], cwd: dir });
    expect(v1.code).toBe(1);
    expect(v1.stdout).toContain("manual verification required for T6");
    const v2 = await runCli({ argv: ["implement", "demo-feature", "verify", "T6", "--confirmed"], cwd: dir });
    expect(v2.code).toBe(0);
    expect(readState(specDir).groups.T6).toMatchObject({ last_result: "pass", last_exit_code: null });
    rmProject({ dir });
  });
});

describe("implement verify --prove (D10)", () => {
  function proveSetup(): { dir: string; specDir: string } {
    const { dir, specDir } = setup();
    const text =
      `${DEMO_SPEC_TASKS}\n` +
      "## T7 — Prove real impl\n" +
      "Why: regression test for --prove (D10) — red when stashed.\n" +
      'Verify: bun -e "process.exit(require(\'fs\').existsSync(\'impl.js\') ? 0 : 1)"\n\n' +
      "- [ ] 1. Create `impl.js` with the real implementation\n\n" +
      "## T8 — Prove vacuous test\n" +
      "Why: regression test for --prove (D10) — stayed-green finding.\n" +
      'Verify: bun -e "process.exit(0)"\n\n' +
      "- [ ] 1. Create `impl2.js` with the real implementation\n\n" +
      "## T9 — Tests only, nothing to stash\n" +
      "Why: regression — refuse --prove with no non-test paths.\n" +
      'Verify: bun -e "process.exit(0)"\n\n' +
      "- [ ] 1. Add `src/demo/store.test.ts` covering edge cases\n";
    writeFileSync(tasksPath(specDir), text);
    gitInit({ dir });
    writeFileSync(join(dir, "impl.js"), "module.exports = 1;\n");
    writeFileSync(join(dir, "impl2.js"), "module.exports = 2;\n");
    return { dir, specDir };
  }

  test("red: verify fails without the stashed implementation, as expected — exit OK, prove recorded", async () => {
    const { dir, specDir } = proveSetup();
    const r = await runCli({ argv: ["implement", "demo-feature", "verify", "T7", "--prove"], cwd: dir });
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("T7 --prove: red");
    expect(readState(specDir).groups.T7.prove).toBe("red");
    expect(readFileSync(join(dir, "impl.js"), "utf8")).toBe("module.exports = 1;\n"); // restored
    rmProject({ dir });
  });

  test("stayed-green: verify still passes without the implementation — a finding, exit FINDINGS", async () => {
    const { dir, specDir } = proveSetup();
    const r = await runCli({ argv: ["implement", "demo-feature", "verify", "T8", "--prove"], cwd: dir });
    expect(r.code).toBe(1);
    expect(r.stdout).toContain("T8 --prove: FINDING");
    expect(r.stdout).toContain("stayed-green");
    expect(readState(specDir).groups.T8.prove).toBe("stayed-green");
    expect(readFileSync(join(dir, "impl2.js"), "utf8")).toBe("module.exports = 2;\n"); // restored
    rmProject({ dir });
  });

  test("refused: manual verify", async () => {
    const { dir } = proveSetup();
    const r = await runCli({ argv: ["implement", "demo-feature", "verify", "T3", "--prove"], cwd: dir });
    expect(r.code).toBe(2);
    expect(r.stderr).toContain("prove-refused");
    expect(r.stderr).toContain("manual");
    rmProject({ dir });
  });

  test("refused: prose-only verify text (no extractable shell command)", async () => {
    const { dir, specDir } = proveSetup();
    const text = readFileSync(tasksPath(specDir), "utf8").replace(
      "## T9 — Tests only, nothing to stash",
      "## T10 — Pure manual, markdown-flavored\nWhy: regression.\nVerify: open `/settings` and confirm the toggle is on.\n\n- [ ] 1. n/a\n\n## T9 — Tests only, nothing to stash",
    );
    writeFileSync(tasksPath(specDir), text);
    const r = await runCli({ argv: ["implement", "demo-feature", "verify", "T10", "--prove"], cwd: dir });
    expect(r.code).toBe(2);
    expect(r.stderr).toContain("prove-refused");
    expect(r.stderr).toContain("prose-only");
    rmProject({ dir });
  });

  test("refused: no non-test implementation paths recorded", async () => {
    const { dir } = proveSetup();
    const r = await runCli({ argv: ["implement", "demo-feature", "verify", "T9", "--prove"], cwd: dir });
    expect(r.code).toBe(2);
    expect(r.stderr).toContain("prove-refused");
    expect(r.stderr).toContain("nothing to stash");
    rmProject({ dir });
  });
});
