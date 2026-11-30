import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createLeanAdaptiveEngine } from '../src/index.js';
import { FEATURES_REL_DIR, MASTER_BLUEPRINT_FILENAME, readProjectIndex } from '../src/project-context-manager.js';
import type {
  Disposer,
  DshAgent,
  DshCommandDefinition,
  DshCordisContext,
  DshSession,
  DshSessionEvent,
  DshUserMessage,
} from '../src/types.js';

function createMockHarness(workingDir: string) {
  const commands = new Map<string, DshCommandDefinition>();
  const eventListeners = new Map<string, Array<(...args: any[]) => any>>();
  const cleanupCallbacks: Disposer[] = [];
  const followupCalls: DshUserMessage[] = [];
  let openTurnStartSeq: number | null = null;

  const session: DshSession = {
    id: 'session-test-01',
    header: { cwd: workingDir, agentPreset: 'lean-adaptive-coding' },
    append(type, data) {
      return { seq: 1, type, data };
    },
  };

  const ctx: DshCordisContext = {
    systemPrompt: {
      section: () => () => undefined,
      context: () => () => undefined,
    },
    commands: {
      register(def) {
        if (commands.has(def.name)) {
          throw new Error(`Duplicate command registered: ${def.name}`);
        }
        commands.set(def.name, def);
        return () => {
          commands.delete(def.name);
        };
      },
    },
    workingDirectory: {
      get: () => workingDir,
    },
    agents: {
      turnBoundaryOf: () => ({ openTurnStartSeq, lastTurn: 0 }),
    },
    get(serviceName) {
      if (serviceName === 'workingDirectory') return this.workingDirectory as any;
      if (serviceName === 'agents') return this.agents as any;
      return undefined;
    },
    effect(fn) {
      const cleanup = fn();
      if (typeof cleanup === 'function') cleanupCallbacks.push(cleanup);
      return () => {
        if (typeof cleanup === 'function') void cleanup();
      };
    },
    on(event, listener) {
      const list = eventListeners.get(event) ?? [];
      list.push(listener);
      eventListeners.set(event, list);
      return () => {
        const idx = list.indexOf(listener);
        if (idx >= 0) list.splice(idx, 1);
      };
    },
  };

  const agent: DshAgent = {
    id: 'agent-test-01',
    ctx,
    session,
    status: 'idle',
    followup(msg) {
      followupCalls.push(msg);
    },
    steer() {},
    inject() {},
    cancel() {},
    whenIdle: async () => undefined,
  };

  return {
    ctx,
    agent,
    session,
    commands,
    followupCalls,
    setBusy(busy: boolean) {
      openTurnStartSeq = busy ? 10 : null;
    },
    async emitSessionEvent(event: DshSessionEvent) {
      for (const listener of eventListeners.get('session/event') ?? []) {
        await listener(session, event);
      }
    },
    async disposeAll() {
      for (const cb of cleanupCallbacks) await cb();
    },
  };
}

