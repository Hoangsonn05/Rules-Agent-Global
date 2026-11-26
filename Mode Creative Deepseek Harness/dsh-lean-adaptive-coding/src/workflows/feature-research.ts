/**
 * Feature Research Engine (`/nghien-cuu`, alias `/feature-research`) — Section 7.1
 *
 * Capabilities:
 * - Multi-feature Vietnamese & multiline input parser (recognizes uppercase Feature IDs
 *   at line starts and unambiguous `;` / `||` single-line ID delimiters; NEVER splits
 *   ordinary prose on commas `,`).
 * - Duplicate Feature ID detection within one request and user-edit protection on disk.
 * - Generates enriched 7-section `.dsh/project/features/<ID>.md` specifications with
 *   Section 17.3 metadata (`SPEC VERSION`, `SPEC HASH`, `BASE GIT COMMIT`, `RESEARCH STATUS: RESEARCHED`),
 *   `READ / WRITE / LOCKED`, `VERIFIED / INFERRED / ASSUMPTION / OPEN QUESTIONS`, and `ACCEPTANCE MATRIX`.
 * - Registers initial `RESEARCHED` status in `.dsh/project/index.json` without modifying
 *   production source code and NEVER auto-starts implementation.
 */

import { access, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  FEATURES_REL_DIR,
  computeLfSha256,
  inspectRepositoryFacts,
  normalizeLf,
  readProjectIndex,
  redactSecrets,
  resolveRepositoryRoot,
  stripEmbeddedSpecHashLine,
  writeProjectIndex,
} from '../project-context-manager.js';
import { classifyCodingTask } from '../shared-coding-engine.js';
import type { ProjectIndexDocument, ProjectIndexFeatureEntry, TaskTier } from '../types.js';

export interface ParsedFeatureResearchItem {
  readonly id: string;
  readonly rawRequirement: string;
}

export interface FeatureResearchParseResult {
  readonly ok: boolean;
  readonly overwriteConfirmed: boolean;
  readonly items: readonly ParsedFeatureResearchItem[];
  readonly duplicateIds: readonly string[];
  readonly error?: string;
}

const FEATURE_LINE_START_PATTERN =
  /^\s*(?:[-*+]|\d+[.)])?\s*\[?([A-Z][A-Z0-9]*(?:[-_][A-Z0-9]+)+)\]?\s*(?::|—|–|-\s+)\s*(.*)$/;

const SINGLE_LINE_MULTI_DELIMITER =
  /\s*(?:;\s+|\|\|\s+)(?=\[?[A-Z][A-Z0-9]*(?:[-_][A-Z0-9]+)+\]?\s*(?::|—|–|-\s+))/g;

/**
 * Parse single-feature or multi-feature Vietnamese/multiline `/nghien-cuu` input.
 * Never splits ordinary descriptions on commas (`,`).
 */
