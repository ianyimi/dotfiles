import { describe, expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { mkTmpProject, rmProject } from "../../test/helpers.ts";
import { loadManifest, saveManifest, validateManifest } from "./manifest.ts";

function fixtureManifest(): Record<string, unknown> {
  const dir = mkTmpProject({ fixture: "initialized" });
  const value = JSON.parse(readFileSync(join(dir, ".agent", "manifest.json"), "utf8"));
  rmProject({ dir });
  return value;
}

describe("validateManifest", () => {
  test("fixture manifest loads clean with no warnings", () => {
    const { manifest, warnings } = validateManifest({ value: fixtureManifest() });
    expect(manifest.project).toBe("initialized");
    expect(warnings).toEqual([]);
  });

  for (const key of [
    "schema_version",
    "project",
    "description",
    "harness",
    "platforms",
    "workflow",
    "modules",
    "standards_domains",
    "dependencies",
    "doctor",
  ]) {
    test(`missing required key throws naming it: ${key}`, () => {
      const value = fixtureManifest();
      delete value[key];
      expect(() => validateManifest({ value })).toThrow(new RegExp(key));
    });
  }

  test("fills defaults: budgets, stale_spec_days, commit_mode, models", () => {
    const value = fixtureManifest();
    delete (value["doctor"] as Record<string, unknown>)["budgets"];
    delete (value["doctor"] as Record<string, unknown>)["stale_spec_days"];
    delete (value["workflow"] as Record<string, unknown>)["commit_mode"];
    const { manifest } = validateManifest({ value });
    expect(manifest.doctor.budgets.preferences_lines).toBe(80);
    expect(manifest.doctor.budgets.anti_patterns_lines).toBe(40);
    expect(manifest.doctor.stale_spec_days).toBe(14);
    expect(manifest.workflow.commit_mode).toBe("message-only");
    // models is optional pre-09 — fully defaulted, partial overrides merged.
    expect(manifest.models).toEqual({
      subagent_selection: "dynamic",
      advisor: true,
      tiers: {
        frontier: "anthropic/claude-fable-5",
        standard: "anthropic/claude-sonnet-5",
        cheap: "anthropic/claude-haiku-4-5",
      },
    });
    const withPartial = fixtureManifest();
    withPartial["models"] = { advisor: false, tiers: { cheap: "haiku" } };
    const merged = validateManifest({ value: withPartial }).manifest.models;
    expect(merged.advisor).toBe(false);
    expect(merged.subagent_selection).toBe("dynamic");
    expect(merged.tiers).toEqual({
      frontier: "anthropic/claude-fable-5",
      standard: "anthropic/claude-sonnet-5",
      cheap: "haiku",
    });
    const bad = fixtureManifest();
    bad["models"] = { subagent_selection: "sometimes" };
    expect(() => validateManifest({ value: bad })).toThrow(/subagent_selection/);
  });

  test("unknown top-level key warns and survives round-trip", () => {
    const dir = mkTmpProject({ fixture: "initialized" });
    const value = JSON.parse(readFileSync(join(dir, ".agent", "manifest.json"), "utf8"));
    value["my_custom_key"] = { a: 1 };
    writeFileSync(join(dir, ".agent", "manifest.json"), JSON.stringify(value));
    const { manifest, warnings } = loadManifest({ root: dir });
    expect(warnings).toEqual(["manifest.json: unknown key `my_custom_key` — kept"]);
    saveManifest({ root: dir, manifest });
    const reloaded = JSON.parse(readFileSync(join(dir, ".agent", "manifest.json"), "utf8"));
    expect(reloaded["my_custom_key"]).toEqual({ a: 1 });
    rmProject({ dir });
  });

  test("unknown platform id throws", () => {
    const value = fixtureManifest();
    (value["platforms"] as Record<string, unknown>)["active"] = ["omp", "cursor"];
    expect(() => validateManifest({ value })).toThrow(/unknown platform id "cursor"/);
  });

  test("dependency missing repo throws", () => {
    const value = fixtureManifest();
    value["dependencies"] = [{ package: "convex", version: "1.0.0" }];
    expect(() => validateManifest({ value })).toThrow(/missing repo/);
  });

  test("workflow.review: fixture (no legacy input) defaults to \"ask\"", () => {
    const { manifest, warnings } = validateManifest({ value: fixtureManifest() });
    expect(manifest.workflow.review).toBe("ask");
    expect(warnings).toEqual([]);
  });

  test("workflow.review: legacy post_implement_polish migrates with a deprecation warning (D5)", () => {
    const truthy = fixtureManifest();
    delete (truthy["workflow"] as Record<string, unknown>)["review"];
    (truthy["workflow"] as Record<string, unknown>)["post_implement_polish"] = true;
    const a = validateManifest({ value: truthy });
    expect(a.manifest.workflow.review).toBe("auto");
    expect(a.warnings.some((w) => w.includes("post_implement_polish") && w.includes("deprecated"))).toBe(true);

    const falsy = fixtureManifest();
    delete (falsy["workflow"] as Record<string, unknown>)["review"];
    (falsy["workflow"] as Record<string, unknown>)["post_implement_polish"] = false;
    const b = validateManifest({ value: falsy });
    expect(b.manifest.workflow.review).toBe("ask");
    expect(b.warnings.some((w) => w.includes("post_implement_polish"))).toBe(true);
  });

  test("workflow.review: invalid value throws", () => {
    const value = fixtureManifest();
    (value["workflow"] as Record<string, unknown>)["review"] = "sometimes";
    expect(() => validateManifest({ value })).toThrow(/workflow\.review/);
  });

  test("verification: absent is fine; present checks[] validated (D7)", () => {
    const bare = fixtureManifest();
    bare["verification"] = { hooks: true };
    const { manifest } = validateManifest({ value: bare });
    expect(manifest.verification).toEqual({ hooks: true, checks: [] });

    const withChecks = fixtureManifest();
    withChecks["verification"] = {
      checks: [{ name: "lint", command: "eslint {files}", scope: "files", fast: true }],
      deny: ["Bash(curl *)"],
    };
    const { manifest: m2 } = validateManifest({ value: withChecks });
    expect(m2.verification?.checks).toEqual([{ name: "lint", command: "eslint {files}", scope: "files", fast: true }]);
    expect(m2.verification?.deny).toEqual(["Bash(curl *)"]);
  });

  test("verification: bad scope, missing name/command, non-boolean fast, non-string deny all throw", () => {
    const badScope = fixtureManifest();
    badScope["verification"] = { checks: [{ name: "x", command: "true", scope: "bogus" }] };
    expect(() => validateManifest({ value: badScope })).toThrow(/verification\.checks\[0\]\.scope/);

    const noName = fixtureManifest();
    noName["verification"] = { checks: [{ command: "true", scope: "repo" }] };
    expect(() => validateManifest({ value: noName })).toThrow(/verification\.checks\[0\]\.name/);

    const badFast = fixtureManifest();
    badFast["verification"] = { checks: [{ name: "x", command: "true", scope: "repo", fast: "yes" }] };
    expect(() => validateManifest({ value: badFast })).toThrow(/verification\.checks\[0\]\.fast/);

    const badDeny = fixtureManifest();
    badDeny["verification"] = { deny: [1, 2] };
    expect(() => validateManifest({ value: badDeny })).toThrow(/verification\.deny/);
  });
});

describe("loadManifest", () => {
  test("not-initialized when file missing", () => {
    const dir = mkTmpProject({ fixture: "empty-project" });
    expect(() => loadManifest({ root: dir })).toThrow(/not initialized/);
    rmProject({ dir });
  });
  test("invalid JSON reports manifest-invalid", () => {
    const dir = mkTmpProject({ fixture: "initialized" });
    writeFileSync(join(dir, ".agent", "manifest.json"), "{ nope");
    expect(() => loadManifest({ root: dir })).toThrow(/invalid JSON/);
    rmProject({ dir });
  });
});
