---
name: gstack-review
description: Pre-merge review of a PR or diff that finds bugs which pass CI and break production. Use before merging any agent-written PR, when asked to review a diff, check a PR, or do a final look before landing.
---

# Pre-landing PR review

Goal: find verified, blocking defects in a diff. A short true list beats a long speculative one. "NO FINDINGS" is a complete, valid result.

## Steps
1. **Pin the target.** Get the PR number, base branch and head SHA (cursor-github get_pull_request). Review that exact head SHA; if the PR moves, restart.
2. **Classify the PR type from changed paths** and write it first: docs-only, CI/infra (.github, Dockerfile, railway.json), scripts/tooling, application, or mixed. When unsure, treat as application. On non-application PRs still run: gate integrity, shell injection, completeness gaps, CI/deploy pipeline, repo conventions. Report skipped categories once, as "Not applicable (PR type): ...".
3. **Read everything**: full diff (get_pull_request_diff), plus the callers, consumers and guards *outside* the diff that the change touches. Many real bugs live in unchanged code that a changed value now reaches.
4. **Pass 1, CRITICAL categories** (highest severity first):
   - SQL / data safety: string-built SQL, check-then-write races (use atomic WHERE + update), N+1 inside loops, writes that skip validation.
   - Race conditions: find-or-create without a unique index, status transitions not done as `UPDATE ... WHERE old_status = ?`, double-submit.
   - Trust boundaries: LLM/user/webhook values written to DB, mailers or fetched URLs without validation or allowlist (SSRF, stored prompt injection).
   - Shell/eval injection: interpolated commands, `shell=True`, eval on generated code.
   - Enum / value completeness: when a diff adds a status, tier, type or loosens a validator, trace it through EVERY consumer (read them, do not just grep): switch/case, allowlists, dropdowns, serializers, analytics.
   - Gate integrity: see the gstack-gate-integrity skill (tests removed, skipped, loosened, snapshots regenerated).
5. **Pass 2, INFORMATIONAL**: completeness gaps (missing error path, missing empty state), dead code, naming, doc drift (README or docs describing old behavior), unrequested abstraction (scope creep).
6. **Severity rules.**
   - CRITICAL = a verified concrete defect: would fail a test, break production, lose data or leak a secret, skip auth/validation, break an API contract, or silently regress. Never downgrade a verified bug to INFORMATIONAL.
   - INFORMATIONAL = style, guesses, nice-to-have tests, speculative hardening of unreachable states. Never mark these CRITICAL.
   - One root cause = one finding, at its highest severity.
7. **Evidence gate for every CRITICAL**: `path:line`, a quote, the concrete trigger, the execution trace to the failure, and the caller/guard you checked. If you cannot supply all five, drop it or demote it.
8. **Confidence** 1-10: 9-10 proven by trace or reproduction, 7-8 verified by reading, 5-6 plausible, 1-4 drop.

## Output
```
PR type: <type>
Pre-Landing Review: N issues (X critical, Y informational)
[CRITICAL] (9/10) path:line - bug, trigger, fix
[INFORMATIONAL] (6/10) path:line - note
Gate edits: <summary | none: why>
```
Terse: one line for the problem, one for the fix. No preamble, no "looks good overall".

## Fix-first
Mechanical, obvious fixes (typo, missing await, wrong constant) may be applied on the PR branch as a separate commit. Anything ambiguous, any gate relaxation, any behavior change goes to the owner as a question with a recommendation. Review itself never merges.

## Related
Pair with gstack-security-review for auth/input surfaces, mp-code-review for the spec-vs-standards split, gstack-land-and-deploy for the merge.

---
Source: github.com/garrytan/gstack (MIT) — review/SKILL.md.tmpl, review/checklist.md, review/sections/full-workflow.md.tmpl. Adapted, not verbatim: tool-specific binaries, slash commands, telemetry and Claude Code hooks removed; keep the upstream LICENSE/NOTICE if this skill is copied into a repo.
