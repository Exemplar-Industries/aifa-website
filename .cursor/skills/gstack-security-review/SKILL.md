---
name: gstack-security-review
description: Security pass over a diff or a site/API: auth and authorization gaps, input validation at trust boundaries, secrets exposure, XSS escape hatches, webhooks, crypto misuse. Use for any change touching routes, auth, forms, webhooks, env vars, or user data, or when asked for a security check.
---

# Security review (concrete harm only)

Run in addition to a normal review when a diff touches routes, handlers, auth, sessions, uploads, webhooks, env handling or anything that renders user data. Complements the existing pre-ship-security-check skill.

## Scope boundary
Flag only vulnerabilities with a **concrete named harm**: public data exposure, unauthorized external send, credential leak, missing or broken auth/authz, injection/SSRF/XSS, DoS, data loss or destructive action, spend abuse, personal-account risk. Do NOT flag hypothetical policy worries with no named harm. Sending the owner's own internal data to the AI endpoints they configured is not a leak; ignoring an explicit opt-out flag, leaking credentials or exposing data publicly is.

## Checklist
1. **Input validation at trust boundaries**: request body/query/path values used without schema or type check; user input in file paths or queries; file uploads without type/size checks; **webhook bodies processed without signature verification** (Stripe, Skool, etc.).
2. **Auth and authorization**: routes missing auth middleware (read the route table, not just the changed file); authorization that defaults to allow; role escalation (user edits own role); IDOR (change an id, get another user's data - check ownership/tenant on every read AND write); tokens without expiry check; session fixation/reuse; error pages that leak internals past a correct guard; **client-only login gates** (a hidden UI is not auth - the API must enforce it).
3. **Secrets**: keys in source or comments, in logs, in error messages, in URLs; secrets in client bundles (build, then scan the built output for key-shaped strings - aifa-website already has `pnpm scan:bundle`); service-role/anon keys hardcoded server-side. Never paste a secret into a PR, chat or doc; reference where it is stored.
4. **XSS escape hatches**: `dangerouslySetInnerHTML`, `innerHTML=`, v-html, unsanitized markdown, on user-controlled data.
5. **Injection/SSRF**: SQL built by string, `exec`/shell with interpolation, fetching a URL taken from user or LLM output without an allowlist and loopback/metadata block.
6. **Crypto**: MD5/SHA1 for security, Math.random for tokens, non-constant-time secret comparison, hardcoded keys/IVs, unsalted password hashes.
7. **Deserialization / headers**: untrusted pickle/YAML.load; user text written into response headers; permissive CORS with credentials.
8. **Database access rules** (Supabase/Postgres): RLS enabled on exposed tables; SECURITY DEFINER functions executable by anon; run the platform's security advisor.

## Output
JSON-ish list, one line per finding: severity, confidence 1-10, `path:line`, harm, fix. If none: `NO FINDINGS`. Anything needing key rotation, DNS/domain change or spend is escalated to the owner, not fixed unilaterally.

---
Source: github.com/garrytan/gstack (MIT) — review/specialists/security.md, review/checklist.md. Adapted, not verbatim: tool-specific binaries, slash commands, telemetry and Claude Code hooks removed; keep the upstream LICENSE/NOTICE if this skill is copied into a repo.
