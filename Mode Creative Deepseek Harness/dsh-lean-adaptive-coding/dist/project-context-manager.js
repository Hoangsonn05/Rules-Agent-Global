/**
 * Project Context Manager, Multi-Project Isolation, Static Prefix LF-SHA256 Guard,
 * Enriched 7-Section Prompt Template, and State Synchronization.
 *
 * Uses strictly Node built-in modules (`node:fs/promises`, `node:path`, `node:crypto`,
 * `node:child_process`) for zero external runtime dependency footprint.
 */
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { access, lstat, mkdir, readFile, readdir, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { promisify } from 'node:util';
const execFileAsync = promisify(execFile);
export const STATIC_PREFIX_BEGIN = '<!-- STATIC_PREFIX:BEGIN -->';
export const STATIC_PREFIX_END = '<!-- STATIC_PREFIX:END -->';
export const DYNAMIC_STATE_BEGIN = '<!-- DYNAMIC_STATE:BEGIN -->';
export const DYNAMIC_STATE_END = '<!-- DYNAMIC_STATE:END -->';
export const MASTER_BLUEPRINT_FILENAME = 'master-blueprint.md';
export const PROMPT_TEMPLATE_FILENAME = 'prompt-template.md';
export const DSH_PROJECT_REL_DIR = join('.dsh', 'project');
export const PROJECT_INDEX_REL_PATH = join('.dsh', 'project', 'index.json');
export const FEATURES_REL_DIR = join('.dsh', 'project', 'features');
const IGNORED_SCAN_DIRS = new Set([
    '.git',
    '.dsh',
    '.agents',
    'node_modules',
    'dist',
    'build',
    'build-test',
    'out',
    '.next',
    '.nuxt',
    '.turbo',
    'coverage',
    'venv',
    '.venv',
    '__pycache__',
    'target',
    'vendor',
    'graphify-out',
]);
const CODE_FILE_EXTENSIONS = new Set([
    '.ts',
    '.tsx',
    '.js',
    '.jsx',
    '.mjs',
    '.cjs',
    '.py',
    '.go',
    '.rs',
    '.java',
    '.kt',
    '.cs',
    '.cpp',
    '.c',
    '.h',
    '.php',
    '.rb',
    '.swift',
    '.dart',
    '.vue',
    '.svelte',
]);
/* ── Line-Ending & Deterministic Hash Helpers ───────────────────────────────── */
export function normalizeLf(text) {
    return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}
export function detectLineEnding(text) {
    return text.includes('\r\n') ? '\r\n' : '\n';
}
export function applyLineEnding(text, lineEnding) {
    const lf = normalizeLf(text);
    return lineEnding === '\r\n' ? lf.replace(/\n/g, '\r\n') : lf;
}
/**
 * Compute SHA-256 over LF-normalized text so Windows CRLF <-> LF conversions
 * never trigger false Static Prefix or Feature Spec hash mismatches.
 */
export function computeLfSha256(text) {
    return createHash('sha256').update(normalizeLf(text), 'utf8').digest('hex');
}
export function slugifyName(input) {
    const slug = input
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    return slug.length > 0 ? slug.slice(0, 40) : 'project';
}
export function buildDeterministicProjectId(canonicalRoot) {
    const normalizedPath = process.platform === 'win32'
        ? canonicalRoot.replace(/\\/g, '/').toLowerCase()
        : canonicalRoot;
    const hash12 = createHash('sha256').update(normalizedPath, 'utf8').digest('hex').slice(0, 12);
    return `${slugifyName(basename(canonicalRoot))}-${hash12}`;
}
/* ── Secret Protection & Redaction (`GLOBAL_RULES.md` 0.6 & Section 9) ──────── */
const SECRET_FILENAME_PATTERN = /^\.env(?:\..+)?$|^\.credentials(?:\..+)?$|\.(?:pem|key|p12|pfx)$|^id_(?:rsa|ed25519)$/i;
export function isSensitiveSecretFile(fileNameOrPath) {
    const base = basename(fileNameOrPath);
    if (/^\.env\.(?:example|sample|template)$/i.test(base))
        return false;
    return SECRET_FILENAME_PATTERN.test(base);
}
/**
 * Redact recognized live secret patterns before writing any Blueprint, Spec,
 * Index note, or status summary.
 */
export function redactSecrets(input) {
    return input
        .replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g, '<REDACTED_PRIVATE_KEY>')
        .replace(/\b(Bearer\s+)[A-Za-z0-9._~+/=-]{12,}/gi, '$1<REDACTED_TOKEN>')
        .replace(/\b(sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{20,}|AKIA[0-9A-Z]{12,})\b/g, '<REDACTED_SECRET>')
        .replace(/((?:https?|postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^/\s:@]+:)[^@\s/]+(@)/gi, '$1<REDACTED>$2')
        .replace(/\b((?:API[_-]?KEY|ACCESS[_-]?TOKEN|AUTH[_-]?TOKEN|REFRESH[_-]?TOKEN|SECRET(?:[_-]?KEY)?|PASSWORD|PASSWD|PRIVATE[_-]?KEY|TWO[_-]?FA(?:[_-]?SECRET)?|TOTP[_-]?SECRET|CLIENT[_-]?SECRET)\s*[:=]\s*)(['"]?)[^\s'"\r\n]+(\2)/gi, '$1$2<REDACTED>$3');
}
/**
 * Extract ONLY environment variable names (never values!) from `.env.example`
 * or, when inspecting variable declarations, strip everything from `=` onward
 * line-by-line without retaining values in memory structures or outputs.
 */
export function extractEnvVariableNamesOnly(rawEnvText) {
    const names = new Set();
    for (const rawLine of normalizeLf(rawEnvText).split('\n')) {
        const trimmed = rawLine.trim();
        if (trimmed.length === 0 || trimmed.startsWith('#'))
            continue;
        const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(trimmed);
        if (match?.[1])
            names.add(match[1]);
    }
    return [...names].sort();
}
/* ── Repository Resolution & Multi-Repo Container Guard (Section 5.1) ───────── */
async function pathExists(targetPath) {
    try {
        await access(targetPath);
        return true;
    }
    catch {
        return false;
    }
}
async function hasGitMarker(dir) {
    try {
        const info = await lstat(join(dir, '.git'));
        return info.isDirectory() || info.isFile() || info.isSymbolicLink();
    }
    catch {
        return false;
    }
}
export async function getGitHeadCommit(repoRoot) {
    try {
        const { stdout } = await execFileAsync('git', ['rev-parse', 'HEAD'], {
            cwd: repoRoot,
            timeout: 5000,
            windowsHide: true,
        });
        const trimmed = stdout.trim();
        return /^[0-9a-f]{7,40}$/i.test(trimmed) ? trimmed : null;
    }
    catch {
        return null;
    }
}
export async function getGitWorkingTreeSummary(repoRoot) {
    try {
        const { stdout } = await execFileAsync('git', ['status', '--porcelain'], {
            cwd: repoRoot,
            timeout: 5000,
            windowsHide: true,
        });
        const lines = normalizeLf(stdout)
            .split('\n')
            .filter((line) => line.trim().length > 0);
        let modifiedCount = 0;
        let untrackedCount = 0;
        for (const line of lines) {
            if (line.startsWith('??'))
                untrackedCount += 1;
            else
                modifiedCount += 1;
        }
        return {
            clean: lines.length === 0,
            modifiedCount,
            untrackedCount,
            lines: lines.slice(0, 30),
        };
    }
    catch {
        return {
            clean: true,
            modifiedCount: 0,
            untrackedCount: 0,
            lines: [],
        };
    }
}
/**
 * Resolve active repository from `workingDirectory`, preferring nearest Git root
 * (supporting nested repositories) and enforcing the Multi-Repo Container Guard
 * when `cwd` has no `.git` of its own but contains child Git repositories.
 */
export async function resolveRepositoryRoot(workingDirectory) {
    const absWorkingDir = await realpath(resolve(workingDirectory)).catch(() => resolve(workingDirectory));
    // 1. Climb upward to find the nearest applicable `.git` root (handles nested repos cleanly).
    let cursor = absWorkingDir;
    while (true) {
        if (await hasGitMarker(cursor)) {
            const headCommit = await getGitHeadCommit(cursor);
            return {
                kind: 'git',
                rootDir: cursor,
                projectId: buildDeterministicProjectId(cursor),
                repoName: basename(cursor),
                headCommit,
            };
        }
        const parent = dirname(cursor);
        if (parent === cursor)
            break;
        cursor = parent;
    }
    // 2. Multi-Repo Container Guard: check immediate child directories for `.git`.
    const childRepos = [];
    try {
        const entries = await readdir(absWorkingDir, { withFileTypes: true });
        for (const entry of entries) {
            if (IGNORED_SCAN_DIRS.has(entry.name))
                continue;
            if (!entry.isDirectory() && !entry.isSymbolicLink())
                continue;
            const childPath = join(absWorkingDir, entry.name);
            const isDir = await stat(childPath)
                .then((s) => s.isDirectory())
                .catch(() => false);
            if (!isDir)
                continue;
            if (await hasGitMarker(childPath)) {
                childRepos.push(entry.name);
            }
        }
    }
    catch {
        // Unreadable directory falls through to non-git resolution.
    }
    if (childRepos.length > 0) {
        childRepos.sort((a, b) => a.localeCompare(b));
        return {
            kind: 'multi-repo-container',
            containerDir: absWorkingDir,
            childRepos,
        };
    }
    // 3. Single non-Git workspace fallback keyed by canonical path hash (never display name alone).
    return {
        kind: 'non-git',
        rootDir: absWorkingDir,
        projectId: buildDeterministicProjectId(absWorkingDir),
        repoName: basename(absWorkingDir),
        headCommit: null,
    };
}
/* ── Atomic Write & Deterministic Index Serialization ───────────────────────── */
async function writeTextAtomic(filePath, content) {
    await mkdir(dirname(filePath), { recursive: true });
    const tempPath = `${filePath}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
    try {
        await writeFile(tempPath, content, 'utf8');
        for (let attempt = 0;; attempt += 1) {
            try {
                await rename(tempPath, filePath);
                break;
            }
            catch (err) {
                const code = err?.code;
                if ((code === 'EPERM' || code === 'EACCES' || code === 'EBUSY') && attempt < 6) {
                    await new Promise((r) => setTimeout(r, 20 * (attempt + 1)));
                    continue;
                }
                throw err;
            }
        }
    }
    catch (error) {
        await rm(tempPath, { force: true }).catch(() => undefined);
        throw error;
    }
}
function canonicalizeValue(value) {
    if (Array.isArray(value))
        return value.map(canonicalizeValue);
    if (value !== null && typeof value === 'object') {
        const sorted = {};
        for (const key of Object.keys(value).sort()) {
            const prop = value[key];
            if (prop !== undefined)
                sorted[key] = canonicalizeValue(prop);
        }
        return sorted;
    }
    return value;
}
export function serializeProjectIndex(doc) {
    return `${JSON.stringify(canonicalizeValue(doc), null, 2)}\n`;
}
export async function readProjectIndex(projectRoot) {
    const indexPath = join(projectRoot, PROJECT_INDEX_REL_PATH);
    if (!(await pathExists(indexPath)))
        return null;
    const raw = await readFile(indexPath, 'utf8');
    return JSON.parse(raw);
}
export async function writeProjectIndex(projectRoot, doc) {
    const indexPath = join(projectRoot, PROJECT_INDEX_REL_PATH);
    await writeTextAtomic(indexPath, serializeProjectIndex(doc));
}
/* ── Blueprint Parsing, Static Prefix Hash & Diff Summary ───────────────────── */
export function parseBlueprintSections(rawBlueprint) {
    const lineEnding = detectLineEnding(rawBlueprint);
    const lf = normalizeLf(rawBlueprint);
    const staticStart = lf.indexOf(STATIC_PREFIX_BEGIN);
    const staticEnd = lf.indexOf(STATIC_PREFIX_END);
    const dynamicStart = lf.indexOf(DYNAMIC_STATE_BEGIN);
    const dynamicEnd = lf.indexOf(DYNAMIC_STATE_END);
    if (staticStart < 0 ||
        staticEnd < 0 ||
        staticEnd < staticStart ||
        dynamicStart < 0 ||
        dynamicEnd < 0 ||
        dynamicEnd < dynamicStart ||
        dynamicStart < staticEnd) {
        throw new Error('master-blueprint.md thiếu hoặc sai thứ tự các mốc <!-- STATIC_PREFIX:BEGIN/END --> và <!-- DYNAMIC_STATE:BEGIN/END -->.');
    }
    const staticPrefix = lf.slice(staticStart + STATIC_PREFIX_BEGIN.length, staticEnd).trim();
    const dynamicState = lf.slice(dynamicStart + DYNAMIC_STATE_BEGIN.length, dynamicEnd).trim();
    return {
        staticPrefix,
        dynamicState,
        staticPrefixHash: computeLfSha256(staticPrefix),
        lineEnding,
    };
}
export function renderMasterBlueprint(staticPrefix, dynamicState, lineEnding = '\n') {
    const safeStatic = redactSecrets(normalizeLf(staticPrefix).trim());
    const safeDynamic = redactSecrets(normalizeLf(dynamicState).trim());
    const assembled = [
        '# MASTER BLUEPRINT',
        '',
        STATIC_PREFIX_BEGIN,
        safeStatic,
        STATIC_PREFIX_END,
        '',
        DYNAMIC_STATE_BEGIN,
        safeDynamic,
        DYNAMIC_STATE_END,
        '',
    ].join('\n');
    return applyLineEnding(assembled, lineEnding);
}
export function verifyStaticPrefixHash(rawBlueprint, expectedHash, previousStaticPrefix) {
    const parsed = parseBlueprintSections(rawBlueprint);
    if (parsed.staticPrefixHash === expectedHash) {
        return {
            ok: true,
            expectedHash,
            actualHash: parsed.staticPrefixHash,
        };
    }
    let diffSummary = `Static Prefix SHA-256 thay đổi: expected=${expectedHash.slice(0, 12)}... actual=${parsed.staticPrefixHash.slice(0, 12)}...`;
    if (previousStaticPrefix !== undefined) {
        const oldLines = normalizeLf(previousStaticPrefix).trim().split('\n');
        const newLines = parsed.staticPrefix.split('\n');
        const diffs = [];
        const maxLen = Math.max(oldLines.length, newLines.length);
        for (let i = 0; i < maxLen && diffs.length < 8; i += 1) {
            if (oldLines[i] !== newLines[i]) {
                diffs.push(`L${i + 1}: - ${oldLines[i] ?? '(trống)'} | + ${newLines[i] ?? '(trống)'}`);
            }
        }
        if (diffs.length > 0) {
            diffSummary = `${diffSummary}\n${diffs.join('\n')}`;
        }
    }
    return {
        ok: false,
        expectedHash,
        actualHash: parsed.staticPrefixHash,
        diffSummary,
    };
}
export async function inspectRepositoryFacts(projectRoot) {
    let codeFileCount = 0;
    const maxCountCap = 120;
    async function countBounded(dir, depth) {
        if (depth > 4 || codeFileCount >= maxCountCap)
            return;
        let entries;
        try {
            entries = await readdir(dir, { withFileTypes: true });
        }
        catch {
            return;
        }
        for (const entry of entries) {
            if (codeFileCount >= maxCountCap)
                break;
            if (IGNORED_SCAN_DIRS.has(entry.name))
                continue;
            const fullPath = join(dir, entry.name);
            if (entry.isDirectory()) {
                await countBounded(fullPath, depth + 1);
            }
            else if (entry.isFile()) {
                const dotIdx = entry.name.lastIndexOf('.');
                const ext = dotIdx >= 0 ? entry.name.slice(dotIdx).toLowerCase() : '';
                if (CODE_FILE_EXTENSIONS.has(ext))
                    codeFileCount += 1;
            }
        }
    }
    await countBounded(projectRoot, 0);
    const hasGraphifyGraph = await pathExists(join(projectRoot, 'graphify-out', 'graph.json'));
    const hasNativeAgentsMd = (await pathExists(join(projectRoot, 'AGENTS.md'))) ||
        (await pathExists(join(projectRoot, 'CLAUDE.md')));
    let hasDesignSystemMaster = false;
    try {
        const dsEntries = await readdir(join(projectRoot, 'design-system'), { withFileTypes: true });
        for (const entry of dsEntries) {
            if (entry.isDirectory() && (await pathExists(join(projectRoot, 'design-system', entry.name, 'MASTER.md')))) {
                hasDesignSystemMaster = true;
                break;
            }
        }
    }
    catch {
        hasDesignSystemMaster = false;
    }
    const techStackLines = [];
    const pkgJsonPath = join(projectRoot, 'package.json');
    if (await pathExists(pkgJsonPath)) {
        try {
            const pkg = JSON.parse(await readFile(pkgJsonPath, 'utf8'));
            const deps = Object.keys(pkg.dependencies ?? {});
            const devDeps = Object.keys(pkg.devDependencies ?? {});
            techStackLines.push(`- Node/JS Package: \`${String(pkg.name ?? basename(projectRoot))}\` (v${String(pkg.version ?? '0.0.0')})`);
            if (deps.length > 0)
                techStackLines.push(`- Runtime Dependencies (${deps.length}): ${deps.slice(0, 12).map((d) => `\`${d}\``).join(', ')}`);
            if (devDeps.length > 0)
                techStackLines.push(`- Dev Dependencies (${devDeps.length}): ${devDeps.slice(0, 10).map((d) => `\`${d}\``).join(', ')}`);
        }
        catch {
            techStackLines.push('- `package.json`: phát hiện nhưng không đọc được JSON hợp lệ.');
        }
    }
    for (const manifest of ['pnpm-lock.yaml', 'package-lock.json', 'yarn.lock', 'tsconfig.json', 'pyproject.toml', 'requirements.txt', 'Cargo.toml', 'go.mod']) {
        if (await pathExists(join(projectRoot, manifest))) {
            techStackLines.push(`- Manifest / Lockfile: \`${manifest}\``);
        }
    }
    if (techStackLines.length === 0) {
        techStackLines.push('- Chưa phát hiện package manifest chuẩn ở thư mục gốc.');
    }
    const directoryTreeLines = [];
    try {
        const topEntries = await readdir(projectRoot, { withFileTypes: true });
        for (const entry of topEntries.sort((a, b) => a.name.localeCompare(b.name)).slice(0, 25)) {
            if (entry.name === '.git' || isSensitiveSecretFile(entry.name))
                continue;
            directoryTreeLines.push(`- \`${entry.name}${entry.isDirectory() ? '/' : ''}\``);
        }
    }
    catch {
        directoryTreeLines.push('- (Không thể liệt kê thư mục gốc)');
    }
    const dbSchemaLines = [];
    for (const candidate of [
        join('prisma', 'schema.prisma'),
        'drizzle.config.ts',
        'migrations',
        join('src', 'db'),
        join('src', 'models'),
    ]) {
        if (await pathExists(join(projectRoot, candidate))) {
            dbSchemaLines.push(`- Phát hiện thành phần DB/Model: \`${candidate.replace(/\\/g, '/')}\``);
        }
    }
    if (dbSchemaLines.length === 0) {
        dbSchemaLines.push('- Chưa phát hiện thư mục migration/ORM mặc định (cập nhật khi xác minh sâu hơn).');
    }
    // Safe variable-name-only extraction ONLY from `.env.example` / `.env.sample` / `.env.template`
    // (NEVER reads `.env` live secret files per `GLOBAL_RULES.md` 0.6).
    let envVarNames = [];
    for (const sampleName of ['.env.example', '.env.sample', '.env.template']) {
        const samplePath = join(projectRoot, sampleName);
        if (await pathExists(samplePath)) {
            try {
                envVarNames = extractEnvVariableNamesOnly(await readFile(samplePath, 'utf8'));
                break;
            }
            catch {
                // Ignore unreadable template
            }
        }
    }
    return {
        codeFileCount,
        hasGraphifyGraph,
        hasNativeAgentsMd,
        hasDesignSystemMaster,
        techStackLines,
        directoryTreeLines,
        dbSchemaLines,
        envVarNames,
    };
}
/* ── Enriched 7-Section `prompt-template.md` (Section 5.3 & Rule 2.3.6) ─────── */
export function generatePromptTemplateMarkdown(projectId) {
    return [
        '# FEATURE SPECIFICATION TEMPLATE (LEAN ADAPTIVE V3.1 — SECTION 17.3 ENRICHED)',
        '',
        '```text',
        'TASK ID: <FEATURE-ID>',
        'SPEC VERSION: 1.0.0',
        'SPEC HASH: <LF-SHA256>',
        `PROJECT ID: ${projectId}`,
        'BASE GIT COMMIT: <git-commit-or-UNCOMMITTED>',
        'RESEARCH STATUS: RESEARCHED',
        'RISK TIER: T2',
        '```',
        '',
        '## 1. Objective',
        '- **GOAL:** <Mục tiêu kỹ thuật & nghiệp vụ đo kiểm được>',
        '- **EXPECTED BEHAVIOR:** <Hành vi hệ thống phải đạt được>',
        '- **CURRENT ACTUAL BEHAVIOR:** <Hành vi hiện tại đã xác minh từ mã nguồn>',
        '- **NON-GOALS:** <Những phần chủ đích không làm trong phạm vi này>',
        '',
        '## 2. Scope & Files (`READ / WRITE / LOCKED`)',
        '- **READ FILES:**',
        '  - `<path/to/context-file>` — <symbol / contract liên quan>',
        '- **WRITE FILES:**',
        '  - `<path/to/target-file>` — <thay đổi tối thiểu dự kiến>',
        '- **LOCKED FILES:**',
        '  - `<path/to/protected-file>` — <bất biến không được chạm>',
        '- **EXACT SOURCE REFERENCES & DEPENDENCY MAPPING:**',
        '  - `<file:line>` (`<symbol>`) -> `<caller/callee>`',
        '',
        '## 3. Business Logic — Step-by-Step Execution',
        '1. **Điểm bắt đầu & dữ liệu đầu vào:** <entry point + input contract>',
        '2. **Các bước xử lý tuần tự:** <logic chi tiết, không dùng từ mơ hồ như "make it robust">',
        '3. **DATA FLOW & STATE TRANSITIONS:** <luồng dữ liệu và chuyển trạng thái>',
        '4. **Đầu ra & Side Effects:** <output + tác động phụ có kiểm soát>',
        '',
        '## 4. Constraints & Error Handling',
        '- **INPUT / OUTPUT CONTRACTS:** <kiểu dữ liệu, chữ ký hàm/API>',
        '- **VALIDATION RULES & ERROR CONTRACTS:** <kiểm tra biên, mã lỗi, không nuốt exception>',
        '- **SECURITY & DATA INTEGRITY:** <bảo vệ secret, phân quyền, toàn vẹn dữ liệu>',
        '- **BACKWARD COMPATIBILITY & PERFORMANCE CONSTRAINTS:** <tương thích ngược, giới hạn hiệu năng>',
        '- **EDGE CASES:** <các ca biên bắt buộc xử lý>',
        '',
        '## 5. Definition of Done & Acceptance Matrix',
        '- **TEST PLAN & EXPECTED TEST COMMANDS:**',
        '  - `<lệnh test mục tiêu>` -> `<kết quả kỳ vọng>`',
        '- **FINAL PASS CRITERIA:** Toàn bộ tiêu chí bên dưới đạt `PASS` bằng bằng chứng thực thi và qua Diff Gate.',
        '',
        '| Criterion ID | Expected Behavior | Test / Evidence | Result |',
        '|---|---|---|---|',
        '| AC-01 | <Hành vi kỳ vọng 1> | <Unit/Integration test hoặc lệnh kiểm chứng> | NOT RUN |',
        '| AC-02 | <Không gây hồi quy các luồng liên quan> | <Build/Typecheck + Regression test> | NOT RUN |',
        '',
        '## 6. Architecture Evidence & Assumptions',
        '- **ARCHITECTURAL DECISION:** <Phương án được chọn phù hợp kiến trúc hiện hữu>',
        '- **REJECTED ALTERNATIVES & RATIONALE:** <Phương án loại bỏ + lý do>',
        '- **VERIFIED FACTS:** <Sự thật đã đọc trực tiếp từ code/test kèm `file` + `symbol` + commit>',
        '- **INFERRED FACTS:** <Suy luận hợp lý từ cấu trúc liên kết, chưa chạy runtime>',
        '- **ASSUMPTIONS:** <Giả định cần giữ ổn định>',
        '- **OPEN QUESTIONS:** `None` (hoặc tối đa 3 câu hỏi gộp 1 lượt kèm lựa chọn mặc định đề xuất)',
        '',
        '## 7. Implementation Risks, Stop Conditions & Rollback',
        '- **REGRESSION RISKS:** <Rủi ro hồi quy trên module lân cận>',
        '- **STOP CONDITIONS:** <Dừng ngay nếu lệch contract/schema/auth/LOCKED hoặc phát sinh `MATERIAL SPEC DEVIATION`>',
        '- **ROLLBACK / RECOVERY:** <`git revert` hoặc bước khôi phục an toàn>',
        '',
    ].join('\n');
}
export async function initializeProjectContext(workingDirectory, options = {}) {
    const resolution = await resolveRepositoryRoot(workingDirectory);
    if (resolution.kind === 'multi-repo-container') {
        return {
            ok: false,
            status: 'multi-repo-container',
            message: [
                `Phát hiện thư mục cha chứa nhiều Git repository độc lập tại \`${resolution.containerDir}\`:`,
                ...resolution.childRepos.map((repo) => `  - \`${repo}/\``),
                'Vui lòng chuyển thư mục làm việc (`workingDirectory`) vào đúng repository mục tiêu trước khi chạy `/khoi-tao-du-an` để bảo đảm cô lập ngữ cảnh đa dự án.',
            ].join('\n'),
        };
    }
    const { rootDir, projectId, repoName, headCommit } = resolution;
    const isGitRepo = resolution.kind === 'git';
    const blueprintPath = join(rootDir, MASTER_BLUEPRINT_FILENAME);
    const templatePath = join(rootDir, PROMPT_TEMPLATE_FILENAME);
    const featuresDir = join(rootDir, FEATURES_REL_DIR);
    const blueprintExists = await pathExists(blueprintPath);
    const templateExists = await pathExists(templatePath);
    const existingIndex = await readProjectIndex(rootDir);
    await mkdir(featuresDir, { recursive: true });
    const facts = await inspectRepositoryFacts(rootDir);
    const nowIso = new Date().toISOString();
    // Preserve existing user-edited documents unless explicit regeneration is requested.
    if ((blueprintExists || templateExists) && !options.forceRegenerate) {
        let staticPrefixHash = existingIndex?.staticPrefixHash ?? '';
        let discrepancyNote = '';
        if (blueprintExists) {
            const existingRaw = await readFile(blueprintPath, 'utf8');
            try {
                const parsed = parseBlueprintSections(existingRaw);
                if (existingIndex && existingIndex.staticPrefixHash !== parsed.staticPrefixHash) {
                    discrepancyNote = `\n- Cảnh báo: Static Prefix trên đĩa khác với hash trong \`index.json\` (dùng \`/dong-bo --rebaseline\` nếu bạn vừa chủ đích cập nhật Kiến trúc Phần 1).`;
                }
                staticPrefixHash = existingIndex?.staticPrefixHash ?? parsed.staticPrefixHash;
            }
            catch (error) {
                discrepancyNote = `\n- Cảnh báo cấu trúc \`master-blueprint.md\`: ${error instanceof Error ? error.message : String(error)}`;
            }
        }
        else {
            const freshBlueprint = buildDefaultBlueprint(repoName, projectId, facts, headCommit, nowIso);
            await writeTextAtomic(blueprintPath, freshBlueprint);
            staticPrefixHash = parseBlueprintSections(freshBlueprint).staticPrefixHash;
        }
        if (!templateExists) {
            await writeTextAtomic(templatePath, generatePromptTemplateMarkdown(projectId));
        }
        const indexDoc = {
            schemaVersion: '3.1.0',
            projectId,
            repoName,
            rootPath: rootDir,
            isGitRepo,
            blueprintVersion: existingIndex?.blueprintVersion ?? 1,
            staticPrefixHash,
            lastSyncCheckpoint: headCommit ?? 'UNCOMMITTED',
            lastGitCommit: headCommit,
            lastVerifiedSyncAt: nowIso,
            features: existingIndex?.features ?? {},
        };
        await writeProjectIndex(rootDir, indexDoc);
        return {
            ok: true,
            status: 'preserved-existing',
            projectId,
            rootDir,
            index: indexDoc,
            message: [
                `Đã bảo toàn tài liệu hiện có của dự án \`${repoName}\` (\`${projectId}\`) — không ghi đè chỉnh sửa của người dùng.`,
                `- Gốc dự án: \`${rootDir}\``,
                `- Git HEAD: \`${headCommit ?? 'non-git / chưa có commit'}\``,
                `- Static Prefix LF-SHA256: \`${staticPrefixHash.slice(0, 16)}...\``,
                `- Số file code ước lượng (bounded): \`${facts.codeFileCount}\` | Graphify: \`${facts.hasGraphifyGraph ? 'đã có' : 'chưa có'}\`${discrepancyNote}`,
            ].join('\n'),
        };
    }
    const blueprintContent = buildDefaultBlueprint(repoName, projectId, facts, headCommit, nowIso);
    const parsedBlueprint = parseBlueprintSections(blueprintContent);
    const templateContent = generatePromptTemplateMarkdown(projectId);
    await writeTextAtomic(blueprintPath, blueprintContent);
    await writeTextAtomic(templatePath, templateContent);
    const indexDoc = {
        schemaVersion: '3.1.0',
        projectId,
        repoName,
        rootPath: rootDir,
        isGitRepo,
        blueprintVersion: existingIndex ? existingIndex.blueprintVersion + 1 : 1,
        staticPrefixHash: parsedBlueprint.staticPrefixHash,
        lastSyncCheckpoint: headCommit ?? 'UNCOMMITTED',
        lastGitCommit: headCommit,
        lastVerifiedSyncAt: nowIso,
        features: existingIndex?.features ?? {},
    };
    await writeProjectIndex(rootDir, indexDoc);
    return {
        ok: true,
        status: options.forceRegenerate ? 'regenerated' : 'initialized',
        projectId,
        rootDir,
        index: indexDoc,
        message: [
            `Khởi tạo thành công ngữ cảnh dự án \`${repoName}\` (\`${projectId}\`).`,
            `- Đã tạo: \`master-blueprint.md\`, \`prompt-template.md\`, \`.dsh/project/index.json\`, \`.dsh/project/features/\``,
            `- Static Prefix LF-SHA256: \`${parsedBlueprint.staticPrefixHash.slice(0, 16)}...\``,
            `- Git checkpoint: \`${headCommit ?? 'UNCOMMITTED'}\` | Native AGENTS.md: \`${facts.hasNativeAgentsMd ? 'có' : 'không'}\``,
        ].join('\n'),
    };
}
function buildDefaultBlueprint(repoName, projectId, facts, headCommit, nowIso) {
    const envSection = facts.envVarNames.length > 0
        ? facts.envVarNames.map((name) => `- \`${name}\` (chỉ lưu tên biến, không đọc giá trị bí mật)`).join('\n')
        : '- Chưa ghi nhận biến môi trường từ `.env.example` (tuyệt đối không đọc giá trị từ `.env`).';
    const staticPart = [
        '## Part 1 — Immutable Static Prefix (Architecture & Conventions)',
        `- **Repository:** \`${repoName}\` (\`${projectId}\`)`,
        '',
        '### 1.1 Tech Stack & Manifests (Verified Facts)',
        ...facts.techStackLines,
        '',
        '### 1.2 Directory Structure (Top-Level)',
        ...facts.directoryTreeLines,
        '',
        '### 1.3 Coding Conventions, Contracts & Safety',
        `- Native Repo Instructions (\`AGENTS.md\`/\`CLAUDE.md\`): \`${facts.hasNativeAgentsMd ? 'Present (loaded natively by Harness)' : 'None'}\``,
        `- UI/UX Design System (\`design-system/*/MASTER.md\`): \`${facts.hasDesignSystemMaster ? 'Present' : 'None'}\``,
        '- Type Safety & Error Handling: Giữ nguyên public contracts, validation biên và kiểm tra kiểu tĩnh; áp dụng Ponytail minimal-diff (YAGNI).',
        '',
        '### 1.4 Environment Variable Names (Values Redacted)',
        envSection,
    ].join('\n');
    const dynamicPart = [
        '## Part 2 — Dynamic Project State (Synchronized via `/dong-bo`)',
        `- **Last Verified Checkpoint:** \`${headCommit ?? 'UNCOMMITTED'}\``,
        `- **Last Verified Timestamp:** \`${nowIso}\``,
        '',
        '### 2.1 Database Schema & Models Status',
        ...facts.dbSchemaLines,
        '',
        '### 2.2 Feature Progress Ledger',
        '- (Chưa có tính năng nào được đăng ký trong `.dsh/project/features/`.)',
        '',
        '### 2.3 Pending Verification & Out-of-Scope Notes',
        '- `PENDING USER VERIFICATION`: None',
        '- `OUT-OF-SCOPE`: None',
    ].join('\n');
    return renderMasterBlueprint(staticPart, dynamicPart, '\n');
}
/* ── Feature Spec Reconciliation & State Transitions ────────────────────────── */
const ALLOWED_BUILD_SOURCE_STATES = new Set([
    'RESEARCHED',
    'REVIEW',
    'FAIL',
    'BLOCKED',
    'INTERRUPTED',
]);
export function canStartFeatureBuild(entry, currentDiskSpecHash, explicitRebuildConfirmed = false) {
    const hashChangedSinceResearch = currentDiskSpecHash !== entry.researchedSpecHash;
    const effectiveStatus = entry.status === 'RESEARCHED' && hashChangedSinceResearch ? 'REVIEW' : entry.status;
    if (effectiveStatus === 'BUILDING') {
        return {
            allowed: false,
            effectiveStatus,
            reason: `Tính năng \`${entry.id}\` đang ở trạng thái \`BUILDING\`. Hủy lượt chạy trước hoặc chuyển về \`INTERRUPTED\` trước khi chạy lại.`,
        };
    }
    if (effectiveStatus === 'PASS') {
        const baselinePassHash = entry.builtSpecHash ?? entry.specHash;
        const hashChangedSinceBuild = currentDiskSpecHash !== baselinePassHash;
        if (!hashChangedSinceBuild) {
            return {
                allowed: false,
                effectiveStatus,
                reason: `Tính năng \`${entry.id}\` đã \`PASS\` với cùng mã băm spec (\`${currentDiskSpecHash.slice(0, 12)}...\`). Chỉnh sửa file \`.md\` và xác nhận \`--rebuild\` nếu muốn triển khai lại.`,
            };
        }
        if (!explicitRebuildConfirmed) {
            return {
                allowed: false,
                effectiveStatus,
                reason: `Spec \`${entry.id}\` đã thay đổi sau khi \`PASS\`. Vui lòng chạy \`/xay-dung ${entry.id} --rebuild\` để xác nhận triển khai lại.`,
            };
        }
        return { allowed: true, effectiveStatus: 'REVIEW' };
    }
    if (ALLOWED_BUILD_SOURCE_STATES.has(effectiveStatus)) {
        return { allowed: true, effectiveStatus };
    }
    return {
        allowed: false,
        effectiveStatus,
        reason: `Không thể bắt đầu \`/xay-dung\` từ trạng thái \`${effectiveStatus}\`.`,
    };
}
/**
 * Reconcile `.dsh/project/features/*.md` files on disk with `index.json`,
 * automatically transitioning `RESEARCHED -> REVIEW` whenever the user edits
 * a spec file on disk.
 */
