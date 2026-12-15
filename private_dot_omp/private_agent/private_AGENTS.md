# User-level agent context (every project)

## macOS EPERM in protected folders

If commands fail with `EPERM`, `Operation not permitted`, `uv_cwd`, or brew's "current working
directory must be readable" under `~/Documents`, `~/Desktop`, or `~/Downloads`, the cause is the
macOS Tahoe TCC kernel cache bug. Project code, file permissions, and git are not the problem,
so don't debug them. Read the runbook before acting:
`~/.local/share/chezmoi/.agent/docs/research/macos-tcc-eperm.md`.
Recovery needs the developer to run `tmux kill-server` and fully quit and reopen Ghostty (⌘Q).
Code belongs in `~/Developer`, which is not a protected folder.
