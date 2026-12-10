---
name: gstack-digital-twin
description: Contract-backed local fakes for external APIs, webhooks, OAuth, billing, and email so tests run without live keys. Use when testing or verifying those boundaries, or when asked for a digital twin.
---

# Digital twin

Build deterministic tests for external APIs, webhooks, OAuth, billing, email, and workers by pointing the code at a local fake. The fake speaks the contract. The test asserts observable outcomes. A twin never replaces unit tests, and it never calls a live vendor.

## Boundaries

Use a twin at the edge: HTTP APIs, webhooks, workers, CLIs that talk to a vendor. Keep fast tests for parsers, auth, path checks, and state machines. Assert outcomes a caller can see: a debit happens once, an unsigned webhook is rejected, a retry does not double-send. Do not assert private helpers, call order, or debug logs.

| Surface | What a local twin can prove | What it cannot prove |
| --- | --- | --- |
| REST or GraphQL status, auth, JSON | Strong, against a pinned schema | Upstream drift, live quotas |
| Signed webhooks, replay, idempotency | Strong (HMAC, duplicates) | Production TLS, live retry timing |
| 429, Retry-After, backoff | Strong, if you inject the fault | The vendor's real tier |
| Hosted login, 3DS, redirects, fraud UI | Not covered | A thin sandbox or a browser check the owner runs |

Write the "cannot prove" list into `no_claim`. An empty `no_claim` means the run is not done.

## Choose a twin (buy before you build)

1. Official simulator or CLI the vendor ships (for example Stripe's mock, or a local mail catcher).
2. A spec proxy (Prism, WireMock, Microcks) against a contract committed under `tests/contracts/<service>/`.
3. A cassette recorded from a **sandbox** account (MSW or similar). Refuse live key prefixes (`sk_live_`, `rk_live_`, `pk_live_`). Before writing the cassette, keep only an allowlist of fields (status, protocol headers, schema, synthetic ids). Drop free text, emails, IPs, and auth headers. Never commit a scrubbed production dump.
4. A small local HTTP server you write, only for a gap the three above miss: stateful idempotency, HMAC webhooks, or a fault you must inject.

Dereference remote `$ref`s before committing a contract so `pnpm test` needs no network. Contracts are normal files inside the repo (no symlinks, no `..`).

## Safety rules

1. **Loopback only.** The client reads a base URL from the environment and throws before any request unless it is plain `http://` on `127.0.0.1`, `localhost`, or `[::1]`, with no userinfo. Reject `https`, `0.0.0.0`, metadata hosts, and any non-loopback name.
2. **Ephemeral port.** Bind `127.0.0.1:0`. Print `TWIN_READY service=<name> url=http://127.0.0.1:<port>` once. Exit on idle so a crashed test does not leave a server up.
3. **Clock at response time.** Compute `Retry-After` inside the handler (`new Date(Date.now() + deltaMs).toUTCString()`). A timestamp baked into the fixture flakes.
4. **Strict contract.** Unknown routes return 501. Schema mismatches return 422. Body is `application/problem+json` with `type`, `title`, `status`, `detail`, and a JSON pointer when you have one.
5. **Synthetic credentials only.** Tests use test-prefixed keys from the environment. Do not print them. Do not paste them into the PR.
6. **The twin must be hit.** Zero observed requests is a failure (`twin unused`), not a pass.

## Completion gate

Do not claim this done until `pnpm test` (or the single test file for the twin) has run on the commit you will push. Fill this receipt from that output:

```text
E2E_RECEIPT: twins=<n> scenarios=<n> failures=<n> violations=<n> status=<pass|fail> sha=<git rev-parse --short HEAD>
no_claim: <what this local twin does not prove>
```

`status=pass` requires `failures=0`, `violations=0`, `twins>=1`, and `scenarios>=1`. A dirty tree is provisional: commit, rerun, then treat the receipt as final. Put the receipt in the PR evidence. Name the test file. Do not treat a skipped test as a pass (gstack-gate-integrity).

`no_claim` must mention the drift you did not test: upstream schema changes, English error strings, real TLS and proxies, and live vendor policy (fraud checks, hosted login, production webhook timing). A sandbox refresh or a diff against the vendor's published spec is a separate job. A local twin does not satisfy it.

---
Source: github.com/garrytan/gstack (MIT) — digital-twin/SKILL.md, digital-twin/references/tool-recipes.md, digital-twin/references/contract-honesty.md. Adapted, not verbatim: the e2e receipt binary, telemetry, slash commands, and setup scripts removed. The completion gate is `pnpm test` plus the written receipt above. Keep the upstream LICENSE if this skill is copied into a repo.
