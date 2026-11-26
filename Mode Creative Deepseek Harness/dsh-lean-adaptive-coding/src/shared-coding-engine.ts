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

import { basename, normalize } from 'node:path';
import { normalizeLf, redactSecrets } from './project-context-manager.js';
import { planAdaptiveContext, type AdaptiveContextPlan } from './prompt-cache-optimizer.js';
import type {
  CapabilityTier,
  HypothesisVerdict,
  ReasoningTier,
  SpecDeviationKind,
  TaskTier,
  TwoBranchMode,
  WorkflowKind,
} from './types.js';

/* ── Task Tier, Capability & Reasoning Classifier (`Section 3`) ─────────────── */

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

const T4_CRITICAL_PATTERNS =
  /\b(production[- ]critical|outage|data[- ]loss|corruption|race[- ]condition|deadlock|heisenbug|zero[- ]downtime)\b/i;

const T3_HIGH_RISK_PATTERNS =
  /\b(auth(?:entication|orization)?|oauth|jwt|rbac|permission|acl|session[- ]cookie|csrf|sql[- ]injection|migration|alter\s+table|drop\s+column|transaction|idempoten(?:t|cy)|concurrency|mutex|shared[- ]contract|public[- ]api|live[- ]data|production)\b/i;

const T0_OPS_ONLY_PATTERNS =
  /^(?:chạy|run|kiểm tra|check)\s+(?:git\s+status|test|build|lint|typecheck|log)\b/i;

const T1_LOCALIZED_PATTERNS =
  /\b(typo|chính tả|rename|đổi tên biến|null[- ]check|warning|cảnh báo nhỏ|padding|margin|config path|fixture nhỏ)\b/i;

const UI_TASK_PATTERNS =
  /\b(ui|ux|giao diện|màn hình|component|css|tailwind|modal|dialog|button|form|landing|dashboard|theme|dark[- ]mode|responsive|aria-label|svg|icon)\b/i;

const EXTERNAL_HYPOTHESIS_PATTERNS =
  /\b(chatgpt|claude|gemini|phân tích từ web|giả thuyết|hypothesis|root cause được báo là|theo chẩn đoán)\b/i;

/**
 * Detect whether a prompt explicitly invokes `GLOBAL_RULES.md` Section 7
 * Two-Branch execution (`Nhánh A` Implementation vs `Nhánh B` Independent QA).
 */
