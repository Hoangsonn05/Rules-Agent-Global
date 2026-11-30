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

import {
  autoSyncAfterExecution,
  formatFeatureListReport,
  formatProjectStatusReport,
  initializeProjectContext,
  normalizeLf,
  syncProjectState,
} from './project-context-manager.js';
import { PromptCacheOptimizer, createTurnUserMessage } from './prompt-cache-optimizer.js';
import { parseExecutionOutcomeFromAssistantText } from './shared-coding-engine.js';
import type {
  Disposer,
  DshAgent,
  DshCommandDefinition,
  DshCommandInvocation,
  DshCommandResult,
  DshCordisContext,
  DshSession,
  TwoBranchMode,
} from './types.js';
import { prepareBugFixWorkflow } from './workflows/bug-fix.js';
import { prepareDirectExecutionWorkflow } from './workflows/direct-execution.js';
import { prepareFeatureBuildWorkflow } from './workflows/feature-build.js';
import { prepareFeatureResearchWorkflow } from './workflows/feature-research.js';

export interface ActiveWorkflowRunState {
  readonly workflow: 'feature-research' | 'feature-build' | 'bug-fix' | 'direct-execution';
  readonly workingDirectory: string;
  readonly featureId?: string;
  readonly twoBranchMode?: TwoBranchMode;
  settled: boolean;
  readonly onInterrupted?: () => Promise<void>;
  readonly onSettled?: (
    result: 'PASS' | 'FAIL' | 'BLOCKED',
    verificationRef?: string,
    notes?: string,
  ) => Promise<void>;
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

export function renderVietnameseHelpGuide(): string {
  return [
    '# HƯỚNG DẪN NHANH — LEAN ADAPTIVE CODING (v3.1)',
    '',
    '## 1. Bốn Quy Trình Kỹ Thuật (Chung Một Lõi Kiểm Chứng)',
    '- **`/nghien-cuu` (`/feature-research`):** Phân tích yêu cầu (1 hoặc nhiều tính năng), đọc mã nguồn thực tế (READ-ONLY) và sinh file đặc tả `.dsh/project/features/<ID>.md` ở trạng thái `RESEARCHED`. Không tự ý code ngay.',
    '- **`/xay-dung <ID>` (`/feature-build <ID>`):** Đọc bản `.md` mới nhất trên đĩa (tự nhận diện `RESEARCHED -> REVIEW` nếu bạn vừa sửa file), kiểm tra xung đột repo, triển khai diff nhỏ nhất, chạy test theo rủi ro và bàn giao `ACCEPTANCE MATRIX`.',
    '- **`/sua-loi` (`/bug-fix`):** Điều tra lỗi/stack trace, kiểm chứng độc lập giả thuyết bên ngoài (`CONFIRMED | PARTIAL | REJECTED`), sửa đúng nguyên nhân gốc (tối đa 2 vòng thử), không tạo file Feature `.md`.',
    '- **`/thuc-thi` (`/execute-task`):** Thực thi trực tiếp prompt có sẵn (structured, tự do nhiều đoạn, hoặc **Prompt 2 Nhánh Nhánh A / Nhánh B** theo `GLOBAL_RULES.md` Mục 7) mà không bắt buộc `/khoi-tao-du-an` hay `/nghien-cuu`.',
    '',
    '## 2. Quản Lý Ngữ Cảnh Dự Án & Lệnh Tra Cứu Nhanh (Không Tốn Lượt Gọi AI)',
    '- **`/khoi-tao-du-an` (`/project-init`):** Khởi tạo `master-blueprint.md` (Static Prefix bất biến + Dynamic State), `prompt-template.md` và `.dsh/project/index.json` (dùng `--force` nếu muốn tái tạo lại từ đầu).',
    '- **`/trang-thai` (`/project-status`):** Kiểm tra nhanh trạng thái repo, Git working tree, Static Prefix SHA-256 và tiến độ tính năng.',
    '- **`/dong-bo` (`/project-sync`):** Đồng bộ `Dynamic State` và cập nhật thay đổi đặc tả trên đĩa (`--rebaseline` để xác nhận cập nhật hash nền khi bạn chủ đích sửa Kiến trúc Phần 1).',
    '- **`/danh-sach-tinh-nang` (`/feature-list`):** Liệt kê toàn bộ tính năng cùng trạng thái, cấp rủi ro (`T0–T4`) và mã băm LF-SHA256.',
    '- **`/tro-giup` (`/help`):** Hiển thị bảng hướng dẫn này.',
  ].join('\n');
}

export class LeanAdaptiveCommandController {
  private readonly activeRuns = new WeakMap<DshSession, ActiveWorkflowRunState>();
  private readonly pendingTasks = new Set<Promise<unknown>>();
  private readonly fallbackCwd: string;

