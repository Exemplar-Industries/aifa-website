# Agent instructions

Before any change, read the relevant skill in `.cursor/skills/`. The index below lists every skill.

## Build loop

1. Plan the change. Name the seams under test.
2. Implement with TDD (`mp-tdd`): red, then green, one vertical slice at a time.
3. Review the diff with `gstack-review`.
4. If the change touches routes, auth, forms, webhooks, or env, also run `gstack-security-review`.
5. Run `gstack-gate-integrity`.
6. Open the pull request with the `mp-pr-body` template: evidence, plus a rollback line.
7. When a preview is up, run `gstack-qa` on that preview.

## Gates

```
pnpm check && pnpm test && pnpm build && pnpm scan:bundle
```

Never weaken, skip, or delete a test or gate to get green.

Run `gstack-careful` before any destructive or irreversible command.

This repository is public. Do not add secrets or private endpoints to this file.

## Skills index

Read the matching file before that work.

- [mp-tdd](.cursor/skills/mp-tdd/SKILL.md)
- [mp-diagnosing-bugs](.cursor/skills/mp-diagnosing-bugs/SKILL.md)
- [mp-pr-body](.cursor/skills/mp-pr-body/SKILL.md)
- [mp-code-review](.cursor/skills/mp-code-review/SKILL.md)
- [mp-domain-modeling](.cursor/skills/mp-domain-modeling/SKILL.md)
- [mp-codebase-design](.cursor/skills/mp-codebase-design/SKILL.md)
- [gstack-review](.cursor/skills/gstack-review/SKILL.md)
- [gstack-security-review](.cursor/skills/gstack-security-review/SKILL.md)
- [gstack-gate-integrity](.cursor/skills/gstack-gate-integrity/SKILL.md)
- [gstack-qa](.cursor/skills/gstack-qa/SKILL.md)
- [gstack-ship-pr](.cursor/skills/gstack-ship-pr/SKILL.md)
- [gstack-careful](.cursor/skills/gstack-careful/SKILL.md)
- [gstack-design-review](.cursor/skills/gstack-design-review/SKILL.md)
- [gstack-benchmark](.cursor/skills/gstack-benchmark/SKILL.md)
- [gstack-digital-twin](.cursor/skills/gstack-digital-twin/SKILL.md)
