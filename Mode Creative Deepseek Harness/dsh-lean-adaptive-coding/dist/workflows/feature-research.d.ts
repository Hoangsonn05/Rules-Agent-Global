/**
 * Feature Research Engine (`/nghien-cuu`, alias `/feature-research`) — Section 7.1
 *
 * Capabilities:
 * - Multi-feature Vietnamese & multiline input parser (recognizes uppercase Feature IDs
 *   at line starts and unambiguous `;` / `||` single-line ID delimiters; NEVER splits
 *   ordinary prose on commas `,`).
 * - Duplicate Feature ID detection within one request and user-edit protection on disk.
 * - Generates enriched 7-section `.dsh/project/features/<ID>.md` specifications with
 *   Section 17.3 metadata (`SPEC VERSION`, `SPEC HASH`, `BASE GIT COMMIT`, `RESEARCH STATUS: RESEARCHED`),
 *   `READ / WRITE / LOCKED`, `VERIFIED / INFERRED / ASSUMPTION / OPEN QUESTIONS`, and `ACCEPTANCE MATRIX`.
 * - Registers initial `RESEARCHED` status in `.dsh/project/index.json` without modifying
 *   production source code and NEVER auto-starts implementation.
 */
import type { TaskTier } from '../types.js';
export interface ParsedFeatureResearchItem {
    readonly id: string;
    readonly rawRequirement: string;
}
export interface FeatureResearchParseResult {
    readonly ok: boolean;
    readonly overwriteConfirmed: boolean;
    readonly items: readonly ParsedFeatureResearchItem[];
    readonly duplicateIds: readonly string[];
    readonly error?: string;
}
/**
 * Parse single-feature or multi-feature Vietnamese/multiline `/nghien-cuu` input.
 * Never splits ordinary descriptions on commas (`,`).
 */
export declare function parseFeatureResearchInput(rawInput: string): FeatureResearchParseResult;
export declare function renderInitialFeatureSpecMarkdown(params: {
    readonly id: string;
    readonly projectId: string;
    readonly baseGitCommit: string | null;
    readonly riskTier: TaskTier;
    readonly rawRequirement: string;
    readonly specVersion?: string;
}): {
    readonly markdown: string;
    readonly specHash: string;
};
export interface PrepareFeatureResearchOutcome {
    readonly ok: boolean;
    readonly errorText?: string;
    readonly turnPrompt?: string;
    readonly createdSpecPaths?: readonly string[];
    readonly featureIds?: readonly string[];
}
export declare function prepareFeatureResearchWorkflow(workingDirectory: string, rawInput: string): Promise<PrepareFeatureResearchOutcome>;
