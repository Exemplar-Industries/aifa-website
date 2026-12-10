---
name: gstack-careful
description: Guardrail checklist before running destructive or irreversible commands (rm -r, force-push, reset --hard, DROP/TRUNCATE, DELETE without WHERE, cloud/infra deletes, history rewrites). Use before any shell, git, database or infrastructure command that could lose data, and when working in production or shared repos.
---

# Careful: stop before the irreversible

gstack enforces this with a Claude Code hook; we have no such hook, so apply it as a rule **before running the command**.

## Ask first (state the command, the target and what a mistake costs)
- Recursive delete of anything that is not scratch (`/tmp`, a mktemp dir, caches, `node_modules`, `dist`, `build`). A path containing `..` is never scratch. Deleting files you did not create is never scratch.
- Git: force-push (`-f`, `+ref`, `--force-with-lease`), remote branch delete, `reset --hard`, `checkout -f` / `checkout -- .`, `restore .`, `clean -fd` while work could be lost, `stash drop`, history rewrites (filter-branch, BFG, reflog expire).
- Databases: `DROP TABLE/DATABASE`, `TRUNCATE`, `DELETE FROM` without WHERE, migration resets, `FLUSHALL`. Prefer a read-only SELECT of the affected rows first, and a backup/branch for anything with no undo.
- Cloud/infra: `terraform destroy`, cloud CLI deletes, `kubectl delete`, `docker system prune`, deleting a Railway service/volume/environment, rotating or deleting keys.
- Anything that sends externally (email, Slack, SMS) or spends money.

## Hard stop (never without the owner's explicit yes for that exact action)
Recursive delete of `/`, `~` or a system/personal folder; force-push to the default branch; disk wipes; domain/DNS changes; key rotation; spending; anything with no rollback.

## Habit
1. Dry-run first (`--dry-run`, `git clean -n`, `SELECT` before `DELETE`).
2. Scope the command to the narrowest path/branch/row set.
3. Verify the current directory, branch and environment (prod vs preview) in the same command line.
4. Keep a rollback in hand: a branch pointer (`git branch backup/<name>`), a revert PR, a snapshot.
5. When freezing scope, name the one directory you may edit and refuse edits outside it.

---
Source: github.com/garrytan/gstack (MIT) — careful/SKILL.md, guard/SKILL.md, freeze/SKILL.md. Adapted, not verbatim: tool-specific binaries, slash commands, telemetry and Claude Code hooks removed; keep the upstream LICENSE/NOTICE if this skill is copied into a repo.