export async function reconcileDiskFeatures(projectRoot, indexDoc) {
    const featuresDir = join(projectRoot, FEATURES_REL_DIR);
    const nextFeatures = { ...indexDoc.features };
    const changed = [];
    if (await pathExists(featuresDir)) {
        const entries = await readdir(featuresDir, { withFileTypes: true });
        for (const entry of entries) {
            if (!entry.isFile() || !entry.name.endsWith('.md'))
                continue;
            const id = entry.name.slice(0, -3).toUpperCase();
            const absPath = join(featuresDir, entry.name);
            const raw = await readFile(absPath, 'utf8');
            const diskHash = computeLfSha256(stripEmbeddedSpecHashLine(raw));
            const existing = nextFeatures[id];
            const relSpecPath = relative(projectRoot, absPath).replace(/\\/g, '/');
            if (!existing) {
                nextFeatures[id] = {
                    id,
                    title: extractFeatureTitle(raw, id),
                    specPath: relSpecPath,
                    specVersion: extractMetadataField(raw, 'SPEC VERSION') ?? '1.0.0',
                    specHash: diskHash,
                    researchedSpecHash: diskHash,
                    status: 'RESEARCHED',
                    riskTier: extractMetadataField(raw, 'RISK TIER') ?? 'T2',
                    baseGitCommit: extractMetadataField(raw, 'BASE GIT COMMIT') ?? indexDoc.lastGitCommit,
                    updatedAt: new Date().toISOString(),
                    lastVerificationRef: null,
                };
                changed.push(id);
            }
            else if (existing.specHash !== diskHash) {
                const nextStatus = existing.status === 'RESEARCHED' ? 'REVIEW' : existing.status;
                nextFeatures[id] = {
                    ...existing,
                    title: extractFeatureTitle(raw, id),
                    specVersion: extractMetadataField(raw, 'SPEC VERSION') ?? existing.specVersion,
                    specHash: diskHash,
                    status: nextStatus,
                    updatedAt: new Date().toISOString(),
                };
                changed.push(id);
            }
        }
    }
    return {
        updatedIndex: {
            ...indexDoc,
            features: nextFeatures,
        },
        changedFeatureIds: changed.sort(),
    };
}
export function stripEmbeddedSpecHashLine(markdown) {
    return normalizeLf(markdown).replace(/^SPEC HASH:\s*.*$/m, 'SPEC HASH: <COMPUTED>');
}
function extractMetadataField(markdown, key) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = new RegExp(`^${escaped}:\\s*(.+?)\\s*$`, 'm').exec(normalizeLf(markdown));
    const value = match?.[1]?.trim();
    return value && !value.startsWith('<') ? value : undefined;
}
function extractFeatureTitle(markdown, fallbackId) {
    const firstHeading = /^#\s+(.+?)\s*$/m.exec(normalizeLf(markdown));
    if (firstHeading?.[1])
        return firstHeading[1].trim();
    return fallbackId;
}
/* ── Synchronization (`/dong-bo [--rebaseline]`) & Auto-Sync (Section 8.2) ──── */
export async function syncProjectState(workingDirectory, options = {}) {
    const resolution = await resolveRepositoryRoot(workingDirectory);
    if (resolution.kind === 'multi-repo-container') {
        return {
            ok: false,
            status: 'multi-repo-container',
            message: `Không thể đồng bộ trên thư mục chứa nhiều repo (\`${resolution.containerDir}\`). Hãy chọn một repo cụ thể.`,
        };
    }
    const { rootDir, headCommit } = resolution;
    const blueprintPath = join(rootDir, MASTER_BLUEPRINT_FILENAME);
    const indexDoc = await readProjectIndex(rootDir);
    if (!(await pathExists(blueprintPath)) || indexDoc === null) {
        return {
            ok: false,
            status: 'uninitialized',
            message: 'Dự án chưa được khởi tạo (`master-blueprint.md` hoặc `.dsh/project/index.json` chưa tồn tại). Chạy `/khoi-tao-du-an` trước khi đồng bộ.',
        };
    }
    const rawBefore = await readFile(blueprintPath, 'utf8');
    const parsedBefore = parseBlueprintSections(rawBefore);
    const preCheck = verifyStaticPrefixHash(rawBefore, indexDoc.staticPrefixHash);
    if (!preCheck.ok && !options.rebaseline) {
        return {
            ok: false,
            status: 'static-prefix-mismatch',
            diffSummary: preCheck.diffSummary,
            message: [
                'DỪNG ĐỒNG BỘ TỰ ĐỘNG: Phát hiện `Static Prefix` trong `master-blueprint.md` khác với hash chuẩn đã lưu!',
                `- Baseline SHA-256: \`${preCheck.expectedHash.slice(0, 16)}...\``,
                `- On-Disk SHA-256:  \`${preCheck.actualHash.slice(0, 16)}...\``,
                '- Nếu đây là chỉnh sửa kiến trúc có chủ đích của bạn, hãy chạy `/dong-bo --rebaseline` (hoặc `/project-sync --rebaseline`) để xác nhận cập nhật hash nền.',
            ].join('\n'),
        };
    }
    const { updatedIndex, changedFeatureIds } = await reconcileDiskFeatures(rootDir, indexDoc);
    const nextFeatures = { ...updatedIndex.features };
    const touchedIds = new Set(changedFeatureIds);
    const nowIso = new Date().toISOString();
    for (const update of options.featureUpdates ?? []) {
        const id = update.featureId.toUpperCase();
        const current = nextFeatures[id];
        if (!current)
            continue;
        nextFeatures[id] = {
            ...current,
            status: update.status,
            ...(update.status === 'PASS' ? { builtSpecHash: current.specHash } : {}),
            lastVerificationRef: update.verificationRef ?? current.lastVerificationRef,
            notes: update.notes !== undefined ? redactSecrets(update.notes) : current.notes,
            updatedAt: nowIso,
        };
        touchedIds.add(id);
    }
    const updatedDynamicState = buildSynchronizedDynamicState(parsedBefore.dynamicState, nextFeatures, headCommit, nowIso, options);
    // Write preserving original file line endings (`\r\n` or `\n`) and exact Static Prefix text.
    const candidateBlueprint = renderMasterBlueprint(parsedBefore.staticPrefix, updatedDynamicState, parsedBefore.lineEnding);
    const expectedFinalHash = options.rebaseline
        ? parsedBefore.staticPrefixHash
        : indexDoc.staticPrefixHash;
    const postCheck = verifyStaticPrefixHash(candidateBlueprint, expectedFinalHash, parsedBefore.staticPrefix);
    if (!postCheck.ok) {
        return {
            ok: false,
            status: 'static-prefix-mismatch',
            diffSummary: postCheck.diffSummary,
            message: 'LỖI BẢO VỆ BẤT BIẾN: Quá trình tạo bản nháp làm thay đổi Static Prefix ngoài ý muốn; đã hủy ghi file.',
        };
    }
    await writeTextAtomic(blueprintPath, candidateBlueprint);
    const nextBlueprintVersion = options.rebaseline
        ? indexDoc.blueprintVersion + 1
        : indexDoc.blueprintVersion;
    const finalIndex = {
        ...updatedIndex,
        blueprintVersion: nextBlueprintVersion,
        staticPrefixHash: expectedFinalHash,
        lastSyncCheckpoint: headCommit ?? 'UNCOMMITTED',
        lastGitCommit: headCommit,
        lastVerifiedSyncAt: nowIso,
        features: nextFeatures,
    };
    await writeProjectIndex(rootDir, finalIndex);
    return {
        ok: true,
        status: options.rebaseline ? 'rebaselined' : 'synced',
        staticPrefixHash: expectedFinalHash,
        blueprintVersion: nextBlueprintVersion,
        changedFeatures: [...touchedIds].sort(),
        message: options.rebaseline
            ? `Đã cập nhật baseline Static Prefix thành công (v${nextBlueprintVersion}, SHA-256: \`${expectedFinalHash.slice(0, 16)}...\`) và đồng bộ Dynamic State.`
            : `Đã đồng bộ Dynamic State thành công (Static Prefix bất biến \`${expectedFinalHash.slice(0, 16)}...\` được bảo toàn).`,
    };
}
function buildSynchronizedDynamicState(previousDynamicState, features, headCommit, nowIso, options) {
    const prevLf = normalizeLf(previousDynamicState);
    // Preserve user-authored DB Schema section (`### 2.1 ...` up to `### 2.2`) when present.
    const dbMatch = /### 2\.1[^\n]*\n([\s\S]*?)(?=\n### 2\.2|$)/.exec(prevLf);
    const dbBody = dbMatch?.[1]?.trim() ?? '- (Giữ nguyên trạng thái DB Schema hiện tại)';
    // Preserve existing Pending Verification & Out-of-Scope lines and append new ones without erasing history.
    const prevNotesMatch = /### 2\.3[^\n]*\n([\s\S]*)$/.exec(prevLf);
    const existingNotesLines = (prevNotesMatch?.[1]?.trim().split('\n') ?? []).filter((line) => line.trim().length > 0);
    if (options.pendingVerificationNote) {
        existingNotesLines.push(`- \`PENDING USER VERIFICATION\` (${nowIso}): ${redactSecrets(options.pendingVerificationNote)}`);
    }
    if (options.outOfScopeNote) {
        existingNotesLines.push(`- \`OUT-OF-SCOPE\` (${nowIso}): ${redactSecrets(options.outOfScopeNote)}`);
    }
    if (options.completedNote) {
        existingNotesLines.push(`- \`VERIFIED PASS\` (${nowIso}): ${redactSecrets(options.completedNote)}`);
    }
    const notesBody = existingNotesLines.length > 0
        ? existingNotesLines.join('\n')
        : '- `PENDING USER VERIFICATION`: None\n- `OUT-OF-SCOPE`: None';
    const featureEntries = Object.values(features).sort((a, b) => a.id.localeCompare(b.id));
    const featureLines = featureEntries.length === 0
        ? ['- (Chưa có tính năng nào được đăng ký trong `.dsh/project/features/`.)']
        : featureEntries.map((f) => {
            const noteSuffix = f.notes ? ` — ${redactSecrets(f.notes)}` : '';
            return `- **${f.id}** (\`${f.status}\`, \`${f.riskTier}\`, hash \`${f.specHash.slice(0, 10)}\`, path \`${f.specPath}\`)${noteSuffix}`;
        });
    return [
        '## Part 2 — Dynamic Project State (Synchronized via `/dong-bo`)',
        `- **Last Verified Checkpoint:** \`${headCommit ?? 'UNCOMMITTED'}\``,
        `- **Last Verified Timestamp:** \`${nowIso}\``,
        '',
        '### 2.1 Database Schema & Models Status',
        dbBody,
        '',
        '### 2.2 Feature Progress Ledger',
        ...featureLines,
        '',
        '### 2.3 Pending Verification & Out-of-Scope Notes',
        notesBody,
    ].join('\n');
}
/**
 * Conditional Auto-Sync after `/xay-dung` or `/thuc-thi` (Section 8.2):
 * 1. Clean no-op on uninitialized repositories (`master-blueprint.md` or `index.json` absent).
 * 2. Runs ONLY when verified `PASS` — explicitly skips Two-Branch Nhánh A
 *    (`BRANCH_A` stops at `PENDING INDEPENDENT TEST (BRANCH B)`) so features are
 *    never prematurely marked complete before Nhánh B QA passes.
 */
