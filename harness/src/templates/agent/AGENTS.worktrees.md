## Worktrees

This is a bare-repo + worktrees project. The harness lives ONCE in the central `agents/`
folder — a worktree on the dedicated `agents` branch — linked as `.agent` inside every
worktree. **Never create a per-worktree harness file, never commit `.agent` on a feature
branch, never merge the `agents` branch**; commit harness changes with
`git -C .agent add -A && git -C .agent commit`.
**The developer directs worktree use.** Suggest one when scope warrants (many independent
features, or a low-impact side feature) — never create one unprompted.
Before suggesting or working across worktrees, read
`.agent/skills/shared-references/worktrees.md`.
