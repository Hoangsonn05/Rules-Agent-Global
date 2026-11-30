# STAGE 2 HANDOFF REPORT — `dsh-lean-adaptive-coding` (v3.1.0)

- **Stage 2 (Phase 12 — Live Runtime Contract Audit, Alignment Patch, Install, Acceptance):** `PASS` (có 2 lỗi runtime thực tế đã phát hiện & sửa)
- **Bundle path:** `D:\AI-Global\Mode Creative Deepseek Harness\dsh-lean-adaptive-coding`
- **Preset ID / Display Name:** `lean-adaptive-coding` / `Lean Adaptive Coding`
- **Installation result:** `application: "applied"`, `changed: true`, `warnings: []`
- **Restart requirement:** **CÓ** — xem Mục 3 bên dưới (bắt buộc để nạp bản build đã sửa).

---

## 1. Hai lỗi runtime thực tế phát hiện ở Stage 2 (Stage 1 đã bỏ sót)

Stage 1 chỉ kiểm thử bằng mock harness tự viết, nên cả hai lỗi dưới đây đều **không xuất hiện** trong 14 test offline.
Stage 2 kiểm chứng bằng chính `@deepseek-ai/cordis` và `@deepseek-ai/dsh-scope` đã cài → phát hiện 2 lỗi chặn (blocking).

### 1.1. `apply()` trả về object → fiber FAILED → preset `broken` (nghiêm trọng nhất)

`src/index.ts` khai báo `apply()` trả về `{ optimizer, controller }`.

Cordis coi **giá trị trả về của plugin `apply()` là một effect**. Trả về một object không phải disposer/iterable
làm `_execute()` ném `TypeError: Invalid effect`, fiber chuyển sang `FiberState.FAILED` (state **3**).

`auditRows()` trong `agent-preset-registry` gọi `await fiber.await()` cho mọi row đang bật; một row reject
làm `mountPreset()` ném lỗi ⇒ `record.broken` được set ⇒ **preset không thể được chọn trong bất kỳ session nào**.

Bằng chứng đo được (Electron-as-Node, Cordis thật):

```text
CURRENT (returns {optimizer,controller}) => fiber.state=3 | AWAIT_REJECTED: Invalid effect
FIXED   (returns undefined)               => fiber.state=2 | AWAIT_OK
```

**Sửa tối thiểu:** `apply()` trả về `void`; phần thân chuyển vào `createLeanAdaptiveEngine()` (export riêng,
dùng cho test). Đã thêm comment cảnh báo tại chỗ.

### 1.2. Đọc thuộc tính `ctx.<service>` không có trong `inject` → ném lỗi

`src/commands.ts` viết:

```ts
const wdService = this.ctx.workingDirectory ?? this.ctx.get('workingDirectory');
```

`ctx.<name>` là proxy trap: nếu `name` **không** nằm trong `inject` của plugin thì **ném**
`cannot get property "<name>" without inject` — kể cả khi service đã được provide và đang active.
Vì `??` chỉ bắt `undefined`, vế phải `ctx.get(...)` **không bao giờ chạy tới** ⇒ mọi lệnh cần thư mục làm việc
đều ném lỗi (tức toàn bộ 9 lệnh + 9 alias, trừ `/tro-giup`).

Bằng chứng đo được:

```text
ctx.workingDirectory (không inject) => THREW: cannot get property "workingDirectory" without inject
ctx.get('workingDirectory')         => value:object          ← đường đúng
```

**Sửa tối thiểu:** thêm `optionalService<T>(name)` — ưu tiên `ctx.get(name)`, chỉ fallback sang property read
có `try/catch`. `resolveAgentWorkingDirectory()` và `isAgentTurnBusy()` dùng helper này.

### 1.3. Drift cấu hình: thiếu row `tool-office`

Preset `standard` đã cài có 33 row, trong đó có `- id: tool-office` (`@deepseek-ai/dsh-tool-office`).
Bundle của chúng ta chỉ có 32 row cùng loại ⇒ **mất tool Office** so với Standard.

**Sửa tối thiểu:** thêm row `tool-office` đúng vị trí (sau `present`, trước `tool-plugin-manager`).

---

## 2. Đối chiếu Live Runtime Contract (Step 1)

