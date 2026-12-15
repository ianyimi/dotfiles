---
status: done
spec_id: 2026-12-06-move-projects-to-developer
touches:
  - dot_config/tmuxinator/*.yml
  - pi-agent-guide.md
  - ~/Documents/Projects → ~/Developer
  - ~/.config/tmuxinator/
  - ~/.claude.json, ~/.claude/projects/
  - ~/.omp/agent/sessions/
  - ~/.local/state/nvim/undo/
prompt_version: 1
---

# 2026-12-06-move-projects-to-developer — Tasks

## Step 1 — Hand-off and quiesce [dev → agent]
Why: The Ghostty process tree is denied ~/Documents (Tahoe TCC cache bug), so nothing can move until Ghostty and the tmux server restart; anything with a cwd inside Projects would keep stale paths.
Verify: `ls ~/Documents/Projects >/dev/null && echo ok` prints ok from a plain Ghostty window; `lsof -a -d cwd -F n | grep -c 'Documents/Projects'` prints 0.
- [x] [dev] Save nvim buffers; exit every omp / Claude Code instance (incl. this session `01a24ae5`)
- [x] [dev] ⌘Q Ghostty, reopen (plain window, no tmux): `cd ~/.local/share/chezmoi && omp --resume 01a24ae5`
- [x] [agent] `tmux kill-server` (stops dev servers + nvim); quit the Chrome started from maprios-app

## Step 2 — Manifest and backups [agent]
Why: Gives an exact before-state to diff against and a rollback for every non-git artifact touched.
Verify: `~/.local/state/developer-move/` holds manifest-before.txt (14 bare repos, 17 worktrees), claude.json.bak, omp-sessions.tgz, tmuxinator-live.tgz.
- [x] Record `git worktree list --porcelain` for every bare repo plus HEAD/branch for every normal repo
- [x] Back up ~/.claude.json, the 8 omp session dirs, live ~/.config/tmuxinator

## Step 3 — Move and repair worktrees [agent]
Why: One same-volume rename moves everything atomically; worktree links are absolute and must be repaired before any other git command runs.
Verify: no `prunable` and no `Documents` in any `git worktree list`; `git status -sb` succeeds in all 17 worktrees; manifest-after matches manifest-before with the path prefix swapped.
- [x] `mv ~/Documents/Projects ~/Developer`
- [x] `git -C <bare> worktree repair <each worktree dir>` for all 14 bare repos, immediately

## Step 4 — tmuxinator configs [agent]
Why: 18 session configs root in ~/Documents/Projects; 3 are dead; 3 are not managed by chezmoi.
Verify: `rg 'Documents/Projects' dot_config/tmuxinator ~/.config/tmuxinator` is empty; `chezmoi diff ~/.config/tmuxinator` is empty; `tmuxinator start project-vex` opens in ~/Developer/vex.git/dev.
- [x] Delete live edapt-rebuild.yml, edapt-stream-processors.yml, edapt-webapp.yml
- [x] `chezmoi add` project-markitect.yml, maprios-www.yml, zaye-career.yml
- [x] Rewrite the root of 18 source files in dot_config/tmuxinator/, then `chezmoi apply ~/.config/tmuxinator`

## Step 5 — Path-baked artifacts inside projects [agent]
Why: Some generated files store absolute paths: pnpm .bin shims (NODE_PATH), a uv venv, eslint caches, fumadocs output, and Claude Code permission allowlists.
Verify: `pnpm dev` works in ~/Developer/vex.git/dev and maprios-app.git/dev; rg finds no `Documents/Projects` in the rewritten artifact set.
- [x] Rewrite 6 `.claude/settings.local.json`
- [x] Delete 4 `.eslintcache`; regenerate 3 fumadocs `.source/`
- [x] Recreate the excalidraw `.venv` with `uv sync`
- [x] Reinstall node_modules in 25 roots (frozen lockfile, offline first) — 22/24 pnpm roots ok; t3-x-payloadcms and create-z3-app lockfile drift, dropped by developer (unused projects)

## Step 6 — Agent history and editor state [agent]
Why: Claude Code, omp, and nvim undo key their state by absolute path; without migration, resume and undo history go missing.
Verify: no `Documents-Projects` dirs left under ~/.claude/projects or ~/.omp/agent/sessions; `claude --resume` and omp's resume list show old sessions in ~/Developer/vex.git/dev; undo works on a previously edited file.
- [x] Claude Code: rename 13 dirs, rewrite 36 `.projects` keys in ~/.claude.json
- [x] omp: rename 8 dirs, rewrite the cwd in each `"type":"session"` header
- [x] nvim: rename 2489 undo files

## Step 7 — Dotfiles references and close-out [agent]
Why: pi-agent-guide.md is a live lookup table of project paths; the session needs a log entry and commit.
Verify: `rg 'Documents/Projects' pi-agent-guide.md dot_config` is empty; Finder shows the hammer icon on ~/Developer; `ls ~/Documents/Projects` fails with No such file.
- [x] Update pi-agent-guide.md lines 979–984
- [x] /commit (session log + message)
