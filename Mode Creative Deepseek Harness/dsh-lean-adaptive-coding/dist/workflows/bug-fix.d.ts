/**
 * Bug Fix Engine (`/sua-loi`, alias `/bug-fix`) — Section 7.3
 *
 * Enforces:
 * - Fast path for localized `T0–T1` defects (5-line Vietnamese handoff).
 * - Hypothesis + falsification criteria + risk-based regression for `T2+`.
 * - Security & Production Gates for `T3–T4`.
 * - Mandatory independent external hypothesis verification (`HYPOTHESIS: CONFIRMED | PARTIAL | REJECTED`).
 * - Two-attempt repair-loop ceiling (`Section 10`).
 * - Never creates `.dsh/project/features/<ID>.md` specs and never requires prior `/khoi-tao-du-an`.
 * - Powered by the exact same `SharedCodingEngine` as Feature Build and Direct Execution.
 */
export interface PrepareBugFixOutcome {
    readonly ok: boolean;
    readonly errorText?: string;
    readonly turnPrompt?: string;
}
export declare function prepareBugFixWorkflow(workingDirectory: string, rawInput: string, failedRepairAttempts?: number): Promise<PrepareBugFixOutcome>;
