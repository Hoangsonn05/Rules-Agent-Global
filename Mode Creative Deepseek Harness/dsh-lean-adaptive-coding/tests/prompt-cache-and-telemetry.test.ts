import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import fs from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { CORE_KERNEL_SECTION_NAME, CORE_KERNEL_SECTION_ORDER, CORE_KERNEL_TEXT } from '../src/core-kernel.js';
import { MASTER_BLUEPRINT_FILENAME, initializeProjectContext } from '../src/project-context-manager.js';
import {
  PromptCacheOptimizer,
  SESSION_BASELINE_CONTEXT_NAME,
  inspectProviderCacheTelemetry,
  planAdaptiveContext,
} from '../src/prompt-cache-optimizer.js';
import type {
  DshAgent,
  DshCordisContext,
  DshPromptContextInput,
  DshPromptSectionInput,
  DshSession,
} from '../src/types.js';

/**
 * Exact replica of `@deepseek-ai/dsh-system-prompt`'s strict `renderPrompt` / `interpolate`
 * rule: throws if `interpolate !== false` and unknown `{{...}}` groups appear!
 */
function simulateDshRenderText(
  entry: { name: string; text: string; interpolate?: boolean },
  variables: Record<string, string> = {},
): string {
  if (entry.interpolate === false) return entry.text;
  const groupAt = /^\{\{([^{}]*)\}\}/;
  const varName = /^[a-z][a-z0-9_]*$/;
  let result = '';
  let last = 0;
  for (let open = entry.text.indexOf('{{'); open >= 0; open = entry.text.indexOf('{{', last)) {
    const group = groupAt.exec(entry.text.slice(open));
    if (!group) {
      if (entry.text.indexOf('}}', open + 2) >= 0) {
        throw new Error(`Malformed variable group in ${entry.name}`);
      }
      result += entry.text.slice(last, open + 2);
      last = open + 2;
      continue;
    }
    const name = group[0].slice(2, -2);
    if (!varName.test(name) || !Object.hasOwn(variables, name)) {
      throw new Error(`Unresolved variable {{${name}}} in ${entry.name}`);
    }
    result += entry.text.slice(last, open) + variables[name]!;
    last = open + group[0].length;
  }
  return result + entry.text.slice(last);
}

