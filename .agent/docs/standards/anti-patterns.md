# Anti-Patterns

Learned agent mistakes, corrected. Format: `- AP-NNN (date, seen Nx) rule`.

- AP-001 (2026-12-14, seen 1x) Write spec-tasks `Verify:` lines as plain whole-line shell
  commands. A backtick-wrapped `` `cd harness && bun test …` `` is parsed as a manual note,
  so `harness implement verify` never runs it.
- AP-002 (2026-12-14, seen 1x) When a generated artifact turns from a static constant into a
  function of the manifest, migrate every call site that builds it. `claudeSettingsFragment`
  was wired into the claude bridge plan, but `planSync`'s settings.json merge kept the old
  `CLAUDE_SETTINGS_FRAGMENT`, so `verification.hooks` would never have reached disk —
  caught only by the orchestrator reading the worker's diff.
