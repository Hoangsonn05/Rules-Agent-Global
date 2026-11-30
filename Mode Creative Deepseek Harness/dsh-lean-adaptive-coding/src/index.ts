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
import type {
  Disposer,
  DshCordisContext,
  DshPreStepDecision,
  DshPreStepPayload,
  DshSession,
  DshSessionEvent,
  LeanAdaptivePluginConfig,
} from './types.js';

export const name = 'lean-adaptive-coding';
export const inject = ['systemPrompt', 'commands'] as const;

function extractAssistantPlainText(eventData: Record<string, unknown>): string {
  const message = eventData.message as { content?: ReadonlyArray<{ type?: string; text?: string }> } | undefined;
  if (!message || !Array.isArray(message.content)) return '';
  return message.content
    .filter((block) => block?.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text ?? '')
    .join('\n');
}

export function apply(
  ctx: DshCordisContext,
  config: LeanAdaptivePluginConfig = {},
): void {
  createLeanAdaptiveEngine(ctx, config);
}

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
export function createLeanAdaptiveEngine(
  ctx: DshCordisContext,
  config: LeanAdaptivePluginConfig = {},
): {
  readonly optimizer: PromptCacheOptimizer;
  readonly controller: LeanAdaptiveCommandController;
} {
  const optimizer = new PromptCacheOptimizer();
  const controller = new LeanAdaptiveCommandController(
    ctx,
    optimizer,
    config.defaultWorkingDirectory,
  );

  ctx.effect(() => {
    const disposers: Disposer[] = [];

    // 1. Register Layer A1 (invariant Core Kernel) & Layer A2 (session-frozen memory reader)
    disposers.push(...optimizer.registerPromptContributions(ctx));

    // 2. Register all 9 Vietnamese slash commands + 9 English aliases (scoped to this preset)
    disposers.push(...controller.registerAllCommands());

    // 3. Warm Layer A2 asynchronously in `agent/pre-step` before `refreshContext()` runs,
    //    preserving the waterfall decision untouched (`return next()`).
    disposers.push(
      ctx.on(
        'agent/pre-step',
        async (
          payload: DshPreStepPayload,
          next: () => Promise<DshPreStepDecision>,
        ): Promise<DshPreStepDecision> => {
          if (payload?.agent && !payload.signal?.aborted) {
            const cwd = controller.resolveAgentWorkingDirectory(payload.agent);
            await optimizer.ensureSessionBaselineFrozen(payload.agent.session, cwd);
          }
          return next();
        },
      ),
    );

    // 4. Observe durable `session/event` records for cache telemetry, compaction,
    //    outcome reconciliation, conditional auto-sync, and `BUILDING -> INTERRUPTED` recovery.
    disposers.push(
      ctx.on('session/event', (session: DshSession, event: DshSessionEvent) => {
        if (!session || !event) return;

        if (event.type === 'assistant/message') {
          if (event.data?.usage !== undefined) {
            optimizer.recordSessionUsage(session, event.data.usage);
          }
          const text = extractAssistantPlainText(event.data ?? {});
          if (text.length > 0) {
            void controller.trackTask(
              controller.handleAssistantMessage(session, text).catch((err) => {
                ctx.logger?.warn(`lean-adaptive-coding: assistant outcome sync warning: ${String(err)}`);
              }),
            );
          }
          return;
        }

        if (event.type === 'compaction/summary') {
          const fallbackCwd = session.header.cwd ?? config.defaultWorkingDirectory ?? process.cwd();
          void controller.trackTask(
            optimizer.refreshAfterCompaction(session, fallbackCwd).catch((err) => {
              ctx.logger?.warn(`lean-adaptive-coding: compaction refresh warning: ${String(err)}`);
            }),
          );
          return;
        }

        if (event.type === 'turn/end') {
          void controller.trackTask(
            controller.handleTurnEndedOrCancelled(session).catch((err) => {
              ctx.logger?.warn(`lean-adaptive-coding: turn-end cleanup warning: ${String(err)}`);
            }),
          );
        }
      }),
    );

    return async () => {
      for (let i = disposers.length - 1; i >= 0; i -= 1) {
        try {
          await disposers[i]?.();
        } catch {
          // Ignore teardown errors to guarantee every disposer runs.
        }
      }
      await controller.flushPendingTasks();
    };
  }, 'lean-adaptive-coding.lifecycle');

  // Deliberately no `return` value. A Cordis plugin's `apply` return value is
  // consumed as an effect: returning an object (such as `{ optimizer, controller }`)
  // makes the fiber reject with `TypeError: Invalid effect`, which leaves the row
  // FAILED, so `auditRows()` marks the whole preset `broken` and no session can
  // select it. Only `undefined`/`false`/`null` or a disposer/iterable is valid.
  return { optimizer, controller };
}

export default { name, inject, apply };

/* ── Public Exports for Programmatic & Offline Contract Verification ────────── */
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