test('Prompt assembly contract: invariant section across repos & Levels 1/2/3, ordered >10200, interpolate: false safe with {{...}}, zero sync I/O in callbacks, session-frozen head + append-only deltas, zero AGENTS.md/GLOBAL_RULES.md duplication', async () => {
  const dirA = await mkdtemp(join(tmpdir(), 'dsh-lac-cacheA-'));
  const dirB = await mkdtemp(join(tmpdir(), 'dsh-lac-cacheB-'));
  try {
    await mkdir(join(dirA, '.git'), { recursive: true });
    await mkdir(join(dirB, '.git'), { recursive: true });
    await writeFile(join(dirA, 'AGENTS.md'), 'SECRET_UNIQUE_REPO_AGENTS_MD_MARKER_XYZ\n', 'utf8');
    await initializeProjectContext(dirA);

    // Inject literal `{{handlebars_fixture}}` and `{{cwd}}` inside Static Prefix of dirA
    const bpPath = join(dirA, MASTER_BLUEPRINT_FILENAME);
    const bpText = fs.readFileSync(bpPath, 'utf8').replace(
      '### 1.3 Coding Conventions, Contracts & Safety',
      '### 1.3 Coding Conventions, Contracts & Safety\n- Template syntax example: `{{user_id}}` and `{{cwd}}` and `{{MustacheBlock}}`',
    );
    await writeFile(bpPath, bpText, 'utf8');

    const registeredSections: DshPromptSectionInput[] = [];
    const registeredContexts: DshPromptContextInput[] = [];
    const mockCtx: DshCordisContext = {
      systemPrompt: {
        section(sec) {
          registeredSections.push(sec);
          return () => undefined;
        },
        context(ctxEntry) {
          registeredContexts.push(ctxEntry);
          return () => undefined;
        },
      },
      commands: {
        register: () => () => undefined,
      },
      get: () => undefined,
      effect: () => () => undefined,
      on: () => () => undefined,
    };

    const optimizer = new PromptCacheOptimizer();
    optimizer.registerPromptContributions(mockCtx);

    assert.equal(registeredSections.length, 1);
    assert.equal(registeredContexts.length, 1);

    const kernelSection = registeredSections[0]!;
    const sessionContext = registeredContexts[0]!;

    assert.equal(kernelSection.name, CORE_KERNEL_SECTION_NAME);
    assert.ok(kernelSection.order > 10200 && kernelSection.order === CORE_KERNEL_SECTION_ORDER);
    assert.equal(kernelSection.interpolate, false, 'section() MUST set interpolate: false');
    assert.equal(sessionContext.name, SESSION_BASELINE_CONTEXT_NAME);
    assert.equal(sessionContext.interpolate, false, 'context() MUST set interpolate: false');

    // Warm two independent sessions on two different repositories
    const sessionA: DshSession = { id: 'sess-A', header: { cwd: dirA }, append: () => ({ seq: 1, type: 'x', data: {} }) };
    const sessionB: DshSession = { id: 'sess-B', header: { cwd: dirB }, append: () => ({ seq: 1, type: 'x', data: {} }) };
    await optimizer.ensureSessionBaselineFrozen(sessionA, dirA);
    await optimizer.ensureSessionBaselineFrozen(sessionB, dirB);

    // Guard against ANY synchronous fs / child_process calls during prompt assembly callbacks!
    const origReadFileSync = fs.readFileSync;
    const origExecSync = childProcess.execSync;
    const origExecFileSync = childProcess.execFileSync;
    let syncIoCalled = false;
    fs.readFileSync = (() => {
      syncIoCalled = true;
      throw new Error('Sync fs.readFileSync forbidden in prompt callback');
    }) as typeof fs.readFileSync;
    childProcess.execSync = (() => {
      syncIoCalled = true;
      throw new Error('Sync execSync forbidden in prompt callback');
    }) as typeof childProcess.execSync;
    childProcess.execFileSync = (() => {
      syncIoCalled = true;
      throw new Error('Sync execFileSync forbidden in prompt callback');
    }) as typeof childProcess.execFileSync;

    let renderedKernelA = '';
    let renderedKernelB = '';
    let renderedCtxA1 = '';
    try {
      const dummyAgentA = { session: sessionA } as DshAgent;
      const dummyAgentB = { session: sessionB } as DshAgent;
      renderedKernelA =
        typeof kernelSection.text === 'function' ? kernelSection.text({ agent: dummyAgentA }) : kernelSection.text;
      renderedKernelB =
        typeof kernelSection.text === 'function' ? kernelSection.text({ agent: dummyAgentB }) : kernelSection.text;
      renderedCtxA1 =
        typeof sessionContext.text === 'function' ? sessionContext.text({ agent: dummyAgentA }) : sessionContext.text;
    } finally {
      fs.readFileSync = origReadFileSync;
      childProcess.execSync = origExecSync;
      childProcess.execFileSync = origExecFileSync;
    }

    assert.equal(syncIoCalled, false, 'Prompt callbacks must perform ZERO sync I/O');
    assert.equal(renderedKernelA, renderedKernelB, 'Core Kernel must be 100% invariant across repositories');
    assert.equal(renderedKernelA, CORE_KERNEL_TEXT);

    // Verify Adaptive Context Levels 1/2/3 never mutate Core Kernel
    const lvl1 = planAdaptiveContext('T1');
    const lvl2 = planAdaptiveContext('T2', { codeFileCount: 40 });
    const lvl3 = planAdaptiveContext('T4', { codeFileCount: 40 });
    assert.equal(lvl1.level, 1);
    assert.equal(lvl2.level, 2);
    assert.equal(lvl3.level, 3);
    assert.equal(kernelSection.text, CORE_KERNEL_TEXT);

    // Verify `interpolate: false` renders literal `{{user_id}}` and `{{cwd}}` without throwing!
    const dshRenderedCtx = simulateDshRenderText({
      name: sessionContext.name,
      text: renderedCtxA1,
      interpolate: sessionContext.interpolate,
    });
    assert.ok(dshRenderedCtx.includes('{{user_id}}'));
    assert.ok(dshRenderedCtx.includes('{{cwd}}'));

    // Verify zero duplicate injection of repo `AGENTS.md` content
    assert.ok(!renderedCtxA1.includes('SECRET_UNIQUE_REPO_AGENTS_MD_MARKER_XYZ'));

    // Verify Session-Frozen Head: mutating `master-blueprint.md` mid-session does NOT mutate `sessionA`'s frozen context!
    await writeFile(bpPath, bpText.replace('{{user_id}}', 'MID_SESSION_MUTATION_SHOULD_NOT_LEAK'), 'utf8');
    await optimizer.ensureSessionBaselineFrozen(sessionA, dirA);
    const renderedCtxA2 =
      typeof sessionContext.text === 'function'
        ? sessionContext.text({ agent: { session: sessionA } as DshAgent })
        : sessionContext.text;
    assert.equal(renderedCtxA1, renderedCtxA2, 'Session head baseline must stay frozen mid-session');

    // Mid-session delta uses append-only user message (`Layer B`), and compaction explicitly refreshes
    const deltaMsg = optimizer.buildAppendOnlyDeltaMessage('Sync Delta', 'Updated feature `AUTH-01` -> `PASS`');
    assert.equal(deltaMsg.role, 'user');
    assert.ok(Object.isFrozen(deltaMsg));

    await optimizer.refreshAfterCompaction(sessionA, dirA);
    const renderedAfterCompact =
      typeof sessionContext.text === 'function'
        ? sessionContext.text({ agent: { session: sessionA } as DshAgent })
        : sessionContext.text;
    assert.ok(renderedAfterCompact.includes('MID_SESSION_MUTATION_SHOULD_NOT_LEAK'));
  } finally {
    await rm(dirA, { recursive: true, force: true });
    await rm(dirB, { recursive: true, force: true });
  }
});

