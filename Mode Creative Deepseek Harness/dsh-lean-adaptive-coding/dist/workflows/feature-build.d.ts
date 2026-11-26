/**
 * Feature Build Engine (`/xay-dung <ID>`, alias `/feature-build <ID>`) — Section 7.2
 *
 * Enforces:
 * - Fresh on-disk `.dsh/project/features/<ID>.md` authority (never stale chat summaries).
 * - Automatic `RESEARCHED -> REVIEW` detection when on-disk `.md` hash differs from
 *   `researchedSpecHash`.
 * - State machine validation (`RESEARCHED | REVIEW | FAIL | BLOCKED | INTERRUPTED` -> `BUILDING`,
 *   and `PASS -> BUILDING` only when spec hash changed + `--rebuild` confirmed).
 * - Pre-build blocking `OPEN QUESTIONS` check (bundles max 3 Vietnamese questions with defaults).
 * - Cancellation / abort recovery (`BUILDING -> INTERRUPTED`, never stuck in `BUILDING`).
 * - Complete 22-step build & verification dispatch through `SharedCodingEngine`.
 */
import type { FeatureStatus } from '../types.js';
export interface ParsedFeatureBuildArgs {
    readonly ok: boolean;
    readonly featureId?: string;
    readonly rebuildConfirmed: boolean;
    readonly extraNotes: string;
    readonly error?: string;
}
export declare function parseFeatureBuildInput(rawInput: string): ParsedFeatureBuildArgs;
export declare function validateFeatureSpecRequiredSections(specMarkdown: string): {
    readonly valid: boolean;
    readonly missingSections: readonly string[];
    readonly unresolvedOpenQuestions: readonly string[];
};
export interface PrepareFeatureBuildOutcome {
    readonly ok: boolean;
    readonly errorText?: string;
    readonly blockedQuestionsText?: string;
    readonly featureId?: string;
    readonly previousStatus?: FeatureStatus;
    readonly turnPrompt?: string;
    readonly markInterrupted?: () => Promise<void>;
    readonly settleOutcome?: (status: FeatureStatus, verificationRef?: string, notes?: string) => Promise<void>;
}
export declare function prepareFeatureBuildWorkflow(workingDirectory: string, rawInput: string): Promise<PrepareFeatureBuildOutcome>;
