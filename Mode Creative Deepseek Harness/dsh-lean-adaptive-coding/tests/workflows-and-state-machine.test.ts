import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  FEATURES_REL_DIR,
  MASTER_BLUEPRINT_FILENAME,
  PROJECT_INDEX_REL_PATH,
  autoSyncAfterExecution,
  initializeProjectContext,
  readProjectIndex,
} from '../src/project-context-manager.js';
import {
  RepairAttemptTracker,
  formatBundledQuestions,
  formatTwoBranchASection16Handoff,
  parseExecutionOutcomeFromAssistantText,
  validateScopeTouch,
} from '../src/shared-coding-engine.js';
import { prepareBugFixWorkflow } from '../src/workflows/bug-fix.js';
import { prepareDirectExecutionWorkflow } from '../src/workflows/direct-execution.js';
import { prepareFeatureBuildWorkflow } from '../src/workflows/feature-build.js';
import {
  parseFeatureResearchInput,
  prepareFeatureResearchWorkflow,
} from '../src/workflows/feature-research.js';

async function withTempRepo(fn: (repo: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-lac-wf-'));
  try {
    await mkdir(join(dir, '.git'), { recursive: true });
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('/nghien-cuu parser handles Vietnamese multiline multi-feature input, never splits commas, rejects duplicate IDs, and protects existing user edits', async () => {
  const multilineInput = [
    'ACCOUNT-01: Thêm xác thực 2FA, hỗ trợ mã dự phòng, khóa tạm sau 5 lần sai',
    '  - Lưu lịch sử đăng nhập theo IP, trình duyệt',
    'ACCOUNT-02: Xuất báo cáo CSV, lọc theo ngày bắt đầu, ngày kết thúc, và trạng thái',
  ].join('\n');

  const parsed = parseFeatureResearchInput(multilineInput);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.items.length, 2);
  assert.equal(parsed.items[0]!.id, 'ACCOUNT-01');
  assert.ok(parsed.items[0]!.rawRequirement.includes('xác thực 2FA, hỗ trợ mã dự phòng, khóa tạm'));
  assert.ok(parsed.items[0]!.rawRequirement.includes('Lưu lịch sử đăng nhập'));
  assert.equal(parsed.items[1]!.id, 'ACCOUNT-02');

  // Duplicate ID detection
  const dup = parseFeatureResearchInput('AUTH-01: Đăng nhập; AUTH-01: Đăng xuất');
  assert.equal(dup.ok, false);
  assert.deepEqual(dup.duplicateIds, ['AUTH-01']);

  // Existing user-edited `.md` protection on disk
  await withTempRepo(async (repo) => {
    const first = await prepareFeatureResearchWorkflow(repo, multilineInput);
    assert.equal(first.ok, true);
    assert.equal(first.createdSpecPaths?.length, 2);

    const blockedOverwrite = await prepareFeatureResearchWorkflow(repo, 'ACCOUNT-01: Ghi đè trái phép');
    assert.equal(blockedOverwrite.ok, false);
    assert.match(blockedOverwrite.errorText!, /--overwrite/);

    const allowedOverwrite = await prepareFeatureResearchWorkflow(
      repo,
      'ACCOUNT-01: Ghi đè hợp lệ --overwrite',
    );
    assert.equal(allowedOverwrite.ok, true);
  });
});

test('Feature state machine: RESEARCHED -> REVIEW on user edit, OPEN QUESTIONS block with max-3 bundled questions, BUILDING -> INTERRUPTED cancel recovery, PASS rebuild guard', async () => {
  await withTempRepo(async (repo) => {
    await initializeProjectContext(repo);
    await prepareFeatureResearchWorkflow(repo, 'ORDER-01: Tính tổng giỏ hàng có mã giảm giá');

    const specPath = join(repo, FEATURES_REL_DIR, 'ORDER-01.md');
    const originalSpec = await readFile(specPath, 'utf8');

    // 1. User edits spec on disk AND adds 4 Open Questions -> transitions `RESEARCHED -> REVIEW`, then halts as `BLOCKED` with at most 3 bundled questions!
    const specWithQuestions = originalSpec.replace(
      '- **OPEN QUESTIONS:** None',
      [
        '- **OPEN QUESTIONS:**',
        '  - Áp dụng thuế VAT trước hay sau chiết khấu?',
        '  - Có cho phép cộng dồn 2 voucher không?',
        '  - Làm tròn đến đơn vị đồng hay nghìn đồng?',
        '  - Câu hỏi thứ 4 vượt ngưỡng gộp?',
      ].join('\n'),
    );
    await writeFile(specPath, specWithQuestions, 'utf8');

    const blockedBuild = await prepareFeatureBuildWorkflow(repo, 'ORDER-01');
    assert.equal(blockedBuild.ok, false);
    assert.ok(blockedBuild.blockedQuestionsText?.includes('1. '));
    assert.ok(blockedBuild.blockedQuestionsText?.includes('2. '));
    assert.ok(blockedBuild.blockedQuestionsText?.includes('3. '));
    assert.ok(!blockedBuild.blockedQuestionsText?.includes('4. '), 'Must bundle max 3 questions per turn');

    let idx = await readProjectIndex(repo);
    assert.equal(idx!.features['ORDER-01']!.status, 'BLOCKED');

    // 2. User resolves Open Questions (`OPEN QUESTIONS: None`) -> `/xay-dung ORDER-01` allowed from `BLOCKED`, enters `BUILDING`!
    const resolvedSpec = originalSpec.replace(
      '- **GOAL:** Tính tổng giỏ hàng có mã giảm giá',
      '- **GOAL:** Tính tổng giỏ hàng có mã giảm giá (đã chốt VAT sau chiết khấu)',
    );
    await writeFile(specPath, resolvedSpec, 'utf8');

    const buildRun1 = await prepareFeatureBuildWorkflow(repo, 'ORDER-01');
    assert.equal(buildRun1.ok, true);
    idx = await readProjectIndex(repo);
    assert.equal(idx!.features['ORDER-01']!.status, 'BUILDING');

    // 3. Cancellation during `BUILDING` transitions cleanly to `INTERRUPTED` (never stuck in `BUILDING`!)
    await buildRun1.markInterrupted!();
    idx = await readProjectIndex(repo);
    assert.equal(idx!.features['ORDER-01']!.status, 'INTERRUPTED');

    // 4. Retry `/xay-dung ORDER-01` from `INTERRUPTED` succeeds -> settle as `PASS`
    const buildRun2 = await prepareFeatureBuildWorkflow(repo, 'ORDER-01');
    assert.equal(buildRun2.ok, true);
    assert.equal(buildRun2.previousStatus, 'INTERRUPTED');
    await buildRun2.settleOutcome!('PASS', 'commit-abc1234', 'All acceptance tests passed');

    idx = await readProjectIndex(repo);
    assert.equal(idx!.features['ORDER-01']!.status, 'PASS');

    // 5. Re-running `/xay-dung ORDER-01` from `PASS` with unchanged hash is rejected; changing hash without `--rebuild` asks confirmation; with `--rebuild` succeeds!
    const rejectedSameHash = await prepareFeatureBuildWorkflow(repo, 'ORDER-01');
    assert.equal(rejectedSameHash.ok, false);

    await writeFile(specPath, `${resolvedSpec}\n<!-- Spec v2 update -->\n`, 'utf8');
    const needsRebuildFlag = await prepareFeatureBuildWorkflow(repo, 'ORDER-01');
    assert.equal(needsRebuildFlag.ok, false);
    assert.match(needsRebuildFlag.errorText!, /--rebuild/);

    const rebuildAllowed = await prepareFeatureBuildWorkflow(repo, 'ORDER-01 --rebuild');
    assert.equal(rebuildAllowed.ok, true);
  });
});

test('/thuc-thi Direct Execution: structured, unstructured, Two-Branch Nhánh A / Nhánh B, uninitialized repo clean no-op auto-sync, and Shared Coding Engine parity', async () => {
  // 1. Uninitialized repo: no master-blueprint.md, no index.json -> `/thuc-thi` & `/sua-loi` run cleanly with zero forced init or feature `.md` creation!
  await withTempRepo(async (uninitRepo) => {
    const unstructured = await prepareDirectExecutionWorkflow(
      uninitRepo,
      'Thêm hàm validatePhoneNumber(phone: string) trong src/validators.ts\nvà viết unit test cho đầu số +84 và 09x.',
    );
    assert.equal(unstructured.ok, true);
    assert.equal(unstructured.format, 'unstructured');
    assert.equal(unstructured.isInitializedProject, false);
    assert.ok(unstructured.turnPrompt!.includes('[LEAN ADAPTIVE WORKFLOW DISPATCH — DIRECT-EXECUTION]'));
    assert.equal(existsSync(join(uninitRepo, MASTER_BLUEPRINT_FILENAME)), false);
    assert.equal(existsSync(join(uninitRepo, PROJECT_INDEX_REL_PATH)), false);

    const structured = await prepareDirectExecutionWorkflow(
      uninitRepo,
      'TASK: T1\nGOAL: Sửa lỗi typo trong src/config.ts\nSCOPE: WRITE src/config.ts\nVERIFY: npm test',
    );
    assert.equal(structured.ok, true);
    assert.equal(structured.format, 'structured');

    const bugFix = await prepareBugFixWorkflow(
      uninitRepo,
      'ChatGPT Web chẩn đoán lỗi do thiếu await ở src/api.ts:42, hãy kiểm chứng và sửa.',
    );
    assert.equal(bugFix.ok, true);
    assert.ok(bugFix.turnPrompt!.includes('[LEAN ADAPTIVE WORKFLOW DISPATCH — BUG-FIX]'));
    assert.ok(bugFix.turnPrompt!.includes('HYPOTHESIS: CONFIRMED | PARTIAL | REJECTED'));

    // Auto-sync on uninitialized repo is a 100% clean no-op
    const autoSyncNoop = await autoSyncAfterExecution(uninitRepo, {
      workflow: 'direct-execution',
      taskResult: 'PASS',
      summaryNote: 'Should not create files on uninitialized repo',
    });
    assert.equal(autoSyncNoop.status, 'noop-uninitialized');
    assert.equal(existsSync(join(uninitRepo, MASTER_BLUEPRINT_FILENAME)), false);
  });

  // 2. Initialized repo + Two-Branch Prompt (`GLOBAL_RULES.md` Section 7 — Nhánh A & Nhánh B)
  await withTempRepo(async (initRepo) => {
    await initializeProjectContext(initRepo);

    const twoBranchAPrompt = [
      'Thực thi: NHÁNH A — MODEL TRIỂN KHAI',
      '## 6. File được phép sửa',
      '- WRITE: src/auth/token.ts',
      '- NEW: tests/token.test.ts',
      '## 7. File bị cấm sửa',
      '- LOCKED: src/auth/schema.ts',
      '## 15. Static verification',
      '- git diff --stat',
      '## 18. Git commit',
      '- Tạo 1 commit tiếng Việt, không git push',
      '## 19. Điều kiện dừng',
      '- Dừng ngay nếu vượt Mục 6',
    ].join('\n');

    const branchARes = await prepareDirectExecutionWorkflow(initRepo, twoBranchAPrompt);
    assert.equal(branchARes.ok, true);
    assert.equal(branchARes.format, 'two-branch-a');
    assert.equal(branchARes.classification?.twoBranchMode, 'BRANCH_A');
    assert.ok(branchARes.turnPrompt!.includes('VERIFICATION: NOT RUN BY BRANCH A'));

    // Scope lock check: Single-branch allows minor direct-dependency expansion, whereas Two-Branch Nhánh A strictly forbids it!
    const singleBranchExpand = validateScopeTouch(
      'src/auth/helper.ts',
      { readFiles: [], writeFiles: ['src/auth/token.ts'], lockedFiles: ['src/auth/schema.ts'], twoBranchMode: 'NONE' },
      { isDirectSameContractDependency: true },
    );
    assert.equal(singleBranchExpand.allowed, true);
    assert.equal(singleBranchExpand.classification, 'minor-direct-dependency-expansion');

    const branchAExpandBlocked = validateScopeTouch(
      'src/auth/helper.ts',
      { readFiles: [], writeFiles: ['src/auth/token.ts'], lockedFiles: ['src/auth/schema.ts'], twoBranchMode: 'BRANCH_A' },
      { isDirectSameContractDependency: true },
    );
    assert.equal(branchAExpandBlocked.allowed, false);
    assert.equal(branchAExpandBlocked.classification, 'forbidden-branch-a-out-of-scope');

    // Graphify working-tree hygiene: `.graphifyignore` creation is always blocked during scoped tasks
    const graphifyIgnoreBlocked = validateScopeTouch('.graphifyignore', {
      readFiles: [],
      writeFiles: ['src/auth/token.ts'],
      lockedFiles: [],
    });
    assert.equal(graphifyIgnoreBlocked.allowed, false);
    assert.equal(graphifyIgnoreBlocked.classification, 'forbidden-graphifyignore-creation');

    // Nhánh A handoff parsed cleanly as static-only PASS (NOT false FAIL!) and does NOT trigger premature auto-sync completion!
    const branchAHandoff = formatTwoBranchASection16Handoff({
      headBefore: '1111111',
      commitHash: '2222222',
      commitMessageVi: 'feat(auth): triển khai kiểm tra thời hạn token',
      changedFiles: ['src/auth/token.ts', 'tests/token.test.ts'],
      staticChecksOutput: '2 files changed',
    });
    const parsedA = parseExecutionOutcomeFromAssistantText(branchAHandoff);
    assert.equal(parsedA.settled, true);
    assert.equal(parsedA.result, 'PASS');
    assert.equal(parsedA.isBranchAStaticOnly, true);

    const autoSyncBranchA = await autoSyncAfterExecution(initRepo, {
      workflow: 'direct-execution',
      taskResult: 'PASS',
      twoBranchMode: 'BRANCH_A',
      summaryNote: 'Branch A only — awaiting Branch B QA',
    });
    assert.equal(autoSyncBranchA.status, 'skipped-not-verified-pass');

    // Nhánh B: Independent QA — strictly read-only on production code, allowed on tests!
    const twoBranchBPrompt = 'Chuyển sang NHÁNH B — MODEL KIỂM THỬ ĐỘC LẬP để kiểm chứng commit Nhánh A.';
    const branchBRes = await prepareDirectExecutionWorkflow(initRepo, twoBranchBPrompt);
    assert.equal(branchBRes.ok, true);
    assert.equal(branchBRes.format, 'two-branch-b');
    assert.equal(branchBRes.classification?.twoBranchMode, 'BRANCH_B');

    const branchBProdEditBlocked = validateScopeTouch('src/auth/token.ts', {
      readFiles: ['src/auth/token.ts'],
      writeFiles: ['src/auth/token.ts'],
      lockedFiles: [],
      twoBranchMode: 'BRANCH_B',
    });
    assert.equal(branchBProdEditBlocked.allowed, false);
    assert.equal(branchBProdEditBlocked.classification, 'forbidden-branch-b-production-mutation');

    const branchBTestEditAllowed = validateScopeTouch('tests/token-extra.test.ts', {
      readFiles: ['src/auth/token.ts'],
      writeFiles: [],
      lockedFiles: [],
      twoBranchMode: 'BRANCH_B',
    });
    assert.equal(branchBTestEditAllowed.allowed, true);

    // 2-attempt loop prevention tracker + bundled questions test
    const tracker = new RepairAttemptTracker();
    const a1 = tracker.recordAttempt({ hypothesis: 'Null user id', changeSummary: 'Guard user.id', passed: false });
    assert.equal(a1.mustStopAndEscalate, false);
    const a2 = tracker.recordAttempt({ hypothesis: 'Expired session cookie', changeSummary: 'Refresh cookie TTL', passed: false });
    assert.equal(a2.mustStopAndEscalate, true);
    assert.match(a2.transitionMessage!, /TRANSITION REQUIRED/);

    const bundled = formatBundledQuestions([
      { question: 'Q1?', recommendedDefault: 'D1' },
      { question: 'Q2?', recommendedDefault: 'D2' },
      { question: 'Q3?', recommendedDefault: 'D3' },
      { question: 'Q4?', recommendedDefault: 'D4' },
    ]);
    assert.ok(bundled.includes('3. Q3?'));
    assert.ok(!bundled.includes('4. Q4?'));
  });
});