test('Provider-agnostic cache telemetry inspector parses DSH normalized, DeepSeek, Anthropic, and OpenAI cache fields without fabricating savings', () => {
  const dshNorm = inspectProviderCacheTelemetry({
    inputTokens: 400,
    cacheReadTokens: 1600,
    cacheWriteTokens: 0,
    outputTokens: 120,
    totalTokens: 2120,
  });
  assert.equal(dshNorm.available, true);
  assert.equal(dshNorm.providerFormat, 'dsh-normalized');
  assert.equal(dshNorm.cacheHitTokens, 1600);
  assert.equal(dshNorm.cacheHitRatio, 0.8);
  assert.ok(dshNorm.matchedFields.includes('cacheReadTokens'));

  const deepseekWire = inspectProviderCacheTelemetry({
    prompt_cache_hit_tokens: 3000,
    prompt_cache_miss_tokens: 1000,
    completion_tokens: 250,
    total_tokens: 4250,
  });
  assert.equal(deepseekWire.available, true);
  assert.equal(deepseekWire.providerFormat, 'deepseek');
  assert.equal(deepseekWire.cacheHitTokens, 3000);
  assert.equal(deepseekWire.cacheHitRatio, 0.75);
  assert.ok(deepseekWire.matchedFields.includes('prompt_cache_hit_tokens'));

  const anthropicWire = inspectProviderCacheTelemetry({
    cache_read_input_tokens: 5000,
    cache_creation_input_tokens: 500,
    input_tokens: 500,
    output_tokens: 100,
  });
  assert.equal(anthropicWire.available, true);
  assert.equal(anthropicWire.providerFormat, 'anthropic');
  assert.equal(anthropicWire.cacheHitTokens, 5000);
  assert.equal(anthropicWire.cacheWriteTokens, 500);

  const openaiWire = inspectProviderCacheTelemetry({
    prompt_tokens: 2000,
    prompt_tokens_details: { cached_tokens: 1500 },
    completion_tokens: 100,
  });
  assert.equal(openaiWire.available, true);
  assert.equal(openaiWire.providerFormat, 'openai');
  assert.equal(openaiWire.cacheHitTokens, 1500);
  assert.equal(openaiWire.cacheMissOrUncachedTokens, 500);
  assert.ok(openaiWire.matchedFields.includes('prompt_tokens_details.cached_tokens'));

  const absent = inspectProviderCacheTelemetry({ prompt_tokens: 500, completion_tokens: 50 });
  assert.equal(absent.available, false);
  assert.equal(absent.cacheHitTokens, null);
  assert.ok(absent.inspectedFields.length >= 10);
});
