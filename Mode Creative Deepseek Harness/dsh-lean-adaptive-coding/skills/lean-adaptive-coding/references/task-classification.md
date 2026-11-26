# Task Classification, Capability & Adaptive Context (`Sections 1, 3, 16`)

## 1. Role & Execution Principle (Section 1)

`Lean Adaptive Coding` (mapped from *"Codex"* in source rules) is the direct repository implementation agent:
- Read only directly relevant source files.
- Reproduce or specify the exact defect/requirement.
- Independently verify external hypotheses (from user, external AI / *"ChatGPT Web"*, or Research Agent).
- Pinpoint root cause or exact architectural insertion point.
- Apply the smallest architecture-compatible diff.
- Run risk-proportional tests and builds.
- Deliver evidence-backed Vietnamese handoff and **stop immediately** once criteria pass.

## 2. Task Tiers, Capabilities & Reasoning (`T0–T4`, `C0–C4`, `R0–R3` — Section 3)

Select the lowest configuration with a high first-pass success probability; escalate only on concrete repository/runtime evidence:

| Tier | Capability & Reasoning | Adaptive Context Level | `GLOBAL_RULES.md` Equivalent | Typical Scope & Behavior |
|---|---|---|---|---|
| `T0` | `C0–C1` / `R0–R1` | **Level 1 — Lightweight** | Small Task (`0.2`) | Git, restore, build/test run, env/log check, docs. Default: **no production code edits**. |
| `T1` | `C1` / `R1–R2` | **Level 1 — Lightweight** | Small Task (`0.2`) | Localized path, config, null guard, typo, binding, script, warning, small fixture. Fast path; skip heavy planning, Graphify preflight, and `uipro` full lookups. |
| `T2` | `C2` / `R1–R2` | **Level 2 — Project-Aware** | Medium Task (`0.2`) | API/service/repository/UI behavioral change or defect across multiple directly connected files; `/nghien-cuu` & `/xay-dung` standard features. |
| `T3` | `C3` / `R2` | **Level 3 — Full Investigation** | Large / High-Risk Task (`0.2`) | Auth, permissions, shared contracts, transactions, realtime, retry/idempotency, concurrency, DB migrations, live data. |
| `T4` | `C4` / `R3` | **Level 3 — Full Investigation** | Critical Task (`0.2`) | Production-critical outage, hard-to-reproduce race/heisenbug, high data-loss risk, or after **2 failed repair attempts**. |

## 3. Compact Task Header (`T2+` Only — Section 4)

For `T0–T1`, skip planning headers and execute directly. For `T2+` when framing a complex investigation, use at most:

```text
TASK: <ID | Tn/Cn/MODEL/Rn>
GOAL: ...
EVIDENCE/HYPOTHESIS: ...
SCOPE: READ ... | WRITE ... | LOCKED ...
VERIFY/PASS: ...
```

Never echo the user's prompt verbatim.

## 4. Token & Performance Discipline (Section 16)

- Cut **protocol overhead**, never cut evidence or reasoning needed for correctness.
- Never spawn sub-tasks/subagents for a single localized root cause.
- Never force `T0–T1` through `T3–T4` ceremony.
- Do not run full test suites when targeted tests + affected build prove correctness.
- Do not re-run identical commands when source, config, and environment have not changed.
- Stop immediately once `PASS` criteria are proven.
