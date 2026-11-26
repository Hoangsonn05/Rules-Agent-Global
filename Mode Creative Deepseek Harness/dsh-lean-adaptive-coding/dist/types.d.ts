/**
 * TypeScript contracts for `dsh-lean-adaptive-coding` (v3.1.0).
 *
 * Verified against DeepSeek Harness Desktop Runtime `v0.2.2-rc.1`:
 * - `@deepseek-ai/dsh-system-prompt` (`lib/index.js`)
 * - `@deepseek-ai/dsh-commands` (`lib/index.js`)
 * - `@deepseek-ai/dsh-agent` (`README.md`, `lib/index.js`)
 * - `@deepseek-ai/dsh-working-directory` (`lib/index.js`)
 * - `@deepseek-ai/dsh-token-meter` (`lib/types/turn-usage.js`)
 * - `@deepseek-ai/dsh-llm` (`lib/index.js`)
 */
export type Disposer = () => void | Promise<void>;
export interface DshSessionHeader {
    readonly cwd?: string | null;
    readonly agentPreset?: string | null;
}
export interface DshSessionEvent {
    readonly seq: number;
    readonly type: string;
    readonly data: Record<string, unknown>;
}
export interface DshSession {
    readonly id: string;
    readonly header: DshSessionHeader;
    append(type: string, data: Record<string, unknown>): DshSessionEvent;
    snapshotEvents?(): readonly DshSessionEvent[];
}
export interface DshTextContentBlock {
    readonly type: 'text';
    readonly text: string;
}
export interface DshAttachmentContentBlock {
    readonly type: 'image' | 'file';
    readonly attachment: unknown;
}
export type DshMessageContentBlock = DshTextContentBlock | DshAttachmentContentBlock;
export interface DshMessageSource {
    readonly kind: string;
    readonly [key: string]: unknown;
}
export interface DshUserMessage {
    readonly id: string;
    readonly role: 'user';
    readonly content: readonly DshMessageContentBlock[];
    readonly source: DshMessageSource;
}
export interface DshCordisFiber {
    readonly state?: number;
    readonly entry?: {
        readonly id?: string;
    };
    assertActive?(): void;
}
export interface DshAgent {
    readonly id: string;
    readonly ctx: DshCordisContext;
    readonly session: DshSession;
    readonly status?: string;
    followup(message: DshUserMessage): void;
    steer(message: DshUserMessage): void;
    inject(message: DshUserMessage): void;
    cancel(cause: {
        readonly kind: string;
        readonly [key: string]: unknown;
    }, options?: {
        readonly keepInbox?: boolean;
    }): void;
    whenIdle(): Promise<void>;
}
export interface DshPromptAssembleContext {
    readonly scope?: object;
    readonly agent?: DshAgent;
    readonly signal?: AbortSignal;
    readonly toolSet?: unknown;
    readonly modelSelection?: {
        readonly provider: string;
        readonly model: string;
        readonly reasoningEffort?: string;
    };
}
export interface DshPromptSectionInput {
    readonly name: string;
    readonly order: number;
    readonly text: string | ((context: DshPromptAssembleContext) => string);
    readonly interpolate?: boolean;
    readonly complete?: boolean;
}
export interface DshPromptContextInput {
    readonly name: string;
    readonly order: number;
    readonly text: string | ((context: DshPromptAssembleContext) => string);
    readonly interpolate?: boolean;
    readonly required?: boolean;
}
export interface DshSystemPromptService {
    section(section: DshPromptSectionInput): Disposer;
    context(context: DshPromptContextInput): Disposer;
    getSectionOrder?(name: string): number | undefined;
    getContextOrder?(name: string): number | undefined;
    variable?(name: string, provider: (context: DshPromptAssembleContext) => string | undefined): Disposer;
}
export interface DshCommandInputSpec {
    readonly hint: string;
    readonly attachments?: boolean;
}
export type DshCommandResult = {
    readonly kind: 'success';
    readonly text?: string;
    readonly sourceEventSeq?: number;
} | {
    readonly kind: 'error';
    readonly text: string;
};
export interface DshCommandInvocation {
    readonly commandId: string;
    readonly agent: DshAgent;
    readonly rawInput: string;
    readonly attachments: readonly DshAttachmentContentBlock[];
    readonly signal: AbortSignal;
}
export interface DshCommandDefinition {
    readonly definitionId?: string;
    readonly name: string;
    readonly description: string;
    readonly input?: DshCommandInputSpec;
    readonly recordInput?: boolean;
    handler(invocation: DshCommandInvocation): DshCommandResult | Promise<DshCommandResult>;
}
export interface DshCommandDescriptor {
    readonly definitionId?: string;
    readonly name: string;
    readonly description: string;
    readonly input?: DshCommandInputSpec;
}
export interface DshCommandsService {
    register(definition: DshCommandDefinition): Disposer;
    list?(agent?: DshAgent): readonly DshCommandDescriptor[];
    find?(agent: DshAgent | undefined, name: string): DshCommandDefinition | undefined;
    execute?(agent: DshAgent, line: string, submittedAttachments: readonly unknown[], signal: AbortSignal): Promise<{
        readonly commandId: string;
        readonly result: DshCommandResult;
    } | undefined>;
}
export interface DshWorkingDirectoryService {
    get(session: DshSession): string;
    ensure?(agent: DshAgent, signal?: AbortSignal): Promise<string>;
    set?(agent: DshAgent, path: string, signal?: AbortSignal): Promise<string>;
}
export interface DshTurnBoundary {
    readonly openTurnStartSeq: number | null;
    readonly lastTurn: number;
}
export interface DshAgentsService {
    get?(id: string): DshAgent | undefined;
    list?(): readonly DshAgent[];
    turnBoundaryOf(session: DshSession): DshTurnBoundary;
}
export interface DshLogger {
    info?(message: string, ...args: unknown[]): void;
    warn(message: string, ...args: unknown[]): void;
    error?(message: string, ...args: unknown[]): void;
}
export interface DshPreStepPayload {
    readonly agent: DshAgent;
    readonly signal: AbortSignal;
}
export type DshPreStepDecision = {
    readonly kind: 'reject';
} | {
    readonly kind: 'enter';
    readonly messages: readonly DshUserMessage[];
    readonly startsRequestSeries?: boolean;
};
export interface DshCordisContext {
    readonly systemPrompt: DshSystemPromptService;
    readonly commands: DshCommandsService;
    readonly workingDirectory?: DshWorkingDirectoryService;
    readonly agents?: DshAgentsService;
    readonly logger?: DshLogger;
    readonly fiber?: DshCordisFiber;
    get<K = unknown>(name: string): K | undefined;
    effect(fn: (() => Disposer | Generator<Disposer, void, unknown>) | (() => () => void), label?: string): Disposer;
    on(event: string, listener: (...args: any[]) => any, options?: {
        readonly prepend?: boolean;
    }): Disposer;
    inject?(deps: readonly string[], callback: (ctx: DshCordisContext) => void): Disposer;
}
export interface LeanAdaptivePluginConfig {
    readonly defaultWorkingDirectory?: string;
}
export type TaskTier = 'T0' | 'T1' | 'T2' | 'T3' | 'T4';
export type CapabilityTier = 'C0' | 'C1' | 'C2' | 'C3' | 'C4';
export type ReasoningTier = 'R0' | 'R1' | 'R2' | 'R3';
export type AdaptiveContextLevel = 1 | 2 | 3;
export type WorkflowKind = 'feature-research' | 'feature-build' | 'bug-fix' | 'direct-execution' | 'code-explanation' | 'ambiguous';
export type FeatureStatus = 'RESEARCHED' | 'REVIEW' | 'BUILDING' | 'PASS' | 'FAIL' | 'BLOCKED' | 'INTERRUPTED';
export type HypothesisVerdict = 'CONFIRMED' | 'PARTIAL' | 'REJECTED' | 'NOT APPLICABLE';
export type SpecDeviationKind = 'NONE' | 'MINOR' | 'MATERIAL';
export type TwoBranchMode = 'NONE' | 'BRANCH_A' | 'BRANCH_B';
export type RepositoryResolutionResult = {
    readonly kind: 'git';
    readonly rootDir: string;
    readonly projectId: string;
    readonly repoName: string;
    readonly headCommit: string | null;
} | {
    readonly kind: 'non-git';
    readonly rootDir: string;
    readonly projectId: string;
    readonly repoName: string;
    readonly headCommit: null;
} | {
    readonly kind: 'multi-repo-container';
    readonly containerDir: string;
    readonly childRepos: readonly string[];
};
export interface ProjectIndexFeatureEntry {
    readonly id: string;
    readonly title: string;
    readonly specPath: string;
    readonly specVersion: string;
    readonly specHash: string;
    readonly researchedSpecHash: string;
    readonly builtSpecHash?: string | null;
    readonly status: FeatureStatus;
    readonly riskTier: TaskTier;
    readonly baseGitCommit: string | null;
    readonly updatedAt: string;
    readonly lastVerificationRef: string | null;
    readonly notes?: string;
}
export interface ProjectIndexDocument {
    readonly schemaVersion: '3.1.0';
    readonly projectId: string;
    readonly repoName: string;
    readonly rootPath: string;
    readonly isGitRepo: boolean;
    readonly blueprintVersion: number;
    readonly staticPrefixHash: string;
    readonly lastSyncCheckpoint: string;
    readonly lastGitCommit: string | null;
    readonly lastVerifiedSyncAt: string;
    readonly features: Record<string, ProjectIndexFeatureEntry>;
}
export interface BlueprintSections {
    readonly staticPrefix: string;
    readonly dynamicState: string;
    readonly staticPrefixHash: string;
    readonly lineEnding: '\r\n' | '\n';
}
export interface StaticPrefixVerificationResult {
    readonly ok: boolean;
    readonly expectedHash: string;
    readonly actualHash: string;
    readonly diffSummary?: string;
}
export interface SyncOptions {
    readonly rebaseline?: boolean;
    readonly completedNote?: string;
    readonly pendingVerificationNote?: string;
    readonly outOfScopeNote?: string;
    readonly featureUpdates?: ReadonlyArray<{
        readonly featureId: string;
        readonly status: FeatureStatus;
        readonly verificationRef?: string;
        readonly notes?: string;
    }>;
}
export interface SyncOutcome {
    readonly ok: boolean;
    readonly status: 'synced' | 'rebaselined' | 'static-prefix-mismatch' | 'uninitialized' | 'multi-repo-container';
    readonly message: string;
    readonly staticPrefixHash?: string;
    readonly blueprintVersion?: number;
    readonly changedFeatures?: readonly string[];
    readonly diffSummary?: string;
}
export interface AutoSyncExecutionSummary {
    readonly workflow: 'feature-build' | 'direct-execution';
    readonly taskResult: 'PASS' | 'FAIL' | 'BLOCKED' | 'INTERRUPTED';
    readonly twoBranchMode?: TwoBranchMode;
    readonly featureId?: string;
    readonly verificationRef?: string;
    readonly summaryNote?: string;
    readonly pendingUserVerification?: boolean;
    readonly outOfScopeNote?: string;
}
export interface CacheTelemetryReport {
    readonly available: boolean;
    readonly providerFormat: 'dsh-normalized' | 'deepseek' | 'anthropic' | 'openai' | 'unknown';
    readonly cacheHitTokens: number | null;
    readonly cacheMissOrUncachedTokens: number | null;
    readonly cacheWriteTokens: number | null;
    readonly outputTokens: number | null;
    readonly totalTokens: number | null;
    readonly cacheHitRatio: number | null;
    readonly inspectedFields: readonly string[];
    readonly matchedFields: readonly string[];
    readonly note: string;
}