export function detectTwoBranchPromptMode(promptText: string): TwoBranchMode {
  const lf = normalizeLf(promptText);

  const explicitBranchB =
    /(?:chạy|thực thi|execute|run|vai trò|chuyển sang)\s*(?::|-)?\s*(?:nhánh\s*b|branch\s*b|model\s+kiểm\s+thử\s+độc\s+lập)/i.test(
      lf,
    ) || /^#{1,3}\s*nhánh\s*b\b/im.test(lf) && !/^#{1,3}\s*nhánh\s*a\b/im.test(lf);

  if (explicitBranchB) {
    return 'BRANCH_B';
  }

  const explicitBranchA =
    /(?:chạy|thực thi|execute|run|vai trò)\s*(?::|-)?\s*(?:nhánh\s*a|branch\s*a|model\s+triển\s+khai)/i.test(lf) ||
    (/nhánh\s*a\s*[—–-]\s*model\s+triển\s+khai/i.test(lf) &&
      /static\s+verification|không\s+chạy\s+unit\s+tests|not\s+run\s+by\s+branch\s+a/i.test(lf)) ||
    (/^#{1,3}\s*15\.\s*static\s+verification/im.test(lf) &&
      /^#{1,3}\s*18\.\s*git\s+commit/im.test(lf) &&
      /^#{1,3}\s*19\.\s*điều\s+kiện\s+dừng/im.test(lf));

  if (explicitBranchA) {
    return 'BRANCH_A';
  }

  return 'NONE';
}

export function classifyCodingTask(
  promptText: string,
  options: {
    readonly workflow?: 'feature-research' | 'feature-build' | 'bug-fix' | 'direct-execution';
    readonly codeFileCount?: number;
    readonly failedRepairAttempts?: number;
    readonly explicitTier?: TaskTier;
    readonly targetPathAlreadyKnown?: boolean;
  } = {},
): TaskClassification {
  const lf = normalizeLf(promptText);
  const touchesUi = UI_TASK_PATTERNS.test(lf);
  const externalHypothesisDetected = EXTERNAL_HYPOTHESIS_PATTERNS.test(lf);
  const twoBranchMode =
    options.workflow === 'direct-execution' || options.workflow === undefined
      ? detectTwoBranchPromptMode(lf)
      : 'NONE';

  let tier: TaskTier;
  if (options.explicitTier) {
    tier = options.explicitTier;
  } else if ((options.failedRepairAttempts ?? 0) >= 2 || T4_CRITICAL_PATTERNS.test(lf)) {
    tier = 'T4';
  } else if (T3_HIGH_RISK_PATTERNS.test(lf)) {
    tier = 'T3';
  } else if (
    options.workflow === 'feature-research' ||
    options.workflow === 'feature-build' ||
    twoBranchMode !== 'NONE'
  ) {
    tier = 'T2';
  } else if (T0_OPS_ONLY_PATTERNS.test(lf.trim())) {
    tier = 'T0';
  } else if (T1_LOCALIZED_PATTERNS.test(lf) && lf.length < 450) {
    tier = 'T1';
  } else {
    tier = 'T2';
  }

  const capabilityMap: Record<TaskTier, CapabilityTier> = {
    T0: 'C0',
    T1: 'C1',
    T2: 'C2',
    T3: 'C3',
    T4: 'C4',
  };
  const reasoningMap: Record<TaskTier, ReasoningTier> = {
    T0: 'R0',
    T1: 'R1',
    T2: 'R2',
    T3: 'R2',
    T4: 'R3',
  };

  const isFeatureWorkflow =
    options.workflow === 'feature-research' || options.workflow === 'feature-build';

  const adaptivePlan = planAdaptiveContext(tier, {
    codeFileCount: options.codeFileCount,
    targetPathAlreadyKnown: options.targetPathAlreadyKnown,
    touchesUi,
    isFeatureWorkflow,
    failedRepairAttempts: options.failedRepairAttempts,
  });

  const requiresProductionGate =
    tier === 'T3' ||
    tier === 'T4' ||
    /\b(deploy|release|publish|migration|production)\b/i.test(lf);

  return {
    tier,
    capability: capabilityMap[tier],
    reasoning: reasoningMap[tier],
    adaptivePlan,
    touchesUi,
    requiresProductionGate,
    externalHypothesisDetected,
    twoBranchMode,
  };
}

/* ── Prompt-Level Router Helper (Testable Mirror of Core Kernel Section 4) ──── */

export function classifyNaturalLanguageIntent(userPrompt: string): WorkflowKind {
  const trimmed = normalizeLf(userPrompt).trim();
  if (trimmed.length === 0) return 'ambiguous';

  if (detectTwoBranchPromptMode(trimmed) !== 'NONE') {
    return 'direct-execution';
  }
  if (/^(?:TASK|GOAL|SCOPE|VERIFY)\s*:/m.test(trimmed)) {
    return 'direct-execution';
  }
  if (
    /\b(nghiên cứu tính năng|viết đặc tả|tạo spec|phân tích tính năng mới|feature spec|write specification)\b/i.test(
      trimmed,
    )
  ) {
    return 'feature-research';
  }
  if (
    /\b(xây dựng tính năng|triển khai spec|build feature|implement spec)\s+[A-Z][A-Z0-9_-]*\b/i.test(
      trimmed,
    )
  ) {
    return 'feature-build';
  }
  if (
    /\b(lỗi|bug|exception|stack\s*trace|crash|regression|fail(?:ing|ed)?\s+test|không hoạt động|bị văng|sửa lỗi)\b/i.test(
      trimmed,
    )
  ) {
    return 'bug-fix';
  }
  if (
    /\b(giải thích|explain|luồng hoạt động|cách hoạt động|kiến trúc hiện tại là gì|how does .* work)\b/i.test(
      trimmed,
    ) &&
    !/\b(sửa|thêm|tạo|viết|refactor|implement|fix|update)\b/i.test(trimmed)
  ) {
    return 'code-explanation';
  }
  if (trimmed.length < 15 && !/\b(fix|build|test)\b/i.test(trimmed)) {
    return 'ambiguous';
  }
  return 'direct-execution';
}

/* ── Scope Validation & Graphify Hygiene (`Sections 6, 9, 17.7` & Rule 2.3.7) ─ */

export interface ScopeBoundaryPolicy {
  readonly readFiles: readonly string[];
  readonly writeFiles: readonly string[];
  readonly lockedFiles: readonly string[];
  readonly twoBranchMode?: TwoBranchMode;
}

export interface ScopeTouchDecision {
  readonly allowed: boolean;
  readonly classification:
    | 'in-write-scope'
    | 'minor-direct-dependency-expansion'
    | 'forbidden-locked-file'
    | 'forbidden-graphifyignore-creation'
    | 'forbidden-branch-a-out-of-scope'
    | 'forbidden-branch-b-production-mutation'
    | 'material-gate-stop';
  readonly reason: string;
}

function normalizeRelPath(p: string): string {
  const norm = normalize(p).replace(/\\/g, '/').replace(/^\.\//, '');
  return process.platform === 'win32' ? norm.toLowerCase() : norm;
}

function isTestFilePath(relPath: string): boolean {
  return /(?:^|\/)(?:tests?|__tests__|spec)\/|\.(?:test|spec)\.[a-z0-9]+$/i.test(
    relPath.replace(/\\/g, '/'),
  );
}

export function validateScopeTouch(
  candidateFilePath: string,
  policy: ScopeBoundaryPolicy,
  options: {
    readonly isDirectSameContractDependency?: boolean;
    readonly touchesPublicContractOrSchemaOrAuth?: boolean;
  } = {},
): ScopeTouchDecision {
  const normalizedCandidate = normalizeRelPath(candidateFilePath);

  // Rule 2.3.7: Never auto-create `.graphifyignore` during scoped coding tasks.
  if (basename(normalizedCandidate) === '.graphifyignore') {
    return {
      allowed: false,
      classification: 'forbidden-graphifyignore-creation',
      reason:
        'Cấm tự tạo `.graphifyignore` trong tác vụ lập trình có phạm vi (`WRITE` / Diff Gate). Chỉ dùng `.git/info/exclude` khi bootstrap Graphify.',
    };
  }

  const lockedSet = new Set(policy.lockedFiles.map(normalizeRelPath));
  if (lockedSet.has(normalizedCandidate)) {
    return {
      allowed: false,
      classification: 'forbidden-locked-file',
      reason: `Tệp \`${candidateFilePath}\` nằm trong danh sách \`LOCKED\` — nghiêm cấm chỉnh sửa.`,
    };
  }

  // Rule 2.3.3: Two-Branch Nhánh B is strictly read-only on production implementation source!
  if (policy.twoBranchMode === 'BRANCH_B') {
    if (!isTestFilePath(candidateFilePath)) {
      return {
        allowed: false,
        classification: 'forbidden-branch-b-production-mutation',
        reason: `Nhánh B (Kiểm thử độc lập) bị cấm sửa mã nguồn sản xuất (\`${candidateFilePath}\`). Chỉ được phép đọc hoặc viết test kiểm chứng độc lập.`,
      };
    }
    return {
      allowed: true,
      classification: 'in-write-scope',
      reason: 'Nhánh B được phép thêm file test kiểm chứng độc lập.',
    };
  }

  const writeSet = new Set(policy.writeFiles.map(normalizeRelPath));
  if (writeSet.size === 0 || writeSet.has(normalizedCandidate)) {
    return {
      allowed: true,
      classification: 'in-write-scope',
      reason: 'Nằm trong phạm vi `WRITE` đã phê duyệt.',
    };
  }

  // Rule 2.3.7: Two-Branch Nhánh A strictly forbids ANY out-of-Section-6 expansion (must STOP per Section 19).
  if (policy.twoBranchMode === 'BRANCH_A') {
    return {
      allowed: false,
      classification: 'forbidden-branch-a-out-of-scope',
      reason: `Nhánh A (Prompt 2 nhánh) nghiêm cấm chạm vào tệp ngoài Mục 6 (\`${candidateFilePath}\`). Phải DỪNG ngay theo Mục 19.`,
    };
  }

  if (options.touchesPublicContractOrSchemaOrAuth) {
    return {
      allowed: false,
      classification: 'material-gate-stop',
      reason: `Mở rộng sang \`${candidateFilePath}\` tác động public contract/schema/auth — phải DỪNG xin quyết định người dùng.`,
    };
  }

  if (options.isDirectSameContractDependency) {
    return {
      allowed: true,
      classification: 'minor-direct-dependency-expansion',
      reason: `Mở rộng tối thiểu sang dependency trực tiếp cùng contract (\`${candidateFilePath}\`) — bắt buộc ghi rõ trong mục \`SCOPE\` của Handoff.`,
    };
  }

  return {
    allowed: false,
    classification: 'material-gate-stop',
    reason: `Tệp \`${candidateFilePath}\` nằm ngoài phạm vi \`WRITE\` và chưa có bằng chứng dependency trực tiếp an toàn.`,
  };
}

/* ── Two-Attempt Repair-Loop Guard (`Section 10`) ───────────────────────────── */

export interface RepairAttemptRecord {
  readonly attemptNumber: number;
  readonly hypothesis: string;
  readonly changeSummary: string;
  readonly passed: boolean;
  readonly falsifiedClaim?: string;
}

export class RepairAttemptTracker {
  private readonly attempts: RepairAttemptRecord[] = [];

  recordAttempt(record: Omit<RepairAttemptRecord, 'attemptNumber'>): {
    readonly attemptNumber: number;
    readonly mustStopAndEscalate: boolean;
    readonly transitionMessage?: string;
  } {
    // Reject duplicate unchanged hypothesis on Attempt 2 (`Section 10`).
    if (
      this.attempts.length === 1 &&
      !this.attempts[0]!.passed &&
      this.attempts[0]!.hypothesis.trim().toLowerCase() === record.hypothesis.trim().toLowerCase()
    ) {
      this.attempts.push({ ...record, attemptNumber: 2, passed: false });
      return {
        attemptNumber: 2,
        mustStopAndEscalate: true,
        transitionMessage:
          'DỪNG CHỐNG VÒNG LẶP: Vòng 2 lặp lại cùng giả thuyết đã bị bác bỏ ở Vòng 1. Dừng vá chồng vá và đánh giá lại nguyên nhân gốc.',
      };
    }

    const attemptNumber = this.attempts.length + 1;
    this.attempts.push({ ...record, attemptNumber });

    if (!record.passed && attemptNumber >= 2) {
      return {
        attemptNumber,
        mustStopAndEscalate: true,
        transitionMessage:
          'TRANSITION REQUIRED: <TASK | C4 | MODEL | R3 | Hai vòng sửa liên tiếp chưa đạt PASS | Giữ nguyên evidence + test fail | Cần rà soát lại hypothesis/scope>',
      };
    }

    return {
      attemptNumber,
      mustStopAndEscalate: false,
    };
  }

  get failedCount(): number {
    return this.attempts.filter((a) => !a.passed).length;
  }

  get history(): readonly RepairAttemptRecord[] {
    return this.attempts;
  }
}

/* ── Question Bundling (`GLOBAL_RULES.md` 0.4 — Max 3 Questions w/ Defaults) ── */

export interface ClarifyingQuestionItem {
  readonly question: string;
  readonly recommendedDefault: string;
}

export function formatBundledQuestions(
  items: readonly ClarifyingQuestionItem[],
  header = 'Cần xác nhận trước khi tiếp tục (tối đa 3 câu hỏi, kèm mặc định đề xuất):',
): string {
  const bounded = items.slice(0, 3);
  if (bounded.length === 0) return '';
  return [
    header,
    ...bounded.map(
      (item, idx) =>
        `${idx + 1}. ${item.question.trim()} *(Mặc định đề xuất: ${item.recommendedDefault.trim()})*`,
    ),
  ].join('\n');
}

/* ── Three-Tier Vietnamese Handoff Formatters (`Sections 14, 17.12` & `Sec 16`) */

export function formatCompactT0T1Handoff(input: {
  readonly result: 'PASS' | 'FAIL' | 'BLOCKED';
  readonly rootCause: string;
  readonly changes: string;
  readonly verify: string;
  readonly risks?: string;
}): string {
  return redactSecrets(
    [
      `RESULT: ${input.result}`,
      `ROOT CAUSE: ${input.rootCause}`,
      `CHANGES: ${input.changes}`,
      `VERIFY: ${input.verify}`,
      `RISKS: ${input.risks ?? 'None'}`,
    ].join('\n'),
  );
}

export function formatStandardT2PlusHandoff(input: {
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
}): string {
  return redactSecrets(
    [
      `TASK RESULT: ${input.taskResult}`,
      `HYPOTHESIS: ${input.hypothesis}`,
      `ROOT CAUSE: ${input.rootCause}`,
      `EVIDENCE: ${input.evidence}`,
      `CHANGES: ${input.changes}`,
      `VERIFICATION: ${input.verification}`,
      `SCOPE: ${input.scope ?? 'OK'}`,
      `DEVIATION FROM WEB: ${input.deviationFromWeb ?? 'None'}`,
      `RISKS: ${input.risks ?? 'None'}`,
      `REAL-WORLD TEST: ${input.realWorldTest ?? 'Not required'}`,
      `OUT-OF-SCOPE: ${input.outOfScope ?? 'None'}`,
    ].join('\n'),
  );
}

export function formatFeatureBuildHandoff(input: {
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
}): string {
  return redactSecrets(
    [
      `TASK RESULT: ${input.taskResult}`,
      `SPEC VERSION: ${input.specVersion}`,
      `SPEC HASH: ${input.specHash}`,
      `BASE GIT COMMIT: ${input.baseGitCommit}`,
      `HYPOTHESIS: ${input.hypothesis ?? 'NOT APPLICABLE'}`,
      `ROOT CAUSE: ${input.rootCause}`,
      `EVIDENCE: ${input.evidence}`,
      `IMPLEMENTATION: ${input.implementation}`,
      `CHANGES: ${input.changes}`,
      `TEST RESULTS: ${input.testResults}`,
      'ACCEPTANCE MATRIX:',
      input.acceptanceMatrixMarkdown.trim(),
      `SCOPE: ${input.scope ?? 'OK'}`,
      `SPEC DEVIATION: ${input.specDeviation ?? 'NONE'}`,
      `RISKS: ${input.risks ?? 'None'}`,
      `REAL-WORLD TEST: ${input.realWorldTest ?? 'NOT REQUIRED'}`,
    ].join('\n'),
  );
}

export function formatTwoBranchASection16Handoff(input: {
  readonly headBefore: string;
  readonly commitHash: string;
  readonly commitMessageVi: string;
  readonly changedFiles: readonly string[];
  readonly staticChecksOutput: string;
  readonly notes?: string;
}): string {
  return redactSecrets(
    [
      'TASK RESULT: PASS (CODE IMPLEMENTED — STATIC CHECKS ONLY)',
      `BASE HEAD: ${input.headBefore}`,
      `BRANCH A COMMIT: ${input.commitHash} — ${input.commitMessageVi} (CHƯA PUSH)`,
      `CHANGES (SECTION 6 LOCKED): ${input.changedFiles.join(', ')}`,
      `STATIC CHECKS (SECTION 15): ${input.staticChecksOutput}`,
      'VERIFICATION: NOT RUN BY BRANCH A',
      'REAL-WORLD TEST: PENDING INDEPENDENT TEST (BRANCH B)',
      `NOTES: ${input.notes ?? 'None'}`,
      '',
      'NHÁNH A ĐÃ HOÀN TẤT VÀ DỪNG TẠI ĐÂY. Vui lòng chuyển sang **Model Kiểm thử độc lập (Nhánh B)** ngay trong cuộc hội thoại này để chạy kiểm thử thực tế.',
    ].join('\n'),
  );
}

/* ── Shared Coding Engine Turn Envelope Builder ─────────────────────────────── */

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
export function buildSharedCodingTurnPrompt(input: SharedCodingTurnEnvelopeInput): string {
  const { classification } = input;
  const skillGateLine =
    classification.tier === 'T0' || classification.tier === 'T1'
      ? '- Fast-Path `T0–T1` (`Level 1 — Lightweight`): Áp dụng Ponytail minimal-diff + quy tắc an toàn 0.5/0.6; bỏ qua Graphify preflight và tra cứu `uipro` nặng; xuất Handoff 5 dòng tiếng Việt khi hoàn tất.'
      : `- Bắt buộc nạp skill \`lean-adaptive-coding\` (và đọc mô-đun tham chiếu: ${classification.adaptivePlan.requiredSkillReferences.map((r) => `\`${r}\``).join(', ')}) trước khi sửa mã nguồn sản xuất.`;

  const graphifyLine = classification.adaptivePlan.enableGraphifyQueryFirst
    ? `- Layer C Graphify Query-First: Ưu tiên \`mcp__graphify__*\` (truyền \`project_path: "${input.workingDirectory}"\`) hoặc \`D:\\AI-Global\\bin\\graphify.exe\` (\`--code-only\`). ${classification.adaptivePlan.enableGraphifyImpactAnalysis ? 'Chạy `graphify affected "<symbol>"` trước khi đổi hàm/class dùng chung. ' : ''}Tuyệt đối không tự tạo \`.graphifyignore\` và luôn đọc code thật trước khi sửa.`
    : '- Layer C Navigation: Đọc trực tiếp file trên execution path và dùng `grep`/`glob` phạm vi hẹp (bỏ qua preflight Graphify).';

  const branchDirective =
    classification.twoBranchMode === 'BRANCH_A'
      ? [
          '### CHẾ ĐỘ PROMPT 2 NHÁNH — NHÁNH A (MODEL TRIỂN KHAI — 15 BƯỚC BẮT BUỘC)',
          '- Kiểm tra `git rev-parse HEAD` & `git status --porcelain` trước khi sửa.',
          '- Khóa cứng phạm vi Mục 6 (`WRITE`/`NEW`) — TUYỆT ĐỐI KHÔNG mở rộng ra ngoài Mục 6 (nếu bắt buộc vượt phạm vi thì DỪNG ngay theo Mục 19).',
          '- Viết file unit test mới theo yêu cầu nhưng **KHÔNG chạy** unit/integration/UI test, emulator, dev server, build hay benchmark.',
          '- Chỉ chạy **static checks** quy định tại Mục 15.',
          '- Tạo đúng **01 Git commit tiếng Việt 100%** theo Mục 18 (`git add` tường minh từng file thuộc Mục 6, **TUYỆT ĐỐI KHÔNG `git push`**).',
          '- Xuất đúng mẫu Handoff Mục 16 (`TASK RESULT: PASS (CODE IMPLEMENTED — STATIC CHECKS ONLY)`, `VERIFICATION: NOT RUN BY BRANCH A`, `REAL-WORLD TEST: PENDING INDEPENDENT TEST (BRANCH B)`) rồi **DỪNG HOÀN TOÀN** để chuyển sang Nhánh B.',
        ].join('\n')
      : classification.twoBranchMode === 'BRANCH_B'
        ? [
            '### CHẾ ĐỘ PROMPT 2 NHÁNH — NHÁNH B (MODEL KIỂM THỬ ĐỘC LẬP — 10 BƯỚC BẮT BUỘC)',
            '- Đọc Handoff Nhánh A + `git diff` / `git show --stat HEAD`.',
            '- **TUYỆT ĐỐI KHÔNG** sửa đổi mã nguồn implementation sản xuất và không tự vá lỗi.',
            '- Bổ sung test độc lập nếu thiếu độ phủ và **trực tiếp chạy toàn bộ lệnh kiểm thử/build** tại Mục 14.',
            '- Phân loại mọi phát hiện theo `CRITICAL` / `HIGH` / `MEDIUM` / `LOW` kèm `file:dòng` và bằng chứng tái hiện; nếu có lỗi cần sửa code sản xuất thì **DỪNG** và yêu cầu phê duyệt prompt sửa lỗi riêng.',
          ].join('\n')
        : [
            '### QUY TRÌNH KIỂM CHỨNG & DIFF GATE TIÊU CHUẨN',
            '- Kiểm tra `git status` + diff hiện có để không ghi đè thay đổi của người dùng.',
            classification.externalHypothesisDetected
              ? '- Có giả thuyết bên ngoài: bắt buộc xác minh độc lập và ghi rõ `HYPOTHESIS: CONFIRMED | PARTIAL | REJECTED` kèm bằng chứng trước khi sửa.'
              : '- Xác định rõ Expected vs Actual behavior và điểm lệch đầu tiên trên execution path.',
            '- Sửa diff nhỏ nhất đúng nơi gây lỗi/đúng điểm tích hợp kiến trúc; tuân thủ `READ / WRITE / LOCKED`.',
            '- Chạy kiểm chứng theo rủi ro: `reproduce/target test -> affected build -> risk-based regression` và qua Diff Gate trước khi kết luận `PASS`.',
            '- Giới hạn tối đa 2 vòng sửa (1 hypothesis -> 1 change set -> 1 verify); nếu cần hỏi người dùng thì gộp tối đa 3 câu trong 1 lượt kèm mặc định đề xuất.',
          ].join('\n');

  return [
    `[LEAN ADAPTIVE WORKFLOW DISPATCH — ${input.workflow.toUpperCase()}]`,
    `- Dự án: \`${input.projectId}\` | Thư mục gốc: \`${input.workingDirectory}\` | Đã khởi tạo Blueprint: \`${input.isInitializedProject ? 'có' : 'không'}\``,
    `- Phân loại rủi ro: \`${classification.tier} / ${classification.capability} / ${classification.reasoning}\` | Ngữ cảnh: \`${classification.adaptivePlan.label}\`${classification.requiresProductionGate ? ' | `PRODUCTION GATE ACTIVE (TASK PASS != GO PRODUCTION)`' : ''}`,
    skillGateLine,
    graphifyLine,
    ...(input.extraDirectives ?? []).map((d) => `- ${d}`),
    '',
    branchDirective,
    '',
    `### ${input.specificationTitle}`,
    input.specificationBody.trim(),
  ].join('\n');
}

