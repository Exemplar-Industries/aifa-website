---
name: mp-domain-modeling
description: Build and sharpen a project's domain model. Use when discussing codebase terminology, writing or editing a GLOSSARY.md, or recording or editing an ADR.
---

# Domain modeling

Actively build and sharpen the project's domain model as you design. Challenge terms, invent edge-case scenarios, and write the glossary and decisions down the moment they crystallise. Reading `GLOSSARY.md` for vocabulary is not this skill. This skill is for when you are changing the model.

## File structure

Most repos have a single bounded context:

```text
/
├── GLOSSARY.md
├── docs/adr/
│   ├── 0001-event-sourced-orders.md
│   └── 0002-postgres-for-write-model.md
└── src/
```

If `GLOSSARY-MAP.md` exists at the root, the repo has multiple contexts. The map points to where each glossary and its ADRs live. Create files lazily: a root `GLOSSARY.md` when the first term is resolved, `docs/adr/` when the first ADR is needed.

## During the session

- **Challenge the glossary.** When a term conflicts with `GLOSSARY.md`, say so immediately. "Your glossary defines cancellation as X, but you seem to mean Y. Which is it?"
- **Sharpen fuzzy language.** Propose one canonical term. "You're saying account: do you mean the Customer or the User?"
- **Use concrete scenarios.** Invent edge cases that force a boundary between two concepts.
- **Check the code.** If the user says how something works, look. Surface contradictions. "The code cancels the whole Order, but you just said partial cancellation is possible. Which is right?"
- **Update `GLOSSARY.md` inline.** Do not batch. The glossary has no implementation details. It is not a spec, a scratch pad, or a decision log.

## Glossary format

```markdown
# {Context Name}

{One or two sentences: what this context is and why it exists.}

## Language

**Order**:
{One or two sentences on what it is.}
_Avoid_: Purchase, transaction

**Invoice**:
A request for payment for an **Order**, sent to its **Customer** after delivery.
_Avoid_: Bill, payment request
```

Rules: be opinionated and list the rejected words under `_Avoid_`. Define what the term is, not what the code does. Bold other glossary terms inside a definition. Only include terms specific to this context. General programming words do not belong. Group terms under subheadings when clusters appear.

Multiple contexts: a root `GLOSSARY-MAP.md` lists each context, the path to its glossary, and how the contexts relate. If the map exists, read it and work in the context that matches the topic. If that is unclear, ask.

## When to offer an ADR

Offer one only when all three are true:

1. **Hard to reverse.** Changing your mind later has a real cost.
2. **Surprising without context.** A future reader will wonder why it was done this way.
3. **A real trade-off.** There were alternatives, and one was picked for stated reasons.

If any is missing, skip the ADR. Easy reversals, obvious choices, and "we did the only thing" do not get a file.

What qualifies: architectural shape, how contexts integrate, a technology that would take a long time to swap, who owns a piece of data, a deliberate deviation from the obvious path, a constraint the code does not show, a non-obvious rejection.

## ADR format

Files live in `docs/adr/` as `0001-slug.md`. Scan for the highest number and add one. The directory appears with the first ADR.

```markdown
# {Short title of the decision}

{One to three sentences: context, what we decided, and why.}
```

An ADR can be a single paragraph. Add **Considered Options** or **Consequences** only when they earn the space. The code stays the source of truth for what the app does. The ADR records why. When the code moves on, write a new ADR, mention the old approach under Considered Options, and delete the old file. Git keeps it.

---
Source: github.com/mattpocock/skills (MIT) — skills/engineering/domain-modeling/{SKILL.md,GLOSSARY-FORMAT.md,ADR-FORMAT.md}. Adapted, not verbatim: the format notes are inlined so this skill stands alone, and Claude Code slash-command wording is absent. Keep the upstream LICENSE if this skill is copied into a repo.
