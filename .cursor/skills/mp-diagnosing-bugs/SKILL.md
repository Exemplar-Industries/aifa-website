---
name: mp-diagnosing-bugs
description: Disciplined diagnosis loop for hard bugs, flaky failures and performance regressions: build a red-capable feedback loop first, minimise, hypothesise, instrument, fix with a regression test, clean up. Use when something is broken, throwing, failing, flaky or slow, or when a fix attempt did not stick.
---

# Diagnosing bugs

The skill is **the feedback loop**. If you have a tight pass/fail signal that goes red on *this* bug, you will find the cause. Without one, no amount of staring at code helps. No red-capable command, no hypotheses.

## Redact
Every command, output and artifact you show: replace secrets with `<REDACTED>`. Build loops against env vars so credentials stay in the environment; quote only the lines of a captured request that carry signal.

## Phase 1: build the loop (spend disproportionate effort here)
Ways, roughly in order: failing test at the right seam; curl/HTTP script against a dev server or preview; CLI with a fixture and a diff; headless-browser script asserting DOM/console/network; replay a captured request/payload/log; throwaway minimal harness; property/fuzz loop; `git bisect run` harness between two known states; differential run old vs new; last resort, a human-in-the-loop script that still emits structured output.
Tighten: faster (narrow scope, cache setup), sharper (assert the exact symptom, not "didn't crash"), more deterministic (pin time, seed RNG, isolate FS and network). Non-deterministic bugs: raise the reproduction rate (loop 100x, parallelise, add stress) until it is debuggable.
**Done when** one command, already run once, is: red-capable (asserts the user's exact symptom), deterministic, fast (seconds), and agent-runnable. If you truly cannot build one, stop, list what you tried, and ask for access, a redacted artifact (HAR, logs) or permission for temporary instrumentation.

## Phase 2: reproduce and minimise
Watch it go red; confirm it is the user's symptom, not a neighbour. Cut inputs, callers, config and steps one at a time until every remaining element is load-bearing. The minimal repro becomes the regression test.

## Phase 3: hypothesise
3-5 ranked, **falsifiable** hypotheses: "If X is the cause, then changing Y will make it vanish / Z will make it worse." Show the list before testing; the owner may re-rank instantly ("we just deployed #3").

## Phase 4: instrument
Each probe maps to one prediction; change one variable at a time. Prefer a debugger/REPL over logs; targeted logs at distinguishing boundaries; never "log everything and grep". Tag every debug log with a unique prefix like `[DEBUG-a4f2]` so cleanup is one grep. Performance: baseline measurement first, then bisect.

## Phase 5: fix + regression test
Write the regression test before the fix **if a correct seam exists** (one that exercises the real bug pattern at the real call site). If no correct seam exists, that is itself a finding: the architecture prevents locking the bug down; note it. Otherwise: failing test -> confirm it fails (if you forced red by mutating code, diff against pristine to prove the mutation landed) -> fix -> passes -> rerun the original un-minimised loop.

## Phase 6: cleanup (required)
Original repro gone; regression test passes (or seam gap documented); all debug tags removed (grep); throwaway prototypes deleted; the correct hypothesis is stated in the commit/PR message.

---
Source: github.com/mattpocock/skills (MIT) — skills/engineering/diagnosing-bugs/SKILL.md. Adapted, not verbatim: Claude Code slash-command and Skill-tool wording replaced for our environment (GitHub PRs, Railway auto-deploy, cloud coding agents). Keep the upstream LICENSE if copied into a repo.
