---
name: gstack-benchmark
description: Web performance regression check from repeated curl timings and the production bundle on disk. Use when asked to benchmark a page, check page speed, or detect a performance regression.
---

# Benchmark: measure, compare, report

Performance dies by small additions. Measure this commit. Do not estimate from reading the code. This skill is read-only unless the owner asks for a fix.

Paint metrics (FCP, LCP, CLS) need a browser performance timeline. This environment does not assume one. Report curl timings and built asset bytes every time. If you can read `performance.getEntries()` from a real page load, add FCP and LCP and say how you captured them. If you cannot, mark them N/A. Never substitute a guess, and never install a helper binary to get them.

## Modes

- A URL: time that page.
- `--pages /,/about`: only those paths, joined to the URL's origin.
- `--baseline`: write a baseline for later comparison. Say so before you overwrite an existing baseline file.
- `--quick`: one run. Label it a ballpark. No comparison verdict.
- `--diff`: time only routes whose UI files changed. Discover files with `git diff $(git merge-base origin/HEAD HEAD)...HEAD --name-only`.
- `--trend`: read prior reports if the owner has them. Do not invent history.

Refresh the git index before any timed command that itself runs git: `git update-index --refresh`.

## What to measure

Run the production build once, outside the timed loop: `pnpm build`. Then, per page, five times (once for `--quick`):

```bash
curl -sS -o /dev/null -w 'http_code=%{http_code} ttfb_ms=%{time_starttransfer} total_ms=%{time_total} size=%{size_download}\n' "$URL"
```

Record the median and the min–max range. A non-2xx/3xx response is a failed run, not a fast page. Count failures before you trust a time.

From `dist/` (or the directory `pnpm build` prints), sum JavaScript and CSS bytes. Bundle size is the stable number. Load time moves with the network. List the ten largest JS and CSS files by byte size (`find dist -type f \( -name '*.js' -o -name '*.css' \) -printf '%s %p\n' | sort -nr | head`).

Optional, when a browser timeline is available: TTFB (`responseStart - requestStart`), FCP, LCP, DOM interactive, DOM complete, transfer size, and request count. Take the median of five loads. A missing LCP is missing, not zero.

## Vet the number before you report it

Write the sentence you expect ("homepage total 800ms → 500ms at the median") and read what the command actually times. `curl` times the document, not images or scripts it does not download.

1. **Why not double?** Name the limiter: one large script, a slow document, a redirect chain. If you cannot name it, the verdict is inconclusive.
2. **Was it tuned?** Compare production builds, same URL shape, caches in the same state. A dev server against a production URL is not a result.
3. **Did it break a limit?** Bytes and time have to be physically possible. A change that cannot explain the delta measured something else (cache, error, empty body).
4. **Did it error?** Count non-success statuses. Rejections are fast.
5. **Does it reproduce?** Five runs. Report median and range. A gap smaller than the run-to-run spread is no difference.
6. **Does it matter?** Put a micro number next to the page the user waits on.
7. **Did it even happen?** Confirm `size_download` and the status. An empty body is not a fast page.

A one-run ballpark still answers 4 and 7 and says it is one run. Lead with faster, slower, no measurable difference, or inconclusive, plus the unit, the run count, the range, and the limiter.

## Compare

Without a baseline, publish absolute numbers and the budget table. Do not invent a regression.

Thresholds against a real baseline, using medians:

- Timing: more than 50% or more than 500ms is a regression. More than 20% is a warning. A delta inside either side's range is OK.
- JS, CSS, or total transfer: more than 25% is a regression. More than 10% is a warning.
- Request count: more than 30% is a warning.

Apply regression before warning, otherwise OK. A zero baseline makes the percent N/A. Negative deltas are improvements.

## Budget

Fail at or above the budget, warning from 90% up to the budget, otherwise pass. Missing metrics are N/A and drop out of the grade.

| Metric | Budget |
| --- | --- |
| FCP | < 1.8s |
| LCP | < 2.5s |
| Total JS | < 500KB |
| Total CSS | < 100KB |
| Document (`curl` download) | report the number; do not pretend it is full-page transfer |
| HTTP requests | < 50, only if you actually counted them |

Grade by the share below budget: A all, B at least two-thirds, C at least half, D below half, N/A if nothing was measured.

## Report

Put the verdict, the table, the limiter, and the bundle list in the PR evidence. Gate edits: none. This skill does not lower a budget to go green.

Save a file only when the owner asked for history. Use a path they name. Do not create tool state directories, and do not commit response bodies.

Third-party hosts are context. Flag them. Recommend a first-party fix (split, defer, compress, lazy-load) only for a file this repo ships.

---
Source: github.com/garrytan/gstack (MIT) — benchmark/SKILL.md, benchmark/sections/vet-the-number.md. Adapted, not verbatim: helper binaries, slash commands, telemetry, and the bundled browser removed. Measurements use curl, pnpm build, and git. The seven vetting questions follow gstack, which credits ideas from Lauren Tan's benchmark checklist (MIT). Keep the upstream LICENSE if this skill is copied into a repo.
