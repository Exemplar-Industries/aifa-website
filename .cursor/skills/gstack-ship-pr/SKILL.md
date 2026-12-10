---
name: gstack-ship-pr
description: Prepare a branch for merge: merge the base, run checks and tests, review the diff, then open a PR whose body carries its own evidence and a rollback note. Use when work on a branch is done and a PR should be opened, or when asked to ship a change.
---

# Ship a branch as a PR (stop before merge)

Route: integrate -> test -> review -> verify -> publish. Never on the base branch; work from a feature branch.

1. **Pre-flight.** Confirm you are not on main. Fetch the base and merge it into the branch; resolve conflicts by reading both sides, not by taking one. Re-run everything after the merge.
2. **Run the repo's own checks** (read package.json/CI: e.g. `pnpm check`, `pnpm test`, `pnpm build`, bundle/secret scan). All must pass. Never commit a failing test and never lower a gate to pass (see gstack-gate-integrity).
3. **Test coverage of the change.** For each changed behavior list: the test that covers it, or a gap. Write missing tests for new logic and for every bug fixed (regression test fails before the fix, passes after). Report remaining gaps honestly.
4. **Plan check.** If a spec/issue exists, map each acceptance item to done / changed / partial. An acceptance line that was edited to match the work is "ACCEPTANCE_EDITED", not done.
5. **Review** with gstack-review (and gstack-security-review when auth/input/secrets are touched). Fix CRITICAL findings; re-run checks.
6. **Docs** touched by the change are updated in the same PR (gstack-document-release).
7. **Evidence gate.** No completion claim without fresh evidence from this head SHA: test output, build output, screenshot, curl against the preview.
8. **Open the PR** (cursor-github create_pull_request). Body template:
   - Summary: smallest view that makes the point (pseudocode, call tree, diff sketch or file tree).
   - Evidence: before/after (screenshot or failing->passing test names and counts).
   - Merge danger: **door** one-way or two-way; **blast radius** in one word, plus consequences (layout shift, consumers, mobile, data migration).
   - Rollback: "revert this PR" and anything that revert does NOT undo (migrations, sent emails, env changes).
   - Gate edits: none, or each relaxed check with its reason.
9. Stop. Merging and deploy verification belong to gstack-land-and-deploy; secrets, DNS/domain changes, key rotation and spend are escalated, never done in a ship step.

Never force-push, never push to the base branch, never invent a version number.

---
Source: github.com/garrytan/gstack (MIT) — ship/SKILL.md.tmpl, ship/sections/*. Adapted, not verbatim: tool-specific binaries, slash commands, telemetry and Claude Code hooks removed; keep the upstream LICENSE/NOTICE if this skill is copied into a repo.
