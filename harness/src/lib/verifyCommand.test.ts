import { describe, expect, test } from "bun:test";
import { parseVerifyCommand } from "./verifyCommand.ts";

describe("parseVerifyCommand", () => {
  test("legacy convention: no backticks → the whole line is one command, no hint/note", () => {
    const p = parseVerifyCommand({ verify: `bun -e "console.log('t1 ok')"` });
    expect(p).toEqual({ commands: [`bun -e "console.log('t1 ok')"`], cwd: null, note: null });
  });

  test("2026-10-18-run-recovery Step 2: two vitest commands, a cwd hint, trailing prose note", () => {
    const verify =
      "`npx vitest run src/lib/constants.test.ts convex/engine/alerts.test.ts` (from `apps/app`) passes; " +
      "`npx vitest run convex/workflows/cop/volunteerEngagement/v1_0_0/handler.test.ts` still passes " +
      '(it asserts `flagAttention`\'s `reason` arg values, e.g. `"shelbyLogFailed"` — those are the raw ' +
      "`AttentionReason` keys passed internally between steps, unaffected by this display-only change).";
    const p = parseVerifyCommand({ verify });
    expect(p.commands).toEqual([
      "npx vitest run src/lib/constants.test.ts convex/engine/alerts.test.ts",
      "npx vitest run convex/workflows/cop/volunteerEngagement/v1_0_0/handler.test.ts",
    ]);
    expect(p.cwd).toBe("apps/app");
    expect(p.note).not.toBeNull();
    // Identifiers/quoted strings from the parenthetical never leak into the commands.
    expect(p.commands.join(" ")).not.toContain("flagAttention");
  });

  test("2026-10-18-run-recovery Step 1: a path span and manual prose are kept out of commands", () => {
    const verify =
      "`pnpm typecheck` (from `apps/app`); open `/workflows/volunteer-engagement` and confirm the " +
      "Settings button sits at the header row's far right, same line as the title.";
    const p = parseVerifyCommand({ verify });
    expect(p.commands).toEqual(["pnpm typecheck"]);
    expect(p.cwd).toBe("apps/app");
    expect(p.note).toContain("/workflows/volunteer-engagement");
    expect(p.note).toContain("confirm the Settings button");
  });

  test("chained commands in one backtick span stay chained", () => {
    const p = parseVerifyCommand({
      verify: "`npx vitest run src/features/WorkflowRuns/components/RunOperatorActions.test.tsx && pnpm typecheck`",
    });
    expect(p.commands).toEqual(["npx vitest run src/features/WorkflowRuns/components/RunOperatorActions.test.tsx && pnpm typecheck"]);
    expect(p.note).toBeNull();
  });

  test("no (from ...) hint → cwd is null", () => {
    const p = parseVerifyCommand({ verify: "`npx vitest run convex/engine/runs.test.ts`" });
    expect(p.cwd).toBeNull();
    expect(p.commands).toEqual(["npx vitest run convex/engine/runs.test.ts"]);
  });

  test("pure prose with no command-shaped backtick span → zero commands, full text as note", () => {
    const p = parseVerifyCommand({ verify: "open `/settings` and confirm the toggle is on" });
    expect(p.commands).toEqual([]);
    expect(p.note).toContain("/settings");
  });
});
