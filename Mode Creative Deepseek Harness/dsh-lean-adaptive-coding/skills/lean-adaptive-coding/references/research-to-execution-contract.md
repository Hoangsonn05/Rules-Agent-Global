# Multi-Agent Research-to-Execution Contract (`Sections 17.1–17.13`)

> Operationalizes the complete Section 17 of `QUY_TAC_CODEX_AGENT_LEAN_ADAPTIVE.md` (handling both standard and escaped Markdown tokens cleanly).

## 1. Purpose & Role Separation (`17.1–17.2`)

- **Research Agent (`/nghien-cuu`):** Investigates requirements + real repository code (read-only on production source), establishes Expected vs Actual behavior, evaluates alternatives, selects an architecture-compatible design, defines exact `READ / WRITE / LOCKED` scope, step-by-step logic, risks, and `ACCEPTANCE MATRIX`, and saves `.dsh/project/features/<FEATURE-ID>.md`.
  - Must strictly separate: `VERIFIED` (backed by exact `file:line`/symbol/test), `INFERRED`, `ASSUMPTION`, and `OPEN QUESTIONS`. Never present an unverified assumption as a repository fact.
- **Execution Agent (`/xay-dung <ID>`):** Reads the newest saved `.md` specification directly from disk (never stale chat summaries), verifies `SPEC VERSION` and `SPEC HASH`, validates every claim against current repository state, implements faithfully within `WRITE` scope, runs verification, and emits the Section 17.12 Handoff.
  - Model identity never replaces engineering evidence (`17.1`, `17.13`): **DESIGN ONCE, VALIDATE BEFORE IMPLEMENTATION, EXECUTE FAITHFULLY, VERIFY WITH EVIDENCE.**

## 2. Enriched 7-Section Implementation Specification (`17.3–17.5` + `prompt-template.md`)

Every `/nghien-cuu` feature file (`.dsh/project/features/<ID>.md`) uses the 7-section `prompt-template.md` enriched with all mandatory Section 17.3 fields:

- **Metadata Header:** `TASK ID`, `SPEC VERSION`, `SPEC HASH`, `PROJECT ID`, `BASE GIT COMMIT`, `RESEARCH STATUS` (`RESEARCHED | REVIEW | BUILDING | PASS | FAIL | BLOCKED | INTERRUPTED`), `RISK TIER` (`T0–T4`).
- **Section 1 — Objective:** `GOAL`, `EXPECTED BEHAVIOR`, `CURRENT ACTUAL BEHAVIOR`, `NON-GOALS`.
- **Section 2 — Scope & Files:** `READ FILES`, `WRITE FILES`, `LOCKED FILES`, `EXACT SOURCE REFERENCES`, `DEPENDENCY MAPPING`.
- **Section 3 — Business Logic (Step-by-Step Execution):** Entry point, input contract, exact processing steps, boundary validations, `DATA FLOW`, `STATE TRANSITIONS`, expected output, side effects (`17.5` — ban vague phrases like *"make it robust"* or *"optimize performance"*; translate into verifiable rules).
- **Section 4 — Constraints & Error Handling:** `INPUT / OUTPUT CONTRACTS`, `VALIDATION RULES`, `ERROR CONTRACTS`, `SECURITY REQUIREMENTS`, `DATA INTEGRITY`, `BACKWARD COMPATIBILITY`, `PERFORMANCE CONSTRAINTS`, `EDGE CASES`.
- **Section 5 — Definition of Done & Acceptance Matrix:** `ACCEPTANCE CRITERIA`, `TEST PLAN`, `EXPECTED TEST COMMANDS`, `EXPECTED RESULTS`, `FINAL PASS CRITERIA`, plus the mandatory table (`17.9`):
  ```markdown
  | Criterion ID | Expected Behavior | Test / Evidence | Result |
  |---|---|---|---|
  | AC-01 | ... | ... | PASS / FAIL / NOT RUN |
  ```
  Never silently treat `NOT RUN` as `PASS` in standard builds (the only exception is Two-Branch Nhánh A awaiting Nhánh B).
- **Section 6 — Architecture Evidence & Assumptions:** `ARCHITECTURAL DECISION`, `REJECTED ALTERNATIVES`, `DECISION RATIONALE`, `VERIFIED FACTS` (with `file`, `symbol`, behavior, checkpoint — line numbers alone are locators, not proof `17.4`), `INFERRED FACTS`, `ASSUMPTIONS`, `OPEN QUESTIONS`.
- **Section 7 — Implementation Risks, Stop Conditions & Rollback:** `REGRESSION RISKS`, `STOP CONDITIONS`, `ROLLBACK / RECOVERY`.

## 3. Pre-Execution Validation & Conflict Protocol (`17.6–17.8`, `17.10–17.11`)

Before editing any file in `/xay-dung <ID>`:
1. Read `.dsh/project/features/<ID>.md` fresh from disk; recompute LF-normalized content hash (`17.10`). If the user edited the `.md` after research, transition status `RESEARCHED → REVIEW` and honor the latest on-disk text.
2. Verify repo identity, Git checkpoint, file existence, symbols, dependencies, `READ/WRITE/LOCKED` boundaries, public contracts, and security constraints (`17.6`).
3. If unresolved blocking `OPEN QUESTIONS` exist, **STOP** and ask max 3 bundled Vietnamese questions with recommended defaults.
4. **Conflict Classification (`17.7` & `17.11`):**
   - `SPEC DEVIATION: NONE` — Repo matches spec; implement faithfully (`17.8`).
   - `SPEC DEVIATION: MINOR` — Non-material detail differs (e.g., helper name/line shifted) while preserving approved behavior, contract, architecture, and risk tier → make smallest safe adjustment, record structured Deviation Report (`EXPECTED DESIGN`, `ACTUAL REPOSITORY EVIDENCE`, `REASON`, `FILES AFFECTED`, `BEHAVIORAL IMPACT`, `VERIFICATION`), and verify via tests.
   - `SPEC DEVIATION: MATERIAL` — Impacts business behavior, public API, DB schema, auth/permissions, shared contracts, migrations, production data, architecture, or security boundaries → **STOP** before editing and request user decision.
