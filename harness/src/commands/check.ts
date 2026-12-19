import { execFileSync } from "node:child_process";
import { dirname } from "node:path";
import { EXIT } from "../lib/errors.ts";
import { loadManifest, type VerificationCheck } from "../lib/manifest.ts";

export const CHECK_TIMEOUT_MS = 300_000;

/** Runs `git`, returning trimmed non-empty lines, or [] on any failure (not a repo, git
 * missing, bad ref — `harness check` degrades to "no checks ran", never crashes). */
function gitLines(root: string, args: string[]): string[] {
  try {
    return execFileSync("git", args, { cwd: root, stdio: ["ignore", "pipe", "pipe"] })
      .toString()
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l !== "");
  } catch {
    return [];
  }
}

/**
 * Changed files for `--diff [base]`: `git diff --name-only [base]` (working tree vs the
 * index when base is omitted, vs base otherwise) + staged + untracked, deduped and sorted.
 * Shared by `harness check --diff` and the review packet's own "Changed files" section.
 *
 * @param props.root - Project root.
 * @param props.base - Optional ref/sha; omitted compares the working tree to the index.
 * @returns Sorted, deduped root-relative paths ([] outside a repo or with no changes).
 */
export function diffChangedFiles(props: { root: string; base?: string }): string[] {
  const diffArgs = props.base !== undefined ? ["diff", "--name-only", props.base] : ["diff", "--name-only"];
  const unstagedOrBase = gitLines(props.root, diffArgs);
  const staged = gitLines(props.root, ["diff", "--name-only", "--cached"]);
  const untracked = gitLines(props.root, ["ls-files", "--others", "--exclude-standard"]);
  return [...new Set([...unstagedOrBase, ...staged, ...untracked])].sort();
}

/** Scopes relevant to each mode: "repo" checks always run full-repo regardless of what
 * triggered them; "diff"/"files" checks only run when their file list is available. */
const SCOPES_FOR_MODE: Record<"repo" | "diff" | "files", Array<VerificationCheck["scope"]>> = {
  repo: ["repo"],
  diff: ["diff", "repo"],
  files: ["files"],
};

/**
 * Runs `verification.checks` (manifest.json#verification) — the one check ladder shared by
 * `harness check`, the review packet, and generated hooks (D7/D8).
 *
 * @param props.root - Project root.
 * @param props.mode - "repo" runs scope:"repo" checks; "diff" resolves the changed-file list
 *   (empty diff → "nothing to check", exit 0) and runs scope:"diff" + scope:"repo" checks;
 *   "files" runs scope:"files" checks against props.files (empty → "nothing to check", exit 0).
 * @param props.base - `--diff` ref; omitted compares the working tree to the index.
 * @param props.files - Explicit file list for mode "files".
 * @param props.fast - When true, only checks with `fast: true` run.
 * @param props.stdout - Line sink.
 * @returns EXIT.OK when verification is unconfigured, nothing matched, or every check
 *   passes; EXIT.FINDINGS when at least one check fails.
 */
export function runChecks(props: {
  root: string;
  mode: "repo" | "diff" | "files";
  base?: string;
  files?: string[];
  fast?: boolean;
  stdout: (s: string) => void;
}): number {
  const { manifest } = loadManifest({ root: props.root });
  const allChecks = manifest.verification?.checks ?? [];
  if (allChecks.length === 0) {
    props.stdout("no checks configured");
    return EXIT.OK;
  }

  let fileList: string[] | undefined;
  if (props.mode === "diff") {
    fileList = diffChangedFiles({ root: props.root, base: props.base });
    if (fileList.length === 0) {
      props.stdout("nothing to check — no diff");
      return EXIT.OK;
    }
  } else if (props.mode === "files") {
    fileList = props.files ?? [];
    if (fileList.length === 0) {
      props.stdout("nothing to check — no files given");
      return EXIT.OK;
    }
  }

  const scopes = SCOPES_FOR_MODE[props.mode];
  const checks = allChecks.filter((c) => scopes.includes(c.scope) && (props.fast !== true || c.fast === true));
  if (checks.length === 0) {
    props.stdout("no checks configured");
    return EXIT.OK;
  }

  let pass = true;
  for (const check of checks) {
    const command = fileList !== undefined ? check.command.replaceAll("{files}", fileList.join(" ")) : check.command;
    props.stdout(`» ${check.name}: ${command}`);
    const proc = Bun.spawnSync({
      cmd: ["sh", "-c", command],
      cwd: props.root,
      stdout: "pipe",
      stderr: "pipe",
      timeout: CHECK_TIMEOUT_MS,
      // Checks often invoke the same runtime the harness runs under (bun/node); prepend its
      // bin dir so they resolve regardless of the caller's login PATH.
      env: { ...process.env, PATH: `${dirname(process.execPath)}:${process.env["PATH"] ?? ""}` },
    });
    const exitCode = proc.exitCode ?? -1;
    if (exitCode === 0) {
      props.stdout(`${check.name}: pass`);
      continue;
    }
    pass = false;
    const combined = `${proc.stdout.toString()}${proc.stderr.toString()}`;
    const tail = combined.split("\n").filter((l) => l !== "").slice(-20);
    if (proc.exitCode === null) tail.push(`${check.name} timed out after 300s`);
    for (const line of tail) props.stdout(line);
    props.stdout(`${check.name}: FAIL (exit ${exitCode})`);
  }
  return pass ? EXIT.OK : EXIT.FINDINGS;
}
