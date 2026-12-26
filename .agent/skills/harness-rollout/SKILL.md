---
name: harness-rollout
description: Roll harness updates across every active project. Triggers on
  "/harness-rollout", "update all my projects", "run harness-pull everywhere",
  "roll out the harness". Iterates .agent/docs/product/active-projects.yml; per project
  runs the fetch report, offers harness-pull, and offers an opt-in icm-workspace
  restructure. MAIN REPO ONLY: this skill is not shipped to projects.
harness_model_role: slow
---

# Harness Rollout

Fan harness updates out to every registered project, one at a time, with a per-project
approval gate. The registry is the roster; editing it is how projects enter and leave.

## Steps

1. Read `.agent/docs/product/active-projects.yml`. Missing or empty → bootstrap it:
   a. Collect candidate roots: `grep -h '^root:' ~/.config/tmuxinator/*.yml`, expand `~`,
      strip trailing slashes, dedupe, drop paths absent on disk.
   b. Present the candidates as a pick list (structured question tool when available),
      pre-selecting every root that contains a `.agent/` directory; the developer can
      select others or add paths the list missed.
   c. Write the chosen entries to the registry (`name` = tmuxinator file stem without
      the `project-`/`zaye-` prefix, `path`, `last_harness_pull: never`), then continue.
2. For each project, in registry order:
   a. Path absent on disk → record `skipped: path missing`, continue with the next.
   b. Run `cd <path> && harness fetch` — read-only report of new/changed skills.
   c. Report empty → record `up to date`, continue.
   d. Changes → show the fetch report; on approval run the harness-pull skill inside
      that project (merge per its rules — never a wholesale overwrite).
   e. Offer the icm-workspace Restructure mode for the project's business folders.
      Opt-in, never automatic; when accepted, its own approval gate still applies.
   f. Write today's date into the project's `last_harness_pull`.
3. Present a summary table: project, action taken, skip/failure reason.
4. Append one line to `.agent/docs/harness-changelog.md`: date, `harness-rollout`,
   projects touched.

## Rules

- A failing project ends that project's run, not the loop — carry the failure to the
  summary and continue.
- Restructuring project data requires the per-project approval; offering is the skill's
  job, deciding is the developer's.
- The registry is hand-maintained after bootstrap and private to this repo; never ship
  or generate it on later runs.
