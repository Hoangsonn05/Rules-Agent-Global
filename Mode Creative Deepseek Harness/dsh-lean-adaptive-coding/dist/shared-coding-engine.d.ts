/**
 * Shared Coding Engine (`Section 7`)
 *
 * Single shared engineering core powering:
 * - Feature Build (`/xay-dung` / `/feature-build`)
 * - Bug Fix (`/sua-loi` / `/bug-fix`)
 * - Direct Execution (`/thuc-thi` / `/execute-task`, including Two-Branch Prompts)
 *
 * Centralizes T0-T4 classification, READ/WRITE/LOCKED scope validation,
 * Two-Branch Prompt (`GLOBAL_RULES.md` Sec 7) detection & branch locks,
 * external hypothesis verification framing, 2-attempt repair-loop tracking,
 * Graphify working-tree hygiene, max-3 question bundling, and 3-tier Vietnamese handoffs.
 */
import { type AdaptiveContextPlan } from './prompt-cache-optimizer.js';
import type { CapabilityTier, HypothesisVerdict, ReasoningTier, SpecDeviationKind, TaskTier, TwoBranchMode, WorkflowKind } from './types.js';
export interface TaskClassification {
    readonly tier: TaskTier;
    readonly capability: CapabilityTier;
    readonly reasoning: ReasoningTier;
    readonly adaptivePlan: AdaptiveContextPlan;
    readonly touchesUi: boolean;
    readonly requiresProductionGate: boolean;
    readonly externalHypothesisDetected: boolean;
    readonly twoBranchMode: TwoBranchMode;
}
/**
 * Detect whether a prompt explicitly invokes `GLOBAL_RULES.md` Section 7
 * Two-Branch execution (`Nhánh A` Implementation vs `Nhánh B` Independent QA).
 */
export declare function detectTwoBranchPromptMode(promptText: string): TwoBranchMode;
export declare function classifyCodingTask(promptText: string, options?: {
    readonly workflow?: 'feature-research' | 'feature-build' | 'bug-fix' | 'direct-execution';
    readonly codeFileCount?: number;
    readonly failedRepairAttempts?: number;
    readonly explicitTier?: TaskTier;
    readonly targetPathAlreadyKnown?: boolean;
}): TaskClassification;
export declare function classifyNaturalLanguageIntent(userPrompt: string): WorkflowKind;
export interface ScopeBoundaryPolicy {
    readonly readFiles: readonly string[];
    readonly writeFiles: readonly string[];
    readonly lockedFiles: readonly string[];
    readonly twoBranchMode?: TwoBranchMode;
}
export interface ScopeTouchDecision {
    readonly allowed: boolean;
    readonly classification: 'in-write-scope' | 'minor-direct-dependency-expansion' | 'forbidden-locked-file' | 'forbidden-graphifyignore-creation' | 'forbidden-branch-a-out-of-scope' | 'forbidden-branch-b-production-mutation' | 'material-gate-stop';
    readonly reason: string;
}
export declare function validateScopeTouch(candidateFilePath: string, policy: ScopeBoundaryPolicy, options?: {
    readonly isDirectSameContractDependency?: boolean;
    readonly touchesPublicContractOrSchemaOrAuth?: boolean;
}): ScopeTouchDecision;
export interface RepairAttemptRecord {
    readonly attemptNumber: number;
    readonly hypothesis: string;
    readonly changeSummary: string;
    readonly passed: boolean;
    readonly falsifiedClaim?: string;
}
export declare class RepairAttemptTracker {
    private readonly attempts;
    recordAttempt(record: Omit<RepairAttemptRecord, 'attemptNumber'>): {
        readonly attemptNumber: number;
        readonly mustStopAndEscalate: boolean;
        readonly transitionMessage?: string;
    };
    get failedCount(): number;
    get history(): readonly RepairAttemptRecord[];
}
export interface ClarifyingQuestionItem {
    readonly question: string;
    readonly recommendedDefault: string;
}
export declare function formatBundledQuestions(items: readonly ClarifyingQuestionItem[], header?: string): string;
export declare function formatCompactT0T1Handoff(input: {
    readonly result: 'PASS' | 'FAIL' | 'BLOCKED';
    readonly rootCause: string;
    readonly changes: string;
    readonly verify: string;
    readonly risks?: string;
}): string;
export declare function formatStandardT2PlusHandoff(input: {
    readonly taskResult: 'PASS' | 'FAIL' | 'BLOCKED';
    readonly hypothesis: HypothesisVerdict;
    readonly rootCause: string;
    readonly evidence: string;
    readonly changes: string;
    readonly verification: string;
    readonly scope?: string;
    readonly deviationFromWeb?: string;
    readonly risks?: string;
    readonly realWorldTest?: string;
    readonly outOfScope?: string;
}): string;
export declare function formatFeatureBuildHandoff(input: {
    readonly taskResult: 'PASS' | 'FAIL' | 'BLOCKED';
    readonly specVersion: string;
    readonly specHash: string;
    readonly baseGitCommit: string;
    readonly hypothesis?: HypothesisVerdict;
    readonly rootCause: string;
    readonly evidence: string;
    readonly implementation: string;
    readonly changes: string;
    readonly testResults: string;
    readonly acceptanceMatrixMarkdown: string;
    readonly scope?: 'OK' | 'DEVIATION';
    readonly specDeviation?: SpecDeviationKind;
    readonly risks?: string;
    readonly realWorldTest?: 'NOT REQUIRED' | 'PENDING USER VERIFICATION';
}): string;
export declare function formatTwoBranchASection16Handoff(input: {
    readonly headBefore: string;
    readonly commitHash: string;
    readonly commitMessageVi: string;
    readonly changedFiles: readonly string[];
    readonly staticChecksOutput: string;
    readonly notes?: string;
}): string;
export interface SharedCodingTurnEnvelopeInput {
    readonly workflow: 'feature-build' | 'bug-fix' | 'direct-execution';
    readonly workingDirectory: string;
    readonly projectId: string;
    readonly isInitializedProject: boolean;
    readonly classification: TaskClassification;
    readonly specificationTitle: string;
    readonly specificationBody: string;
    readonly extraDirectives?: readonly string[];
}
/**
 * Construct the deterministic turn-level prompt dispatched to the Agent via
 * `invocation.agent.followup()`. Shared identically across Feature Build,
 * Bug Fix, and Direct Execution so all three workflows enforce the exact same
 * engineering engine without mutating `ctx.systemPrompt.section()`.
 */
export declare function buildSharedCodingTurnPrompt(input: SharedCodingTurnEnvelopeInput): string;
export declare function parseExecutionOutcomeFromAssistantText(assistantText: string): {
    readonly settled: boolean;
    readonly result?: 'PASS' | 'FAIL' | 'BLOCKED';
    readonly isBranchAStaticOnly: boolean;
    readonly pendingUserVerification: boolean;
};