  constructor(
    private readonly ctx: DshCordisContext,
    private readonly optimizer: PromptCacheOptimizer,
    defaultWorkingDirectory?: string,
  ) {
    this.fallbackCwd = defaultWorkingDirectory ?? process.cwd();
  }

  trackTask<T>(promise: Promise<T>): Promise<T> {
    this.pendingTasks.add(promise);
    const cleanup = (): void => {
      this.pendingTasks.delete(promise);
    };
    promise.then(cleanup, cleanup);
    return promise;
  }

  async flushPendingTasks(): Promise<void> {
    while (this.pendingTasks.size > 0) {
      await Promise.allSettled([...this.pendingTasks]);
    }
  }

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
  private optionalService<T>(name: string): T | undefined {
    try {
      const resolved = this.ctx.get<T>(name);
      if (resolved !== undefined) return resolved;
    } catch {
      // Reflection read failed; fall through to the guarded property read.
    }
    try {
      const direct = (this.ctx as unknown as Record<string, T | undefined>)[name];
      return direct ?? undefined;
    } catch {
      return undefined;
    }
  }

  resolveAgentWorkingDirectory(agent: DshAgent): string {
    const wdService = this.optionalService<{ get(s: DshSession): string }>('workingDirectory');
    if (wdService && typeof wdService.get === 'function') {
      return wdService.get(agent.session);
    }
    return agent.session.header.cwd ?? this.fallbackCwd;
  }

  private isAgentTurnBusy(agent: DshAgent): boolean {
    const agentsService = this.optionalService<{ turnBoundaryOf(s: DshSession): { openTurnStartSeq: number | null } }>('agents');
    if (agentsService && typeof agentsService.turnBoundaryOf === 'function') {
      return agentsService.turnBoundaryOf(agent.session).openTurnStartSeq !== null;
    }
    return agent.status === 'running';
  }

  private ensureReadyForDispatch(invocation: DshCommandInvocation, commandLabel: string): DshCommandResult | null {
    if (invocation.signal.aborted) {
      return {
        kind: 'error',
        text: `Lệnh \`/${commandLabel}\` đã bị hủy trước khi gửi tới tác tử.`,
      };
    }
    if (this.isAgentTurnBusy(invocation.agent)) {
      return {
        kind: 'error',
        text: `Tác tử đang xử lý một lượt chạy khác. Vui lòng chờ hoàn tất hoặc dừng lượt hiện tại trước khi gọi \`/${commandLabel}\` để tránh gửi trùng tác vụ.`,
      };
    }
    return null;
  }

