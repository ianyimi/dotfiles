import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { EXIT, HarnessError } from "../lib/errors.ts";
import { parseFrontmatter } from "../lib/frontmatter.ts";
import { loadManifest } from "../lib/manifest.ts";
import { P } from "../lib/paths.ts";
import { diffChangedFiles, runChecks } from "./check.ts";

const CHECKLIST_PATH = ".agent/skills/review/references/review-checklist.md";

/** Collects `harness check --diff` output into a packet section — always present, never
 * fatal (D2's gatekeeper gets its own independent re-check regardless of pass/fail). */
function checkDiffSection(props: { root: string; base?: string }): string[] {
  const lines: string[] = [];
  runChecks({ root: props.root, mode: "diff", base: props.base, stdout: (l) => lines.push(l) });
  return ["## harness check --diff", ...lines, ""];
}

/**
 * Emits the review working packet for a spec: edge cases, touches[] file globs, a depth
 * hint from workflow.importance (D6), the checklist path, and non-fatal `harness check
 * --diff` results. The ANALYSIS is the review skill's job — this command is packaging
 * only (D12).
 *
 * @param props.root - Project root.
 * @param props.slug - Spec slug.
 * @param props.stdout - Line sink.
 * @returns EXIT.OK.
 * @throws {HarnessError} "spec-not-found" when the spec dir or spec.md is missing.
 */
export function buildReviewPacket(props: { root: string; slug: string; stdout: (s: string) => void }): number {
  const { manifest } = loadManifest({ root: props.root });

  const specPath = join(props.root, P.specs, props.slug, "spec.md");
  if (!existsSync(specPath)) {
    throw new HarnessError("spec-not-found", `no spec.md for "${props.slug}"`, { hint: "harness spec list" });
  }
  const text = readFileSync(specPath, "utf8");
  const { data } = parseFrontmatter({ text });

  const lines = text.split("\n");
  const start = lines.findIndex((l) => l.trim() === "## Edge cases");
  let edgeCases: string[];
  if (start === -1) {
    edgeCases = ['(spec.md has no "## Edge cases" section — review the spec manually)'];
  } else {
    let end = lines.length;
    for (let i = start + 1; i < lines.length; i++) {
      if ((lines[i] as string).startsWith("## ")) {
        end = i;
        break;
      }
    }
    edgeCases = lines.slice(start + 1, end);
    while (edgeCases.length > 0 && (edgeCases[edgeCases.length - 1] as string).trim() === "") edgeCases.pop();
    while (edgeCases.length > 0 && (edgeCases[0] as string).trim() === "") edgeCases.shift();
  }

  const touches = Array.isArray(data["touches"]) ? (data["touches"] as string[]) : [];
  const touchLines = touches.length > 0 ? touches.map((t) => `- ${t}`) : ["- (touches[] empty — review files changed for this spec)"];

  // D6: the importance gate is gone — every project gets reviewed, just at different depth.
  const depth = manifest.workflow.importance === "high" ? "Full checklist" : "BLOCKING sections + slop section only";

  const out = [
    `Review packet for spec: ${props.slug}`,
    "",
    "## Edge cases (from spec.md)",
    ...edgeCases,
    "",
    "## Files to review (frontmatter touches[])",
    ...touchLines,
    "",
    `## Depth (workflow.importance: ${manifest.workflow.importance})`,
    depth,
    "",
    "## Checklist",
    CHECKLIST_PATH,
    "",
    ...checkDiffSection({ root: props.root }),
    "Run the review skill against this packet. The CLI does no code analysis (D12).",
  ];
  for (const line of out) props.stdout(line);
  return EXIT.OK;
}

/**
 * Emits the review working packet for developer-written code: the changed-file list, the
 * checklist path, and `harness check --diff` results — no spec sections, since standalone
 * diff review has no spec to trace hunks against (Out of Scope: no auto-applied fixes here;
 * the developer reviews the plan of action as today).
 *
 * @param props.root - Project root.
 * @param props.base - Optional `--diff` base ref/sha.
 * @param props.stdout - Line sink.
 * @returns EXIT.OK.
 */
export function buildReviewDiffPacket(props: { root: string; base?: string; stdout: (s: string) => void }): number {
  const files = diffChangedFiles({ root: props.root, base: props.base });
  const fileLines = files.length > 0 ? files.map((f) => `- ${f}`) : ["(no changed files)"];

  const out = [
    `Review packet: diff mode${props.base !== undefined ? ` (base: ${props.base})` : ""}`,
    "",
    "## Changed files",
    ...fileLines,
    "",
    "## Checklist",
    CHECKLIST_PATH,
    "",
    ...checkDiffSection({ root: props.root, base: props.base }),
    "Run the review skill against this packet. The CLI does no code analysis (D12).",
  ];
  for (const line of out) props.stdout(line);
  return EXIT.OK;
}
