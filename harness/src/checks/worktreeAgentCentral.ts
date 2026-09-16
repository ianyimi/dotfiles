import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, realpathSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import type { CheckFinding, DoctorCheck } from "../commands/doctor.ts";
import { CENTRAL_AGENTS_DIR, detectBareLayout } from "../lib/bareLayout.ts";
import { checkSymlink } from "../lib/fsx.ts";
import { AGENT_DIR } from "../lib/paths.ts";

/**
 * Central-harness integrity for bare-worktree repos: the harness must live ONCE in the
 * container's agents/ dir with every registered worktree linked to it — a per-worktree
 * copy reintroduces drift and merge conflicts.
 */
const check: DoctorCheck = {
  id: "worktree-agent-central",
  severity: "warn",
  appliesWhen: ({ ctx }) => ctx.manifest.repo?.type === "bare-git-worktrees",
  run: ({ ctx }) => {
    const findings: CheckFinding[] = [];
    const rootLink = join(ctx.root, AGENT_DIR);
    let rootIsLink = false;
    try {
      rootIsLink = lstatSync(rootLink).isSymbolicLink();
    } catch {
      return findings; // no .agent here — loadManifest would have failed before doctor ran
    }
    if (!rootIsLink) {
      if (detectBareLayout({ root: ctx.root }) !== null) {
        findings.push({
          level: "info",
          message: `${AGENT_DIR} is a real directory — tracked per-worktree, it can drift and merge-conflict`,
          hint: `move it to ../${CENTRAL_AGENTS_DIR} and re-run \`harness install\` to link it centrally`,
        });
      }
      return findings; // standard layout (or legacy in-tree) — link checks need central mode
    }
    const central = realpathSync(rootLink);
    // Tracked central (a worktree on the agents branch): harness edits never show up in
    // feature-branch status — nudge until they are committed on their own branch.
    if (existsSync(join(central, ".git"))) {
      let dirty = "";
      try {
        dirty = execFileSync("git", ["status", "--porcelain"], {
          cwd: central,
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
        }).trim();
      } catch {
        // status failing is not this check's finding
      }
      if (dirty !== "") {
        findings.push({
          level: "info",
          message: "central harness has uncommitted changes",
          hint: `git -C ${relative(ctx.root, central)} add -A && git -C ${relative(ctx.root, central)} commit`,
        });
      }
    }
    for (const [name, wt] of Object.entries(ctx.manifest.repo?.worktrees ?? {})) {
      const wtRoot = resolve(ctx.root, wt.path);
      if (!existsSync(wtRoot)) {
        findings.push({
          message: `worktree ${name} missing at ${wt.path}`,
          hint: `git worktree prune, then remove "${name}" from manifest.repo.worktrees`,
        });
        continue;
      }
      const state = checkSymlink({ linkPath: join(wtRoot, AGENT_DIR), targetPath: central });
      if (state === "ok") continue;
      const detail = state === "created" ? "missing" : state === "conflict" ? "a real directory" : "linked elsewhere";
      findings.push({
        message: `worktree ${name}: ${AGENT_DIR} is ${detail}`,
        hint: `run \`harness install\` inside ${wt.path}`,
      });
    }
    return findings;
  },
};
export default check;