test('All 9 Vietnamese slash commands and 9 English aliases share single handlers, run zero-AI queries without followup(), and handle dispatch + cancellation + auto-sync', async () => {
  const repo = await mkdtemp(join(tmpdir(), 'dsh-lac-cmd-'));
  try {
    await mkdir(join(repo, '.git'), { recursive: true });
    const harness = createMockHarness(repo);
    const { optimizer, controller } = createLeanAdaptiveEngine(harness.ctx, { defaultWorkingDirectory: repo });

    const expectedPairs: ReadonlyArray<[string, string]> = [
      ['khoi-tao-du-an', 'project-init'],
      ['nghien-cuu', 'feature-research'],
      ['xay-dung', 'feature-build'],
      ['sua-loi', 'bug-fix'],
      ['thuc-thi', 'execute-task'],
      ['trang-thai', 'project-status'],
      ['dong-bo', 'project-sync'],
      ['danh-sach-tinh-nang', 'feature-list'],
      ['tro-giup', 'help'],
    ];

    assert.equal(harness.commands.size, 18, 'Must register all 9 Vietnamese commands + 9 English aliases');
    for (const [vi, en] of expectedPairs) {
      const viDef = harness.commands.get(vi);
      const enDef = harness.commands.get(en);
      assert.ok(viDef, `Missing Vietnamese command /${vi}`);
      assert.ok(enDef, `Missing English alias /${en}`);
      assert.equal(viDef.handler, enDef.handler, `/${vi} and /${en} must share the exact same handler function`);
    }

    const invoke = (name: string, rawInput = '', signal = new AbortController().signal) =>
      harness.commands.get(name)!.handler({
        commandId: `cmd-${name}`,
        agent: harness.agent,
        rawInput,
        attachments: [],
        signal,
      });

    // 1. Zero-AI commands (`/tro-giup`, `/khoi-tao-du-an`, `/trang-thai`, `/danh-sach-tinh-nang`, `/dong-bo`) make ZERO `followup()` calls!
    const helpRes = await invoke('tro-giup');
    assert.equal(helpRes.kind, 'success');
    assert.ok(helpRes.text?.includes('/nghien-cuu'));

    const initRes = await invoke('khoi-tao-du-an');
    assert.equal(initRes.kind, 'success');

    const statusRes = await invoke('project-status');
    assert.equal(statusRes.kind, 'success');
    assert.ok(statusRes.text?.includes('HỢP LỆ'));

    const listEmptyRes = await invoke('danh-sach-tinh-nang');
    assert.equal(listEmptyRes.kind, 'success');
    assert.equal(harness.followupCalls.length, 0, 'Zero-AI inspection/init commands must not invoke LLM');

    // 2. `/nghien-cuu` dispatches exactly 1 followup turn preserving multiline Vietnamese text
    const researchRes = await invoke(
      'nghien-cuu',
      ' CART-01: Tính phí vận chuyển nội thành, ngoại thành\n  - Miễn phí cho đơn >= 500.000đ',
    );
    assert.equal(researchRes.kind, 'success');
    assert.equal(harness.followupCalls.length, 1);
    const researchPrompt = (harness.followupCalls[0]!.content[0] as { text: string }).text;
    assert.ok(researchPrompt.includes('Miễn phí cho đơn >= 500.000đ'));

    // 3. Busy turn guard prevents double submission
    harness.setBusy(true);
    const busyRejected = await invoke('sua-loi', 'Crash khi giỏ hàng rỗng');
    assert.equal(busyRejected.kind, 'error');
    assert.equal(harness.followupCalls.length, 1, 'Busy guard must prevent duplicate followup submission');
    harness.setBusy(false);

    // 4. `/xay-dung CART-01` -> abort signal transitions `BUILDING -> INTERRUPTED`!
    const abortCtrl = new AbortController();
    const buildRes1 = await invoke('xay-dung', 'CART-01', abortCtrl.signal);
    assert.equal(buildRes1.kind, 'success');
    assert.equal(harness.followupCalls.length, 2);
    assert.equal((await readProjectIndex(repo))!.features['CART-01']!.status, 'BUILDING');

    abortCtrl.abort(new Error('User cancelled'));
    await controller.flushPendingTasks();
    assert.equal((await readProjectIndex(repo))!.features['CART-01']!.status, 'INTERRUPTED');

    // 5. Retry `/feature-build CART-01` -> simulate assistant `PASS` message + usage -> auto-sync updates Blueprint Dynamic State & records cache telemetry!
    const specFile = join(repo, FEATURES_REL_DIR, 'CART-01.md');
    await writeFile(specFile, await readFile(specFile, 'utf8'), 'utf8');
    const buildRes2 = await invoke('feature-build', 'CART-01');
    assert.equal(buildRes2.kind, 'success');
    assert.equal(harness.followupCalls.length, 3);

    await harness.emitSessionEvent({
      seq: 20,
      type: 'assistant/message',
      data: {
        usage: {
          inputTokens: 300,
          cacheReadTokens: 1200,
          cacheWriteTokens: 0,
          outputTokens: 90,
          totalTokens: 1590,
        },
        message: {
          content: [
            {
              type: 'text',
              text: 'TASK RESULT: PASS\nSPEC VERSION: 1.0.0\nREAL-WORLD TEST: PENDING USER VERIFICATION',
            },
          ],
        },
      },
    });
    await controller.flushPendingTasks();

    const updatedIndex = await readProjectIndex(repo);
    assert.equal(updatedIndex!.features['CART-01']!.status, 'PASS');
    const bpAfterPass = await readFile(join(repo, MASTER_BLUEPRINT_FILENAME), 'utf8');
    assert.ok(bpAfterPass.includes('**CART-01** (`PASS`'));
    assert.equal(optimizer.getLatestTelemetry(harness.session)?.cacheHitTokens, 1200);

    // 6. Clean disposal removes all registered commands and drains background tasks
    await harness.disposeAll();
    assert.equal(harness.commands.size, 0);
  } finally {
    await rm(repo, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
});
