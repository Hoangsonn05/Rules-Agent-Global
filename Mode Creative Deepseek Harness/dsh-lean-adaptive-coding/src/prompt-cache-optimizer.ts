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

import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CORE_KERNEL_SECTION_NAME, CORE_KERNEL_SECTION_ORDER, CORE_KERNEL_TEXT } from './core-kernel.js';
import {
  MASTER_BLUEPRINT_FILENAME,
  parseBlueprintSections,
  readProjectIndex,
  redactSecrets,
  resolveRepositoryRoot,
} from './project-context-manager.js';
import type {
  AdaptiveContextLevel,
  CacheTelemetryReport,
  Disposer,
  DshAttachmentContentBlock,
  DshCordisContext,
  DshMessageContentBlock,
  DshPromptAssembleContext,
  DshSession,
  DshUserMessage,
  TaskTier,
} from './types.js';

export const SESSION_BASELINE_CONTEXT_NAME = 'lean-adaptive-coding:session-baseline';
export const SESSION_BASELINE_CONTEXT_ORDER = 300;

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
export function deepFreeze<T>(value: T): Readonly<T> {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) {
    return value;
  }
  Object.freeze(value);
  for (const key of Object.keys(value as Record<string, unknown>)) {
    deepFreeze((value as Record<string, unknown>)[key]);
  }
  return value;
}

export function createTurnUserMessage(
  text: string,
  attachments: readonly DshAttachmentContentBlock[] = [],
  sourceKind = 'user',
): DshUserMessage {
  const content: DshMessageContentBlock[] = [
    ...attachments,
    ...(text.length > 0 ? [{ type: 'text' as const, text }] : []),
  ];
  return deepFreeze(
    structuredClone({
      id: randomUUID(),
      role: 'user' as const,
      content,
      source: { kind: sourceKind },
    }),
  );
}

/* ── Adaptive Context Level Mapping (Section 6.3 & Rule 2.3.4) ──────────────── */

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

export function planAdaptiveContext(
  tier: TaskTier,
  options: {
    readonly codeFileCount?: number;
    readonly targetPathAlreadyKnown?: boolean;
    readonly touchesUi?: boolean;
    readonly isFeatureWorkflow?: boolean;
    readonly failedRepairAttempts?: number;
  } = {},
): AdaptiveContextPlan {
  const escalatedTier: TaskTier =
    (options.failedRepairAttempts ?? 0) >= 2 && (tier === 'T0' || tier === 'T1' || tier === 'T2')
      ? 'T4'
      : tier;

  if ((escalatedTier === 'T0' || escalatedTier === 'T1') && !options.isFeatureWorkflow) {
    return {
      level: 1,
      label: 'Level 1 — Lightweight',
      includeBlueprintStaticPrefix: false,
      includeDynamicState: false,
      enableGraphifyQueryFirst: false,
      enableGraphifyImpactAnalysis: false,
      enableUiUxProMaxLookup: false,
      requiredSkillReferences: [],
    };
  }

  const hasEnoughFilesForGraph = (options.codeFileCount ?? 25) >= 25;

  if (escalatedTier === 'T2') {
    return {
      level: 2,
      label: 'Level 2 — Project-Aware',
      includeBlueprintStaticPrefix: true,
      includeDynamicState: true,
      enableGraphifyQueryFirst: hasEnoughFilesForGraph,
      enableGraphifyImpactAnalysis: false,
      enableUiUxProMaxLookup: Boolean(options.touchesUi),
      requiredSkillReferences: options.isFeatureWorkflow
        ? [
            'references/research-to-execution-contract.md',
            'references/implementation-guardrails.md',
            'references/testing-and-diff-gate.md',
          ]
        : [
            'references/repository-inspection.md',
            'references/root-cause-analysis.md',
            'references/implementation-guardrails.md',
            'references/testing-and-diff-gate.md',
          ],
    };
  }

  return {
    level: 3,
    label: 'Level 3 — Full Investigation',
    includeBlueprintStaticPrefix: true,
    includeDynamicState: true,
    enableGraphifyQueryFirst: hasEnoughFilesForGraph,
    enableGraphifyImpactAnalysis: hasEnoughFilesForGraph,
    enableUiUxProMaxLookup: Boolean(options.touchesUi),
    requiredSkillReferences: [
      'references/task-classification.md',
      'references/repository-inspection.md',
      'references/root-cause-analysis.md',
      'references/implementation-guardrails.md',
      'references/testing-and-diff-gate.md',
      'references/loop-prevention.md',
      'references/handoff-and-escalation.md',
      ...(options.isFeatureWorkflow ? ['references/research-to-execution-contract.md'] : []),
      'references/production-gate.md',
    ],
  };
}

