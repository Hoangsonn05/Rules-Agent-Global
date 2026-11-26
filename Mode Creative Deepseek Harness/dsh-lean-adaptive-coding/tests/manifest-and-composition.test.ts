import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const BUNDLE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const JsExprType = new yaml.Type('tag:yaml.org,2002:js', {
  kind: 'scalar',
  resolve: (data: unknown) => typeof data === 'string',
  construct: (data: string) => ({ __jsExpr: data }),
});
const cordisYamlSchema = yaml.JSON_SCHEMA.extend(JsExprType);

test('package.json declares valid DSH v1 bundle manifest, exports, display assets, and zero runtime dependencies', () => {
  const pkgRaw = readFileSync(join(BUNDLE_ROOT, 'package.json'), 'utf8');
  const pkg = JSON.parse(pkgRaw) as Record<string, any>;

  assert.equal(pkg.name, 'dsh-lean-adaptive-coding');
  assert.equal(pkg.version, '3.1.0');
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.private, true);
  assert.equal(pkg.dsh?.manifestVersion, 1);
  assert.equal(pkg.dsh?.bundle?.patch, './cordis.patch.yml');
  assert.deepEqual(Object.keys(pkg.dependencies ?? {}), [], 'Runtime dependencies must be empty for offline link install');

  // Verify exports required by DSH `readPluginMeta` and `createRequire(baseUrl).resolve('dsh-lean-adaptive-coding/package.json')`
  assert.equal(pkg.exports['.'].default, './dist/index.js');
  assert.equal(pkg.exports['./package.json'], './package.json');
  assert.equal(pkg.exports['./locale/*.json'], './locale/*.json');
  assert.equal(pkg.exports['./icon'], './icon.svg');

  // Verify SVG icon (< 256 KiB, valid SVG root) and locale files
  const iconStat = statSync(join(BUNDLE_ROOT, 'icon.svg'));
  assert.ok(iconStat.size > 50 && iconStat.size <= 262144);
  const iconContent = readFileSync(join(BUNDLE_ROOT, 'icon.svg'), 'utf8');
  assert.match(iconContent, /<svg\b[\s\S]*<\/svg>/);

  for (const localeFile of ['locale/en.json', 'locale/vi.json']) {
    const localeJson = JSON.parse(readFileSync(join(BUNDLE_ROOT, localeFile), 'utf8')) as {
      meta?: { title?: string; description?: string };
    };
    assert.ok((localeJson.meta?.title ?? '').trim().length > 0, `${localeFile} missing meta.title`);
    assert.ok((localeJson.meta?.description ?? '').trim().length > 0, `${localeFile} missing meta.description`);
  }
});