export async function autoSyncAfterExecution(workingDirectory, summary) {
    const resolution = await resolveRepositoryRoot(workingDirectory);
    if (resolution.kind === 'multi-repo-container') {
        return { status: 'noop-uninitialized' };
    }
    const blueprintPath = join(resolution.rootDir, MASTER_BLUEPRINT_FILENAME);
    const indexPath = join(resolution.rootDir, PROJECT_INDEX_REL_PATH);
    if (!(await pathExists(blueprintPath)) || !(await pathExists(indexPath))) {
        return { status: 'noop-uninitialized' };
    }
    if (summary.taskResult !== 'PASS' || summary.twoBranchMode === 'BRANCH_A') {
        return { status: 'skipped-not-verified-pass' };
    }
    const outcome = await syncProjectState(workingDirectory, {
        completedNote: summary.summaryNote,
        pendingVerificationNote: summary.pendingUserVerification
            ? `Chờ kiểm tra thực tế từ người dùng (${summary.featureId ?? summary.workflow})`
            : undefined,
        outOfScopeNote: summary.outOfScopeNote,
        featureUpdates: summary.featureId
            ? [
                {
                    featureId: summary.featureId,
                    status: 'PASS',
                    verificationRef: summary.verificationRef,
                    notes: summary.summaryNote,
                },
            ]
            : undefined,
    });
    return {
        status: outcome.ok ? 'synced' : 'sync-halted',
        outcome,
    };
}
/* ── Zero-AI Status & Feature List Formatters (`/trang-thai`, `/danh-sach-tinh-nang`) */
export async function formatProjectStatusReport(workingDirectory) {
    const resolution = await resolveRepositoryRoot(workingDirectory);
    if (resolution.kind === 'multi-repo-container') {
        return [
            'TRẠNG THÁI DỰ ÁN: ĐA REPOSITORY CONTAINER (CHƯA CHỌN REPO ĐÍCH)',
            `- Thư mục hiện tại: \`${resolution.containerDir}\``,
            `- Các Git repo con phát hiện (${resolution.childRepos.length}): ${resolution.childRepos.map((r) => `\`${r}/\``).join(', ')}`,
            '- Hành động đề xuất: Chuyển `workingDirectory` vào đúng repo cần làm việc.',
        ].join('\n');
    }
    const { rootDir, projectId, repoName, headCommit } = resolution;
    const gitSummary = resolution.kind === 'git' ? await getGitWorkingTreeSummary(rootDir) : null;
    const indexDoc = await readProjectIndex(rootDir);
    const blueprintPath = join(rootDir, MASTER_BLUEPRINT_FILENAME);
    const hasBlueprint = await pathExists(blueprintPath);
    if (!hasBlueprint || indexDoc === null) {
        return [
            `TRẠNG THÁI DỰ ÁN: CHƯA KHỞI TẠO (\`${repoName}\`)`,
            `- Project ID: \`${projectId}\``,
            `- Đường dẫn gốc: \`${rootDir}\``,
            `- Git HEAD: \`${headCommit ?? 'N/A'}\`${gitSummary ? ` (${gitSummary.clean ? 'sạch' : `${gitSummary.modifiedCount} sửa đổi, ${gitSummary.untrackedCount} untracked`})` : ''}`,
            '- Chế độ `/thuc-thi` & `/sua-loi` vẫn hoạt động trực tiếp mà không cần khởi tạo; dùng `/khoi-tao-du-an` nếu muốn bật quản lý Blueprint & Feature Specs.',
        ].join('\n');
    }
    const rawBlueprint = await readFile(blueprintPath, 'utf8');
    const hashCheck = verifyStaticPrefixHash(rawBlueprint, indexDoc.staticPrefixHash);
    const { updatedIndex } = await reconcileDiskFeatures(rootDir, indexDoc);
    const features = Object.values(updatedIndex.features);
    const countsByStatus = {};
    for (const f of features) {
        countsByStatus[f.status] = (countsByStatus[f.status] ?? 0) + 1;
    }
    const statusSummary = features.length === 0
        ? '0 tính năng'
        : Object.entries(countsByStatus)
            .map(([k, v]) => `${k}: ${v}`)
            .join(', ');
    return [
        `TRẠNG THÁI DỰ ÁN: \`${repoName}\` (\`${indexDoc.projectId}\`)`,
        `- Đường dẫn gốc: \`${rootDir}\``,
        `- Blueprint v${indexDoc.blueprintVersion} | Static Prefix: ${hashCheck.ok ? `HỢP LỆ (\`${hashCheck.actualHash.slice(0, 12)}...\`)` : `LỆCH BASELINE (\`${hashCheck.actualHash.slice(0, 12)}...\`, cần \`/dong-bo --rebaseline\`)`}`,
        `- Đồng bộ gần nhất: \`${indexDoc.lastVerifiedSyncAt}\` tại checkpoint \`${indexDoc.lastSyncCheckpoint}\``,
        `- Git hiện tại: \`${headCommit ?? 'N/A'}\`${gitSummary ? ` (${gitSummary.clean ? 'working tree sạch' : `${gitSummary.modifiedCount} file sửa, ${gitSummary.untrackedCount} untracked`})` : ''}`,
        `- Tổng quan tính năng (${features.length}): ${statusSummary}`,
    ].join('\n');
}
export async function formatFeatureListReport(workingDirectory) {
    const resolution = await resolveRepositoryRoot(workingDirectory);
    if (resolution.kind === 'multi-repo-container') {
        return `Không thể liệt kê tính năng trên thư mục chứa nhiều repo (\`${resolution.containerDir}\`). Hãy chọn một repo cụ thể.`;
    }
    const indexDoc = await readProjectIndex(resolution.rootDir);
    if (indexDoc === null) {
        return `Dự án \`${resolution.repoName}\` chưa có \`.dsh/project/index.json\`. Chạy \`/khoi-tao-du-an\` và \`/nghien-cuu\` để tạo đặc tả tính năng.`;
    }
    const { updatedIndex, changedFeatureIds } = await reconcileDiskFeatures(resolution.rootDir, indexDoc);
    if (changedFeatureIds.length > 0) {
        await writeProjectIndex(resolution.rootDir, updatedIndex);
    }
    const features = Object.values(updatedIndex.features).sort((a, b) => a.id.localeCompare(b.id));
    if (features.length === 0) {
        return `Dự án \`${resolution.repoName}\` hiện chưa có đặc tả tính năng nào trong \`.dsh/project/features/\`. Dùng \`/nghien-cuu <ID>: <mô tả>\` để tạo mới.`;
    }
    const lines = [
        `DANH SÁCH TÍNH NĂNG — \`${resolution.repoName}\` (${features.length} tính năng):`,
        '| Feature ID | Trạng thái | Cấp rủi ro | Phiên bản | Spec Hash (LF) | File đặc tả |',
        '|---|---|---|---|---|---|',
        ...features.map((f) => `| \`${f.id}\` | \`${f.status}\` | \`${f.riskTier}\` | \`${f.specVersion}\` | \`${f.specHash.slice(0, 12)}\` | \`${f.specPath}\` |`),
    ];
    return lines.join('\n');
}
//# sourceMappingURL=project-context-manager.js.map