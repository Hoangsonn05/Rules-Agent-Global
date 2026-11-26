/**
 * Cache-Coherent 3-Layer Prompt Optimizer, Adaptive Context Planner (Level 1/2/3),
 * and Provider-Agnostic Cache Telemetry Inspector.
 *
 * Enforces all Section 6 invariants:
 * - Zero sync shell/Git/filesystem I/O inside `section()` or `context()` callbacks.
 * - `interpolate: false` on every registered `section()` and `context()`.
 * - Session-frozen baseline context snapshot (frozen once at session admission or
 *   re-seeded after session compaction; never mutated mid-session).
 * - Mid-session deltas delivered strictly as append-only user messages (`createUserMessageSnapshot`).
 * - Zero duplicate injection of `$DSH_HOME/AGENTS.md`, `GLOBAL_RULES.md`, or repo `AGENTS.md`.
 */
import type { AdaptiveContextLevel, CacheTelemetryReport, Disposer, DshAttachmentContentBlock, DshCordisContext, DshSession, DshUserMessage, TaskTier } from './types.js';
export declare const SESSION_BASELINE_CONTEXT_NAME = "lean-adaptive-coding:session-baseline";
export declare const SESSION_BASELINE_CONTEXT_ORDER = 300;
export interface FrozenSessionSnapshot {
    readonly projectId: string;
    readonly rootDir: string;
    readonly staticPrefixHash: string | null;
    readonly renderedBaseline: string;
}
/**
 * Deep-freeze plain JSON / message objects identically to `@deepseek-ai/dsh-llm`
 * `createUserMessage()` without requiring any external package import at runtime.
 */
export declare function deepFreeze<T>(value: T): Readonly<T>;
export declare function createTurnUserMessage(text: string, attachments?: readonly DshAttachmentContentBlock[], sourceKind?: string): DshUserMessage;
export interface AdaptiveContextPlan {
    readonly level: AdaptiveContextLevel;
    readonly label: 'Level 1 — Lightweight' | 'Level 2 — Project-Aware' | 'Level 3 — Full Investigation';
    readonly includeBlueprintStaticPrefix: boolean;
    readonly includeDynamicState: boolean;
    readonly enableGraphifyQueryFirst: boolean;
    readonly enableGraphifyImpactAnalysis: boolean;
    readonly enableUiUxProMaxLookup: boolean;
    readonly requiredSkillReferences: readonly string[];
}
export declare function planAdaptiveContext(tier: TaskTier, options?: {
    readonly codeFileCount?: number;
    readonly targetPathAlreadyKnown?: boolean;
    readonly touchesUi?: boolean;
    readonly isFeatureWorkflow?: boolean;
    readonly failedRepairAttempts?: number;
}): AdaptiveContextPlan;
export declare class PromptCacheOptimizer {
    private readonly frozenSnapshots;
    private readonly latestTelemetryBySession;
    /**
     * Register the 100% invariant Core Kernel (`Layer A1`) and the pure in-memory
     * reader for the session-frozen project Static Prefix (`Layer A2`).
     *
     * Neither callback performs any synchronous filesystem, Git, or subprocess I/O.
     */
    registerPromptContributions(ctx: DshCordisContext): readonly Disposer[];
    /**
     * Asynchronously populate and freeze `Layer A2` (Project Identity + Blueprint
     * Static Prefix) ONCE per session admission (or after explicit session compaction).
     * Subsequent calls for the same session are O(1) no-ops so prior turns' KV cache
     * prefix is never invalidated mid-session.
     */
    ensureSessionBaselineFrozen(session: DshSession, workingDirectory: string): Promise<FrozenSessionSnapshot>;
    /**
     * Re-seed only when Harness emits a durable `compaction/summary` event that
     * already resets the session history surface. Never called during ordinary turns.
     */
    refreshAfterCompaction(session: DshSession, workingDirectory: string): Promise<FrozenSessionSnapshot>;
    getFrozenSnapshot(session: DshSession): FrozenSessionSnapshot | undefined;
    recordSessionUsage(session: DshSession, rawUsage: unknown): CacheTelemetryReport;
    getLatestTelemetry(session: DshSession): CacheTelemetryReport | undefined;
    /**
     * Build an append-only mid-session delta message (`Layer B`) for newly synced
     * Dynamic State or updated Feature Specs without mutating `Layer A1` or `Layer A2`.
     */
    buildAppendOnlyDeltaMessage(deltaLabel: string, markdownBody: string): DshUserMessage;
    private loadFreshSnapshotAsync;
}
/**
 * Inspect normalized DeepSeek Harness usage objects (`@deepseek-ai/dsh-token-meter`
 * & `assistant/message` events) first, then fall back across DeepSeek, Anthropic,
 * and OpenAI wire usage fields. Never fabricates token counts or claims cached
 * tokens are removed from the model's context window.
 */
export declare function inspectProviderCacheTelemetry(rawUsage: unknown): CacheTelemetryReport;
