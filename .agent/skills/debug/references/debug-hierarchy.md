# Debug Hierarchy — project fragile areas

> Ordered most-fragile-first. The debug skill checks intersecting areas before generic
> exploration. Maintained by the sync-spec skill: when a debugging session uncovers a recurring
> fragile area, append it here (keep ≤ 15 entries; prune superseded ones).

1. **EPERM / `Operation not permitted` / `uv_cwd` under `~/Documents`, `~/Desktop`, `~/Downloads`.**
   This is the macOS Tahoe TCC kernel cache bug, not a regression; skip the git-history protocol.
   Runbook: `.agent/docs/research/macos-tcc-eperm.md` (confirm with `/usr/bin/log`, recover by
   `tmux kill-server` + ⌘Q Ghostty).

## Global fallbacks (every project)
- Recent dependency bumps — `git log -10 -- package.json bun.lock pnpm-lock.yaml`
- Generated files edited by hand — anything `harness doctor` flags as drifted
- Environment — `harness env check` before chasing "works on my machine"
