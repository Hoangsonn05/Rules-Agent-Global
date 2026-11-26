/**
 * Direct Execution Engine (`/thuc-thi`, alias `/execute-task`) — Section 7.4 (MANDATORY)
 *
 * Capabilities:
 * - Accepts structured prompts (`TASK / GOAL / EVIDENCE / SCOPE / VERIFY / CONSTRAINTS`),
 *   Two-Branch Prompts (`GLOBAL_RULES.md` Section 7 — Nhánh A / Nhánh B), and
 *   unstructured multi-paragraph natural-language coding prompts without forcing
 *   schema conversion.
 * - Never invokes `/nghien-cuu`, never creates Feature `.md` files, never requires
 *   `prompt-template.md`, and never requires prior `/khoi-tao-du-an`.
 * - Enforces Two-Branch Nhánh A (strict Section 6 `WRITE`/`NEW` lock, static checks only,
 *   Vietnamese commit without `git push`, exact Section 16 Handoff with
 *   `VERIFICATION: NOT RUN BY BRANCH A`, clean stop without false `FAIL`, zero premature
 *   auto-sync completion) and Nhánh B (read-only production implementation source,
 *   independent QA test execution, `CRITICAL/HIGH/MEDIUM/LOW` severity classification).
 * - Uses the exact same `SharedCodingEngine` as Feature Build and Bug Fix.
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
import {
  buildSharedCodingTurnPrompt,
  classifyCodingTask,
  type TaskClassification,
} from '../shared-coding-engine.js';
import type { TwoBranchMode } from '../types.js';

export type DirectPromptFormat = 'two-branch-a' | 'two-branch-b' | 'structured' | 'unstructured';

export function detectDirectPromptFormat(promptText: string): {
  readonly format: DirectPromptFormat;
  readonly twoBranchMode: TwoBranchMode;
} {
  const classification = classifyCodingTask(promptText, { workflow: 'direct-execution' });
  if (classification.twoBranchMode === 'BRANCH_A') {
    return { format: 'two-branch-a', twoBranchMode: 'BRANCH_A' };
  }
  if (classification.twoBranchMode === 'BRANCH_B') {
    return { format: 'two-branch-b', twoBranchMode: 'BRANCH_B' };
  }
  if (/^(?:TASK|GOAL|EVIDENCE|SCOPE|VERIFY|CONSTRAINTS)\s*:/m.test(normalizeLf(promptText))) {
    return { format: 'structured', twoBranchMode: 'NONE' };
  }
  return { format: 'unstructured', twoBranchMode: 'NONE' };
}

async function exists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

export interface PrepareDirectExecutionOutcome {
  readonly ok: boolean;
  readonly errorText?: string;
  readonly format?: DirectPromptFormat;
  readonly classification?: TaskClassification;
  readonly isInitializedProject?: boolean;
  readonly turnPrompt?: string;
}

export async function prepareDirectExecutionWorkflow(
  workingDirectory: string,
  rawInput: string,
): Promise<PrepareDirectExecutionOutcome> {
  const promptBody = normalizeLf(rawInput).trim();
  if (promptBody.length === 0) {
    return {
      ok: false,
      errorText:
        'Thiếu nội dung prompt cần thực thi. Cú pháp: `/thuc-thi <prompt có cấu trúc, tự do nhiều đoạn, hoặc Prompt 2 nhánh Nhánh A / Nhánh B>`.',
    };
  }

  const resolution = await resolveRepositoryRoot(workingDirectory);
  if (resolution.kind === 'multi-repo-container') {
    return {
      ok: false,
      errorText: `Không thể chạy \`/thuc-thi\` tại thư mục cha chứa nhiều Git repo (\`${resolution.containerDir}\`). Hãy chuyển vào đúng repo đích.`,
    };
  }

  const { rootDir, projectId } = resolution;
  const facts = await inspectRepositoryFacts(rootDir);
  const isInitialized =
    (await exists(join(rootDir, MASTER_BLUEPRINT_FILENAME))) &&
    (await exists(join(rootDir, PROJECT_INDEX_REL_PATH)));

  const { format } = detectDirectPromptFormat(promptBody);
  const hasExplicitFilePaths = /(?:^|[\s`'"])(?:src|lib|app|packages|tests?)\/[A-Za-z0-9_./-]+/.test(
    promptBody,
  );
  const classification = classifyCodingTask(promptBody, {
    workflow: 'direct-execution',
    codeFileCount: facts.codeFileCount,
    targetPathAlreadyKnown: hasExplicitFilePaths,
  });

  const extraDirectives: string[] = [
    `Chế độ Direct Execution (\`/thuc-thi\`, định dạng nhận diện: \`${format}\`): Thực thi trực tiếp yêu cầu bên dưới bằng Shared Coding Engine — **KHÔNG** gọi \`/nghien-cuu\`, **KHÔNG** tạo file \`.dsh/project/features/*.md\`, **KHÔNG** ép chuyển đổi định dạng prompt, và **KHÔNG** yêu cầu chạy \`/khoi-tao-du-an\` trước.`,
    isInitialized
      ? classification.twoBranchMode === 'BRANCH_A'
        ? 'Dự án đã khởi tạo Blueprint, nhưng đang ở **Nhánh A** (chờ kiểm thử độc lập Nhánh B) -> **KHÔNG** đánh dấu tính năng hoàn tất qua auto-sync cho đến khi Nhánh B xác nhận `PASS`.'
        : 'Dự án đã khởi tạo Blueprint -> chỉ đồng bộ Dynamic State khi thay đổi thực tế đạt `PASS` đã kiểm chứng.'
      : 'Dự án chưa khởi tạo Blueprint -> giữ nguyên trạng thái repo sạch (auto-sync là no-op tuyệt đối, không tự tạo `master-blueprint.md` hay `.dsh/project/index.json`).',
  ];

  const turnPrompt = buildSharedCodingTurnPrompt({
    workflow: 'direct-execution',
    workingDirectory: rootDir,
    projectId,
    isInitializedProject: isInitialized,
    classification,
    specificationTitle: 'Prompt thực thi trực tiếp (nguyên bản từ người dùng):',
    specificationBody: promptBody,
    extraDirectives,
  });

  return {
    ok: true,
    format,
    classification,
    isInitializedProject: isInitialized,
    turnPrompt,
  };
}
