/**
 * Vietnamese Slash Commands & English Aliases Registry (`Section 8`)
 *
 * Verified against `@deepseek-ai/dsh-commands` (`ctx.commands.register()`) and
 * `@deepseek-ai/dsh-agent` (`invocation.agent.followup()`).
 *
 * Key Guarantees:
 * - Mounted inside `preset-lean-adaptive-coding`, so all 18 command names (9 Vietnamese
 *   commands + 9 English aliases) are scoped strictly to `Lean Adaptive Coding` agents
 *   and never pollute `standard` sessions.
 * - Each Vietnamese command and its English alias share ONE exact handler reference.
 * - Zero-AI commands (`/trang-thai`, `/danh-sach-tinh-nang`, `/tro-giup`, `/dong-bo`,
 *   `/khoi-tao-du-an`) execute deterministically with zero unnecessary LLM calls.
 * - AI workflow commands (`/nghien-cuu`, `/xay-dung`, `/sua-loi`, `/thuc-thi`) preserve
 *   full multiline input + attachments, guard against busy turns & abort signals,
 *   submit a single turn message via `agent.followup()`, and recover `BUILDING -> INTERRUPTED`
 *   cleanly on cancellation.
 */
import { PromptCacheOptimizer } from './prompt-cache-optimizer.js';
import type { Disposer, DshAgent, DshCommandInvocation, DshCommandResult, DshCordisContext, DshSession, TwoBranchMode } from './types.js';
export interface ActiveWorkflowRunState {
    readonly workflow: 'feature-research' | 'feature-build' | 'bug-fix' | 'direct-execution';
    readonly workingDirectory: string;
    readonly featureId?: string;
    readonly twoBranchMode?: TwoBranchMode;
    settled: boolean;
    readonly onInterrupted?: () => Promise<void>;
    readonly onSettled?: (result: 'PASS' | 'FAIL' | 'BLOCKED', verificationRef?: string, notes?: string) => Promise<void>;
}
export interface CommandPairSpec {
    readonly definitionIdBase: string;
    readonly vietnameseName: string;
    readonly englishAlias: string;
    readonly description: string;
    readonly hint?: string;
    readonly attachments?: boolean;
    readonly handler: (invocation: DshCommandInvocation) => DshCommandResult | Promise<DshCommandResult>;
}
export declare function renderVietnameseHelpGuide(): string;
export declare class LeanAdaptiveCommandController {
    private readonly ctx;
    private readonly optimizer;
    private readonly activeRuns;
    private readonly pendingTasks;
    private readonly fallbackCwd;
    constructor(ctx: DshCordisContext, optimizer: PromptCacheOptimizer, defaultWorkingDirectory?: string);
    trackTask<T>(promise: Promise<T>): Promise<T>;
    flushPendingTasks(): Promise<void>;
    /**
     * Resolve an optional Cordis service without declaring it in `inject`.
     *
     * `ctx.<service>` is a proxy read that THROWS
     * (`cannot get property "<name>" without inject`) whenever the name is not in
     * this plugin's `inject` list — even when the service is provided and active.
     * `ctx.get(name)` is the reflection-layer accessor intended for exactly this
     * optional case, so it is the primary route; the bracketed read stays only as
     * a guarded last resort.
     */
    private optionalService;
    resolveAgentWorkingDirectory(agent: DshAgent): string;
    private isAgentTurnBusy;
    private ensureReadyForDispatch;
    private dispatchSingleWorkflowTurn;
    /**
     * Observe finalized assistant messages (`assistant/message`) to reconcile
     * `BUILDING -> PASS/FAIL/BLOCKED` and run conditional `autoSyncAfterExecution`.
     */
    handleAssistantMessage(session: DshSession, assistantText: string): Promise<void>;
    /**
     * Observe `turn/end` or cancellation: if an active `feature-build` turn closed
     * without producing a terminal `PASS/FAIL/BLOCKED` handoff (e.g., user pressed Stop /
     * `agent.cancel()`), transition `BUILDING -> INTERRUPTED` immediately.
     */
    handleTurnEndedOrCancelled(session: DshSession): Promise<void>;
    getActiveRun(session: DshSession): ActiveWorkflowRunState | undefined;
    readonly handleProjectInit: (invocation: DshCommandInvocation) => Promise<DshCommandResult>;
    readonly handleFeatureResearch: (invocation: DshCommandInvocation) => Promise<DshCommandResult>;
    readonly handleFeatureBuild: (invocation: DshCommandInvocation) => Promise<DshCommandResult>;
    readonly handleBugFix: (invocation: DshCommandInvocation) => Promise<DshCommandResult>;
    readonly handleDirectExecution: (invocation: DshCommandInvocation) => Promise<DshCommandResult>;
    readonly handleProjectStatus: (invocation: DshCommandInvocation) => Promise<DshCommandResult>;
    readonly handleProjectSync: (invocation: DshCommandInvocation) => Promise<DshCommandResult>;
    readonly handleFeatureList: (invocation: DshCommandInvocation) => Promise<DshCommandResult>;
    readonly handleHelp: (_invocation: DshCommandInvocation) => DshCommandResult;
    getCommandPairSpecs(): readonly CommandPairSpec[];
    registerAllCommands(): readonly Disposer[];
}
