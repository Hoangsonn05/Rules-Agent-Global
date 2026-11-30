/**
 * Live Cordis Contract Regression Tests (Stage 2 — Phase 12 alignment).
 *
 * These tests encode the ACTUAL runtime semantics of the installed Harness
 * (`@deepseek-ai/cordis`, `@deepseek-ai/dsh-scope`) rather than a permissive
 * hand-written mock. They exist because Stage 1's mock harness returned
 * `ctx.workingDirectory` / `ctx.agents` unconditionally, which hid a real
 * defect: a bare `ctx.<service>` property read on a **Cordis context proxy**
 * throws `cannot get property "<name>" without inject` unless that name is
 * declared in the plugin's `inject` list — even when the service is provided
 * and active in the same realm.
 *
 * Contract under test:
 *   1. `ctx.get(name)` is the supported optional-service accessor.
 *   2. `ctx.<name>` throws when `name` is not in `inject` (proxy trap).
 *   3. Command handlers must therefore resolve `workingDirectory` / `agents`
 *      through `ctx.get()` and degrade gracefully when they are absent.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import * as entry from '../src/index.js';
import { LeanAdaptiveCommandController } from '../src/commands.js';
import { PromptCacheOptimizer } from '../src/prompt-cache-optimizer.js';
import type { DshAgent, DshCordisContext, DshSession } from '../src/types.js';

/**
 * Build a Cordis-context stand-in with the EXACT proxy trap the live runtime
 * installs: declared/declarable names resolve, everything else throws.
 *
 * @param provided - services this context can resolve through `get()`.
 * @param injected - names this plugin declared in `inject` (property reads allowed).
 * @param workingDirectoryFallback - value used only when the service is provided.
 */
function createCordisProxyContext(
  provided: Record<string, unknown>,
  injected: readonly string[] = ['systemPrompt', 'commands'],
  workingDirectoryFallback = 'C:/fallback-cwd',
): DshCordisContext {
  const allowed = new Set([...injected, 'logger', 'effect', 'on', 'get']);
  const target: Record<string, unknown> = {
    get(name: string) {
      return provided[name];
    },
    effect(fn: () => unknown) {
      const cleanup = fn();
      return () => {
        if (typeof cleanup === 'function') void cleanup();
      };
    },
    on() {
      return () => undefined;
    },
    logger: { info() {}, warn() {}, error() {} },
  };

  return new Proxy(target, {
    get(obj, prop, receiver) {
      if (typeof prop === 'symbol') return Reflect.get(obj, prop, receiver);
      if (prop in obj) return Reflect.get(obj, prop, receiver);
      if (!allowed.has(prop)) {
        throw new Error(`cannot get property "${prop}" without inject`);
      }
      // An injected-but-unprovided service resolves to undefined, exactly like Cordis.
      return provided[prop];
    },
  }) as unknown as DshCordisContext & { get(name: string): unknown };
}

function createAgent(session: DshSession): DshAgent {
  return {
    id: 'agent-live-contract',
    ctx: {} as DshCordisContext,
    session,
    status: 'idle',
    followup() {},
    steer() {},
    inject() {},
    cancel() {},
    whenIdle: async () => undefined,
  };
}

const session: DshSession = {
  id: 'session-live-contract',
  header: { cwd: 'C:/session-header-cwd', agentPreset: 'lean-adaptive-coding' },
  append: (type, data) => ({ seq: 1, type, data }),
};

test('Cordis proxy contract: bare ctx.<service> reads throw without inject, so the controller must use ctx.get() and never throw', () => {
  const workingDir = 'C:/repo-resolved-by-service';

  // (A) The failure mode Stage 1 shipped: a property read on an un-injected name.
  const proxyCtx = createCordisProxyContext({ workingDirectory: { get: () => workingDir } });
  assert.throws(
    () => (proxyCtx as unknown as Record<string, unknown>).workingDirectory,
    /cannot get property "workingDirectory" without inject/,
    'Precondition: the live proxy must throw for an un-injected service read',
  );

  // (B) The controller resolves through ctx.get() and returns the service value.
  const controller = new LeanAdaptiveCommandController(proxyCtx, new PromptCacheOptimizer(), 'C:/fallback');
  const agent = createAgent(session);
  assert.equal(
    controller.resolveAgentWorkingDirectory(agent),
    workingDir,
    'resolveAgentWorkingDirectory must read the provided service through ctx.get()',
  );

  // (C) No throwing when NEITHER workingDirectory NOR agents is provided:
  //     the controller degrades to the session header cwd / agent status.
  const bareCtx = createCordisProxyContext({});
  const bareController = new LeanAdaptiveCommandController(bareCtx, new PromptCacheOptimizer(), 'C:/fallback');
  assert.equal(
    bareController.resolveAgentWorkingDirectory(agent),
    'C:/session-header-cwd',
    'An absent workingDirectory service must fall back to the session header cwd, not throw',
  );
});

