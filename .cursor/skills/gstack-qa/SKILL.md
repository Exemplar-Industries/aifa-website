---
name: gstack-qa
description: Test a site, API or flow like a user, then fix the bugs found with a regression test per fix, atomic commits, re-verification and hard stop rules. Use when asked to QA, test the site, find and fix bugs, or after a preview deploy is up.
---

# QA: test, fix, verify

## Setup
- Target: preview/staging/prod URL, API route, CLI, job or webhook. Use a synthetic test identity; never ask for or paste real credentials. If login is needed and only the owner can complete it, stop and say so.
- Tier: **Quick** = fix critical+high; **Standard** (default) = + medium; **Exhaustive** = + low/cosmetic.
- Clean working tree before starting (commit or stash first) so each fix is its own commit.
- Prefer a diff-aware scope on a feature branch: test the changed and adjacent behavior first.

## Phases
1. **Baseline (report before fixing).** Walk the charter: happy path, empty states, bad input, double-submit, back button, slow/failed network, mobile width, console errors, broken links, auth boundaries (logged-out access to protected routes must 401/redirect). Record each finding with: severity, exact steps, expected vs actual, evidence (screenshot, curl output, log line).
2. **Triage.** Sort by severity; apply the tier; mark everything below the cutoff "deferred" and say why.
3. **Fix loop**, one issue at a time:
   - a. Diagnose: hypothesis plus minimal repro; edit only the responsible files. An environment failure or an unclear contract is never a license to "repair" product code.
   - b. **Regression test first**, matching nearby test style; run it and watch it fail for the right reason.
   - c. Minimal fix.
   - d. Re-test the regression, the original repro and the happy path. On failure, one retry, otherwise revert this fix.
   - e. Commit the fix with its regression test: `fix(qa): ISSUE-NNN - <summary>`. Never bundle unrelated fixes.
   - f. Classify: **verified** (passed re-test), **best-effort** (partial), **reverted** (unresolved - keep the evidence, mark deferred, never discard user changes).
4. **Self-regulation.** Every 5 fixes and after any revert, stop and evaluate. Stop immediately after 2 reverts or any unrelated edit. If the work is sprawling or only low-severity items remain, ask whether to continue. Hard cap: 50 fixes per run.
5. **Final QA.** Re-run affected flows. A blocked or inconclusive recheck never counts as verification.
6. **Report**: findings, fixes (verified/best-effort/reverted), deferred list, evidence paths, what was NOT tested.

## Rules
- Never weaken or delete an existing test, never edit CI to get green, never claim "fixed" without a re-run that shows it.
- Merging is a separate step (gstack-land-and-deploy). QA ends with a PR-ready branch and a report.

---
Source: github.com/garrytan/gstack (MIT) — qa/SKILL.md.tmpl, qa/sections/*. Adapted, not verbatim: tool-specific binaries, slash commands, telemetry and Claude Code hooks removed; keep the upstream LICENSE/NOTICE if this skill is copied into a repo.