/* ── Session-Frozen Layer A2 Manager (Zero Sync I/O in Callbacks) ───────────── */

export class PromptCacheOptimizer {
  private readonly frozenSnapshots = new WeakMap<DshSession, FrozenSessionSnapshot>();
  private readonly latestTelemetryBySession = new WeakMap<DshSession, CacheTelemetryReport>();

  /**
   * Register the 100% invariant Core Kernel (`Layer A1`) and the pure in-memory
   * reader for the session-frozen project Static Prefix (`Layer A2`).
   *
   * Neither callback performs any synchronous filesystem, Git, or subprocess I/O.
   */
  registerPromptContributions(ctx: DshCordisContext): readonly Disposer[] {
    const disposers: Disposer[] = [];

    disposers.push(
      ctx.systemPrompt.section({
        name: CORE_KERNEL_SECTION_NAME,
        order: CORE_KERNEL_SECTION_ORDER,
        interpolate: false,
        text: CORE_KERNEL_TEXT,
      }),
    );

    disposers.push(
      ctx.systemPrompt.context({
        name: SESSION_BASELINE_CONTEXT_NAME,
        order: SESSION_BASELINE_CONTEXT_ORDER,
        interpolate: false,
        text: (assembleCtx: DshPromptAssembleContext): string => {
          const session = assembleCtx.agent?.session;
          if (!session) return '';
          return this.frozenSnapshots.get(session)?.renderedBaseline ?? '';
        },
      }),
    );

    return disposers;
  }

  /**
   * Asynchronously populate and freeze `Layer A2` (Project Identity + Blueprint
   * Static Prefix) ONCE per session admission (or after explicit session compaction).
   * Subsequent calls for the same session are O(1) no-ops so prior turns' KV cache
   * prefix is never invalidated mid-session.
   */
  async ensureSessionBaselineFrozen(session: DshSession, workingDirectory: string): Promise<FrozenSessionSnapshot> {
    const existing = this.frozenSnapshots.get(session);
    if (existing !== undefined) return existing;

    const snapshot = await this.loadFreshSnapshotAsync(workingDirectory);
    this.frozenSnapshots.set(session, snapshot);
    return snapshot;
  }

  /**
   * Re-seed only when Harness emits a durable `compaction/summary` event that
   * already resets the session history surface. Never called during ordinary turns.
   */
  async refreshAfterCompaction(session: DshSession, workingDirectory: string): Promise<FrozenSessionSnapshot> {
    this.frozenSnapshots.delete(session);
    return this.ensureSessionBaselineFrozen(session, workingDirectory);
  }

  getFrozenSnapshot(session: DshSession): FrozenSessionSnapshot | undefined {
    return this.frozenSnapshots.get(session);
  }

  recordSessionUsage(session: DshSession, rawUsage: unknown): CacheTelemetryReport {
    const report = inspectProviderCacheTelemetry(rawUsage);
    this.latestTelemetryBySession.set(session, report);
    return report;
  }

  getLatestTelemetry(session: DshSession): CacheTelemetryReport | undefined {
    return this.latestTelemetryBySession.get(session);
  }

