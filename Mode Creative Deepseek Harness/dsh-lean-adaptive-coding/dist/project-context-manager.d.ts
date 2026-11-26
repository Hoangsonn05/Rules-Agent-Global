/**
 * Project Context Manager, Multi-Project Isolation, Static Prefix LF-SHA256 Guard,
 * Enriched 7-Section Prompt Template, and State Synchronization.
 *
 * Uses strictly Node built-in modules (`node:fs/promises`, `node:path`, `node:crypto`,
 * `node:child_process`) for zero external runtime dependency footprint.
 */
import type { AutoSyncExecutionSummary, BlueprintSections, FeatureStatus, ProjectIndexDocument, ProjectIndexFeatureEntry, RepositoryResolutionResult, StaticPrefixVerificationResult, SyncOptions, SyncOutcome } from './types.js';
export declare const STATIC_PREFIX_BEGIN = "<!-- STATIC_PREFIX:BEGIN -->";
export declare const STATIC_PREFIX_END = "<!-- STATIC_PREFIX:END -->";
export declare const DYNAMIC_STATE_BEGIN = "<!-- DYNAMIC_STATE:BEGIN -->";
export declare const DYNAMIC_STATE_END = "<!-- DYNAMIC_STATE:END -->";
export declare const MASTER_BLUEPRINT_FILENAME = "master-blueprint.md";
export declare const PROMPT_TEMPLATE_FILENAME = "prompt-template.md";
export declare const DSH_PROJECT_REL_DIR: string;
export declare const PROJECT_INDEX_REL_PATH: string;
export declare const FEATURES_REL_DIR: string;
export declare function normalizeLf(text: string): string;
export declare function detectLineEnding(text: string): '\r\n' | '\n';
export declare function applyLineEnding(text: string, lineEnding: '\r\n' | '\n'): string;
/**
 * Compute SHA-256 over LF-normalized text so Windows CRLF <-> LF conversions
 * never trigger false Static Prefix or Feature Spec hash mismatches.
 */
export declare function computeLfSha256(text: string): string;
export declare function slugifyName(input: string): string;
export declare function buildDeterministicProjectId(canonicalRoot: string): string;
export declare function isSensitiveSecretFile(fileNameOrPath: string): boolean;
/**
 * Redact recognized live secret patterns before writing any Blueprint, Spec,
 * Index note, or status summary.
 */
export declare function redactSecrets(input: string): string;
/**
 * Extract ONLY environment variable names (never values!) from `.env.example`
 * or, when inspecting variable declarations, strip everything from `=` onward
 * line-by-line without retaining values in memory structures or outputs.
 */
export declare function extractEnvVariableNamesOnly(rawEnvText: string): readonly string[];
export declare function getGitHeadCommit(repoRoot: string): Promise<string | null>;
export declare function getGitWorkingTreeSummary(repoRoot: string): Promise<{
    readonly clean: boolean;
    readonly modifiedCount: number;
    readonly untrackedCount: number;
    readonly lines: readonly string[];
}>;
/**
 * Resolve active repository from `workingDirectory`, preferring nearest Git root
 * (supporting nested repositories) and enforcing the Multi-Repo Container Guard
 * when `cwd` has no `.git` of its own but contains child Git repositories.
 */
export declare function resolveRepositoryRoot(workingDirectory: string): Promise<RepositoryResolutionResult>;
export declare function serializeProjectIndex(doc: ProjectIndexDocument): string;
export declare function readProjectIndex(projectRoot: string): Promise<ProjectIndexDocument | null>;
export declare function writeProjectIndex(projectRoot: string, doc: ProjectIndexDocument): Promise<void>;
export declare function parseBlueprintSections(rawBlueprint: string): BlueprintSections;
export declare function renderMasterBlueprint(staticPrefix: string, dynamicState: string, lineEnding?: '\r\n' | '\n'): string;
export declare function verifyStaticPrefixHash(rawBlueprint: string, expectedHash: string, previousStaticPrefix?: string): StaticPrefixVerificationResult;
export interface BoundedRepoFacts {
    readonly codeFileCount: number;
    readonly hasGraphifyGraph: boolean;
    readonly hasNativeAgentsMd: boolean;
    readonly hasDesignSystemMaster: boolean;
    readonly techStackLines: readonly string[];
    readonly directoryTreeLines: readonly string[];
    readonly dbSchemaLines: readonly string[];
    readonly envVarNames: readonly string[];
}
export declare function inspectRepositoryFacts(projectRoot: string): Promise<BoundedRepoFacts>;
export declare function generatePromptTemplateMarkdown(projectId: string): string;
export interface ProjectInitOptions {
    readonly forceRegenerate?: boolean;
}
export interface ProjectInitOutcome {
    readonly ok: boolean;
    readonly status: 'initialized' | 'preserved-existing' | 'regenerated' | 'multi-repo-container';
    readonly message: string;
    readonly projectId?: string;
    readonly rootDir?: string;
    readonly index?: ProjectIndexDocument;
}
export declare function initializeProjectContext(workingDirectory: string, options?: ProjectInitOptions): Promise<ProjectInitOutcome>;
export declare function canStartFeatureBuild(entry: ProjectIndexFeatureEntry, currentDiskSpecHash: string, explicitRebuildConfirmed?: boolean): {
    readonly allowed: boolean;
    readonly effectiveStatus: FeatureStatus;
    readonly reason?: string;
};
/**
 * Reconcile `.dsh/project/features/*.md` files on disk with `index.json`,
 * automatically transitioning `RESEARCHED -> REVIEW` whenever the user edits
 * a spec file on disk.
 */
export declare function reconcileDiskFeatures(projectRoot: string, indexDoc: ProjectIndexDocument): Promise<{
    readonly updatedIndex: ProjectIndexDocument;
    readonly changedFeatureIds: readonly string[];
}>;
export declare function stripEmbeddedSpecHashLine(markdown: string): string;
export declare function syncProjectState(workingDirectory: string, options?: SyncOptions): Promise<SyncOutcome>;
/**
 * Conditional Auto-Sync after `/xay-dung` or `/thuc-thi` (Section 8.2):
 * 1. Clean no-op on uninitialized repositories (`master-blueprint.md` or `index.json` absent).
 * 2. Runs ONLY when verified `PASS` — explicitly skips Two-Branch Nhánh A
 *    (`BRANCH_A` stops at `PENDING INDEPENDENT TEST (BRANCH B)`) so features are
 *    never prematurely marked complete before Nhánh B QA passes.
 */
export declare function autoSyncAfterExecution(workingDirectory: string, summary: AutoSyncExecutionSummary): Promise<{
    readonly status: 'noop-uninitialized' | 'skipped-not-verified-pass' | 'synced' | 'sync-halted';
    readonly outcome?: SyncOutcome;
}>;
export declare function formatProjectStatusReport(workingDirectory: string): Promise<string>;
export declare function formatFeatureListReport(workingDirectory: string): Promise<string>;
