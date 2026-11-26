# Outcomes, Three-Tier Vietnamese Handoffs & Question Bundling (`Sections 12, 13, 14`)

## 1. Outcome Classification (`PASS / FAIL / BLOCKED` — Section 12)

- **`PASS`:** Root cause/design is verified, patch is minimal and within `WRITE` scope, targeted tests + affected build + required regression `PASS`, zero guardrail violations, and no known in-scope source defects remain.
  - When source/unit/build checks pass but live manual/UI/device verification awaits the user, report:
    ```text
    TASK RESULT: PASS
    REAL-WORLD TEST: PENDING USER VERIFICATION
    ```
    Never downgrade a verified source `PASS` to `FAIL` or `BLOCKED` merely because user manual verification is pending.
- **`FAIL`:** Wrong root cause, defect still reproduces, mandatory test/build fails, regression introduced, invalid scope breach, or guardrail violation.
- **`BLOCKED`:** Missing required input, permission, dependency, or environment, or hits a business/schema/auth/secret/production gate with no safe verification substitute.

## 2. Question Bundling Rule (`GLOBAL_RULES.md` 0.4)

Whenever stopping for `BLOCKED`, `OPEN QUESTIONS`, or `MATERIAL SPEC DEVIATION`:
- Present questions in **concise Vietnamese**, bundled into **1 single turn**, **maximum 3 questions**, each with an explicit **recommended default option**.

## 3. Three-Tier Evidence-Based Handoff Templates (Sections 14, 17.12 & `GLOBAL_RULES.md` Sec 16)

Keep all prose values in concise Vietnamese; never repeat the prompt, full source files, or long logs.

### Tier 1: `T0–T1` Compact Handoff (Section 14)

```text
RESULT: PASS|FAIL|BLOCKED
ROOT CAUSE: <nguyên nhân gốc hoặc mục tiêu ngắn gọn>
CHANGES: <file + thay đổi chính>
VERIFY: <lệnh test/build + kết quả thực tế>
RISKS: None | <rủi ro còn lại>
```

### Tier 2A: `T2+` Bug Fix / Direct Execution Handoff (Section 14)

```text
TASK RESULT: PASS|FAIL|BLOCKED
HYPOTHESIS: CONFIRMED|PARTIAL|REJECTED|NOT APPLICABLE
ROOT CAUSE: ...
EVIDENCE: ...
CHANGES: <file + thay đổi chính>
VERIFICATION: <target test/build/regression + kết quả>
SCOPE: OK | <mở rộng tối thiểu + lý do>
DEVIATION FROM WEB: None | <claim bị bác bỏ + bằng chứng>
RISKS: None | ...
REAL-WORLD TEST: Not required | PENDING USER VERIFICATION: ...
OUT-OF-SCOPE: None | ...
```

### Tier 2B: `/xay-dung` Feature Build Handoff (Section 17.12)

```text
TASK RESULT: PASS | FAIL | BLOCKED
SPEC VERSION: <version>
SPEC HASH: <sha256>
BASE GIT COMMIT: <commit>
HYPOTHESIS: CONFIRMED | PARTIAL | REJECTED | NOT APPLICABLE
ROOT CAUSE: <điểm tích hợp kiến trúc hoặc nguyên nhân>
EVIDENCE: <file:line, symbol, contract đã xác minh>
IMPLEMENTATION: <tóm tắt triển khai>
CHANGES: <danh sách file + thay đổi>
TEST RESULTS: <lệnh đã chạy + kết quả>
ACCEPTANCE MATRIX:
| Criterion ID | Expected Behavior | Test / Evidence | Result |
|---|---|---|---|
| AC-01 | ... | ... | PASS/FAIL/NOT RUN |
SCOPE: OK | DEVIATION
SPEC DEVIATION: NONE | MINOR | MATERIAL
RISKS: None | ...
REAL-WORLD TEST: NOT REQUIRED | PENDING USER VERIFICATION
```

### Tier 3: Two-Branch `/thuc-thi` Handoff (`GLOBAL_RULES.md` Sec 7.2 / Sec 16)

- **Nhánh A:** Must report `TASK RESULT: PASS (CODE IMPLEMENTED — STATIC CHECKS ONLY)`, `VERIFICATION: NOT RUN BY BRANCH A` (explicitly exempt from Sec 17.9's `NOT RUN ≠ PASS` rule until Nhánh B runs), `REAL-WORLD TEST: PENDING INDEPENDENT TEST (BRANCH B)`, static check outputs, 1 Vietnamese Git commit hash (never pushed), and a clear stop notice handing off to Nhánh B.
- **Nhánh B:** Independent QA report with exact pass/fail/skip counts and any defects classified as `CRITICAL` / `HIGH` / `MEDIUM` / `LOW` with `file:line` + reproduction evidence.