  private async dispatchSingleWorkflowTurn(
    invocation: DshCommandInvocation,
    promptText: string,
    runState: ActiveWorkflowRunState,
    confirmationText: string,
  ): Promise<DshCommandResult> {
    if (invocation.signal.aborted) {
      if (runState.onInterrupted) await runState.onInterrupted();
      return {
        kind: 'error',
        text: 'Yêu cầu đã bị hủy trước khi khởi chạy tác tử.',
      };
    }

    await this.optimizer.ensureSessionBaselineFrozen(invocation.agent.session, runState.workingDirectory);
    this.activeRuns.set(invocation.agent.session, runState);

    const onAbort = (): void => {
      if (!runState.settled) {
        runState.settled = true;
        if (runState.onInterrupted) {
          void this.trackTask(runState.onInterrupted());
        }
      }
    };
    invocation.signal.addEventListener('abort', onAbort, { once: true });

    try {
      const message = createTurnUserMessage(promptText, invocation.attachments, 'user');
      invocation.agent.followup(message);
    } catch (error) {
      invocation.signal.removeEventListener('abort', onAbort);
      runState.settled = true;
      if (runState.onInterrupted) await runState.onInterrupted();
      return {
        kind: 'error',
        text: `Không thể gửi tác vụ tới tác tử: ${error instanceof Error ? error.message : String(error)}`,
      };
    }

    return {
      kind: 'success',
      text: confirmationText,
    };
  }

  /**
   * Observe finalized assistant messages (`assistant/message`) to reconcile
   * `BUILDING -> PASS/FAIL/BLOCKED` and run conditional `autoSyncAfterExecution`.
   */
  async handleAssistantMessage(session: DshSession, assistantText: string): Promise<void> {
    const active = this.activeRuns.get(session);
    if (!active || active.settled) return;

    const parsed = parseExecutionOutcomeFromAssistantText(assistantText);
    if (!parsed.settled || !parsed.result) return;

    active.settled = true;
    const effectiveBranchMode: TwoBranchMode = parsed.isBranchAStaticOnly
      ? 'BRANCH_A'
      : active.twoBranchMode ?? 'NONE';

    if (active.workflow === 'feature-build' && active.onSettled) {
      await active.onSettled(
        parsed.result,
        `turn-verified:${new Date().toISOString()}`,
        parsed.pendingUserVerification ? 'PENDING USER VERIFICATION' : undefined,
      );
    }

    if (active.workflow === 'feature-build' || active.workflow === 'direct-execution') {
      await autoSyncAfterExecution(active.workingDirectory, {
        workflow: active.workflow,
        taskResult: parsed.result,
        twoBranchMode: effectiveBranchMode,
        featureId: active.featureId,
        verificationRef: `verified:${new Date().toISOString()}`,
        summaryNote: active.featureId
          ? `Hoàn tất kiểm chứng tính năng ${active.featureId}`
          : 'Hoàn tất thực thi trực tiếp (/thuc-thi)',
        pendingUserVerification: parsed.pendingUserVerification,
      });
    }
  }

  /**
   * Observe `turn/end` or cancellation: if an active `feature-build` turn closed
   * without producing a terminal `PASS/FAIL/BLOCKED` handoff (e.g., user pressed Stop /
   * `agent.cancel()`), transition `BUILDING -> INTERRUPTED` immediately.
   */
  async handleTurnEndedOrCancelled(session: DshSession): Promise<void> {
    const active = this.activeRuns.get(session);
    if (!active || active.settled) return;
    active.settled = true;
    if (active.onInterrupted) {
      await active.onInterrupted();
    }
  }

  getActiveRun(session: DshSession): ActiveWorkflowRunState | undefined {
    return this.activeRuns.get(session);
  }

  /* ── Shared Handlers (1 Handler Reference Per Vietnamese + English Pair) ──── */

  readonly handleProjectInit = async (invocation: DshCommandInvocation): Promise<DshCommandResult> => {
    const raw = normalizeLf(invocation.rawInput).trim();
    const forceRegenerate = /(?:^|\s)--force(?=\s|$)/i.test(raw);
    const cwd = this.resolveAgentWorkingDirectory(invocation.agent);
    const outcome = await initializeProjectContext(cwd, { forceRegenerate });
    if (!outcome.ok) {
      return { kind: 'error', text: outcome.message };
    }
    return { kind: 'success', text: outcome.message };
  };

