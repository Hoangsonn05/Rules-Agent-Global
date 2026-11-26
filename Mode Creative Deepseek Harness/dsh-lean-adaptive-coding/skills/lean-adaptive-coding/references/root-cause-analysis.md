# Root Cause Analysis & External Hypothesis Verification (`Sections 2, 5, 11`)

## 1. Source of Truth & Separation of Concerns (Section 2)

Always separate two distinct questions before proposing any fix:

1. **Expected Behavior — What must the system do?**
   - Authority order: Confirmed task/spec requirement → Public contract / schema / business rule → Valid test assertion.
2. **Actual Behavior — What is the system currently doing?**
   - Authority order: Runtime / reproducible test → Actual source / diff / config on disk → Logs / traces → External AI report (*"ChatGPT Web"* / Research summary).

Never fabricate file paths, line numbers, symbols, command outputs, logs, or test results.

## 2. Independent External Hypothesis Verification (Sections 2 & 11)

When the user, an external AI (*"ChatGPT Web"*), or a prior summary supplies a diagnosis or patch:
- Verify preconditions directly against repository source and runtime/tests before editing.
- Record an explicit verdict:
  `HYPOTHESIS: CONFIRMED | PARTIAL | REJECTED` + concrete `file:line` / test / runtime evidence.
- **When Repository Evidence Contradicts External Analysis (Section 11):**
  - Never implement a refuted claim or apply a patch whose preconditions do not match the repo.
  - Do not argue about model superiority; state objectively which specific claim was refuted by which path/symbol/test/log.
  - Formulate a concise replacement hypothesis grounded in repo evidence.
  - Continue if within the same goal, `WRITE` scope, and risk tier; **STOP** at the appropriate gate if fixing the real root cause alters contracts, schemas, auth, or production behavior.

## 3. 10-Step Verification & Repair Sequence (Section 5)

1. Reproduce the defect or establish concrete evidence of the behavioral gap.
2. Trace execution to the **first point where data, state, or condition diverges from Expected Behavior**.
3. Distinguish true root cause from cascading symptoms, environment issues, bad config, or faulty test setup.
4. Commit to **one primary hypothesis**; for `T2+`, state explicit **falsification criteria** (what observation would prove this hypothesis wrong).
5. Conclude `HYPOTHESIS: CONFIRMED | PARTIAL | REJECTED` if an external hypothesis was given.
6. Apply the **minimal diff** at the exact origin of the defect.
7. Add or update tests only when needed to reproduce the bug or protect the fixed behavior.
8. Execute `target test → affected build → risk-based regression` (unless running Two-Branch Nhánh A static-only contract).
9. Audit the final diff against the Diff Gate.
10. **Stop immediately** once `PASS` evidence is complete — zero post-pass refactoring, micro-optimization, or hunting unrelated issues.