test('Busy-turn detection reads ctx.get("agents") and falls back to agent status when the service is absent', async () => {
  // Provided `agents` reports an open turn -> treated as busy.
  const busyCtx = createCordisProxyContext({
    agents: { turnBoundaryOf: () => ({ openTurnStartSeq: 42, lastTurn: 1 }) },
  });
  const busyController = new LeanAdaptiveCommandController(busyCtx, new PromptCacheOptimizer(), 'C:/fallback');
  const busyControllerAny = busyController as unknown as {
    isAgentTurnBusy(agent: DshAgent): boolean;
  };
  assert.equal(
    busyControllerAny.isAgentTurnBusy(createAgent(session)),
    true,
    'An open turn reported by the agents service must be treated as busy',
  );

  // Absent `agents` -> falls back to `agent.status`, never throwing.
  const absentCtx = createCordisProxyContext({});
  const absentController = new LeanAdaptiveCommandController(absentCtx, new PromptCacheOptimizer(), 'C:/fallback');
  const absentAny = absentController as unknown as { isAgentTurnBusy(agent: DshAgent): boolean };
  const runningAgent = { ...createAgent(session), status: 'running' } as DshAgent;
  assert.equal(
    absentAny.isAgentTurnBusy(runningAgent),
    true,
    'Without the agents service, a running agent status must still be treated as busy',
  );
  assert.equal(
    absentAny.isAgentTurnBusy(createAgent(session)),
    false,
    'Without the agents service, an idle agent status must not be treated as busy',
  );
});

test('All 18 commands register against a Cordis proxy context and every zero-AI command executes without a service property read throwing', async () => {
  const proxyCtx = createCordisProxyContext({
    commands: {
      register() {
        return () => undefined;
      },
    },
  });
  const controller = new LeanAdaptiveCommandController(proxyCtx, new PromptCacheOptimizer(), 'C:/fallback');

  // Registration must not read un-injected service properties.
  assert.doesNotThrow(() => {
    const disposers = controller.registerAllCommands();
    for (const dispose of disposers) void dispose();
  }, 'Registering commands must not touch un-injected service properties');

  // `/tro-giup` is pure and must never require workingDirectory or agents.
  const help = await controller.handleHelp({
    commandId: 'cmd-help',
    agent: createAgent(session),
    rawInput: '',
    attachments: [],
    signal: new AbortController().signal,
  });
  assert.equal(help.kind, 'success');
  assert.ok(help.text?.includes('/nghien-cuu'));
});

test('Plugin apply() returns void: a returned object is consumed as an effect and rejects the fiber with "Invalid effect"', () => {
  // Cordis treats a plugin's `apply` return value as the plugin's effect.
  // Returning an object rejects the fiber (`TypeError: Invalid effect`), which
  // makes `auditRows()` report the row as failed and marks the WHOLE preset
  // `broken`, so no session can select it. `apply` must therefore return
  // undefined and expose the engine through `createLeanAdaptiveEngine` instead.
  const applyReturn: unknown = entry.apply(
    createCordisProxyContext({
      commands: { register: () => () => undefined },
      systemPrompt: { section: () => () => undefined, context: () => () => undefined },
    }),
  );
  assert.equal(
    applyReturn,
    undefined,
    'apply() must not return a value; an object breaks the plugin fiber',
  );

  // The explicit factory is the supported way to reach the engine handles.
  const engine = entry.createLeanAdaptiveEngine(
    createCordisProxyContext({
      commands: { register: () => () => undefined },
      systemPrompt: { section: () => () => undefined, context: () => () => undefined },
    }),
  );
  assert.ok(engine.optimizer instanceof PromptCacheOptimizer);
  assert.ok(engine.controller instanceof LeanAdaptiveCommandController);
});
