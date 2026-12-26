import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { CheckFinding, DoctorCheck } from "../commands/doctor.ts";
import { walk } from "../lib/fsx.ts";
import { P } from "../lib/paths.ts";

/** Link targets the project generates rather than authors — never checked for existence. */
const GENERATED_BASENAMES: Record<string, true> = { "directory-structure.md": true, "index.yml": true };
const LINK_RE = /\[[^\]]*\]\(([^)]+)\)/g;

/**
 * Blanks out fenced code blocks and inline code spans so example links inside them are
 * never flagged. Fence tracking is length-aware: a block opened with N backticks only
 * closes on a line of ≥ N backticks, so nested fences (````` wrapping ```) stay inside
 * the outer block. Keeps the same line count so offsets stay meaningful for callers.
 *
 * @param props.text - Raw markdown.
 * @returns Text with fenced-block lines and inline code spans replaced by blanks.
 */
function stripCode(props: { text: string }): string {
  const lines = props.text.split("\n");
  const kept: string[] = [];
  let openLen = 0; // 0 = not inside a fence
  for (const line of lines) {
    const fence = /^(`{3,})/.exec(line.trim());
    if (fence !== null) {
      const len = (fence[1] as string).length;
      if (openLen === 0) openLen = len;
      else if (len >= openLen) openLen = 0;
      kept.push("");
      continue;
    }
    kept.push(openLen > 0 ? "" : line.replace(/`[^`]*`/g, ""));
  }
  return kept.join("\n");
}

/**
 * Pulls out relative link targets worth resolving: drops http(s)/mailto links, pure
 * anchor links (`#section`), other URL schemes (`omp://`, `local://`, …), links with
 * `{placeholders}` (template examples), and links to known-generated files.
 *
 * @param props.text - Markdown with fenced blocks already stripped.
 * @returns Href strings (anchor fragment removed) that should resolve on disk.
 */
function extractCheckableLinks(props: { text: string }): string[] {
  const hrefs: string[] = [];
  for (const match of props.text.matchAll(LINK_RE)) {
    const href = (match[1] ?? "").trim();
    if (href === "" || href.startsWith("#")) continue;
    if (/^[a-z][a-z0-9+.-]*:/i.test(href)) continue; // any URL scheme, not just http/mailto
    if (href.includes("{")) continue; // {placeholder} link in a template example
    const withoutAnchor = href.split("#")[0] as string;
    if (withoutAnchor === "") continue;
    const base = withoutAnchor.split("/").pop() ?? "";
    if (GENERATED_BASENAMES[base] === true) continue;
    hrefs.push(withoutAnchor);
  }
  return hrefs;
}

/** Dangling relative markdown links under .agent/docs and .agent/skills → warn (ICM invariant 8). */
const check: DoctorCheck = {
  id: "broken-links",
  severity: "warn",
  appliesWhen: () => true,
  run: ({ ctx }) => {
    const findings: CheckFinding[] = [];
    for (const dir of [P.docs, P.skills]) {
      const abs = join(ctx.root, dir);
      if (!existsSync(abs)) continue;
      for (const relFile of walk({ root: abs, prune: ["_archive"] })) {
        if (!relFile.endsWith(".md")) continue;
        const file = `${dir}/${relFile}`;
        const text = readFileSync(join(ctx.root, file), "utf8");
        const clean = stripCode({ text });
        for (const href of extractCheckableLinks({ text: clean })) {
          const targetAbs = resolve(dirname(join(ctx.root, file)), href);
          if (!existsSync(targetAbs)) {
            findings.push({ message: `${file}: broken link to ${href}`, hint: "fix or remove the link" });
          }
        }
      }
    }
    return findings;
  },
};
export default check;
