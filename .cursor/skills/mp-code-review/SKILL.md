---
name: mp-code-review
description: Two-axis review of changes since a fixed point: Standards (does it follow the repo's documented standards plus a code-smell baseline) and Spec (does it match the issue or spec). Reports the axes separately. Use when reviewing a branch or PR against an originating issue, or when asked to review since a commit.
---

# Two-axis code review

Standards and Spec are reviewed separately on purpose: code can follow every standard and implement the wrong thing, or do exactly what the issue asked and break conventions. Reporting them apart stops one axis from masking the other. Never merge or rerank across axes.

## Steps
1. **Pin the fixed point** (commit, branch, tag, merge-base). Verify it resolves and the diff is non-empty *before* doing anything else: `git diff --merge-base <ref>` plus untracked files; list commits.
2. **Find the spec**: issue references in commit messages / PR body (`#123`, "Closes #45"), a path the owner gave, or a spec under docs/specs/.scratch matching the branch. None found -> say "no spec available" and skip the Spec axis.
3. **Find the standards**: CODING_STANDARDS.md, CONTRIBUTING.md, AGENTS.md, lint/format config, ADRs. Standards the tooling already enforces are skipped.
4. **Run both axes with fresh context** (two sub-agents or two separate passes; do not let one pollute the other):
   - **Standards**: per hunk, cite the rule (file + rule) for documented violations (can be hard) and name baseline smells (always judgment calls; a documented repo standard overrides the baseline). Under 400 words.
   - **Spec**: missing or partial requirements (quote the spec line), scope creep (behavior not asked for), implemented-but-wrong. Under 400 words.
5. **Report** under `## Standards` and `## Spec`. End with one line: findings per axis and the worst issue within each axis; do not pick a single winner.

## Smell baseline (labelled heuristics: "possible Feature Envy")
Mysterious Name -> rename; Duplicated Code -> extract the shape; Feature Envy -> move the method to the data; Data Clumps -> bundle into a type; Primitive Obsession -> small domain type; Repeated Switches -> polymorphism or one shared map; Shotgun Surgery -> gather what changes together; Divergent Change -> split by reason to change; Speculative Generality -> delete; Message Chains -> hide the walk; Middle Man -> call the target directly; Refused Bequest -> composition.

Pair with gstack-review for the bug-finding pass and gstack-security-review for trust boundaries.

---
Source: github.com/mattpocock/skills (MIT) — skills/engineering/code-review/SKILL.md. Adapted, not verbatim: Claude Code slash-command and Skill-tool wording replaced for our environment (GitHub PRs, Railway auto-deploy, cloud coding agents). Keep the upstream LICENSE if copied into a repo.