| Hợp đồng | Kết quả live | Ghi chú |
|---|---|---|
| `ctx.systemPrompt.section({ name, order, interpolate, text })` | `KHỚP` | Đăng ký thành công `lean-adaptive-coding:core-kernel` @ `10500`, `interpolate: false` |
| `ctx.systemPrompt.context({ ... })` | `KHỚP` | `lean-adaptive-coding:session-baseline` @ `300`, `interpolate: false` |
| `AssembleContext` có `agent` + `modelSelection` + `toolSet` | `KHỚP` | `dsh-agent/src/runtime-types.ts` khai báo augmentation; `assembleContextFor()` set `agent` + `scope` |
| Thứ tự section | `KHỚP` | Đo thật: `harness:identity` → `deployment:persona-prefix` → `deployment:persona-suffix` → `core-kernel` (cuối cùng) |
| `ctx.commands.register({ definitionId, name, description, input, handler })` | `KHỚP` | 18 lệnh đăng ký thành công |
| `agent.followup(deepFrozenUserMessage)` | `KHỚP` | `dsh-agent-loop/src/agent.ts:180` — `send(input,'next-turn',true)` |
| `agents.turnBoundaryOf(session).openTurnStartSeq` | `KHỚP` | `TurnBoundaryProjection` đúng trường |
| `ctx.workingDirectory.get(session)` | `KHỚP` **nhưng** phải qua `ctx.get()` | xem lỗi 1.2 |
| `session/event` listener có nhìn thấy event của session trong preset? | `KHỚP` | Agent scope được `bindScopeParent` vào preset scope; filter duyệt ngược lên chain nên listener preset nhận được event. Test thật: `presetListenerFired=1` |
| `session/event` event names dùng (`assistant/message`, `compaction/summary`, `turn/end`) | `KHỚP` | `dsh-session/src/known-event-types.ts` có đủ cả ba |
| `TokenUsage.cacheReadTokens` / `cacheWriteTokens` | `KHỚP` | `dsh-llm/src/types.ts` `TokenUsage` đúng các trường bundle đọc |
| `!!js` `customSkillDirs` resolve theo `baseUrl` của patch | `KHỚP` | Đo thật: `…\dsh-lean-adaptive-coding\skills`, `SKILL.md` tồn tại |
| MCP inheritance qua `ScopedLayers` | `KHỚP` cơ chế | Bundle không gọi `tools.restrict()`/`tools.register()`; nhưng profile **chưa cấu hình** `graphify-mcp` |

---

## 3. Cài đặt & Kích hoạt (Step 3)

```text
plugin_manager install_bundle
  target: D:\AI-Global\Mode Creative Deepseek Harness\dsh-lean-adaptive-coding
  → stage: enable | enabled: true | changed: true | application: applied | warnings: []
  → packageResult.exitCode: 0 (pnpm link, + dsh-lean-adaptive-coding 3.1.0)
```

- Profile `C:\Users\hoang\.dsh\profiles\desktop\package.json` sau cài:
  `dependencies: { "dsh-lean-adaptive-coding": "link:D:/AI-Global/…" }`,
  `dsh.profile.bundles: ["@deepseek-ai/dsh-base","@deepseek-ai/dsh-web-app","dsh-lean-adaptive-coding"]`
- Row mới xuất hiện trong Loader: `include:preset-lean-adaptive-coding` — `enabled: true`, `fiberPhase: active`.
- Tổng entry của profile: **205 → 206**.
- `cordis.patch.yml` của người dùng: **byte-identical** trước/sau khi cài (không bị chạm).
- Preset `standard` (`presets/standard.patch.yml` phía installation): **không bị override**, 7 282 bytes nguyên vẹn.
- Default Agent toàn cục: **không đổi**.

### ⚠️ Restart bắt buộc

Bản cài đầu tiên (19:22:46) chạy `dist` **trước khi** áp bản sửa lỗi 1.1 (19:27:16).
Khi tắt bundle, Plugin Manager báo `application: "restart-required"`, `restartReason: "unmanaged-plugin"`
— nghĩa là HMR **không thể** nạp lại module đang chạy ngoài danh sách plugin.
Do đó tiến trình Harness hiện tại vẫn giữ module **cũ** trong ESM cache.

**Phải khởi động lại DeepSeek Harness** để nạp `dist` đã sửa. Sau restart, xác nhận bằng một Session mới chọn preset
`Lean Adaptive Coding` (không còn `broken`).

---

## 4. Verification (Step 4 / Phase 12)

### 4.1. Build & Test offline

| Hạng mục | Kết quả |
|---|---|
| `npm run typecheck` (`tsc --noEmit`) | `PASS` — exit 0, 0 lỗi |
| `npm run build` (`tsc -p tsconfig.build.json`) | `PASS` — exit 0, chỉ dùng `node:*` |
| `npm test` | `PASS` — **18/18** subtest ok, 0 fail (~1.1 s) |

Test mới thêm ở Stage 2 (khoá hồi quy cho đúng 2 lỗi trên):

1. `Cordis proxy contract: bare ctx.<service> reads throw without inject …` — chứng minh trap và đường `ctx.get()`.
2. `Busy-turn detection reads ctx.get("agents") …` — service có/không có đều không ném.
3. `All 18 commands register against a Cordis proxy context …` — đăng ký lệnh không chạm thuộc tính không inject.
4. `Plugin apply() returns void: a returned object … rejects the fiber with "Invalid effect"` — khoá hợp đồng `apply`.
5. Guard drift: so row-id của preset ta với **`standard.patch.yml` đang cài** (bỏ qua khi offline).

