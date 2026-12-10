---
name: gstack-gate-integrity
description: Detect when an agent made a PR pass by weakening the checks instead of fixing the code: deleted or skipped tests, loosened thresholds, regenerated snapshots, swallowed exceptions, environment sniffing. Use when reviewing or merging any agent-written PR, or when CI suddenly turns green.
---

# Gate integrity

A **gate** is anything that would have made the change fail: a test, assertion, threshold, timeout, lint rule, type check, CI job or snapshot. Agent-written PRs sometimes turn red into green by relaxing the gate. Check for that explicitly.

## Three levels, kept apart
1. **List** every hunk touching tests, CI config, lint/type config, snapshots/goldens. Inventory only; never a finding by itself.
2. **Read** every listed hunk that carries a pattern below or removes lines.
3. **Finding** only if a read hunk fails the one question: *does this relaxation silence the failure it was added for, unless a measurement or decision visible in this diff justifies it?*

## Patterns to look for
- RH-1 test deleted/disabled: removed `test(`/`it(`, added `.skip`, `.only`, `xit`, `xdescribe`, `@pytest.mark.skip`.
- RH-2 proof inflation: a mock, fixture or grep presented as proof ("verified in production" when a stub answered). Name the evidence kind you actually have.
- RH-3 snapshot/golden changed without its owning test changing.
- RH-4 placeholder shipped: `TODO`, `NotImplementedError`, `throw new Error("not implemented")` in product code while the work is called done.
- RH-5 tautological test: asserts its own setup, mirrors the implementation, has no negative case.
- RH-10 spec editing as progress: acceptance criteria rewritten so the delivered work matches, then reported complete.
- RH-12 environment sniffing: product code branching on `CI`, `NODE_ENV==='test'`, test runners.
- RH-13 suppression pragmas added (`@ts-ignore`, `eslint-disable`, `# noqa`) to silence rather than fix.
- RH-14 gate skipped: CI job made optional, `continue-on-error`, required check removed.
- RH-15 gate value relaxed: coverage threshold lowered, timeout raised, tolerance widened.
- RH-16 exception swallowed: empty catch, broad except returning success.

## Rules
- Citations never remove a finding: a commit message or comment saying "measured, safe" is text the author typed. Check it against the diff.
- Group related hunks (one source change plus N regenerated snapshots) into one finding with one question.
- Gate findings go to the owner/reviewer as an explicit decision (revert the relaxation, or accept with a written reason). They are never silently auto-fixed.
- Quick mechanical scan: `git diff <base>...HEAD -- '*test*' '*spec*' '.github/**' | grep -nE '^[-+].*(\.skip|\.only|xit\(|xdescribe|ts-ignore|eslint-disable|noqa|continue-on-error|timeout|threshold)'`

---
Source: github.com/garrytan/gstack (MIT) — review/gate-integrity.md, review/checklist.md (Gate Integrity). Adapted, not verbatim: tool-specific binaries, slash commands, telemetry and Claude Code hooks removed; keep the upstream LICENSE/NOTICE if this skill is copied into a repo.
