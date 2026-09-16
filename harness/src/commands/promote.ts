import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, renameSync, rmdirSync } from "node:fs";
import { join, relative } from "node:path";
import { CENTRAL_AGENTS_DIR, CENTRAL_BRANCH, detectBareLayout, ensureAgentExcluded, ensureCentralWorktree } from "../lib/bareLayout.ts";
import { EXIT, HarnessError } from "../lib/errors.ts";
import { ensureSymlink } from "../lib/fsx.ts";
import { loadManifest, saveManifest } from "../lib/manifest.ts";
import type { Reporter } from "../lib/output.ts";
import { AGENT_DIR } from "../lib/paths.ts";

/** Runs git in cwd returning trimmed stdout; throws HarnessError "git-failed" on non-zero. */
function git(cwd: string, args: string[]): string {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  } catch (e) {
    throw new HarnessError("git-failed", `git ${args.join(" ")} failed: ${(e as Error).message}`, { exitCode: EXIT.FAILURE });
  }
}

/**
 * `harness promote` — moves this worktree's in-tree `.agent/` onto the central harness:
 * the `agents/` worktree on the dedicated {@link CENTRAL_BRANCH} branch. First worktree
 * promoted seeds the branch (content moved + committed); later worktrees keep their stale
 * copy as `.agent.pre-central` for review. Either way the tracked `.agent` is staged for
 * removal from the CURRENT branch and replaced by the central symlink. Idempotent: an
 * already-linked worktree is a no-op.
 *
 * @param props.root - Worktree root (resolved project root).
 * @param props.reporter - Output sink.
 * @returns EXIT.OK.
 * @throws {HarnessError} "not-worktree-repo" (standard layout) · "nothing-to-promote"
 *   (no .agent) · "promote-collision" (entry exists centrally) · "backup-exists" ·
 *   "git-failed".
 */
export function promote(props: { root: string; reporter: Reporter }): number {
  const layout = detectBareLayout({ root: props.root });
  if (layout === null) {
    throw new HarnessError("not-worktree-repo", "promote requires a bare-repo + worktrees layout (.git must be a worktree file)", {
      hint: "standard repos keep .agent in-tree — nothing to promote",
      exitCode: EXIT.USAGE,
    });
  }
  const agentDir = join(props.root, AGENT_DIR);
  let st;
  try {
    st = lstatSync(agentDir);
  } catch {
    throw new HarnessError("nothing-to-promote", `no ${AGENT_DIR} in this worktree`, { hint: "harness install" });
  }
  if (st.isSymbolicLink()) {
    props.reporter.ok(`${AGENT_DIR} already links to the central harness — nothing to promote`, "promote");
    return EXIT.OK;
  }

  const central = join(layout.container, CENTRAL_AGENTS_DIR);
  const centralRel = relative(props.root, central);
  const seeded = existsSync(join(central, "manifest.json"));
  const mode = ensureCentralWorktree({ central, gitCommonDir: layout.gitCommonDir });
  if (mode === "plain-dir") {
    props.reporter.warn(`could not create the ${CENTRAL_BRANCH} branch worktree (git < 2.42?) — ${centralRel} is untracked`, "promote");
  } else if (mode !== "exists") {
    props.reporter.info(`central harness worktree at ${centralRel} (${mode === "attached" ? `checked out branch ${CENTRAL_BRANCH}` : `new branch ${CENTRAL_BRANCH}`})`, "promote");
  }

  if (seeded) {
    // A promoted sibling already seeded the branch: the central copy wins. Keep the local
    // tree for the developer/agent to diff learnings out of — history alone may lag it.
    const backup = join(props.root, `${AGENT_DIR}.pre-central`);
    if (existsSync(backup)) {
      throw new HarnessError("backup-exists", `${backup} already exists`, { hint: "merge or delete the previous backup first" });
    }
    renameSync(agentDir, backup);
    props.reporter.warn(`central harness already seeded — local copy kept at ${AGENT_DIR}.pre-central; merge anything newer, then delete it`, "promote");
  } else {
    for (const entry of readdirSync(agentDir)) {
      const dest = join(central, entry);
      if (existsSync(dest)) {
        throw new HarnessError("promote-collision", `${centralRel}/${entry} already exists`, {
          hint: "resolve the collision by hand, then re-run harness promote",
        });
      }
      renameSync(join(agentDir, entry), dest);
    }
    rmdirSync(agentDir);
    props.reporter.ok(`moved ${AGENT_DIR}/ content to ${centralRel}/`, "promote");
  }

  // Drop the tracked .agent from THIS branch's index; the developer commits the removal.
  if (git(props.root, ["ls-files", "--", AGENT_DIR]) !== "") {
    git(props.root, ["rm", "-r", "-q", "--cached", "--", AGENT_DIR]);
    props.reporter.info(`staged removal of tracked ${AGENT_DIR} — commit it on this branch`, "promote");
  }

  ensureSymlink({ linkPath: agentDir, targetPath: central });
  ensureAgentExcluded({ gitCommonDir: layout.gitCommonDir });
  props.reporter.ok(`${AGENT_DIR} -> ${centralRel}`, "promote");

  if (!seeded) {
    // Stamp the layout into the manifest (through the fresh link) before the seed commit.
    const { manifest } = loadManifest({ root: props.root });
    if (manifest.repo?.type !== "bare-git-worktrees") {
      manifest.repo = { ...manifest.repo, type: "bare-git-worktrees" };
      saveManifest({ root: props.root, manifest });
    }
    if (mode !== "plain-dir") {
      git(central, ["add", "-A"]);
      git(central, ["commit", "-q", "-m", `chore: promote harness to central ${CENTRAL_BRANCH} branch`]);
      props.reporter.ok(`committed the harness on branch ${CENTRAL_BRANCH}`, "promote");
    }
  }
  props.reporter.info("next: commit the staged removal here; run `harness promote` in every other worktree with an in-tree .agent", "promote");
  return EXIT.OK;
}
