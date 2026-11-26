# Risk-Based Testing, Builds & Pre-PASS Diff Gate (`Sections 8, 9`)

## 1. Risk-Proportional Verification Order (Section 8)

For standard single-branch tasks (`/xay-dung`, `/sua-loi`, standard `/thuc-thi`), execute in ascending order:

```text
reproduce test → targeted module/class test → affected build/typecheck → risk-based regression
```

- Run full test suites, full monorepo builds, or E2E suites **only** when the change has wide blast radius, touches shared contracts, spans multiple modules, hits a release gate, or is explicitly requested.
- Do **not**:
  - Re-run the exact same command when source, config, and environment are unchanged.
  - Add ceremonial/duplicate tests when existing tests already prove the patch and protect against regression.
  - Mass-edit unrelated test fixtures outside task scope just to silence failures.
- **Backup & Rollback:** Git-tracked source/test edits do not need manual backup copies. Require explicit backup/rollback plans before touching DB schemas/migrations, important data, bulk updates/deletes, secrets, production environments, or irreversible operations.

## 2. Two-Branch Verification Split (`GLOBAL_RULES.md` Sec 7)

When `/thuc-thi` executes an explicit **Two-Branch Prompt**:
- **Nhánh A (Implementation Branch):**
  - Write unit test files required by scope, **without executing them**.
  - Run **ONLY** static checks specified in Section 15 (`git diff --stat`, `Select-String`/grep signature/import checks, or explicitly permitted static syntax check).
  - **FORBIDDEN in Nhánh A:** Running unit tests, integration/UI tests, dev servers/emulators, builds/bundles, or benchmarks.
  - Report `VERIFICATION: NOT RUN BY BRANCH A` and `TASK RESULT: PASS (CODE IMPLEMENTED — STATIC CHECKS ONLY)`.
- **Nhánh B (Independent QA Branch):**
  - Read Nhánh A Handoff + `git diff` / `git show --stat HEAD`.
  - Add missing independent verification tests if needed and **execute all required test/build commands** from Section 14.
  - **FORBIDDEN in Nhánh B:** Modifying production implementation files or self-patching defects found in Nhánh A.

## 3. Mandatory Pre-PASS Diff Gate (Section 9)

Before reporting `PASS` (or before creating Nhánh A's commit), inspect `git status` and `git diff` to confirm every item:

- [ ] Only strictly necessary files within approved `WRITE` scope were modified (and zero `LOCKED` files touched).
- [ ] Zero pre-existing user changes were overwritten or reverted.
- [ ] Zero temporary debug logs, commented-out blocks, stray `.graphifyignore`, or scratch files remain in the working tree.
- [ ] Zero silent fallbacks, hardcoded workarounds, removed validations, or swallowed exceptions.
- [ ] Zero out-of-scope refactoring or cosmetic reformatting of untouched code.
- [ ] Public contracts/schemas changed **only** if explicitly authorized by the task.
- [ ] Test edits genuinely verify expected behavior rather than masking broken behavior.

If any Diff Gate item fails, clean the diff **before** concluding.
