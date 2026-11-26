/**
 * Bug Fix Engine (`/sua-loi`, alias `/bug-fix`) — Section 7.3
 *
 * Enforces:
 * - Fast path for localized `T0–T1` defects (5-line Vietnamese handoff).
 * - Hypothesis + falsification criteria + risk-based regression for `T2+`.
 * - Security & Production Gates for `T3–T4`.
 * - Mandatory independent external hypothesis verification (`HYPOTHESIS: CONFIRMED | PARTIAL | REJECTED`).
 * - Two-attempt repair-loop ceiling (`Section 10`).
 * - Never creates `.dsh/project/features/<ID>.md` specs and never requires prior `/khoi-tao-du-an`.
 * - Powered by the exact same `SharedCodingEngine` as Feature Build and Direct Execution.
 */

import { access } from 'node:fs/promises';
import { join } from 'node:path';
import {
  MASTER_BLUEPRINT_FILENAME,
  PROJECT_INDEX_REL_PATH,
  inspectRepositoryFacts,
  normalizeLf,
  resolveRepositoryRoot,
} from '../project-context-manager.js';
import { buildSharedCodingTurnPrompt, classifyCodingTask } from '../shared-coding-engine.js';

async function exists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

export interface PrepareBugFixOutcome {
  readonly ok: boolean;
  readonly errorText?: string;
  readonly turnPrompt?: string;
}

export async function prepareBugFixWorkflow(
  workingDirectory: string,
  rawInput: string,
  failedRepairAttempts = 0,
): Promise<PrepareBugFixOutcome> {
  const defectDescription = normalizeLf(rawInput).trim();
  if (defectDescription.length === 0) {
    return {
      ok: false,
      errorText:
        'Thiếu mô tả lỗi hoặc stack trace. Cú pháp: `/sua-loi <triệu chứng lỗi / log / giả thuyết cần kiểm chứng>`.',
    };
  }

  const resolution = await resolveRepositoryRoot(workingDirectory);
  if (resolution.kind === 'multi-repo-container') {
    return {
      ok: false,
      errorText: `Không thể chạy \`/sua-loi\` tại thư mục cha chứa nhiều Git repo (\`${resolution.containerDir}\`). Hãy chuyển vào đúng repo gặp lỗi.`,
    };
  }

  const { rootDir, projectId } = resolution;
  const facts = await inspectRepositoryFacts(rootDir);
  const isInitialized =
    (await exists(join(rootDir, MASTER_BLUEPRINT_FILENAME))) &&
    (await exists(join(rootDir, PROJECT_INDEX_REL_PATH)));

  const classification = classifyCodingTask(defectDescription, {
    workflow: 'bug-fix',
    codeFileCount: facts.codeFileCount,
    failedRepairAttempts,
  });

  const extraDirectives: string[] = [
    'Quy trình Bug Fix (`/sua-loi`): **TUYỆT ĐỐI KHÔNG** tạo file đặc tả trong `.dsh/project/features/` cho tác vụ sửa lỗi thông thường và không sửa các module ổn định không liên quan.',
    classification.tier === 'T0' || classification.tier === 'T1'
      ? 'Áp dụng Fast-Path `T0–T1`: khoanh vùng trực tiếp điểm lỗi cục bộ, sửa diff nhỏ nhất, chạy target test/typecheck và bàn giao Handoff 5 dòng tiếng Việt (`RESULT / ROOT CAUSE / CHANGES / VERIFY / RISKS`).'
      : 'Áp dụng RCA `T2+`: tái hiện hoặc chứng minh hành vi sai bằng bằng chứng cụ thể, trace đến điểm lệch đầu tiên, chốt 1 giả thuyết chính kèm **tiêu chí bác bỏ (falsification criteria)**, chạy `target test -> affected build -> risk-based regression`, và bàn giao Handoff cấu trúc Mục 14.',
  ];

  const turnPrompt = buildSharedCodingTurnPrompt({
    workflow: 'bug-fix',
    workingDirectory: rootDir,
    projectId,
    isInitializedProject: isInitialized,
    classification,
    specificationTitle: 'Báo cáo lỗi / Triệu chứng / Giả thuyết đầu vào cần kiểm chứng:',
    specificationBody: defectDescription,
    extraDirectives,
  });

  return {
    ok: true,
    turnPrompt,
  };
}