export function parseFeatureResearchInput(rawInput: string): FeatureResearchParseResult {
  let cleaned = normalizeLf(rawInput).trim();
  let overwriteConfirmed = false;

  if (/(?:^|\s)--overwrite(?=\s|$)/i.test(cleaned)) {
    overwriteConfirmed = true;
    cleaned = cleaned.replace(/(?:^|\s)--overwrite(?=\s|$)/gi, ' ').trim();
  }

  if (cleaned.length === 0) {
    return {
      ok: false,
      overwriteConfirmed,
      items: [],
      duplicateIds: [],
      error:
        'Thiếu nội dung tính năng cần nghiên cứu. Cú pháp: `/nghien-cuu <FEATURE-ID>: <mô tả yêu cầu>` (hỗ trợ nhiều dòng hoặc nhiều Feature ID).',
    };
  }

  // Expand unambiguous single-line `; ID:` or `|| ID:` delimiters into separate lines
  // while leaving commas `,` inside Vietnamese sentences 100% untouched.
  const expandedLines = cleaned
    .split('\n')
    .flatMap((line) => line.split(SINGLE_LINE_MULTI_DELIMITER));

  const parsedItems: Array<{ id: string; lines: string[] }> = [];
  const preambleLines: string[] = [];

  for (const line of expandedLines) {
    const match = FEATURE_LINE_START_PATTERN.exec(line);
    if (match?.[1]) {
      const normalizedId = match[1].toUpperCase().replace(/_/g, '-');
      const rest = (match[2] ?? '').trim();
      parsedItems.push({
        id: normalizedId,
        lines: rest.length > 0 ? [rest] : [],
      });
    } else if (parsedItems.length > 0) {
      parsedItems[parsedItems.length - 1]!.lines.push(line);
    } else {
      preambleLines.push(line);
    }
  }

  if (parsedItems.length === 0) {
    // Single unnamed feature description -> mint deterministic `FEAT-01`.
    return {
      ok: true,
      overwriteConfirmed,
      items: [
        {
          id: 'FEAT-01',
          rawRequirement: cleaned,
        },
      ],
      duplicateIds: [],
    };
  }

  // Prepend any shared context lines above the first ID onto the first feature's context
  if (preambleLines.some((l) => l.trim().length > 0)) {
    const sharedPrefix = preambleLines.join('\n').trim();
    for (const item of parsedItems) {
      item.lines.unshift(`[Ngữ cảnh chung: ${sharedPrefix}]`);
    }
  }

  const seen = new Set<string>();
  const duplicates = new Set<string>();
  const items: ParsedFeatureResearchItem[] = [];

  for (const entry of parsedItems) {
    if (seen.has(entry.id)) {
      duplicates.add(entry.id);
    }
    seen.add(entry.id);
    const requirement = entry.lines.join('\n').trim();
    items.push({
      id: entry.id,
      rawRequirement: requirement.length > 0 ? requirement : `(Yêu cầu cho tính năng ${entry.id})`,
    });
  }

  if (duplicates.size > 0) {
    const dupList = [...duplicates].sort();
    return {
      ok: false,
      overwriteConfirmed,
      items,
      duplicateIds: dupList,
      error: `Phát hiện Feature ID bị trùng lặp trong cùng yêu cầu: ${dupList.map((d) => `\`${d}\``).join(', ')}. Vui lòng đặt ID duy nhất cho từng tính năng.`,
    };
  }

  return {
    ok: true,
    overwriteConfirmed,
    items,
    duplicateIds: [],
  };
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function writeAtomic(filePath: string, content: string): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  try {
    await writeFile(tmp, content, 'utf8');
    await rename(tmp, filePath);
  } catch (error) {
    await rm(tmp, { force: true }).catch(() => undefined);
    throw error;
  }
}

export function renderInitialFeatureSpecMarkdown(params: {
  readonly id: string;
  readonly projectId: string;
  readonly baseGitCommit: string | null;
  readonly riskTier: TaskTier;
  readonly rawRequirement: string;
  readonly specVersion?: string;
}): { readonly markdown: string; readonly specHash: string } {
  const safeReq = redactSecrets(normalizeLf(params.rawRequirement).trim());
  const specVersion = params.specVersion ?? '1.0.0';
  const baseCommit = params.baseGitCommit ?? 'UNCOMMITTED';

  const draftWithoutFinalHash = [
    `# ${params.id} — Đặc tả kỹ thuật (Feature Specification)`,
    '',
    '```text',
    `TASK ID: ${params.id}`,
    `SPEC VERSION: ${specVersion}`,
    'SPEC HASH: <COMPUTED>',
    `PROJECT ID: ${params.projectId}`,
    `BASE GIT COMMIT: ${baseCommit}`,
    'RESEARCH STATUS: RESEARCHED',
    `RISK TIER: ${params.riskTier}`,
    '```',
    '',
    '## 1. Objective',
    `- **GOAL:** ${safeReq}`,
    '- **EXPECTED BEHAVIOR:** *(Research Agent điền hành vi kỳ vọng chi tiết sau khi khảo sát mã nguồn)*',
    '- **CURRENT ACTUAL BEHAVIOR:** *(Research Agent ghi nhận hành vi hiện tại từ repository thực tế)*',
    '- **NON-GOALS:** Không tự ý refactor các mô-đun ổn định ngoài phạm vi tính năng này.',
    '',
    '## 2. Scope & Files (`READ / WRITE / LOCKED`)',
    '- **READ FILES:** *(Research Agent liệt kê file & symbol cần đọc)*',
    '- **WRITE FILES:** *(Research Agent liệt kê chính xác danh sách file sẽ tạo/sửa)*',
    '- **LOCKED FILES:** *(Research Agent liệt kê các file/contract bảo vệ không được sửa)*',
    '- **EXACT SOURCE REFERENCES & DEPENDENCY MAPPING:** *(Kèm `file:line`, symbol và caller/callee thực tế)*',
    '',
    '## 3. Business Logic — Step-by-Step Execution',
    '1. **Entry point & dữ liệu đầu vào:** *(Xác minh điểm vào và kiểu dữ liệu)*',
    '2. **Các bước xử lý chi tiết:** *(Mô tả từng bước kiểm chứng được, không dùng chỉ thị mơ hồ)*',
    '3. **DATA FLOW & STATE TRANSITIONS:** *(Luồng dữ liệu & chuyển đổi trạng thái)*',
    '4. **Đầu ra & Side Effects:** *(Kết quả trả về & tác động phụ)*',
    '',
    '## 4. Constraints & Error Handling',
    '- **INPUT / OUTPUT CONTRACTS:** *(Chữ ký hàm/API, schema dữ liệu)*',
    '- **VALIDATION RULES & ERROR CONTRACTS:** *(Kiểm tra biên, mã lỗi tường minh, không nuốt lỗi)*',
    '- **SECURITY & DATA INTEGRITY:** Không ghi secret vào source/log; bảo toàn phân quyền và toàn vẹn dữ liệu.',
    '- **BACKWARD COMPATIBILITY & PERFORMANCE CONSTRAINTS:** Giữ tương thích ngược các contract hiện hữu.',
    '- **EDGE CASES:** *(Liệt kê các ca biên cụ thể)*',
    '',
    '## 5. Definition of Done & Acceptance Matrix',
    '- **TEST PLAN & EXPECTED TEST COMMANDS:** *(Lệnh kiểm thử mục tiêu + build liên quan)*',
    '- **FINAL PASS CRITERIA:** Toàn bộ tiêu chí bên dưới đạt `PASS` kèm bằng chứng thực tế và vượt qua Diff Gate.',
    '',
    '| Criterion ID | Expected Behavior | Test / Evidence | Result |',
    '|---|---|---|---|',
    `| AC-01 | Đáp ứng đầy đủ yêu cầu nghiệp vụ của \`${params.id}\` | Unit / Integration test mục tiêu | NOT RUN |`,
    '| AC-02 | Không làm hỏng public contract và build hiện có | Typecheck / Affected build + Regression | NOT RUN |',
    '',
    '## 6. Architecture Evidence & Assumptions',
    '- **ARCHITECTURAL DECISION:** *(Phương án kiến trúc được chọn)*',
    '- **REJECTED ALTERNATIVES & RATIONALE:** *(Phương án bị loại bỏ & lý do)*',
    `- **VERIFIED FACTS:** Checkpoint cơ sở \`${baseCommit}\` *(bổ sung bằng chứng \`file:line\` + \`symbol\` sau khi đọc source)*.`,
    '- **INFERRED FACTS:** *(Các điểm suy luận từ liên kết module)*',
    '- **ASSUMPTIONS:** *(Các giả định cần xác nhận)*',
    '- **OPEN QUESTIONS:** None',
    '',
    '## 7. Implementation Risks, Stop Conditions & Rollback',
    '- **REGRESSION RISKS:** *(Rủi ro hồi quy trên các luồng liên quan)*',
    '- **STOP CONDITIONS:** Dừng ngay nếu phát hiện `MATERIAL SPEC DEVIATION` (lệch schema, auth, public API hoặc `LOCKED` files).',
    '- **ROLLBACK / RECOVERY:** Khôi phục an toàn qua Git (`git checkout -- <files>` hoặc `git revert`).',
    '',
  ].join('\n');

  const specHash = computeLfSha256(stripEmbeddedSpecHashLine(draftWithoutFinalHash));
  const markdown = draftWithoutFinalHash.replace('SPEC HASH: <COMPUTED>', `SPEC HASH: ${specHash}`);
  return { markdown, specHash };
}

