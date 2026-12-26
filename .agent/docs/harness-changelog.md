# Harness Changelog

Append-only audit of harness changes made from developer feedback. One line each:
date, file(s), change, trigger quote.

- 2026-08-21 — .agent/skills/commit/SKILL.md + references/session-log-format.md — commit
  skill now renames session-log entry titles to the commit title after message generation,
  and appends the title (comma-separated) to earlier relevant sessions; log format rule
  updated to permit title-only renames — "help me keep track of which sessions went with
  which commits so ... i can resume the agent session by name of the commit title".
- 2026-08-21 — .agent/skills/commit/SKILL.md — step-8 summary now prints a rename receipt
  (`old → new` per entry) ending with "Session names updated — safe to close this session"
  — "the agent must also acknowledge when the session names have been renamed so its safe
  for me to close the current session".
- 2026-08-21 — .agent/skills/resume-session/SKILL.md (new) + session-log-format.md —
  /resume-session <commit title>: compacts relevant similarly-named sessions into a resume
  brief and opens a new entry under the same name; simple v2/v3 suffix only on
  developer-requested rework — "a version bump will only happen if the feature is being
  significantly redone ... first version upgrade will be v2, then v3".
- 2026-08-21 — harness/src/templates/skills/* — ported today's session changes into the REAL
  upstream (templates): frontier interview.md, debug reproduction loop, polish smell baseline,
  summary-prompt reference-never-copy, writing-for-agents (new), commit rename step + receipt
  (adapted to ledger flow), session-log-format title rules, resume-session (new shipped
  skill). Root .agent edits alone never reach projects — maprios pull surfaced this.
- 2026-08-21 — .agent/skills/harness-cherry-pick/SKILL.md (new, main-repo only) — reusable
  process for reviewing external harness repos and merging techniques (never paradigms) into
  both layers — "turn this process we just did into a skill ... cherry pick features from
  other agent harnesses while maintaining the core pieces of my workflow".
- 2026-08-21 — .agent/AGENTS.md — new "Harness edits land in harness/src/templates/"
  directive + "Repo layout — where edits go" section (main harness = harness/ folder;
  .agent/ = this repo's local clone; nested dotfile harnesses off-limits) — "almost all
  edits i will want in the harness template files and generalized ... when i refer to the
  main harness i am referring to the harness folder".
- 2026-12-14 — .agent/skills/harness-radar/ — new main-repo-only skill: researches agent-coding
  paradigms since `docs/research/harness-radar/LAST_RUN`, writes a dated report, asks which
  items to adopt, hands off to dev-spec. Seed report 2026-12-14.md — "create a skill ... where
  an agent will research new paradigms ... and return with a plan of action" / "track when the
  last update was made so it knows how recently the information must be".
- 2026-12-14 — .agent/skills/commit/SKILL.md — dotfiles-only override above "## Steps": every
  commit run produces exactly ONE commit for the whole working tree (no clustering) —
  "everything needs to be in one commit. always everytime. never multiple. im committing all
  files at once".
- 2026-12-14 — harness/src + templates + .agent — radar 2026-12-14 adoptions R-1..R-11, R-13
  (R-12 rejected): polish+critique → review skill (loop mode + `--diff` for developer code);
  implement ends with the autonomous review loop (references/review-loop.md); `harness check`
  + manifest `verification` block; `verify --prove`; Claude/OMP gate hooks + deny baseline;
  dev-spec `## Edge cases` + `Done when:`; sync-spec findings→rules; `workflow.review`
  replaces `post_implement_polish` — "make all changes except for r12 ... the review loop can
  happen autonomously and then i can review everything done".
- 2026-12-14 — commit + sync-spec skills (templates + .agent) — commit step 2 now auto-runs
  sync-spec when exactly one in-progress spec matches the dirty paths (no questions; its
  edits join the commit); old "consider running sync-spec" nag removed; sync-spec step 1
  skips confirmation when invoked from commit — "build the sync-spec part into the commit
  skill ... so the spec can be synced automatically if there is a spec to sync".
- 2026-12-26 — cherry-pick from RinDig/icm-architect (MIT, arXiv:2603.16021) — broken-links
  doctor check (ICM invariant 8; fence/inline-code/placeholder-aware); `harness implement
  verify` now writes `specs/<slug>/checks/<Tn>.check.md` verdicts (invariant 6; both layers'
  implement skill texts updated); new shipped skill icm-workspace (Build/Restructure modes,
  forms, walk test, contract templates with Do-NOT-load gating); main-repo-only
  harness-rollout skill + active-projects.yml registry with first-run bootstrap from
  tmuxinator roots. Rejected: numbered-stage .agent restructure, 8k-token rule, quotes.py
  (spec 2026-12-26-icm-cherry-pick Design Decisions). Trigger: "explain everything ... how
  it could be used to improve my current agent harness" after Van Clief video KLRIjQHptxo.
