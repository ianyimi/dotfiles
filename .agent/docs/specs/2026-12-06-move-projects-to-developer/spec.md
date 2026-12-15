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

# 2026-12-06-move-projects-to-developer — Spec

## Overview

macOS Tahoe has a kernel bug that randomly caches a deny on ~/Documents for the terminal's
process tree (see anthropics/claude-code#91118). Every tmux session rooted in
~/Documents/Projects then fails with `EPERM`. This spec moves ~/Documents/Projects to
~/Developer, which is not a protected folder, so the bug can no longer reach code. It
covers the move, repairing the worktrees of the 14 bare repos, the tmuxinator configs,
files inside projects that store absolute paths, and agent and editor history keyed by path.

Inventory (2026-12-06): 14 bare repos with 17 worktrees, 15 normal repos, no submodules,
25 node_modules roots (24 pnpm, 1 npm), 1 uv venv, and 32 tmuxinator configs (26 managed by
chezmoi, 6 only in ~/.config).

## Design Decisions

1. **The target is `~/Developer`.** Finder gives a home-level folder with that name a hammer
   icon (`CoreTypes.bundle/…/DeveloperFolderIcon.icns`). macOS doesn't create it, and it is
   not one of the protected folders (Desktop, Documents, Downloads, iCloud,
   removable/network volumes).
2. **Move with a single rename: `mv ~/Documents/Projects ~/Developer`.** ~/Documents and
   ~ are on the same APFS volume (device 16777234), so this is an atomic rename. Inodes,
   xattrs, and pnpm store hardlinks are preserved. The `everyone deny delete` ACL on
   ~/Documents protects only ~/Documents itself; renaming a child out of it was tested
   (RENAME_OK).
3. **Keep absolute worktree links and repair them with `git worktree repair <paths>` from
   each bare repo.** This was tested on a throwaway bare repo with git 2.51: after the move,
   repair fixed both directions and the worktrees were no longer `prunable`. Absolute
   links keep working with Apple's /usr/bin/git 2.39. Relative links
   (`extensions.relativeWorktrees`) would make that git refuse the repo.
4. **Run repair immediately after `mv`, before any other git command.** Until then every
   worktree reports `prunable`. `git gc` runs `git worktree prune --expire
   <gc.worktreePruneExpire>` (default 3 months), and most of these worktrees are older than
   that, so their metadata would be deleted.
5. **No compatibility symlink at ~/Documents/Projects.** Lookups would still go through
   ~/Documents, and stale hardcoded paths would stay hidden. The grep inventory below
   replaces it.
6. **Only Projects moves.** Career, Music, Obsidian, and Maprios stay in ~/Documents.
   The zaye-jobs, zaye-career, zaye-dj, zaye-vaults, maprios, and
   project-obsidian-agents-server sessions stay exposed to the bug; this was accepted.
7. **The chezmoi source is the only place tmuxinator configs are edited** (dev-processes.md).
   The 3 unmanaged live configs are adopted with `chezmoi add` before editing. The 3 edapt
   configs point to ~/Desktop/Edapt, which no longer exists, so they are deleted.
8. **Migrate path-keyed history** (Claude Code, omp, nvim undo) so resume and undo keep
   working.
9. **Historical records stay as they are:** `.implement-state.json`, spec markdown, test
   traces, and `.sst` pulumi state. They document past runs and don't affect behavior.

## Out of Scope

- Folders in ~/Documents other than Projects, including the obsidian-agents-server bare repo
  inside the vault.
- Converting worktrees to relative paths.
- Rewriting historical docs, logs, traces, or `.sst` pulumi state. The next SST deploy of
  portfolio25 or uifoundry may show path-only diffs; that is expected.
- Rewriting the `cwd` fields inside Claude Code transcripts (resume finds them by directory).
- nvim shada oldfiles and marks, Finder sidebar favorites, editor recent-workspace lists.
- zoxide, direnv, Codex: no entries reference Projects.

## Implementation

Everything after the hand-off runs from omp in a **plain Ghostty window (not tmux)**, with the
cwd at ~/.local/share/chezmoi (outside Projects). `B=~/.local/state/developer-move` throughout.
An agent running inside tmux can't do Step 1: `tmux kill-server` would kill the agent, and
quitting Ghostty doesn't stop the tmux server (it is a daemon), so the old agent keeps running.

### Step 1 — Hand-off and quiesce [dev → agent]

- [ ] [dev] Save all nvim buffers (project-vex, maprios-app)
- [ ] [dev] Exit every omp / Claude Code instance, including the planning session `01a24ae5`. Two processes must not write to the same session file.
- [ ] [dev] ⌘Q Ghostty, reopen it, stay in a plain window: `cd ~/.local/share/chezmoi && omp --resume 01a24ae5`
- [ ] [agent] `tmux kill-server`. This SIGHUPs every pane, which stops the dev servers and nvim. Also quit the Chrome (pid 19995) launched from maprios-app.git/dev if it is still running.

Verify:
```bash
ls ~/Documents/Projects >/dev/null && echo ok
lsof -a -d cwd -F n 2>/dev/null | grep -c 'Documents/Projects'   # 0
```

### Step 2 — Manifest and backups [agent]

- [ ] Manifest and backups:
```bash
B=~/.local/state/developer-move; mkdir -p "$B"
manifest() {  # $1 = projects root
  for b in "$1"/*.git; do echo "## $b"; git -C "$b" worktree list --porcelain; done
  for r in "$1"/*/ "$1"/Archive/*/ "$1"/claude/*/; do r=${r%/}
    [ -d "$r/.git" ] && echo "## $r $(git -C "$r" rev-parse HEAD) $(git -C "$r" branch --show-current)"
  done
}
manifest ~/Documents/Projects > "$B/manifest-before.txt"
cp ~/.claude.json "$B/claude.json.bak"
(cd ~/.omp/agent/sessions && tar -czf "$B/omp-sessions.tgz" ./-Documents-Projects-*)
tar -czf "$B/tmuxinator-live.tgz" -C ~/.config tmuxinator
```

Verify: `grep -c '^## .*\.git$' "$B/manifest-before.txt"` → 14; `grep -c '^worktree ' "$B/manifest-before.txt"` → 31 (14 bare + 17 linked).

### Step 3 — Move and repair worktrees [agent]

- [ ] Move, then repair in the same command. No git commands in between (Decision 4):
```bash
[ -e ~/Developer ] && { echo "~/Developer already exists — stop"; exit 1; }
mv ~/Documents/Projects ~/Developer
for b in ~/Developer/*.git; do
  wts=(); for w in "$b"/*/; do [ -f "${w}.git" ] && wts+=("${w%/}"); done
  [ ${#wts[@]} -gt 0 ] && git -C "$b" worktree repair "${wts[@]}"
done
```

The repair loop covers these worktrees:

| Bare repo | Worktrees |
|---|---|
| vex.git | dev, agents |
| uifoundry.git | dev, dev2 |
| uifoundry-v2.git | dev, tmp |
| create-z3-app, maprios-app, maprios.com, markitect, next-saas-starter, payload, payloadcms-redis-plugin, Portfolio, spotify-playlist-visualizer, tweakcn, ui (`.git`) | dev |

Verify (same shell as Step 2, so `manifest` and `$B` are defined):
```bash
manifest ~/Developer > "$B/manifest-after.txt"
diff <(sed 's#/Users/zaye/Documents/Projects#/Users/zaye/Developer#' "$B/manifest-before.txt") "$B/manifest-after.txt" && echo MANIFEST_MATCH
grep -l Documents ~/Developer/*.git/worktrees/*/gitdir ~/Developer/*.git/*/.git   # no output
for w in ~/Developer/*.git/*/; do [ -f "${w}.git" ] && git -C "$w" status -sb | head -1; done   # 17 lines, no errors
```

### Step 4 — tmuxinator configs [agent]

- [ ] `rm ~/.config/tmuxinator/{edapt-rebuild,edapt-stream-processors,edapt-webapp}.yml`
- [ ] `chezmoi add ~/.config/tmuxinator/{project-markitect,maprios-www,zaye-career}.yml`
- [ ] With the edit tool, change only the `root:` prefix `~/Documents/Projects/` → `~/Developer/` in these 18 files under `dot_config/tmuxinator/`:

| File | New root |
|---|---|
| edapt-webapp-v2.yml | ~/Developer/Archive/webapp-v2/ |
| maprios-app.yml | ~/Developer/maprios-app.git/dev |
| maprios-www.yml | ~/Developer/maprios.com.git/dev |
| maprios.com.yml | ~/Developer/maprios.com.git/dev |
| project-astro-r3f.yml | ~/Developer/astro-r3f-starter/ |
| project-bootdev-gohttpserver.yml | ~/Developer/bootdev/go/httpfromtcp |
| project-create-z3-app.yml | ~/Developer/create-z3-app.git/dev/ |
| project-markitect.yml | ~/Developer/markitect.git/dev/ |
| project-next-saas-starter.yml | ~/Developer/next-saas-starter.git/dev/ |
| project-obsidian-mcp-macros.yml | ~/Developer/obsidian-mcp-macros/ |
| project-payloadcms-redis-plugin.yml | ~/Developer/payloadcms-redis-plugin.git/dev |
| project-portfolio25.yml | ~/Developer/portfolio25/ |
| project-spotify-plalist-visualizer.yml | ~/Developer/spotify-playlist-visualizer.git/dev |
| project-t3-x-payloadcms.yml | ~/Developer/t3-x-payloadcms/ |
| project-tourgenie.yml | ~/Developer/tourgenie/ |
| project-uifoundry-2.yml | ~/Developer/uifoundry-v2.git/dev/ |
| project-uifoundry.yml | ~/Developer/uifoundry.git/dev/ |
| project-vex.yml | ~/Developer/vex.git/dev/ |

- [ ] `chezmoi apply ~/.config/tmuxinator`

Verify:
```bash
rg 'Documents/Projects' dot_config/tmuxinator ~/.config/tmuxinator   # no output
chezmoi diff ~/.config/tmuxinator                                     # no output
for f in ~/.config/tmuxinator/*.yml; do r=$(sed -n 's/^root: *//p' "$f" | head -1); p=${r/#\~/$HOME}; [ -d "$p" ] || echo "MISSING $f: $r"; done   # no output
tmuxinator start project-vex   # pane cwd = ~/Developer/vex.git/dev
```

### Step 5 — Path-baked artifacts inside projects [agent]

- [ ] Edit tool, prefix swap `/Users/zaye/Documents/Projects/` → `/Users/zaye/Developer/` in `.claude/settings.local.json` of: create-z3-app.git/dev, maprios-app.git/dev, maprios-app.git/dev/apps/www, maprios.com.git/dev, payloadcms-redis-plugin.git/dev, uifoundry.git/dev
- [ ] `rm ~/Developer/{convexcms,dynamic-rbac-poc,uifoundry-v2.git/dev,uifoundry-v2.git/tmp}/.eslintcache`
- [ ] Recreate the uv venv:
```bash
cd ~/Developer/maprios-app.git/dev/.agent/skills/excalidraw-diagram/references && rm -rf .venv && uv sync
```
- [ ] Reinstall the pnpm roots. `.bin` shims have absolute `NODE_PATH` values; npm `.bin` entries are relative symlinks and need nothing:
```bash
for nm in ~/Developer/*/node_modules ~/Developer/*.git/*/node_modules ~/Developer/Archive/*/node_modules; do
  [ -d "$nm/.pnpm" ] || continue; d=${nm%/node_modules}
  (cd "$d" && { pnpm install --frozen-lockfile --offline || pnpm install --frozen-lockfile; } >/dev/null 2>&1) \
    && echo "ok   $d" || echo "FAIL $d"
done | tee "$B/reinstall.txt"
```
  A `FAIL` means the lockfile no longer matches package.json or the pnpm version. Leave that
  project's lockfile untouched and list it in the report. Its relative `.pnpm` symlinks still
  resolve; only bins that depend on the `NODE_PATH` fallback are affected.
- [ ] Regenerate fumadocs output: `for d in fumadocs-payloadcms ui.git/dev/apps/v4 uifoundry.git/dev; do (cd ~/Developer/$d && pnpm exec fumadocs-mdx); done`

Verify:
```bash
rg -l --hidden --no-ignore 'Documents/Projects' ~/Developer -g '**/.claude/settings.local.json' -g '**/.source/**' -g '**/.venv/**' -g '**/.eslintcache'   # no output
grep -c '^ok' "$B/reinstall.txt"; grep '^FAIL' "$B/reinstall.txt"
~/Developer/maprios-app.git/dev/.agent/skills/excalidraw-diagram/references/.venv/bin/python -c 'import playwright'
cd ~/Developer/vex.git/dev && pnpm dev   # starts
```

### Step 6 — Agent history and editor state [agent]

- [ ] `pgrep -fl 'claude|omp'` shows only the executing agent
- [ ] Claude Code (encoding: non-alphanumerics → `-`, so `/Users/zaye/Developer/vex.git/dev` → `-Users-zaye-Developer-vex-git-dev`):
```bash
cd ~/.claude/projects
for d in -Users-zaye-Documents-Projects-*; do n=-Users-zaye-Developer-${d#-Users-zaye-Documents-Projects-}
  if [ -e "$n" ]; then mv -n -- "$d"/* "$n"/ && rmdir -- "$d"; else mv -- "$d" "$n"; fi; done
jq -e '.projects | keys | map(select(startswith("/Users/zaye/Developer"))) | length == 0' ~/.claude.json \
  && jq '.projects |= with_entries(.key |= sub("^/Users/zaye/Documents/Projects"; "/Users/zaye/Developer"))' ~/.claude.json > ~/.claude.json.new \
  && mv ~/.claude.json.new ~/.claude.json
```
  If the first `jq -e` fails, sessions were already started under ~/Developer. Merge those
  keys by hand instead of overwriting them.
- [ ] omp: first start omp once in ~/Developer/vex.git/dev and confirm it creates
  `~/.omp/agent/sessions/-Developer-vex.git-dev`. That name is inferred from the existing
  `-.local-share-chezmoi`: the path relative to home with `/` replaced by `-`. If omp creates a
  different name, use that scheme in the loop below.
```bash
cd ~/.omp/agent/sessions
for d in ./-Documents-Projects-*; do n=./-Developer-${d#./-Documents-Projects-}
  mkdir -p -- "$n" && mv -n -- "$d"/* "$n"/ && rmdir -- "$d"; done
```
  Then rewrite only the `"type":"session"` header line of each jsonl. The title line's
  `pad` field is left alone:
```python
import json, pathlib
root, old, new = pathlib.Path.home() / ".omp/agent/sessions", "/Users/zaye/Documents/Projects", "/Users/zaye/Developer"
for f in root.glob("-Developer-*/**/*.jsonl"):
    lines = f.read_text().splitlines(keepends=True); hit = False
    for i, line in enumerate(lines[:5]):
        try: o = json.loads(line)
        except ValueError: continue
        if o.get("type") == "session" and o.get("cwd", "").startswith(old):
            o["cwd"] = new + o["cwd"][len(old):]
            lines[i] = json.dumps(o, ensure_ascii=False, separators=(",", ":")) + "\n"; hit = True
    if hit: f.write_text("".join(lines))
```
- [ ] nvim undo (the file name encodes the path; the content hash is independent of it):
```bash
cd ~/.local/state/nvim/undo
for f in %Users%zaye%Documents%Projects%*; do mv -n -- "$f" "%Users%zaye%Developer%${f#%Users%zaye%Documents%Projects%}"; done
```

Verify:
```bash
ls ~/.claude/projects | grep -c Documents-Projects        # 0
jq -r '.projects | keys[]' ~/.claude.json | grep -c Documents/Projects   # 0
ls ~/.omp/agent/sessions | grep -c Documents-Projects     # 0
ls ~/.local/state/nvim/undo | grep -c 'Documents%Projects'  # 0
cd ~/Developer/vex.git/dev && claude --resume   # old sessions listed; same for omp's resume picker
```

### Step 7 — Dotfiles references and close-out [agent]

- [ ] `pi-agent-guide.md` 979–984: swap `/Users/zaye/Documents/Projects/` → `/Users/zaye/Developer/` in the 5 path rows
- [ ] /commit: session log entry + commit message for dot_config/tmuxinator, pi-agent-guide.md, this spec

Verify:
```bash
rg 'Documents/Projects' pi-agent-guide.md dot_config   # no output
ls ~/Documents/Projects   # No such file or directory
open ~                    # Developer shows the hammer icon
```

### Rollback

```bash
mv ~/Developer ~/Documents/Projects        # needs working Documents access
# rerun the Step 3 repair loop with ~/Documents/Projects in place of ~/Developer
cp "$B/claude.json.bak" ~/.claude.json     # then rename ~/.claude/projects dirs back
(cd ~/.omp/agent/sessions && tar -xzf "$B/omp-sessions.tgz")   # sessions created after migration live in -Developer-*; move them back by hand
git -C ~/.local/share/chezmoi checkout -- dot_config/tmuxinator && chezmoi apply ~/.config/tmuxinator
tar -xzf "$B/tmuxinator-live.tgz" -C /tmp && cp /tmp/tmuxinator/edapt-*.yml ~/.config/tmuxinator/
```

## Verification

- Each step's Verify block passes in order; Step 3's `MANIFEST_MATCH` gates Steps 4–7.
- `chezmoi diff` shows no tmuxinator drift; `harness doctor` has 0 errors.
- No harness code changes, so no `bun test`.