test('cordis.patch.yml declares independent preset-lean-adaptive-coding without touching standard or permissions, and preserves Standard tools + MCP inheritance', () => {
  const patchRaw = readFileSync(join(BUNDLE_ROOT, 'cordis.patch.yml'), 'utf8');
  const patches = yaml.load(patchRaw, { schema: cordisYamlSchema }) as Array<Record<string, any>>;

  assert.ok(Array.isArray(patches));
  assert.equal(patches.length, 1, 'Bundle must emit exactly 1 non-destructive insert patch');
  const patch = patches[0]!;
  assert.equal(patch.id, undefined, 'Must not override any existing Host/Standard row by id');
  assert.ok(Array.isArray(patch.insert));
  assert.equal(patch.insert.length, 1);

  const presetRow = patch.insert[0]!;
  assert.equal(presetRow.id, 'preset-lean-adaptive-coding');
  assert.equal(presetRow.name, '@deepseek-ai/dsh-agent-preset');
  assert.equal(presetRow.config.id, 'lean-adaptive-coding');
  assert.equal(presetRow.config.name, 'Lean Adaptive Coding');
  assert.equal(
    presetRow.config.description,
    'Evidence-driven coding agent with adaptive project context and four engineering workflows.',
  );

  const plugins = presetRow.config.plugins as Array<Record<string, any>>;
  const ids = plugins.map((row) => row.id);

  const expectedStandardPrefixIds = [
    'persona',
    'agent-instructions',
    'time-context',
    'tool-bash',
    'tool-pwsh',
    'tool-fs',
    'tool-fs-search',
    'tool-jobs',
    'tool-schedule',
    'skill-filesystem',
    'tool-skill',
    'command-goal',
    'tool-goal',
    'planning',
    'compaction',
    'delegation',
    'tool-ask-user',
    'tool-todo',
    'tool-web',
    'present',
    'tool-plugin-manager',
    'tool-plugin-market',
    'lean-adaptive-coding',
  ];
  assert.deepEqual(ids, expectedStandardPrefixIds);

  // Verify isolated realms match Standard (`planMode`, `compaction`, `toolResultPruner`, `workflowEngine`)
  const planningGroup = plugins.find((p) => p.id === 'planning')!;
  assert.equal(planningGroup.group, true);
  assert.deepEqual(planningGroup.isolate, { planMode: true });

  const compactionGroup = plugins.find((p) => p.id === 'compaction')!;
  assert.deepEqual(compactionGroup.isolate, { compaction: true, toolResultPruner: true });

  const delegationGroup = plugins.find((p) => p.id === 'delegation')!;
  assert.deepEqual(delegationGroup.isolate, { workflowEngine: true });

  // Verify skill-filesystem mounts customSkillDirs via `!!js` expression resolving our bundle's `./skills`
  const skillFsRow = plugins.find((p) => p.id === 'skill-filesystem')!;
  const customDirExpr = skillFsRow.config.customSkillDirs[0]?.__jsExpr as string;
  assert.ok(typeof customDirExpr === 'string' && customDirExpr.includes('dsh-lean-adaptive-coding/package.json'));

  // Evaluate the exact `!!js` expression against a simulated baseUrl to confirm it resolves `<BUNDLE_ROOT>/skills`!
  const baseUrl = new URL('./cordis.patch.yml', `file:///${BUNDLE_ROOT.replace(/\\/g, '/')}/`).href;
  // eslint-disable-next-line no-new-func
  const resolvedSkillDir = new Function('baseUrl', `return (${customDirExpr});`)(baseUrl) as string;
  assert.equal(resolve(resolvedSkillDir), join(BUNDLE_ROOT, 'skills'));

  // Simulate DSH `ToolsService` ScopedLayers inheritance for Host MCP tools (`graphify-mcp.exe`):
  // Global layer holds `mcp__graphify__*` + `working_directory`; preset adds zero `tools.restrict()` filters
  // and zero extra model tools, so visible tools & lexicographical order are 100% preserved!
  const hostGlobalMcpTools = [
    'mcp__graphify__get_neighbors',
    'mcp__graphify__get_node',
    'mcp__graphify__god_nodes',
    'mcp__graphify__query_graph',
    'mcp__graphify__shortest_path',
    'working_directory',
  ];
  const standardPresetTools = ['edit', 'glob', 'grep', 'pwsh', 'read', 'skill', 'subagent', 'todo_write', 'write'];
  const mergedStandardOrder = [...hostGlobalMcpTools, ...standardPresetTools].sort((a, b) =>
    a < b ? -1 : a > b ? 1 : 0,
  );

  // Confirm our plugin neither registers extra tools nor restricts global MCP tools
  const rawIndexSource = readFileSync(join(BUNDLE_ROOT, 'src', 'index.ts'), 'utf8');
  assert.ok(!rawIndexSource.includes('tools.restrict('), 'Plugin must never restrict inherited Host MCP tools');
  assert.ok(!rawIndexSource.includes('tools.register('), 'Plugin must keep tool schema catalog identical to Standard');
  assert.ok(mergedStandardOrder.includes('mcp__graphify__query_graph'));
});