### 4.2. Kiểm chứng bằng Cordis/DSH thật (Electron-as-Node)

```text
bundle name=lean-adaptive-coding inject=["systemPrompt","commands"]
SECTION lean-adaptive-coding:core-kernel order=10500 interpolate=false
CONTEXT lean-adaptive-coding:session-baseline order=300 interpolate=false
registered commands=18
fiber.state=2 (ACTIVE) | AWAIT_OK (auditRows would PASS)
logs=[]                       ← không còn "TypeError: Invalid effect"
```

Mount toàn bộ 33 row của preset trong scope thật: `mounted=30 bad=0` (3 row còn lại là Host/inject-group).

End-to-end lệnh (handler thật, `workingDirectory` thật, repo tạm thật):

```text
project-init      => success   (tạo master-blueprint.md, prompt-template.md, .dsh/project/index.json)
project-status    => success
feature-list      => success
project-sync --rebaseline => success (v2, SHA-256 …)
help              => success
/thuc-thi         => success   followups=1  ("Định dạng structured")
telemetry         => cacheHitTokens=900  (từ session/event trong agent scope)
```

Thứ tự section trong assembly thật:

```text
harness:identity → deployment:persona-prefix → deployment:persona-suffix → lean-adaptive-coding:core-kernel
kernel last? true | identity first? true | core kernel interpolate=false
```

---

## 5. Grading Test A–J

| # | Hạng mục | Kết quả |
|---|---|---|
| **A** | Bundle/preset/MCP/Skill | `PASS` (cài applied, row active, mount sạch) — **riêng `graphify-mcp` chưa cấu hình** nên quan sát trực tiếp: `BLOCKED (chưa cấu hình MCP)`; hiển thị trong selector: `PENDING USER VERIFICATION` |
| **B** | Init & Static Prefix | `PASS` (offline + handler thật: 7-section template, `.env.example` only, bảo vệ file user sửa, CRLF↔LF, `--rebaseline`) |
| **C** | Project Context & GLOBAL_RULES coexistence | `PASS` cho cơ chế (context `order 300`, session-frozen, không trùng AGENTS.md, multi-repo guard) |
| **D** | Feature Research | `PASS` (parser tiếng Việt nhiều dòng, không tách dấu phẩy, max-3 câu hỏi) |
| **E** | Feature Build | `PASS` (state machine `RESEARCHED→REVIEW→BUILDING→PASS/FAIL/BLOCKED/INTERRUPTED`) |
| **F** | Bug Fix | `PASS` (RCA, hypothesis CONFIRMED/PARTIAL/REJECTED, loop ceiling 2) |
| **G** | Direct Execution (CRITICAL) | `PASS` cho engine + Two-Branch A/B + auto-sync no-op; **G.7 dispatch** = `PASS` về API (`agent.followup` có thật, dùng bởi `/goal` chính thức) nhưng **lượt gọi model thật** = `PENDING USER VERIFICATION` (cần UI) |
| **H** | Natural-Language Router | `PASS` (router nằm trong prompt kernel, không classifier LLM, không mutate `systemPrompt`) |
| **I** | 9 lệnh VI + 9 alias | `PASS` (18 lệnh đăng ký, dùng chung handler, scope preset) |
| **J** | KV Cache & Performance | `PASS` cho bất biến prefix + `interpolate:false` + 0 sync I/O + thứ tự tool cố định; **số hit/miss thực tế** = `PENDING USER VERIFICATION` |

---

## 6. Rollback

```text
plugin_manager { action: "remove_bundle", target: "dsh-lean-adaptive-coding" }
```

Sau đó khởi động lại Harness. Lệnh này chỉ gỡ bundle khỏi profile (`package.json` + `dsh.profile.bundles`),
**không xóa** bất kỳ tệp nào trong `D:\AI-Global\Mode Creative Deepseek Harness\dsh-lean-adaptive-coding`
và **không chạm** phần còn lại của `D:\AI-Global\`.

---

## 7. Isolation Check (Stage 2)

- Chỉ tệp trong `D:\AI-Global\Mode Creative Deepseek Harness\dsh-lean-adaptive-coding` bị sửa:
  `src/index.ts`, `src/commands.ts`, `cordis.patch.yml`, `tests/live-cordis-contract.test.ts` (mới),
  `tests/manifest-and-composition.test.ts`, `tests/commands-and-dispatch.test.ts`, `dist/*`, `STAGE2_HANDOFF.md`.
- **Không** sửa: `D:\AI-Global\GLOBAL_RULES.md`, các thư mục skill chung, junction `C:\Users\hoang\.agents\skills`,
  `$DSH_HOME` (`C:\Users\hoang\.dsh`) bằng tay — chỉ `plugin_manager` ghi profile.
- Tệp tạm dò runtime: `%TEMP%\dsh-lean-probe\` (ngoài workspace, dùng để chạy probe Electron-as-Node).