/* ── Assistant Final Handoff Outcome Parser (for Auto-Sync & State Machine) ── */

export function parseExecutionOutcomeFromAssistantText(assistantText: string): {
  readonly settled: boolean;
  readonly result?: 'PASS' | 'FAIL' | 'BLOCKED';
  readonly isBranchAStaticOnly: boolean;
  readonly pendingUserVerification: boolean;
} {
  const lf = normalizeLf(assistantText);

  if (/TASK RESULT:\s*PASS\s*\(CODE IMPLEMENTED\s*[—–-]\s*STATIC CHECKS ONLY\)/i.test(lf) ||
      /VERIFICATION:\s*NOT RUN BY BRANCH A/i.test(lf)) {
    return {
      settled: true,
      result: 'PASS',
      isBranchAStaticOnly: true,
      pendingUserVerification: true,
    };
  }

  const match = /^(?:TASK\s+)?RESULT:\s*(PASS|FAIL|BLOCKED)\b/im.exec(lf);
  if (!match?.[1]) {
    return {
      settled: false,
      isBranchAStaticOnly: false,
      pendingUserVerification: false,
    };
  }

  const verdict = match[1].toUpperCase() as 'PASS' | 'FAIL' | 'BLOCKED';
  const pendingUserVerification = /REAL-WORLD TEST:\s*PENDING USER VERIFICATION/i.test(lf);
  return {
    settled: true,
    result: verdict,
    isBranchAStaticOnly: false,
    pendingUserVerification,
  };
}
