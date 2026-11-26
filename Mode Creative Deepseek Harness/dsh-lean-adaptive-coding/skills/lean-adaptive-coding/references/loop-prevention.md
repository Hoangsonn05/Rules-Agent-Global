# Two-Attempt Repair-Loop Prevention & Escalation (`Sections 10, 13`)

## 1. Definition of One Repair Attempt (Section 10)

```text
1 Attempt = 1 Concrete Hypothesis → 1 Cohesive Change Set → 1 Verification Run
```

Never stack speculative edits without verifying what changed.

## 2. Mandatory Protocol After Attempt 1 Fails (Section 10)

If Verification 1 fails:
1. Compare exact before/after symptoms, stack traces, and test outputs.
2. State explicitly which part of Hypothesis 1 was **falsified**.
3. Gather new targeted repository or runtime evidence.
4. Proceed to **Attempt 2** **ONLY** if the hypothesis or repair direction genuinely changed based on that new evidence. Never re-try a cosmetic variation of a refuted fix.

## 3. Hard Ceiling After Attempt 2 Fails (Section 10)

After **2 unsuccessful attempts**:
- **STOP patching on top of patches.**
- Revert or isolate broken speculative edits while preserving diagnostic evidence, failing test output, and minimal reproduction details.
- Re-assess task tier (escalate to `T4 / C4 / R3` if warranted), `WRITE` scope, or missing domain inputs, and request user review/decision with max 3 bundled questions (each with a recommended default).

## 4. Capability & Model Escalation Rules (Section 13)

Escalate capability/reasoning tier **only** when concrete evidence shows:
- Actual blast radius exceeds initial task tier (`T1 → T2/T3`, `T2 → T3/T4`).
- Auth, migration, distributed transaction, or concurrency complexity exceeds current tier.
- A required tool, permission, or runtime environment is missing.
- Two repair attempts failed under the current hypothesis/tier.

When automatic transition is unavailable, emit:

```text
TRANSITION REQUIRED: <TASK | Cn | MODEL | Rn | lý do | source state | capability/tool cần>
```

Never request a heavier model merely "to be safer" when repository evidence is already sufficient.
