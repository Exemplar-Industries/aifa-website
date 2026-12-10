---
name: mp-codebase-design
description: Shared vocabulary for designing deep modules. Use when designing or improving a module's interface, finding deepening opportunities, deciding where a seam goes, making code more testable, or when another skill needs the deep-module vocabulary.
---

# Codebase design

Design **deep modules**: a lot of behaviour behind a small interface, placed at a clean seam, testable through that interface. The aim is leverage for callers, locality for maintainers, and testability for everyone.

## Glossary

Use these terms exactly. Do not substitute "component", "service", "API", or "boundary".

**Module**: anything with an interface and an implementation. A function, class, package, or a slice that crosses tiers. _Avoid_: unit, component, service.

**Interface**: everything a caller must know to use the module correctly. The type signature, plus invariants, ordering, error modes, required configuration, and performance. _Avoid_: API, signature (those name only the types).

**Implementation**: the body of code inside a module. Distinct from **Adapter**: a thing can be a small adapter with a large implementation (a Postgres repo) or a large adapter with a small implementation (an in-memory fake). Say "adapter" when the seam is the topic.

**Depth**: leverage at the interface. How much behaviour a caller or a test can exercise per unit of interface they must learn. **Deep** means a lot of behaviour behind a small interface. **Shallow** means the interface is nearly as complex as the implementation.

**Seam** (Michael Feathers): a place where you can alter behaviour without editing in that place. Where the seam sits is its own decision. _Avoid_: boundary (that word is already taken by bounded context).

**Adapter**: a concrete thing that satisfies an interface at a seam. It names the role, not the substance inside.

**Leverage**: what callers get from depth. More capability per unit of interface.

**Locality**: what maintainers get from depth. Change, bugs, and verification sit in one place.

## Deep vs shallow

A deep module has a small interface and a large implementation. A shallow module has a large interface and a thin pass-through. When designing an interface, ask whether you can reduce the methods, simplify the parameters, and hide more complexity inside.

```text
Deep                          Shallow
┌─────────────────────┐       ┌───────────────────────────┐
│   Small interface   │       │     Large interface       │
├─────────────────────┤       ├───────────────────────────┤
│  Deep implementation│       │   Thin implementation     │
└─────────────────────┘       └───────────────────────────┘
```

## Principles

- Depth is a property of the interface, not the implementation. Internal seams can exist for the module's own tests. They are not part of the interface.
- **Deletion test.** Delete the module in your head. If complexity vanishes, it was a pass-through. If complexity reappears across callers, it was earning its keep.
- The interface is the test surface. Callers and tests cross the same seam. Wanting to test past the interface means the module is the wrong shape. Pair with mp-tdd.
- One adapter means a hypothetical seam. Two adapters means a real one. Do not add a seam unless something actually varies across it.

## Designing for testability

1. Accept dependencies. Do not construct them inside the function.
2. Return results. Do not mutate the caller's object as the only effect.
3. Keep the surface small. Fewer methods means fewer tests. Fewer parameters means simpler setup.

```ts
function processOrder(order, paymentGateway) {}
function calculateDiscount(cart): Discount {}
```

## Relationships

A module has one interface. Depth is measured against that interface. A seam is where the interface lives. An adapter sits at the seam and satisfies the interface. Depth produces leverage for callers and locality for maintainers.

## Rejected framings

- Depth as a ratio of implementation lines to interface lines. That rewards padding. Use depth as leverage.
- "Interface" as the TypeScript `interface` keyword or a class's public methods. Too narrow.
- "Boundary". Say seam or interface.

## Deepening a shallow cluster

Classify each dependency before you merge modules:

1. **In-process.** Pure computation. Merge and test through the new interface. No adapter.
2. **Local-substitutable.** A stand-in exists (a test database, an in-memory filesystem). Test the deepened module with the stand-in. The seam stays internal.
3. **Remote but owned.** Your own service across a network. Define a port at the seam. Production gets an HTTP adapter. Tests get an in-memory adapter.
4. **True external.** A vendor you do not control. Inject a port. Tests pass a fake. See gstack-digital-twin for webhook and API edges.

Replace, don't layer. Once tests exist at the deepened interface, old tests of the shallow pieces become waste. Delete them only when the new tests cover the same behaviour. Assert observable outcomes. A test that must change when the implementation changes is testing past the interface.

## Design it twice

The first interface is rarely the best. Before picking one:

1. Write the constraints, the dependency category, and a short sketch that makes the constraints concrete. Show that to the owner.
2. Produce at least three different interfaces, in separate passes so they do not collapse into one idea. Constrain them differently: one to three entry points, one that maximises flexibility, one that makes the common caller trivial. A fourth, when the dependency is remote, designs the port and its adapters.
3. For each: the interface (types, invariants, ordering, errors), a usage example, what the implementation hides, the adapters, and where leverage is thin.
4. Compare on depth, locality, and seam placement. Recommend one, or a hybrid, and say why.

---
Source: github.com/mattpocock/skills (MIT) — skills/engineering/codebase-design/{SKILL.md,DEEPENING.md,DESIGN-IT-TWICE.md}. Adapted, not verbatim: the deepening and design-it-twice notes are inlined, and sub-agent tooling is described as separate passes. Keep the upstream LICENSE if this skill is copied into a repo.