  /**
   * Build an append-only mid-session delta message (`Layer B`) for newly synced
   * Dynamic State or updated Feature Specs without mutating `Layer A1` or `Layer A2`.
   */
  buildAppendOnlyDeltaMessage(deltaLabel: string, markdownBody: string): DshUserMessage {
    const sanitized = redactSecrets(markdownBody.trim());
    return createTurnUserMessage(
      `[Lean Adaptive Context Delta — ${deltaLabel}]\n\n${sanitized}`,
      [],
      'lean-adaptive-context-delta',
    );
  }

  private async loadFreshSnapshotAsync(workingDirectory: string): Promise<FrozenSessionSnapshot> {
    const resolution = await resolveRepositoryRoot(workingDirectory);
    if (resolution.kind === 'multi-repo-container') {
      return Object.freeze({
        projectId: 'multi-repo-container',
        rootDir: resolution.containerDir,
        staticPrefixHash: null,
        renderedBaseline: [
          '[Lean Adaptive Project Context — Multi-Repository Container Detected]',
          `Container path: ${resolution.containerDir}`,
          `Child repositories: ${resolution.childRepos.join(', ')}`,
          'Do not initialize a shared single-project blueprint at this container level.',
        ].join('\n'),
      });
    }

    const { rootDir, projectId, repoName } = resolution;
    const blueprintPath = join(rootDir, MASTER_BLUEPRINT_FILENAME);
    const indexDoc = await readProjectIndex(rootDir);

    try {
      const rawBlueprint = await readFile(blueprintPath, 'utf8');
      const parsed = parseBlueprintSections(rawBlueprint);
      // Note: We intentionally include ONLY the immutable Static Prefix (Part 1)
      // and NEVER inject `AGENTS.md`, `GLOBAL_RULES.md`, dates, session IDs, or Git hashes!
      const renderedBaseline = [
        `[Lean Adaptive Session Static Baseline — Project: ${repoName} (${indexDoc?.projectId ?? projectId})]`,
        parsed.staticPrefix,
      ].join('\n\n');

      return Object.freeze({
        projectId: indexDoc?.projectId ?? projectId,
        rootDir,
        staticPrefixHash: parsed.staticPrefixHash,
        renderedBaseline: redactSecrets(renderedBaseline),
      });
    } catch {
      // Uninitialized repository: lightweight deterministic identity only (no forced init).
      return Object.freeze({
        projectId,
        rootDir,
        staticPrefixHash: null,
        renderedBaseline: `[Lean Adaptive Session Static Baseline — Project: ${repoName} (${projectId}, uninitialized)]`,
      });
    }
  }
}

/* ── Provider-Agnostic Cache Telemetry Inspector (Section 6.2) ──────────────── */

const INSPECTED_USAGE_FIELDS = Object.freeze([
  'cacheReadTokens',
  'cacheWriteTokens',
  'inputTokens',
  'uncachedInputTokens',
  'outputTokens',
  'totalTokens',
  'prompt_cache_hit_tokens',
  'prompt_cache_miss_tokens',
  'cache_read_input_tokens',
  'cache_creation_input_tokens',
  'cached_tokens',
  'prompt_tokens_details.cached_tokens',
  'input_tokens_details.cached_tokens',
]);

function readNonNegativeInt(obj: Record<string, unknown>, key: string): number | undefined {
  const val = obj[key];
  return typeof val === 'number' && Number.isSafeInteger(val) && val >= 0 ? val : undefined;
}

/**
 * Inspect normalized DeepSeek Harness usage objects (`@deepseek-ai/dsh-token-meter`
 * & `assistant/message` events) first, then fall back across DeepSeek, Anthropic,
 * and OpenAI wire usage fields. Never fabricates token counts or claims cached
 * tokens are removed from the model's context window.
 */
