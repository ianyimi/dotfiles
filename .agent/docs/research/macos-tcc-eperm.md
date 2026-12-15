# macOS Tahoe: random EPERM under ~/Documents (TCC kernel cache bug)

## Question

Why do commands in a terminal or tmux session suddenly fail with `EPERM` /
`Operation not permitted` in project folders, keep failing after the session is killed and
recreated, and start working again after a restart?

## Answer

**Cause.** macOS Tahoe (26.x) caches folder-privacy (TCC) verdicts in the kernel per
*responsible process*, which is the terminal app (Ghostty). Sometimes the cached verdict for
the Documents folder flips to deny. After that, the kernel denies every access from the
terminal's process tree without asking `tccd`, even though the TCC database still says
allow. The tmux server, every pane, nvim, node, git, and agents all inherit Ghostty as their
responsible process, so all of them fail. The bug is in macOS, not in any project.

**Fingerprint** (all observed 2026-12-06):
- `Error: EPERM: operation not permitted, uv_cwd` (node/pnpm), fnm panics in `use.rs` with
  `PermissionDenied`, brew's "current working directory must be readable", `ls: …: Operation not permitted`.
- Only paths under protected folders (`~/Documents`, `~/Desktop`, `~/Downloads`) fail. Paths
  like `~/.local/share/chezmoi` or `~/Developer` work.
- Every tmux session in a protected folder fails at the same time, not just the one you're in.
- Killing and recreating a tmux session doesn't help, because the same tmux server is still
  attributed to the same Ghostty process.
- Changing grants in System Settings doesn't help, because the database already says allow.

**Confirm** (use `/usr/bin/log`; the shell may shadow `log`):
```bash
/usr/bin/log show --last 5m --style compact \
  --predicate 'sender == "Sandbox" AND eventMessage CONTAINS "System Policy" AND eventMessage CONTAINS "/Documents"' | grep deny
# → kernel (Sandbox) System Policy: nvim(40696) deny(1) file-read-data /Users/zaye/Documents/...
```
Seeing `deny` lines with no matching `kTCCServiceSystemPolicyDocumentsFolder` request in
`tccd` confirms that the kernel cache is the source.

**Recover.** Restart the responsible process. Restarting only the session does nothing.
1. Save editor buffers. If an omp session should continue afterwards, exit it and note its
   ID (`omp --resume <id>` works later).
2. Run `tmux kill-server`. This also kills the dev servers and nvim running in panes.
3. Quit Ghostty fully with ⌘Q, not just its windows, then reopen it.
4. Check: `ls ~/Documents >/dev/null && echo ok`.

**Doesn't work.** `tccutil reset SystemPolicyDocumentsFolder com.mitchellh.ghostty`, the
in-place fix from claude-code#91118, did not flush the cache on 2026-12-06. Ghostty has Full
Disk Access, so the reset only deleted a redundant per-folder record. Don't repeat it.

**Prevent.** Keep code out of protected folders. Projects move from ~/Documents/Projects
to `~/Developer` per spec `2026-12-06-move-projects-to-developer`. Sessions still rooted in
~/Documents (Career, Music, Obsidian, Maprios) can still hit this bug, and the recovery above
applies to them.

**Diagnostic caveat.** While the bug is active, nvim instances re-checking their working
directory produce about 28k–54k deny lines per hour. That pushes older unified-log entries out
of storage, so the moment the cache flipped usually can't be found.

## Sources

- https://github.com/anthropics/claude-code/issues/91118: root cause (kernel cache keyed to the responsible app), same fingerprint
- https://github.com/anthropics/claude-code/issues/58952: same symptoms in iTerm and Ghostty, so not terminal-specific
- https://github.com/anthropics/claude-code/issues/87061: a long-running session loses protected paths one at a time
- Local evidence 2026-12-06: tccd attributed both pane processes (fastfetch) and this agent's commands to `com.mitchellh.ghostty` pid 94352. The TCC DB has Ghostty `kTCCServiceSystemPolicyDocumentsFolder=2` (2025-05-12) and `kTCCServiceSystemPolicyAllFiles=2` (2026-11-28). A fresh tmux server spawned with responsibility disclaimed (its own Full Disk Access grant) read the same paths with `rc=0`, and tccd logged `authValue=2`.

## Code references

- Responsible-process attribution: `/usr/bin/log show --predicate 'process == "tccd" AND eventMessage CONTAINS "AUTHREQ_ATTRIBUTION"'` shows `responsible={… identifier=com.mitchellh.ghostty, pid=…}`
- Grants: `sqlite3 ~/Library/Application\ Support/com.apple.TCC/TCC.db "select client,service,auth_value from access where client like '%ghostty%'"` (needs Full Disk Access; the system DB is `/Library/Application Support/com.apple.TCC/TCC.db`)

## Open questions

- What makes the cached verdict flip? #91118 suspects a lazy `kTCCServiceSystemPolicyAppData` record event racing a burst of verdict requests. Unconfirmed here because logs had already rotated.
- Is there an in-place flush that works when the terminal has Full Disk Access? Untested: toggling Ghostty's Full Disk Access off and on in System Settings and choosing "Later".
