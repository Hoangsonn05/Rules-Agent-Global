/**
 * Feature Build Engine (`/xay-dung <ID>`, alias `/feature-build <ID>`) — Section 7.2
 *
 * Enforces:
 * - Fresh on-disk `.dsh/project/features/<ID>.md` authority (never stale chat summaries).
 * - Automatic `RESEARCHED -> REVIEW` detection when on-disk `.md` hash differs from
 *   `researchedSpecHash`.
 * - State machine validation (`RESEARCHED | REVIEW | FAIL | BLOCKED | INTERRUPTED` -> `BUILDING`,
 *   and `PASS -> BUILDING` only when spec hash changed + `--rebuild` confirmed).
 * - Pre-build blocking `OPEN QUESTIONS` check (bundles max 3 Vietnamese questions with defaults).
 * - Cancellation / abort recovery (`BUILDING -> INTERRUPTED`, never stuck in `BUILDING`).
 * - Complete 22-step build & verification dispatch through `SharedCodingEngine`.
 */

import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  FEATURES_REL_DIR,
  MASTER_BLUEPRINT_FILENAME,
  canStartFeatureBuild,
  computeLfSha256,
  inspectRepositoryFacts,
  normalizeLf,
  readProjectIndex,
  reconcileDiskFeatures,
  resolveRepositoryRoot,
  stripEmbeddedSpecHashLine,
  writeProjectIndex,
} from '../project-context-manager.js';
import {
  buildSharedCodingTurnPrompt,
  classifyCodingTask,
  formatBundledQuestions,
} from '../shared-coding-engine.js';
import type { FeatureStatus, TaskTier } from '../types.js';

export interface ParsedFeatureBuildArgs {
  readonly ok: boolean;
  readonly featureId?: string;
  readonly rebuildConfirmed: boolean;
  readonly extraNotes: string;
  readonly error?: string;
}

export function parseFeatureBuildInput(rawInput: string): ParsedFeatureBuildArgs {
  let text = normalizeLf(rawInput).trim();
  let rebuildConfirmed = false;

  if (/(?:^|\s)--rebuild(?=\s|$)/i.test(text)) {
    rebuildConfirmed = true;
    text = text.replace(/(?:^|\s)--rebuild(?=\s|$)/gi, ' ').trim();
  }

  if (text.length === 0) {
    return {
      ok: false,
      rebuildConfirmed,
      extraNotes: '',
      error: 'Thiếu mã tính năng. Cú pháp: `/xay-dung <FEATURE-ID>` (ví dụ: `/xay-dung ACCOUNT-01`).',
    };
  }

  const match = /^\[?([A-Za-z][A-Za-z0-9]*(?:[-_][A-Za-z0-9]+)*)\]?(?:\s+([\s\S]*))?$/.exec(text);
  if (!match?.[1]) {
    return {
      ok: false,
      rebuildConfirmed,
      extraNotes: '',
      error: `Mã tính năng không hợp lệ trong \`${text.slice(0, 40)}\`. Cú pháp: \`/xay-dung <FEATURE-ID>\`.`,
    };
  }

  return {
    ok: true,
    featureId: match[1].toUpperCase().replace(/_/g, '-'),
    rebuildConfirmed,
    extraNotes: (match[2] ?? '').trim(),
  };
}