export interface PrepareFeatureResearchOutcome {
  readonly ok: boolean;
  readonly errorText?: string;
  readonly turnPrompt?: string;
  readonly createdSpecPaths?: readonly string[];
  readonly featureIds?: readonly string[];
}

export async function prepareFeatureResearchWorkflow(
  workingDirectory: string,
  rawInput: string,
): Promise<PrepareFeatureResearchOutcome> {
  const parsed = parseFeatureResearchInput(rawInput);
  if (!parsed.ok) {
    return {
      ok: false,
      errorText: parsed.error ?? 'Đầu vào `/nghien-cuu` không hợp lệ.',
    };
  }

  const resolution = await resolveRepositoryRoot(workingDirectory);
  if (resolution.kind === 'multi-repo-container') {
    return {
      ok: false,
      errorText: `Không thể chạy \`/nghien-cuu\` tại thư mục cha chứa nhiều Git repo (\`${resolution.containerDir}\`). Hãy chọn một repo cụ thể.`,
    };
  }

  const { rootDir, projectId, repoName, headCommit } = resolution;
  const featuresDir = join(rootDir, FEATURES_REL_DIR);
  await mkdir(featuresDir, { recursive: true });

  // Protect existing user-edited feature specs unless `--overwrite` was explicitly passed.
  const conflictingPaths: string[] = [];
  for (const item of parsed.items) {
    const specFile = join(featuresDir, `${item.id}.md`);
    if (await fileExists(specFile)) {
      conflictingPaths.push(`.dsh/project/features/${item.id}.md`);
    }
  }

  if (conflictingPaths.length > 0 && !parsed.overwriteConfirmed) {
    return {
      ok: false,
      errorText: [
        'BẢO VỆ ĐẶC TẢ HIỆN CÓ: Các file đặc tả sau đã tồn tại trên đĩa (có thể chứa chỉnh sửa của bạn):',
        ...conflictingPaths.map((p) => `  - \`${p}\``),
        'Đổi sang Feature ID mới, chỉnh sửa trực tiếp file `.md`, hoặc truyền tường minh cờ `--overwrite` nếu bạn chắc chắn muốn ghi đè.',
      ].join('\n'),
    };
  }

  const facts = await inspectRepositoryFacts(rootDir);
  const existingIndex = await readProjectIndex(rootDir);
  const nowIso = new Date().toISOString();
  const nextFeatures: Record<string, ProjectIndexFeatureEntry> = {
    ...(existingIndex?.features ?? {}),
  };
  const createdSpecPaths: string[] = [];

  for (const item of parsed.items) {
    const classification = classifyCodingTask(item.rawRequirement, {
      workflow: 'feature-research',
      codeFileCount: facts.codeFileCount,
    });
    const prevVersion = nextFeatures[item.id]?.specVersion;
    const nextVersion = prevVersion ? bumpPatchVersion(prevVersion) : '1.0.0';
    const { markdown, specHash } = renderInitialFeatureSpecMarkdown({
      id: item.id,
      projectId: existingIndex?.projectId ?? projectId,
      baseGitCommit: headCommit,
      riskTier: classification.tier,
      rawRequirement: item.rawRequirement,
      specVersion: nextVersion,
    });

    const absSpecPath = join(featuresDir, `${item.id}.md`);
    await writeAtomic(absSpecPath, markdown);
    const relSpecPath = `.dsh/project/features/${item.id}.md`;
    createdSpecPaths.push(relSpecPath);

    nextFeatures[item.id] = {
      id: item.id,
      title: `${item.id} — ${item.rawRequirement.split('\n')[0]!.slice(0, 80)}`,
      specPath: relSpecPath,
      specVersion: nextVersion,
      specHash,
      researchedSpecHash: specHash,
      status: 'RESEARCHED',
      riskTier: classification.tier,
      baseGitCommit: headCommit,
      updatedAt: nowIso,
      lastVerificationRef: null,
    };
  }

  const indexToSave: ProjectIndexDocument = existingIndex
    ? {
        ...existingIndex,
        lastGitCommit: headCommit,
        features: nextFeatures,
      }
    : {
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
        features: nextFeatures,
      };
  await writeProjectIndex(rootDir, indexToSave);

  // Read prompt-template.md reference hint if available
  let hasCustomPromptTemplate = false;
  try {
    await readFile(join(rootDir, 'prompt-template.md'), 'utf8');
    hasCustomPromptTemplate = true;
  } catch {
    hasCustomPromptTemplate = false;
  }

  const turnPrompt = [
    '[LEAN ADAPTIVE WORKFLOW DISPATCH — FEATURE RESEARCH (`/nghien-cuu`)]',
    `- Dự án: \`${repoName}\` (\`${indexToSave.projectId}\`) | Thư mục gốc: \`${rootDir}\` | Git HEAD: \`${headCommit ?? 'UNCOMMITTED'}\``,
    '- Vai trò: **RESEARCH AGENT** (`QUY_TAC_CODEX` Mục 17.1–17.5). Nạp skill `lean-adaptive-coding` và `references/research-to-execution-contract.md`.',
    '- **QUY TẮC BẮT BUỘC:**',
    '  1. **CHỈ ĐỌC (READ-ONLY)** đối với toàn bộ mã nguồn sản xuất — tuyệt đối không sửa code ứng dụng và **KHÔNG tự động triển khai**.',
    facts.codeFileCount >= 25
      ? `  2. Dự án có >= 25 file code: ưu tiên Graphify Query-First (\`mcp__graphify__*\` với \`project_path: "${rootDir}"\` hoặc \`graphify.exe --code-only\`), sau đó đọc trực tiếp các file nguồn liên quan.`
      : '  2. Khảo sát trực tiếp các file nguồn liên quan trên execution path (bỏ qua Graphify vì repo nhỏ).',
    `  3. Hoàn thiện đầy đủ 7 mục chuẩn${hasCustomPromptTemplate ? ' (theo `prompt-template.md` của dự án)' : ''} cho từng file đặc tả vừa khởi tạo dưới đây, phân biệt rạch ròi \`VERIFIED FACTS\` (kèm \`file:line\` + \`symbol\`), \`INFERRED FACTS\`, \`ASSUMPTIONS\`, \`OPEN QUESTIONS\`, \`READ / WRITE / LOCKED\`, và bảng \`ACCEPTANCE MATRIX\`.`,
    '  4. Cập nhật lại dòng `SPEC HASH` nếu sửa nội dung đặc tả và giữ trạng thái `RESEARCH STATUS: RESEARCHED` trong `.dsh/project/index.json`.',
    '  5. Báo cáo tóm tắt ngắn gọn bằng tiếng Việt + gộp tối đa **3 câu hỏi mở (`OPEN QUESTIONS`) trong 1 lượt**, mỗi câu kèm **lựa chọn mặc định đề xuất** (`GLOBAL_RULES.md` 0.4), rồi dừng chờ người dùng duyệt trước khi chạy `/xay-dung <ID>`.',
    '',
    '### Danh sách tính năng cần nghiên cứu & cập nhật đặc tả:',
    ...parsed.items.map(
      (item, idx) =>
        `${idx + 1}. **\`${item.id}\`** -> File đích: \`.dsh/project/features/${item.id}.md\`\n   Yêu cầu gốc:\n   ${item.rawRequirement
          .split('\n')
          .map((l) => `   > ${l}`)
          .join('\n')}`,
    ),
  ].join('\n');

  return {
    ok: true,
    turnPrompt,
    createdSpecPaths,
    featureIds: parsed.items.map((i) => i.id),
  };
}

function bumpPatchVersion(version: string): string {
  const parts = version.split('.').map((n) => Number.parseInt(n, 10));
  if (parts.length === 3 && parts.every((n) => Number.isSafeInteger(n) && n >= 0)) {
    return `${parts[0]}.${parts[1]}.${parts[2]! + 1}`;
  }
  return '1.0.1';
}
