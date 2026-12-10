---
name: mp-pr-body
description: Template for writing a pull request body that shows summary as a diagram or diff sketch, before/after evidence, and merge danger (one-way vs two-way door, blast radius). Use whenever opening or rewriting a PR description.
---

# PR body

```markdown
## Summary
<diagram, diff-sketch, or tree>

## Evidence
- **Before:** <screenshot / output / failing test run>
  **After:** <screenshot / output / passing test run>

## Merge Danger
**Door:** <one-way or two-way>
<optional description>
**Blast Radius:** <one word>
<optional ramifications>
```

Skip preambles; keep prose brief; use the project's domain language (GLOSSARY.md if present).

## Summary: pick the smallest view that makes the point
Logic -> pseudocode. Runtime flow -> call tree. UI structure -> component tree. Broad refactor -> shallow file tree. Interactions -> a Mermaid sequence diagram. "What changes" -> a `diff`-fenced sketch (component tree, file layout, call tree or state flow with +/-). Show the whole block only when most of it is new or order matters. Use one or several views; do not overwhelm.

## Evidence
Concrete proof it works, as a before and after. Screenshots are best for visual changes (S-tier); execution evidence (test names that now pass, console/curl output) is A-tier. Show the exact test that fails before and passes after, in pseudocode.

## Merge Danger
A **two-way door** can be walked back (cheap to revert). A **one-way door** (migrations, destructive actions, sent emails, DNS, key rotation, hard-to-reverse decisions) needs the owner's explicit OK. Blast radius: everything that could be hit - layout shift, consumer breakage, mobile, data, SEO. For Railway auto-deploy repos, merging to main IS deploying, so say what a revert does not undo.

---
Source: github.com/mattpocock/skills (MIT) — skills/engineering/pr/SKILL.md (itself credits Dex Horthy / humanlayer show-me). Adapted, not verbatim: Claude Code slash-command and Skill-tool wording replaced for our environment (GitHub PRs, Railway auto-deploy, cloud coding agents). Keep the upstream LICENSE if copied into a repo.
