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

  test("nested fences, inline code spans, and {placeholder} links are ignored", async () => {
    const dir = mkTmpProject({ fixture: "initialized" });
    mkdirSync(join(dir, ".agent/docs/notes"), { recursive: true });
    writeFileSync(
      join(dir, ".agent/docs/notes/a.md"),
      [
        "`````markdown",
        "```",
        "[nested](./ghost1.md)",
        "```",
        "[still fenced](./ghost2.md)",
        "`````",
        "",
        "Inline `[code](./ghost3.md)` span.",
        "",
        "A [template row](stages/01_{name}/CONTEXT.md) example.",
        "",
      ].join("\n"),
    );
    expect(findings((await runCli({ argv: ["doctor", "--json"], cwd: dir })).stdout)).toEqual([]);
    rmProject({ dir });
  });
});
