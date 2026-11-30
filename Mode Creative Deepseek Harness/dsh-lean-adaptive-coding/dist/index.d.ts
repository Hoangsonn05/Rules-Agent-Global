/**
 * Cordis Host/Preset Plugin Entry Point — `dsh-lean-adaptive-coding` (v3.1.0)
 *
 * Mounted inside `preset-lean-adaptive-coding` (`cordis.patch.yml`), scoping:
 * - Invariant Layer A1 Core Kernel (`ctx.systemPrompt.section`, `order: 10500`, `interpolate: false`)
 * - Session-frozen Layer A2 Project Static Prefix (`ctx.systemPrompt.context`, `order: 300`, `interpolate: false`)
 * - 9 Vietnamese Slash Commands + 9 English Aliases (`ctx.commands.register`)
 * - Async `agent/pre-step` baseline warm-up (zero sync I/O inside prompt callbacks)
 * - Durable `session/event` listeners for usage/cache telemetry, auto-sync on verified `PASS`,
 *   compaction refresh, and `BUILDING -> INTERRUPTED` cancellation recovery.
 */
import { LeanAdaptiveCommandController } from './commands.js';
import { PromptCacheOptimizer } from './prompt-cache-optimizer.js';
import type { DshCordisContext, LeanAdaptivePluginConfig } from './types.js';
export declare const name = "lean-adaptive-coding";
export declare const inject: readonly ["systemPrompt", "commands"];
export declare function apply(ctx: DshCordisContext, config?: LeanAdaptivePluginConfig): void;
/**
 * Build and register the preset engine, returning its two handles.
 *
 * This is the test/integration entry point. The Cordis plugin `apply()` above
 * must NOT return this object: Cordis consumes a plugin's return value as an
 * effect, and an object rejects the fiber with `TypeError: Invalid effect`,
 * which fails the row and marks the whole preset `broken`.
 *
 * @param ctx - the enclosing Cordis context.
 * @param config - optional plugin configuration.
 * @returns the prompt-cache optimizer and the command controller.
 */
export declare function createLeanAdaptiveEngine(ctx: DshCordisContext, config?: LeanAdaptivePluginConfig): {
    readonly optimizer: PromptCacheOptimizer;
    readonly controller: LeanAdaptiveCommandController;
};
declare const _default: {
    name: string;
    inject: readonly ["systemPrompt", "commands"];
    apply: typeof apply;
};
export default _default;
export * from './types.js';
export * from './core-kernel.js';
export * from './project-context-manager.js';
export * from './prompt-cache-optimizer.js';
export * from './shared-coding-engine.js';
export * from './commands.js';
export * from './workflows/feature-research.js';
export * from './workflows/feature-build.js';
export * from './workflows/bug-fix.js';
export * from './workflows/direct-execution.js';
