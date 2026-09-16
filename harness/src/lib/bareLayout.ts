import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { writeFileAtomic } from "./fsx.ts";
import { AGENT_DIR } from "./paths.ts";

/** Central harness directory name at the worktree container — visible, unlike `.agent`. */
export const CENTRAL_AGENTS_DIR = "agents";
/** Dedicated orphan branch carrying the central harness — versioned, never merged. */
export const CENTRAL_BRANCH = "agents";

/** A detected bare-repo + worktrees layout, seen from inside one worktree. */
export interface BareLayout {
  /** Common parent of the sibling worktrees (D08-5) — where `agents/` lives. */
  container: string;
  /** The bare repo's common git dir — its `info/exclude` applies to every worktree. */
  gitCommonDir: string;
}

/**
 * Detects a bare-repo + worktrees layout from a worktree root. A linked worktree carries a
 * `.git` regular FILE containing `gitdir: <common>/worktrees/<name>`; submodule `.git` files
 * point into `<super>/.git/modules/<name>` and are rejected. No git subprocess — the file is
 * the source of truth.
 *
 * @param props.root - Candidate worktree root (where `.git` lives).
 * @returns Layout when root is a linked worktree of a bare/worktree setup, else null.
 */
export function detectBareLayout(props: { root: string }): BareLayout | null {
  const gitPath = join(props.root, ".git");
  let st;
  try {
    st = lstatSync(gitPath);
  } catch {
    return null;
  }
  if (!st.isFile()) return null;
  const m = readFileSync(gitPath, "utf8").match(/^gitdir:\s*(.+?)\s*$/m);
  if (m === null) return null;
  const raw = m[1] as string;
  const gitdir = isAbsolute(raw) ? raw : resolve(props.root, raw);
  if (basename(dirname(gitdir)) !== "worktrees") return null;
  return { container: dirname(props.root), gitCommonDir: dirname(dirname(gitdir)) };
}

/**
 * Appends `.agent` to `<gitCommonDir>/info/exclude` unless already listed. The common
 * exclude file covers every worktree and is never tracked — unlike a committed .gitignore,
 * it cannot itself merge-conflict. Idempotent.
 *
 * @param props.gitCommonDir - The bare repo's common git dir (BareLayout.gitCommonDir).
 */
export function ensureAgentExcluded(props: { gitCommonDir: string }): void {
  const file = join(props.gitCommonDir, "info", "exclude");
  const existing = existsSync(file) ? readFileSync(file, "utf8") : "";
  if (existing.split("\n").some((line) => line.trim() === AGENT_DIR)) return;
  mkdirSync(dirname(file), { recursive: true });
  const sep = existing === "" || existing.endsWith("\n") ? "" : "\n";
  writeFileAtomic({ path: file, content: `${existing}${sep}${AGENT_DIR}\n` });
}

/**
 * Ensures the central `agents/` dir exists as a git worktree on the dedicated
 * {@link CENTRAL_BRANCH} orphan branch — the harness is committed and pushable, yet lives
 * on no feature branch, so it can never merge-conflict. A repo cloned with an existing
 * `agents` branch gets it checked out; otherwise the orphan branch is created empty.
 * Requires git ≥ 2.42 for `worktree add --orphan`; on failure falls back to a plain
 * untracked directory so setup never blocks.
 *
 * @param props.central - Absolute path for the central dir (`<container>/agents`).
 * @param props.gitCommonDir - The bare repo's common git dir (BareLayout.gitCommonDir).
 * @returns "exists" (already there), "attached" (checked out the existing branch),
 *   "created-orphan" (new empty branch), or "plain-dir" (git fallback — untracked).
 */
export function ensureCentralWorktree(props: {
  central: string;
  gitCommonDir: string;
}): "exists" | "attached" | "created-orphan" | "plain-dir" {
  if (existsSync(props.central)) return "exists";
  const branchExists =
    execFileSync("git", ["branch", "--list", CENTRAL_BRANCH], {
      cwd: props.gitCommonDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim() !== "";
  try {
    const args = branchExists
      ? ["worktree", "add", props.central, CENTRAL_BRANCH]
      : ["worktree", "add", "--orphan", "-b", CENTRAL_BRANCH, props.central];
    execFileSync("git", args, { cwd: props.gitCommonDir, stdio: ["ignore", "pipe", "pipe"] });
    return branchExists ? "attached" : "created-orphan";
  } catch {
    mkdirSync(props.central, { recursive: true });
    return "plain-dir";
  }
}
