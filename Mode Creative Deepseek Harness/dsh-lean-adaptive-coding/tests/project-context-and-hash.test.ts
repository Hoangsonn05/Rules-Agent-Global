import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  MASTER_BLUEPRINT_FILENAME,
  PROMPT_TEMPLATE_FILENAME,
  computeLfSha256,
  detectLineEnding,
  initializeProjectContext,
  parseBlueprintSections,
  readProjectIndex,
  redactSecrets,
  resolveRepositoryRoot,
  syncProjectState,
} from '../src/project-context-manager.js';

async function withTempDir(fn: (root: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-lac-ctx-'));
  try {
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('Multi-repo container guard blocks parent folders holding multiple child Git repos, while nested repos & same-named isolated repos resolve cleanly', async () => {
  await withTempDir(async (workspace) => {
    const repoA = join(workspace, 'Manage-Account-FB');
    const repoB = join(workspace, 'So-Thu-Chi-React');
    const repoC = join(workspace, 'TTCPython');
    await mkdir(join(repoA, '.git'), { recursive: true });
    await mkdir(join(repoB, '.git'), { recursive: true });
    await mkdir(join(repoC, '.git'), { recursive: true });

    // Container itself has no `.git`, but children do -> multi-repo-container guard triggers!
    const containerRes = await resolveRepositoryRoot(workspace);
    assert.equal(containerRes.kind, 'multi-repo-container');
    assert.deepEqual(containerRes.childRepos, ['Manage-Account-FB', 'So-Thu-Chi-React', 'TTCPython']);

    const blockedInit = await initializeProjectContext(workspace);
    assert.equal(blockedInit.ok, false);
    assert.equal(blockedInit.status, 'multi-repo-container');

    // Resolving inside a nested subdirectory of repoA finds repoA's root cleanly
    const nestedDir = join(repoA, 'src', 'services');
    await mkdir(nestedDir, { recursive: true });
    const repoARes = await resolveRepositoryRoot(nestedDir);
    assert.equal(repoARes.kind, 'git');
    assert.equal(repoARes.rootDir.toLowerCase(), repoA.toLowerCase());

    // Multi-project isolation: two repos with the EXACT same folder name in different parent dirs get distinct projectIds!
    const twin1 = join(workspace, 'group-1', 'app');
    const twin2 = join(workspace, 'group-2', 'app');
    await mkdir(join(twin1, '.git'), { recursive: true });
    await mkdir(join(twin2, '.git'), { recursive: true });
    const res1 = await resolveRepositoryRoot(twin1);
    const res2 = await resolveRepositoryRoot(twin2);
    assert.equal(res1.kind, 'git');
    assert.equal(res2.kind, 'git');
    assert.notEqual(res1.projectId, res2.projectId, 'Identical folder names must never share projectId');
  });
});

test('Initialization creates enriched 7-section prompt-template.md, extracts only .env.example variable names, never reads live .env secrets, and preserves existing user edits', async () => {
  await withTempDir(async (repo) => {
    await mkdir(join(repo, '.git'), { recursive: true });
    await writeFile(
      join(repo, 'package.json'),
      JSON.stringify({ name: 'demo-app', version: '1.2.0', dependencies: { react: '^19.0.0' } }),
      'utf8',
    );
    // Live `.env` with sensitive secret (must NEVER appear in Blueprint!)
    await writeFile(join(repo, '.env'), 'LIVE_DB_PASSWORD=super-secret-live-value-999\n', 'utf8');
    // `.env.example` with variable names
    await writeFile(
      join(repo, '.env.example'),
      'DATABASE_URL=postgres://user:demo-secret@localhost:5432/db\nJWT_SECRET=placeholder\n',
      'utf8',
    );

    const init1 = await initializeProjectContext(repo);
    assert.equal(init1.ok, true);
    assert.equal(init1.status, 'initialized');

    const blueprint = await readFile(join(repo, MASTER_BLUEPRINT_FILENAME), 'utf8');
    assert.ok(!blueprint.includes('super-secret-live-value-999'), 'Must never read live .env values');
    assert.ok(!blueprint.includes('demo-secret'), 'Must never copy .env.example values');
    assert.ok(blueprint.includes('DATABASE_URL'), 'Should document variable names from .env.example');
    assert.ok(blueprint.includes('JWT_SECRET'));

    const template = await readFile(join(repo, PROMPT_TEMPLATE_FILENAME), 'utf8');
    for (const token of [
      'SPEC VERSION:',
      'SPEC HASH:',
      'BASE GIT COMMIT:',
      'RESEARCH STATUS:',
      '## 1. Objective',
      '## 2. Scope & Files (`READ / WRITE / LOCKED`)',
      '## 3. Business Logic',
      '## 4. Constraints & Error Handling',
      '## 5. Definition of Done & Acceptance Matrix',
      '| Criterion ID | Expected Behavior | Test / Evidence | Result |',
      '## 6. Architecture Evidence & Assumptions',
      'VERIFIED FACTS',
      'INFERRED FACTS',
      'ASSUMPTIONS',
      'OPEN QUESTIONS',
      '## 7. Implementation Risks, Stop Conditions & Rollback',
    ]) {
      assert.ok(template.includes(token), `prompt-template.md missing required token: ${token}`);
    }

    // User edits prompt-template.md -> re-running `/khoi-tao-du-an` without `--force` preserves user edits!
    const customTemplate = `${template}\n<!-- USER_CUSTOM_NOTE -->\n`;
    await writeFile(join(repo, PROMPT_TEMPLATE_FILENAME), customTemplate, 'utf8');

    const init2 = await initializeProjectContext(repo);
    assert.equal(init2.ok, true);
    assert.equal(init2.status, 'preserved-existing');
    const afterSecondInit = await readFile(join(repo, PROMPT_TEMPLATE_FILENAME), 'utf8');
    assert.ok(afterSecondInit.includes('<!-- USER_CUSTOM_NOTE -->'));

    // Verify secret redaction helper directly
    const dirty = 'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.secret PASSWORD="myPass123"';
    const clean = redactSecrets(dirty);
    assert.ok(!clean.includes('myPass123'));
    assert.ok(clean.includes('<REDACTED_TOKEN>'));
  });
});

test('Static Prefix LF-normalized SHA-256 is CRLF<->LF invariant, preserves file line endings on sync, blocks unauthorized Static Prefix edits, and honors /dong-bo --rebaseline', async () => {
  await withTempDir(async (repo) => {
    await mkdir(join(repo, '.git'), { recursive: true });
    await initializeProjectContext(repo);

    const blueprintPath = join(repo, MASTER_BLUEPRINT_FILENAME);
    const lfBlueprint = await readFile(blueprintPath, 'utf8');
    const crlfBlueprint = lfBlueprint.replace(/\r?\n/g, '\r\n');

    // Convert file on disk to Windows CRLF
    await writeFile(blueprintPath, crlfBlueprint, 'utf8');
    assert.equal(detectLineEnding(await readFile(blueprintPath, 'utf8')), '\r\n');

    const lfHash = computeLfSha256('Line A\nLine B\n');
    const crlfHash = computeLfSha256('Line A\r\nLine B\r\n');
    assert.equal(lfHash, crlfHash, 'LF-normalized SHA-256 must be identical across CRLF and LF');

    // Normal sync on CRLF file succeeds (no false mismatch!) AND preserves CRLF line endings!
    const syncOk = await syncProjectState(repo, {
      completedNote: 'Hoàn tất kiểm thử CRLF sync',
    });
    assert.equal(syncOk.ok, true);
    assert.equal(syncOk.status, 'synced');
    const syncedRaw = await readFile(blueprintPath, 'utf8');
    assert.equal(detectLineEnding(syncedRaw), '\r\n', 'Sync must preserve original CRLF line endings');
    assert.ok(syncedRaw.includes('Hoàn tất kiểm thử CRLF sync'));

    // Mutate Static Prefix on disk -> normal `/dong-bo` MUST halt with `static-prefix-mismatch`!
    const mutated = syncedRaw.replace(
      '### 1.1 Tech Stack & Manifests (Verified Facts)',
      '### 1.1 Tech Stack & Manifests (Verified Facts)\r\n- Added GraphQL Gateway v2',
    );
    await writeFile(blueprintPath, mutated, 'utf8');

    const haltedSync = await syncProjectState(repo);
    assert.equal(haltedSync.ok, false);
    assert.equal(haltedSync.status, 'static-prefix-mismatch');
    assert.match(haltedSync.message, /--rebaseline/);

    // Authorized `/dong-bo --rebaseline` updates baseline hash and bumps `blueprintVersion`!
    const indexBefore = await readProjectIndex(repo);
    const rebaselined = await syncProjectState(repo, { rebaseline: true });
    assert.equal(rebaselined.ok, true);
    assert.equal(rebaselined.status, 'rebaselined');

    const indexAfter = await readProjectIndex(repo);
    assert.equal(indexAfter!.blueprintVersion, indexBefore!.blueprintVersion + 1);
    assert.equal(
      indexAfter!.staticPrefixHash,
      parseBlueprintSections(await readFile(blueprintPath, 'utf8')).staticPrefixHash,
    );
  });
});
