---
name: mp-tdd
description: Test-driven development rules: red before green, vertical slices at agreed seams, behavior tests through public interfaces, and what to mock. Use when building a feature or fixing a bug test-first, when writing or reviewing tests, or when an agent's tests mock internals.
---

# TDD that produces tests worth keeping

## What a good test is
Verifies behavior through a public interface; reads like a spec ("user can check out with a valid cart"); survives refactors because it ignores internal structure.

## Seams: where tests go
A **seam** is the public boundary you test at. Before writing any test, write down the seams under test and confirm them with whoever owns the task (for a cloud agent: put them in the plan/PR description). No test is written at an unconfirmed seam. Give each seam a one-line note: what it catches, what it misses. Prefer the highest existing seam; the ideal count is one.

## Anti-patterns (the tell is "breaks on refactor without a behavior change")
- **Implementation-coupled**: mocks internal collaborators, tests private methods, asserts call counts/order, or verifies through a side channel (querying the DB instead of using the interface).
- **Tautological**: the expected value is recomputed the way the code computes it (`expect(add(a,b)).toBe(a+b)`). Expected values come from an independent source: a literal, a worked example, the spec.
- **Horizontal slicing**: all tests first, then all code. It tests imagined behavior. Work in **vertical slices**: one test -> one implementation -> repeat; each test is a tracer bullet informed by the last.

## Rules of the loop
- **Red before green.** Write the failing test, watch it fail *for the right reason*, then write only enough code to pass. No speculative features.
- **One slice at a time**: one seam, one test, one minimal implementation per cycle.
- **Refactoring is not part of the loop**; it belongs to review (mp-code-review).
- Run typecheck regularly, single test files often, the full suite once at the end.

## When to mock
Only at system boundaries: external APIs (payments, email), time/randomness, sometimes the database or filesystem (prefer a test DB). Never mock your own modules. Design for mockability: inject dependencies (`processPayment(order, paymentClient)`), and prefer one function per external operation over a generic fetcher so each mock returns one shape. Use gstack-digital-twin for webhook/API boundaries.

## Example
```ts
// BAD: verifies through the DB, couples to storage
// GOOD: createUser then getUser(user.id) and assert on what the interface returns
```

---
Source: github.com/mattpocock/skills (MIT) — skills/engineering/tdd/{SKILL.md,tests.md,mocking.md}. Adapted, not verbatim: Claude Code slash-command and Skill-tool wording replaced for our environment (GitHub PRs, Railway auto-deploy, cloud coding agents). Keep the upstream LICENSE if copied into a repo.