export function validateFeatureSpecRequiredSections(specMarkdown: string): {
  readonly valid: boolean;
  readonly missingSections: readonly string[];
  readonly unresolvedOpenQuestions: readonly string[];
} {
  const lf = normalizeLf(specMarkdown);
  const requiredChecks: ReadonlyArray<{ label: string; pattern: RegExp }> = [
    { label: 'Section 1 (Objective)', pattern: /^##\s+1\.\s+/m },
    { label: 'Section 2 (Scope & Files)', pattern: /^##\s+2\.\s+/m },
    { label: 'Section 3 (Business Logic)', pattern: /^##\s+3\.\s+/m },
    { label: 'Section 4 (Constraints & Error Handling)', pattern: /^##\s+4\.\s+/m },
    { label: 'Section 5 (Definition of Done & Acceptance Matrix)', pattern: /^##\s+5\.\s+/m },
    { label: 'Section 6 (Architecture Evidence & Assumptions)', pattern: /^##\s+6\.\s+/m },
    { label: 'Section 7 (Implementation Risks)', pattern: /^##\s+7\.\s+/m },
  ];

  const missingSections = requiredChecks
    .filter((check) => !check.pattern.test(lf))
    .map((check) => check.label);

  // Inspect `OPEN QUESTIONS` block for unresolved blocking items.
  const unresolvedOpenQuestions: string[] = [];
  const openQMatch = /OPEN QUESTIONS:\**\s*([^\n]*)(?:\n((?:\s*[-*\d].*\n?)*))?/i.exec(lf);
  if (openQMatch) {
    const inlinePart = (openQMatch[1] ?? '').replace(/`/g, '').trim();
    const listPart = (openQMatch[2] ?? '').trim();
    const isCleanNone =
      inlinePart === '' ||
      /^(?:none|không|không có|n\/a|đã giải quyết|resolved)\.?$/i.test(inlinePart);

    if (!isCleanNone && !inlinePart.startsWith('*(')) {
      unresolvedOpenQuestions.push(inlinePart);
    }
    if (listPart.length > 0) {
      for (const line of listPart.split('\n')) {
        const cleaned = line.replace(/^\s*(?:[-*+]|\d+[.)])\s*/, '').trim();
        if (cleaned.length > 0 && !/^(?:none|không)\b/i.test(cleaned)) {
          unresolvedOpenQuestions.push(cleaned);
        }
      }
    }
  }

  return {
    valid: missingSections.length === 0,
    missingSections,
    unresolvedOpenQuestions,
  };
}

async function exists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

export interface PrepareFeatureBuildOutcome {
  readonly ok: boolean;
  readonly errorText?: string;
  readonly blockedQuestionsText?: string;
  readonly featureId?: string;
  readonly previousStatus?: FeatureStatus;
  readonly turnPrompt?: string;
  readonly markInterrupted?: () => Promise<void>;
  readonly settleOutcome?: (status: FeatureStatus, verificationRef?: string, notes?: string) => Promise<void>;
}

export async function prepareFeatureBuildWorkflow(
  workingDirectory: string,
  rawInput: string,
): Promise<PrepareFeatureBuildOutcome> {
  const parsedArgs = parseFeatureBuildInput(rawInput);
  if (!parsedArgs.ok || !parsedArgs.featureId) {
    return {
      ok: false,
      errorText: parsedArgs.error ?? 'Đầu vào `/xay-dung` không hợp lệ.',
    };
  }

  const featureId = parsedArgs.featureId;
  const resolution = await resolveRepositoryRoot(workingDirectory);
  if (resolution.kind === 'multi-repo-container') {
    return {
      ok: false,
      errorText: `Không thể chạy \`/xay-dung\` tại thư mục cha chứa nhiều Git repo (\`${resolution.containerDir}\`). Hãy chọn một repo cụ thể.`,
    };
  }

  const { rootDir, projectId, repoName, headCommit } = resolution;
  const specAbsPath = join(rootDir, FEATURES_REL_DIR, `${featureId}.md`);
  if (!(await exists(specAbsPath))) {
    return {
      ok: false,
      errorText: `Không tìm thấy file đặc tả \`.dsh/project/features/${featureId}.md\`. Hãy chạy \`/nghien-cuu ${featureId}: <yêu cầu>\` trước hoặc dùng \`/thuc-thi\` nếu muốn thực thi prompt trực tiếp.`,
    };
  }

  // Always read the newest saved `.md` directly from disk!
  const diskSpecRaw = await readFile(specAbsPath, 'utf8');
  const currentDiskHash = computeLfSha256(stripEmbeddedSpecHashLine(diskSpecRaw));

  let indexDoc = await readProjectIndex(rootDir);
  if (indexDoc === null) {
    const nowIso = new Date().toISOString();
    indexDoc = {
      schemaVersion: '3.1.0',
      projectId,
      repoName,
      rootPath: rootDir,
      isGitRepo: resolution.kind === 'git',
      blueprintVersion: 1,
      staticPrefixHash: '',
      lastSyncCheckpoint: headCommit ?? 'UNCOMMITTED',
      lastGitCommit: headCommit,
      lastVerifiedSyncAt: nowIso,
      features: {},
    };
  }

  const reconciled = await reconcileDiskFeatures(rootDir, indexDoc);
  indexDoc = reconciled.updatedIndex;
  const entry = indexDoc.features[featureId];
  if (!entry) {
    return {
      ok: false,
      errorText: `Không thể nạp metadata cho tính năng \`${featureId}\` từ \`.dsh/project/index.json\`.`,
    };
  }

  // Persist `RESEARCHED -> REVIEW` transition immediately if the user edited the spec on disk.
  if (reconciled.changedFeatureIds.includes(featureId)) {
    await writeProjectIndex(rootDir, indexDoc);
  }

  const gate = canStartFeatureBuild(entry, currentDiskHash, parsedArgs.rebuildConfirmed);
  if (!gate.allowed) {
    return {
      ok: false,
      errorText: gate.reason ?? `Không thể chạy \`/xay-dung ${featureId}\` từ trạng thái \`${entry.status}\`.`,
    };
  }

  const sectionValidation = validateFeatureSpecRequiredSections(diskSpecRaw);
  if (!sectionValidation.valid) {
    return {
      ok: false,
      errorText: `Đặc tả \`.dsh/project/features/${featureId}.md\` thiếu các mục bắt buộc: ${sectionValidation.missingSections.join(', ')}. Vui lòng bổ sung trước khi chạy \`/xay-dung\`.`,
    };
  }

  if (sectionValidation.unresolvedOpenQuestions.length > 0) {
    const blockedIndex = {
      ...indexDoc,
      features: {
        ...indexDoc.features,
        [featureId]: {
          ...entry,
          status: 'BLOCKED' as const,
          updatedAt: new Date().toISOString(),
          notes: 'Đang chờ giải quyết OPEN QUESTIONS trong đặc tả trước khi build.',
        },
      },
    };
    await writeProjectIndex(rootDir, blockedIndex);

    const bundled = formatBundledQuestions(
      sectionValidation.unresolvedOpenQuestions.map((q) => ({
        question: q,
        recommendedDefault: 'Giữ phương án an toàn tương thích ngược với contract hiện tại và cập nhật OPEN QUESTIONS -> None',
      })),
      `DỪNG TRƯỚC KHI BUILD (\`BLOCKED\`): Đặc tả \`${featureId}\` còn câu hỏi mở (\`OPEN QUESTIONS\`) chưa chốt:`,
    );
    return {
      ok: false,
      featureId,
      blockedQuestionsText: `${bundled}\n\nHãy cập nhật câu trả lời vào \`.dsh/project/features/${featureId}.md\` (hoặc đổi \`OPEN QUESTIONS: None\`) rồi chạy lại \`/xay-dung ${featureId}\`.`,
    };
  }

  // Transition state to `BUILDING` on disk before dispatching to the Agent.
  const buildingEntry = {
    ...entry,
    specHash: currentDiskHash,
    status: 'BUILDING' as const,
    updatedAt: new Date().toISOString(),
  };
  await writeProjectIndex(rootDir, {
    ...indexDoc,
    features: {
      ...indexDoc.features,
      [featureId]: buildingEntry,
    },
  });

  const updateFeatureStatusOnDisk = async (
    nextStatus: FeatureStatus,
    verificationRef?: string,
    notes?: string,
  ): Promise<void> => {
    const latest = await readProjectIndex(rootDir);
    if (!latest) return;
    const cur = latest.features[featureId];
    if (!cur) return;
    await writeProjectIndex(rootDir, {
      ...latest,
      features: {
        ...latest.features,
        [featureId]: {
          ...cur,
          status: nextStatus,
          ...(nextStatus === 'PASS' ? { builtSpecHash: cur.specHash } : {}),
          lastVerificationRef: verificationRef ?? cur.lastVerificationRef,
          notes: notes ?? cur.notes,
          updatedAt: new Date().toISOString(),
        },
      },
    });
  };

  const markInterrupted = async (): Promise<void> => {
    const latest = await readProjectIndex(rootDir);
    if (latest?.features[featureId]?.status === 'BUILDING') {
      await updateFeatureStatusOnDisk(
        'INTERRUPTED',
        undefined,
        'Lượt chạy `/xay-dung` bị hủy hoặc ngắt giữa chừng; sẵn sàng chạy lại an toàn.',
      );
    }
  };

  const facts = await inspectRepositoryFacts(rootDir);
  const isInitialized = await exists(join(rootDir, MASTER_BLUEPRINT_FILENAME));
  const explicitTierMatch = /^RISK TIER:\s*(T[0-4])\s*$/m.exec(normalizeLf(diskSpecRaw));
  const explicitTier = explicitTierMatch?.[1] as TaskTier | undefined;

  const classification = classifyCodingTask(diskSpecRaw, {
    workflow: 'feature-build',
    codeFileCount: facts.codeFileCount,
    explicitTier,
    targetPathAlreadyKnown: true,
  });

  const extraDirectives = [
    `Thực thi quy trình **22 bước Feature Build** (Mục 17.6–17.12) cho tính năng \`${featureId}\` từ bản đặc tả mới nhất trên đĩa (trạng thái trước build: \`${gate.effectiveStatus}\`, LF-SHA256: \`${currentDiskHash}\`, Spec Version: \`${entry.specVersion}\`, Git HEAD hiện tại: \`${headCommit ?? 'UNCOMMITTED'}\`).`,
    'Đối chiếu toàn bộ file/symbol/contract trong đặc tả với mã nguồn hiện tại trên đĩa trước khi sửa; nếu phát hiện `MATERIAL SPEC DEVIATION` (lệch public API, DB schema, auth, hoặc `LOCKED`), **DỪNG NGAY** và hỏi tối đa 3 câu kèm mặc định đề xuất.',
    'Xuất báo cáo bàn giao đúng mẫu **Section 17.12 Handoff Contract** (bao gồm `TASK RESULT: PASS | FAIL | BLOCKED`, `SPEC VERSION`, `SPEC HASH`, `BASE GIT COMMIT`, `ACCEPTANCE MATRIX` và `SPEC DEVIATION`). Không tự đánh dấu hoàn thành Dynamic State nếu chưa đạt `PASS`.',
    ...(parsedArgs.extraNotes ? [`Ghi chú bổ sung từ người dùng: ${parsedArgs.extraNotes}`] : []),
  ];

  const turnPrompt = buildSharedCodingTurnPrompt({
    workflow: 'feature-build',
    workingDirectory: rootDir,
    projectId: indexDoc.projectId,
    isInitializedProject: isInitialized,
    classification,
    specificationTitle: `Đặc tả trên đĩa (\`.dsh/project/features/${featureId}.md\`, hash \`${currentDiskHash.slice(0, 12)}...\`):`,
    specificationBody: diskSpecRaw,
    extraDirectives,
  });

  return {
    ok: true,
    featureId,
    previousStatus: gate.effectiveStatus,
    turnPrompt,
    markInterrupted,
    settleOutcome: updateFeatureStatusOnDisk,
  };
}
