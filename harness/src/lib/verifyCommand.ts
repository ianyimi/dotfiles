/** Parsed shape of a `TaskGroup.verify` string once markdown-flavored prose is stripped out. */
export interface ParsedVerify {
  /** Real shell commands, in document order, chained with `&&` by the caller. */
  commands: string[];
  /** Working directory from a "(from `dir`)" hint, relative to the project root; null if absent. */
  cwd: string | null;
  /** Leftover prose (manual-check instructions) once the hint + commands are removed; null if none. */
  note: string | null;
}

/** Executable names that mark a backtick span as a real shell command, not a path/identifier. */
const COMMAND_VERBS: Record<string, true> = {
  npx: true, pnpm: true, npm: true, yarn: true, bun: true, bunx: true, sh: true, bash: true, zsh: true, node: true, deno: true,
  git: true, make: true, go: true, cargo: true, python: true, python3: true, tsc: true, vitest: true, jest: true,
  eslint: true, prettier: true, turbo: true, mvn: true, gradle: true,
};

const FROM_HINT_RE = /\(from\s+`([^`]+)`\)/;
const BACKTICK_RE = /`([^`]+)`/g;

/** True when every `&&`-chained segment of a backtick span starts with a known executable. */
function looksLikeShellCommand(span: string): boolean {
  const trimmed = span.trim();
  if (trimmed === "") return false;
  return trimmed.split(/\s*&&\s*/).every((segment) => COMMAND_VERBS[segment.trim().split(/\s+/)[0] ?? ""] === true);
}

/**
 * Splits a spec's `Verify:` text into the real shell commands it names, an optional cwd hint,
 * and whatever prose is left over. Specs mix backtick-quoted shell commands with backtick-quoted
 * paths/identifiers ("`/workflows/foo`", "`flagAttention`") and plain English manual-check
 * instructions in the same line — shell-executing that text verbatim is doubly broken: the
 * backticks themselves trigger shell command substitution, and the prose has no shell meaning
 * at all (contract C-05a's "shell command, or exactly manual" predates this markdown style).
 *
 * Verify text with no backticks at all is the older convention (the whole line IS the command,
 * e.g. `bun -e "..."`) and is returned as a single command verbatim for backward compatibility.
 *
 * @param props.verify - The group's `verify` field (never the "manual" sentinel).
 * @returns commands in document order, an optional "(from `dir`)" cwd hint, and leftover prose.
 */
export function parseVerifyCommand(props: { verify: string }): ParsedVerify {
  const text = props.verify;
  if (!text.includes("`")) return { commands: [text.trim()], cwd: null, note: null };

  const hintMatch = FROM_HINT_RE.exec(text);
  const cwd = (hintMatch?.[1] as string | undefined) ?? null;
  const withoutHint = hintMatch === null ? text : text.slice(0, hintMatch.index) + text.slice(hintMatch.index + hintMatch[0].length);

  const commands: string[] = [];
  let leftover = withoutHint;
  for (const m of withoutHint.matchAll(BACKTICK_RE)) {
    const span = m[1] as string;
    if (!looksLikeShellCommand(span)) continue;
    commands.push(span.trim());
    leftover = leftover.replace(m[0], "");
  }

  const note = leftover.replace(/\s+/g, " ").trim().replace(/^[;,.]+\s*/, "");
  return { commands, cwd, note: note === "" ? null : note };
}