export function inspectProviderCacheTelemetry(rawUsage: unknown): CacheTelemetryReport {
  if (rawUsage === null || typeof rawUsage !== 'object' || Array.isArray(rawUsage)) {
    return {
      available: false,
      providerFormat: 'unknown',
      cacheHitTokens: null,
      cacheMissOrUncachedTokens: null,
      cacheWriteTokens: null,
      outputTokens: null,
      totalTokens: null,
      cacheHitRatio: null,
      inspectedFields: INSPECTED_USAGE_FIELDS,
      matchedFields: [],
      note: 'Không có dữ liệu usage hợp lệ từ phản hồi của provider.',
    };
  }

  const u = rawUsage as Record<string, unknown>;
  const matched: string[] = [];
  const mark = (field: string, value: number | undefined): number | undefined => {
    if (value !== undefined) matched.push(field);
    return value;
  };

  // 1. DeepSeek Harness Normalized Usage (`dsh-token-meter`: `cacheReadTokens`, `inputTokens` / `uncachedInputTokens`)
  const dshCacheRead = mark('cacheReadTokens', readNonNegativeInt(u, 'cacheReadTokens'));
  const dshCacheWrite = mark('cacheWriteTokens', readNonNegativeInt(u, 'cacheWriteTokens'));
  const dshUncached =
    mark('uncachedInputTokens', readNonNegativeInt(u, 'uncachedInputTokens')) ??
    mark('inputTokens', readNonNegativeInt(u, 'inputTokens'));
  const dshOutput = mark('outputTokens', readNonNegativeInt(u, 'outputTokens'));
  const dshTotal = mark('totalTokens', readNonNegativeInt(u, 'totalTokens'));

  if (dshCacheRead !== undefined || dshCacheWrite !== undefined || dshUncached !== undefined) {
    const totalPrompt =
      dshCacheRead !== undefined && dshUncached !== undefined
        ? dshCacheRead + dshUncached + (dshCacheWrite ?? 0)
        : null;
    const ratio =
      totalPrompt !== null && totalPrompt > 0 && dshCacheRead !== undefined
        ? Number((dshCacheRead / totalPrompt).toFixed(4))
        : null;
    return {
      available: dshCacheRead !== undefined,
      providerFormat: 'dsh-normalized',
      cacheHitTokens: dshCacheRead ?? null,
      cacheMissOrUncachedTokens: dshUncached ?? null,
      cacheWriteTokens: dshCacheWrite ?? null,
      outputTokens: dshOutput ?? null,
      totalTokens: dshTotal ?? null,
      cacheHitRatio: ratio,
      inspectedFields: INSPECTED_USAGE_FIELDS,
      matchedFields: matched,
      note:
        dshCacheRead !== undefined
          ? 'Đọc từ schema chuẩn của DeepSeek Harness (token đọc từ KV cache vẫn nằm trong cửa sổ ngữ cảnh của model).'
          : 'Schema chuẩn DSH có mặt nhưng route hiện tại không báo cáo cacheReadTokens.',
    };
  }

  // 2. DeepSeek Native Wire Fields (`prompt_cache_hit_tokens`, `prompt_cache_miss_tokens`)
  const dsHit = mark('prompt_cache_hit_tokens', readNonNegativeInt(u, 'prompt_cache_hit_tokens'));
  const dsMiss = mark('prompt_cache_miss_tokens', readNonNegativeInt(u, 'prompt_cache_miss_tokens'));
  const wireOut = readNonNegativeInt(u, 'completion_tokens') ?? readNonNegativeInt(u, 'output_tokens');
  const wireTotal = readNonNegativeInt(u, 'total_tokens');
  if (dsHit !== undefined || dsMiss !== undefined) {
    const denom = (dsHit ?? 0) + (dsMiss ?? 0);
    return {
      available: dsHit !== undefined,
      providerFormat: 'deepseek',
      cacheHitTokens: dsHit ?? null,
      cacheMissOrUncachedTokens: dsMiss ?? null,
      cacheWriteTokens: null,
      outputTokens: wireOut ?? null,
      totalTokens: wireTotal ?? null,
      cacheHitRatio: denom > 0 && dsHit !== undefined ? Number((dsHit / denom).toFixed(4)) : null,
      inspectedFields: INSPECTED_USAGE_FIELDS,
      matchedFields: matched,
      note: 'Đọc từ trường wire DeepSeek (`prompt_cache_hit_tokens` / `prompt_cache_miss_tokens`); KV cache giảm chi phí/độ trễ prefill nhưng không xóa token khỏi context window.',
    };
  }

  // 3. Anthropic Wire Fields (`cache_read_input_tokens`, `cache_creation_input_tokens`)
  const anthRead = mark('cache_read_input_tokens', readNonNegativeInt(u, 'cache_read_input_tokens'));
  const anthCreate = mark('cache_creation_input_tokens', readNonNegativeInt(u, 'cache_creation_input_tokens'));
  const anthInput = readNonNegativeInt(u, 'input_tokens');
  if (anthRead !== undefined || anthCreate !== undefined) {
    const denom = (anthRead ?? 0) + (anthCreate ?? 0) + (anthInput ?? 0);
    return {
      available: anthRead !== undefined,
      providerFormat: 'anthropic',
      cacheHitTokens: anthRead ?? null,
      cacheMissOrUncachedTokens: anthInput ?? null,
      cacheWriteTokens: anthCreate ?? null,
      outputTokens: wireOut ?? null,
      totalTokens: wireTotal ?? null,
      cacheHitRatio: denom > 0 && anthRead !== undefined ? Number((anthRead / denom).toFixed(4)) : null,
      inspectedFields: INSPECTED_USAGE_FIELDS,
      matchedFields: matched,
      note: 'Đọc từ trường wire Anthropic (`cache_read_input_tokens` / `cache_creation_input_tokens`); token cache vẫn tính vào giới hạn ngữ cảnh.',
    };
  }

  // 4. OpenAI / Compatible Wire Fields (`cached_tokens`, `prompt_tokens_details.cached_tokens`, `input_tokens_details.cached_tokens`)
  const promptDetails =
    typeof u.prompt_tokens_details === 'object' && u.prompt_tokens_details !== null
      ? (u.prompt_tokens_details as Record<string, unknown>)
      : undefined;
  const inputDetails =
    typeof u.input_tokens_details === 'object' && u.input_tokens_details !== null
      ? (u.input_tokens_details as Record<string, unknown>)
      : undefined;

  const oaiCached =
    mark('cached_tokens', readNonNegativeInt(u, 'cached_tokens')) ??
    (promptDetails ? mark('prompt_tokens_details.cached_tokens', readNonNegativeInt(promptDetails, 'cached_tokens')) : undefined) ??
    (inputDetails ? mark('input_tokens_details.cached_tokens', readNonNegativeInt(inputDetails, 'cached_tokens')) : undefined);
  const promptTotal = readNonNegativeInt(u, 'prompt_tokens') ?? readNonNegativeInt(u, 'input_tokens');

  if (oaiCached !== undefined) {
    const miss = promptTotal !== undefined && promptTotal >= oaiCached ? promptTotal - oaiCached : null;
    return {
      available: true,
      providerFormat: 'openai',
      cacheHitTokens: oaiCached,
      cacheMissOrUncachedTokens: miss,
      cacheWriteTokens: null,
      outputTokens: wireOut ?? null,
      totalTokens: wireTotal ?? null,
      cacheHitRatio: promptTotal !== undefined && promptTotal > 0 ? Number((oaiCached / promptTotal).toFixed(4)) : null,
      inspectedFields: INSPECTED_USAGE_FIELDS,
      matchedFields: matched,
      note: 'Đọc từ trường `cached_tokens`; token đọc từ cache vẫn chiếm chỗ trong context window.',
    };
  }

  return {
    available: false,
    providerFormat: 'unknown',
    cacheHitTokens: null,
    cacheMissOrUncachedTokens: promptTotal ?? null,
    cacheWriteTokens: null,
    outputTokens: wireOut ?? null,
    totalTokens: wireTotal ?? null,
    cacheHitRatio: null,
    inspectedFields: INSPECTED_USAGE_FIELDS,
    matchedFields: matched,
    note: 'Provider không trả về trường thống kê prompt cache trong đối tượng usage này.',
  };
}
