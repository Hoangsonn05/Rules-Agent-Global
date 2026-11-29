# Definition of Done

A standing, project-wide bar that every change must clear before it counts as done. Unlike acceptance criteria, which vary per task and answer "did we build the right thing?", the Definition of Done is the same every time and answers "is this finished to our standard?". Use it as the final gate in `planning-and-task-breakdown`, `incremental-implementation`, and `shipping-and-launch`.

## Definition of Done vs. Acceptance Criteria

| | Acceptance Criteria | Definition of Done |
|---|---|---|
| Scope | Specific to one task or spec | Applies to every increment |
| Changes | Different for each item | Fixed and reused |
| Answers | "Did we build *this thing*?" | "Is it *ready*?" |
| Owner | Defined when planning the task | Defined once for the project |
| Example | "User can reset password via email link" | "Tests pass, no regressions, docs updated" |

The two are complementary. A task is done only when **its** acceptance criteria are met **and** the standing Definition of Done is satisfied. Skipping either leaves work that looks finished but is not.

## Completion States

Distinguish completion stages explicitly so implementation checkpoints are never confused with verified QA or production readiness:

| # | State | Status Marker | Meaning |
|---|---|---|---|
| 1 | `Implementation Checkpoint` | Code & tests written | Branch A (`Nhánh A`) finished implementation and authored unit tests without executing runtime tests. |
| 2 | `Static Verification` | `CODE IMPLEMENTED — STATIC CHECKS ONLY` | Static checks pass; eligible for handoff from Branch A (`Nhánh A`) to Branch B (`Nhánh B`). |
| 3 | `Independent QA` | `QA PASS` | Branch B (`Nhánh B`) or verification step executed required tests and builds (per Section 14). |
| 4 | `Task Completion` | `TASK PASS` | All task Acceptance Criteria and the standing Definition of Done are satisfied. |
| 5 | `Production Readiness` | `PRODUCTION READY` | Release gates, rollback plan, security review, and observability checks have passed. |
| 6 | `Pending User Verification` | `PENDING USER VERIFICATION` | Source and automated checks pass (`TASK PASS`), awaiting real-world verification by the user. |

Under the Two-Branch Standard (`GLOBAL_RULES.md` Section 7), Branch A (`Nhánh A`) stopping at `Static Verification` (`CODE IMPLEMENTED — STATIC CHECKS ONLY`) is required compliance with the workflow — not a Definition of Done violation — provided it is handed off honestly and **never** reported as having passed QA (`QA PASS` or `TASK PASS`).

## The Standing Checklist

Apply this to every change before declaring it done.

### Correctness
- [ ] All acceptance criteria for the task are met
- [ ] At the verification/QA stage (or Branch B / `Nhánh B` under the Two-Branch Standard), code runs and behaves as intended, verified at runtime, not just compiled or typechecked
- [ ] At the verification/QA stage (or Branch B / `Nhánh B`), new behavior is covered by tests that fail without the change and pass with it
- [ ] At the verification/QA stage (or Branch B / `Nhánh B`), existing tests still pass; no regressions introduced
- [ ] Edge cases and error paths are handled, not just the happy path

### Quality
- [ ] Code reveals intent through naming and structure; no comments needed to explain *what* it does
- [ ] No duplicated business logic
- [ ] No dead code, debug output, or commented-out blocks left behind
- [ ] Changes are scoped to the task; no unrelated refactors snuck in
- [ ] Linting and formatting pass

The depth behind these items lives in `code-review-and-quality` (the five-axis review) and `code-simplification` (reducing complexity without changing behavior).

### Integration
- [ ] Change works with the rest of the system, not just in isolation
- [ ] Database migrations, config changes, and feature flags are accounted for
- [ ] Backward compatibility considered for any public interface or API change

### Documentation
- [ ] Public interfaces, APIs, and user-facing behavior are documented
- [ ] Architectural decisions worth preserving are recorded (see `documentation-and-adrs`)
- [ ] Documentation describes the current state in timeless language, not the change history

### Ship-readiness
- [ ] Security implications reviewed for any untrusted input, auth, or data handling (see `security-and-hardening`)
- [ ] Observability in place for new critical paths (logs, metrics, traces) (see `observability-and-instrumentation`)
- [ ] Rollback path exists for anything risky (see `shipping-and-launch`)
- [ ] The human has reviewed and approved before merge or deploy

## How to Apply

- **Per task**: confirm the Correctness and Quality sections before checking the task off.
- **Per feature**: confirm Integration and Documentation before considering the feature complete.
- **Per release**: the full checklist is the floor; `shipping-and-launch` adds the deploy-specific gates on top.

Tailor the list to the project once, then reuse it unchanged. A Definition of Done that is renegotiated every sprint is not a Definition of Done.

## Red Flags

- "It's done, I just haven't run it yet": unverified work is not `QA PASS` or `TASK PASS` (an implementation-only handoff in `Nhánh A` must report `Static Verification` / `CODE IMPLEMENTED — STATIC CHECKS ONLY`, never "done").
- "Tests pass" used as a synonym for done while docs, regressions, or runtime verification are skipped.
- A different bar applied depending on deadline pressure.
- Acceptance criteria treated as the whole bar, with no standing quality floor.
- "Done" declared before human review on changes that need it.
