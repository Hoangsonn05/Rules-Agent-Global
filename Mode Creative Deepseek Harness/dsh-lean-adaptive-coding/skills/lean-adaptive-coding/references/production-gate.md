# Production Gate (`Section 15`)

## 1. Core Invariant

```text
TASK PASS ≠ GO PRODUCTION
```

Passing local unit/module tests proves code-level task criteria; it does **not** by itself authorize production deployment, destructive schema changes, or live data mutation.

## 2. When Production Gate Activates

Enforce the Production Gate whenever a task involves:
- Release, publishing, or deployment pipelines (`GLOBAL_RULES.md` 0.5 — requires explicit user confirmation).
- Authentication, authorization, session security, or credential handling (`T3–T4`).
- Database schema migrations, backfills, or live/production data modifications.
- High-blast-radius shared contracts or public API breaking changes.

## 3. Risk-Proportional Production Checklist

Before recommending `GO PRODUCTION`, verify and report status on each applicable axis:

1. **Diff & Scope Review:** Zero unintended files, debug code, or scope leaks.
2. **Build & Regression Suite:** Full affected build, integration suite, and critical-path E2E checks pass.
3. **Security & Auth Audit:** No secret exposure, privilege escalation, missing authz checks, or injection vectors.
4. **Data & Secret Safety:** `.env*`, credentials, and live user data protected; zero hardcoded secrets.
5. **Migration & Rollback Readiness:** Expand/contract compatibility verified, down-migration or `git revert` rollback path documented and tested, data backup confirmed where irreversible.
6. **Independent Review & Owner Approval:** For `T3–T4` changes, recommend independent QA/review (e.g., Nhánh B or dedicated security review) and require explicit owner approval before production execution.
