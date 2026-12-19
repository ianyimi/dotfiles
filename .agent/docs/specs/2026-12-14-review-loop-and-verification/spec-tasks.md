---
status: done
spec_id: 2026-12-14-review-loop-and-verification
touches:
  - "harness/src/**"
  - ".agent/skills/**"
  - ".agent/docs/**"
prompt_version: 1
---

# 2026-12-14-review-loop-and-verification — Tasks

Radar adoptions R-1..R-11, R-13 (R-12 rejected by developer). Source plan:
`.agent/docs/research/harness-radar/2026-12-14.md` + the approved review-loop protocol
(chat, 2026-12-14).

## T1 — `harness check` + manifest verification schema (R-2)
Why: one tool-backed check ladder shared by implement, review, hooks, and the developer.
- [x] All T1 checklist items in spec.md ## Implementation implemented
Verify: cd harness && bun test src/commands/check.test.ts src/lib/manifest.test.ts

## T2 — `harness polish` → `harness review` (packet + --diff) (R-1, R-5)
Why: review runs on a spec packet or any diff; importance gate becomes a depth hint;
`workflow.post_implement_polish` → `workflow.review: auto|ask|off`.
- [x] All T2 checklist items in spec.md ## Implementation implemented
Verify: cd harness && bun test src/commands/review.test.ts src/lib/manifest.test.ts src/cli.test.ts

## T3 — `verify <Tn> --prove` (R-7)
Why: a test that stays green when the fix is reverted proves nothing.
- [x] All T3 checklist items in spec.md ## Implementation implemented
Verify: cd harness && bun test src/commands/implement.test.ts

## T4 — platform bridges: gate hooks + deny rules (R-3, R-11)
Why: deterministic blocking beats prose; irreversible actions need pre-execution denial.
- [x] All T4 checklist items in spec.md ## Implementation implemented
Verify: cd harness && bun test src/platforms/

## T5 — `review` skill templates; delete polish + critique (R-1, R-6, R-8)
Why: one review framework for agent-written and developer-written code.
- [x] All T5 checklist items in spec.md ## Implementation implemented
Verify: test -f harness/src/templates/skills/review/SKILL.md && test ! -d harness/src/templates/skills/polish && test ! -d harness/src/templates/skills/critique && cd harness && bun test src/templates/templates.test.ts

## T6 — implement skill: autonomous review loop (approved protocol)
Why: polish is no longer a manual step; loop runs until the reviewer returns clean.
- [x] All T6 checklist items in spec.md ## Implementation implemented
Verify: grep -q review-loop harness/src/templates/skills/implement/SKILL.md && test -f harness/src/templates/skills/implement/references/review-loop.md

## T7 — dev-spec: Edge cases section + discriminating Done-when (R-4, R-5)
Why: `harness review` parses `## Edge cases`; Verify lines must fail on the plausible
wrong implementation.
- [x] All T7 checklist items in spec.md ## Implementation implemented
Verify: grep -q "## Edge cases" harness/src/templates/skills/dev-spec/references/spec-format.md

## T8 — learning loop + prompt audit + routing/doc updates (R-9, R-10, R-13, T10)
Why: findings become enforced rules; emphatic prose prunes; routing stops naming polish/critique.
- [x] All T8 checklist items in spec.md ## Implementation implemented
Verify: ! grep -rn "polish" harness/src/templates/skills/ harness/src/platforms/claude.ts | grep -v review

## T9 — mirror into .agent/ + finalize
Why: this repo is a consumer too; generated artifacts must be rebuilt.
- [x] All T9 checklist items in spec.md ## Implementation implemented
Verify: test -f .agent/skills/review/SKILL.md && test ! -d .agent/skills/polish && cd harness && bun test && cd .. && harness doctor