  readonly handleFeatureResearch = async (invocation: DshCommandInvocation): Promise<DshCommandResult> => {
    const busyError = this.ensureReadyForDispatch(invocation, 'nghien-cuu');
    if (busyError) return busyError;

    const cwd = this.resolveAgentWorkingDirectory(invocation.agent);
    const prepared = await prepareFeatureResearchWorkflow(cwd, invocation.rawInput);
    if (!prepared.ok || !prepared.turnPrompt) {
      return { kind: 'error', text: prepared.errorText ?? 'Không thể khởi tạo phiên nghiên cứu tính năng.' };
    }

    return this.dispatchSingleWorkflowTurn(
      invocation,
      prepared.turnPrompt,
      {
        workflow: 'feature-research',
        workingDirectory: cwd,
        settled: false,
      },
      `Đã khởi tạo khung đặc tả (${prepared.createdSpecPaths?.map((p) => `\`${p}\``).join(', ')}) ở trạng thái \`RESEARCHED\` và gửi yêu cầu phân tích mã nguồn (READ-ONLY) tới tác tử.`,
    );
  };

  readonly handleFeatureBuild = async (invocation: DshCommandInvocation): Promise<DshCommandResult> => {
    const busyError = this.ensureReadyForDispatch(invocation, 'xay-dung');
    if (busyError) return busyError;

    const cwd = this.resolveAgentWorkingDirectory(invocation.agent);
    const prepared = await prepareFeatureBuildWorkflow(cwd, invocation.rawInput);
    if (!prepared.ok) {
      return {
        kind: 'error',
        text: prepared.blockedQuestionsText ?? prepared.errorText ?? 'Không thể bắt đầu `/xay-dung`.',
      };
    }

    return this.dispatchSingleWorkflowTurn(
      invocation,
      prepared.turnPrompt!,
      {
        workflow: 'feature-build',
        workingDirectory: cwd,
        featureId: prepared.featureId,
        settled: false,
        onInterrupted: prepared.markInterrupted,
        onSettled: prepared.settleOutcome,
      },
      `Đã nạp đặc tả mới nhất trên đĩa cho \`${prepared.featureId}\` (\`${prepared.previousStatus} -> BUILDING\`) và gửi quy trình triển khai 22 bước tới tác tử.`,
    );
  };

  readonly handleBugFix = async (invocation: DshCommandInvocation): Promise<DshCommandResult> => {
    const busyError = this.ensureReadyForDispatch(invocation, 'sua-loi');
    if (busyError) return busyError;

    const cwd = this.resolveAgentWorkingDirectory(invocation.agent);
    const prepared = await prepareBugFixWorkflow(cwd, invocation.rawInput);
    if (!prepared.ok || !prepared.turnPrompt) {
      return { kind: 'error', text: prepared.errorText ?? 'Không thể bắt đầu `/sua-loi`.' };
    }

    return this.dispatchSingleWorkflowTurn(
      invocation,
      prepared.turnPrompt,
      {
        workflow: 'bug-fix',
        workingDirectory: cwd,
        settled: false,
      },
      'Đã gửi tác vụ điều tra nguyên nhân gốc & sửa lỗi tối thiểu (`/sua-loi`) tới tác tử.',
    );
  };

  readonly handleDirectExecution = async (invocation: DshCommandInvocation): Promise<DshCommandResult> => {
    const busyError = this.ensureReadyForDispatch(invocation, 'thuc-thi');
    if (busyError) return busyError;

    const cwd = this.resolveAgentWorkingDirectory(invocation.agent);
    const prepared = await prepareDirectExecutionWorkflow(cwd, invocation.rawInput);
    if (!prepared.ok || !prepared.turnPrompt) {
      return { kind: 'error', text: prepared.errorText ?? 'Không thể bắt đầu `/thuc-thi`.' };
    }

    const modeBadge =
      prepared.classification?.twoBranchMode === 'BRANCH_A'
        ? 'Prompt 2 Nhánh — Nhánh A (Static Checks Only)'
        : prepared.classification?.twoBranchMode === 'BRANCH_B'
          ? 'Prompt 2 Nhánh — Nhánh B (Independent QA)'
          : `Định dạng \`${prepared.format}\``;

    return this.dispatchSingleWorkflowTurn(
      invocation,
      prepared.turnPrompt,
      {
        workflow: 'direct-execution',
        workingDirectory: cwd,
        twoBranchMode: prepared.classification?.twoBranchMode ?? 'NONE',
        settled: false,
      },
      `Đã gửi prompt thực thi trực tiếp (\`/thuc-thi\`, ${modeBadge}) tới tác tử qua Shared Coding Engine.`,
    );
  };

  readonly handleProjectStatus = async (invocation: DshCommandInvocation): Promise<DshCommandResult> => {
    const cwd = this.resolveAgentWorkingDirectory(invocation.agent);
    const report = await formatProjectStatusReport(cwd);
    const telemetry = this.optimizer.getLatestTelemetry(invocation.agent.session);
    const cacheLine = telemetry?.available
      ? `\n- Prompt Cache (lượt gần nhất, \`${telemetry.providerFormat}\`): hit=\`${telemetry.cacheHitTokens}\`, miss/uncached=\`${telemetry.cacheMissOrUncachedTokens ?? 'N/A'}\`, tỷ lệ=\`${telemetry.cacheHitRatio !== null ? `${(telemetry.cacheHitRatio * 100).toFixed(1)}%` : 'N/A'}\``
      : '';
    return {
      kind: 'success',
      text: `${report}${cacheLine}`,
    };
  };

  readonly handleProjectSync = async (invocation: DshCommandInvocation): Promise<DshCommandResult> => {
    const raw = normalizeLf(invocation.rawInput).trim();
    if (raw.length > 0 && raw !== '--rebaseline') {
      return {
        kind: 'error',
        text: 'Tham số không hợp lệ. Cú pháp: `/dong-bo` hoặc `/dong-bo --rebaseline` (alias `/project-sync [--rebaseline]`).',
      };
    }
    const rebaseline = raw === '--rebaseline';
    const cwd = this.resolveAgentWorkingDirectory(invocation.agent);
    const outcome = await syncProjectState(cwd, { rebaseline });
    if (!outcome.ok) {
      const diffTail = outcome.diffSummary ? `\n\nChi tiết khác biệt:\n${outcome.diffSummary}` : '';
      return {
        kind: 'error',
        text: `${outcome.message}${diffTail}`,
      };
    }
    return {
      kind: 'success',
      text: outcome.message,
    };
  };

  readonly handleFeatureList = async (invocation: DshCommandInvocation): Promise<DshCommandResult> => {
    const cwd = this.resolveAgentWorkingDirectory(invocation.agent);
    const report = await formatFeatureListReport(cwd);
    return {
      kind: 'success',
      text: report,
    };
  };

  readonly handleHelp = (_invocation: DshCommandInvocation): DshCommandResult => {
    return {
      kind: 'success',
      text: renderVietnameseHelpGuide(),
    };
  };

  getCommandPairSpecs(): readonly CommandPairSpec[] {
    return [
      {
        definitionIdBase: 'dsh-lean-adaptive-coding/project-init',
        vietnameseName: 'khoi-tao-du-an',
        englishAlias: 'project-init',
        description: 'Khởi tạo tài liệu ngữ cảnh dự án (master-blueprint.md, prompt-template.md, .dsh/project/)',
        hint: '[--force]',
        handler: this.handleProjectInit,
      },
      {
        definitionIdBase: 'dsh-lean-adaptive-coding/feature-research',
        vietnameseName: 'nghien-cuu',
        englishAlias: 'feature-research',
        description: 'Nghiên cứu tính năng mới (READ-ONLY mã nguồn) và sinh đặc tả .dsh/project/features/<ID>.md',
        hint: '<FEATURE-ID>: <mô tả yêu cầu> [--overwrite]',
        attachments: true,
        handler: this.handleFeatureResearch,
      },
      {
        definitionIdBase: 'dsh-lean-adaptive-coding/feature-build',
        vietnameseName: 'xay-dung',
        englishAlias: 'feature-build',
        description: 'Triển khai đặc tả tính năng đã duyệt từ .dsh/project/features/<ID>.md',
        hint: '<FEATURE-ID> [--rebuild]',
        attachments: true,
        handler: this.handleFeatureBuild,
      },
      {
        definitionIdBase: 'dsh-lean-adaptive-coding/bug-fix',
        vietnameseName: 'sua-loi',
        englishAlias: 'bug-fix',
        description: 'Điều tra nguyên nhân gốc và sửa lỗi hiện có với diff nhỏ nhất',
        hint: '<mô tả lỗi / stack trace / giả thuyết>',
        attachments: true,
        handler: this.handleBugFix,
      },
      {
        definitionIdBase: 'dsh-lean-adaptive-coding/execute-task',
        vietnameseName: 'thuc-thi',
        englishAlias: 'execute-task',
        description: 'Thực thi trực tiếp prompt lập trình có sẵn (hỗ trợ Prompt 2 Nhánh Nhánh A / Nhánh B)',
        hint: '<prompt có cấu trúc, tự do, hoặc Prompt 2 Nhánh>',
        attachments: true,
        handler: this.handleDirectExecution,
      },
      {
        definitionIdBase: 'dsh-lean-adaptive-coding/project-status',
        vietnameseName: 'trang-thai',
        englishAlias: 'project-status',
        description: 'Kiểm tra nhanh trạng thái dự án, Static Prefix hash và tiến độ tính năng',
        handler: this.handleProjectStatus,
      },
      {
        definitionIdBase: 'dsh-lean-adaptive-coding/project-sync',
        vietnameseName: 'dong-bo',
        englishAlias: 'project-sync',
        description: 'Đồng bộ Dynamic State trong master-blueprint.md (--rebaseline để cập nhật Static Prefix hash)',
        hint: '[--rebaseline]',
        handler: this.handleProjectSync,
      },
      {
        definitionIdBase: 'dsh-lean-adaptive-coding/feature-list',
        vietnameseName: 'danh-sach-tinh-nang',
        englishAlias: 'feature-list',
        description: 'Liệt kê danh sách tính năng, trạng thái và mã băm đặc tả',
        handler: this.handleFeatureList,
      },
      {
        definitionIdBase: 'dsh-lean-adaptive-coding/help',
        vietnameseName: 'tro-giup',
        englishAlias: 'help',
        description: 'Hiển thị hướng dẫn tiếng Việt ngắn gọn cho các lệnh và 4 quy trình kỹ thuật',
        handler: this.handleHelp,
      },
    ];
  }

  registerAllCommands(): readonly Disposer[] {
    const disposers: Disposer[] = [];
    for (const pair of this.getCommandPairSpecs()) {
      const sharedInput = pair.hint
        ? {
            hint: pair.hint,
            ...(pair.attachments ? { attachments: true } : {}),
          }
        : undefined;

      const viDef: DshCommandDefinition = {
        definitionId: `${pair.definitionIdBase}:vi`,
        name: pair.vietnameseName,
        description: pair.description,
        ...(sharedInput ? { input: sharedInput } : {}),
        handler: pair.handler,
      };

      const enDef: DshCommandDefinition = {
        definitionId: `${pair.definitionIdBase}:en`,
        name: pair.englishAlias,
        description: `${pair.description} (alias of /${pair.vietnameseName})`,
        ...(sharedInput ? { input: sharedInput } : {}),
        handler: pair.handler,
      };

      disposers.push(this.ctx.commands.register(viDef));
      disposers.push(this.ctx.commands.register(enDef));
    }
    return disposers;
  }
}
