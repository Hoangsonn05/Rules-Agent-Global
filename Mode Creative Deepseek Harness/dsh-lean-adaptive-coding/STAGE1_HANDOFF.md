# STAGE 1 HANDOFF REPORT — `dsh-lean-adaptive-coding` (v3.1.0)

- **Trạng thái Stage 1 (Phases 1–11):** `PASS`
- **Trạng thái kiểm chứng thực tế trên Runtime sống (Phase 12):** `PENDING STAGE 2 LIVE VERIFICATION`
- **Đường dẫn tuyệt đối của Bundle:** `D:\AI-Global\Mode Creative Deepseek Harness\dsh-lean-adaptive-coding`
- **Preset ID / Display Name:** `lean-adaptive-coding` / `Lean Adaptive Coding`

---

## 1. Cấu trúc cây thư mục Bundle đã xây dựng

```text
D:\AI-Global\Mode Creative Deepseek Harness\dsh-lean-adaptive-coding\
├── package.json
├── tsconfig.json
├── tsconfig.build.json
├── .gitignore
├── cordis.patch.yml
├── icon.svg
├── README.md
├── STAGE1_HANDOFF.md
├── locale/
│   ├── en.json
│   └── vi.json
├── skills/
│   └── lean-adaptive-coding/
│       ├── SKILL.md
│       └── references/
│           ├── source/
│           │   └── QUY_TAC_CODEX_AGENT_LEAN_ADAPTIVE.md
│           ├── task-classification.md
│           ├── repository-inspection.md
│           ├── root-cause-analysis.md
│           ├── implementation-guardrails.md
│           ├── testing-and-diff-gate.md
│           ├── loop-prevention.md
│           ├── handoff-and-escalation.md
│           ├── research-to-execution-contract.md
│           └── production-gate.md
├── src/
│   ├── index.ts
│   ├── types.ts
│   ├── core-kernel.ts
│   ├── project-context-manager.ts
│   ├── prompt-cache-optimizer.ts
│   ├── shared-coding-engine.ts
│   ├── commands.ts
│   └── workflows/
│       ├── feature-research.ts
│       ├── feature-build.ts
│       ├── bug-fix.ts
│       └── direct-execution.ts
├── dist/
│   ├── index.js / index.d.ts
│   ├── types.js / types.d.ts
│   ├── core-kernel.js / core-kernel.d.ts
│   ├── project-context-manager.js / project-context-manager.d.ts
│   ├── prompt-cache-optimizer.js / prompt-cache-optimizer.d.ts
│   ├── shared-coding-engine.js / shared-coding-engine.d.ts
│   ├── commands.js / commands.d.ts
│   └── workflows/
│       ├── feature-research.js / .d.ts
│       ├── feature-build.js / .d.ts
│       ├── bug-fix.js / .d.ts
│       └── direct-execution.js / .d.ts
└── tests/
    ├── manifest-and-composition.test.ts
    ├── skill-and-kernel.test.ts
    ├── project-context-and-hash.test.ts
    ├── prompt-cache-and-telemetry.test.ts
    ├── workflows-and-state-machine.test.ts
    └── commands-and-dispatch.test.ts
```

---

## 2. Kết quả Audit Read-Only `$DSH_HOME` & Runtime Cài đặt

1. **Phiên bản DeepSeek Harness đã kiểm toán:** `@deepseek-ai/dsh-desktop-runtime` `v0.2.2-rc.1` (`@deepseek-ai/cordis` `4.1.0`, `@deepseek-ai/cordis-plugin-loader` `1.1.0`, `@deepseek-ai/schemastery` `3.19.0`).
   - Lưu ý quan trọng trên bản Desktop Windows: `D:\Deepseek Harness\resources\app.asar.unpacked\dsh\node_modules` chỉ chứa các gói native/unpacked (`@deepseek-ai/dsh-session-log-export`, `libreoffice-kit*`, `@vscode/ripgrep-win32-x64`, `node-pty`, `@img/sharp-win32-x64`), còn toàn bộ mã nguồn JS, README và skill phát triển đi kèm nằm trong `D:\Deepseek Harness\resources\app.asar` dưới nhánh `dsh/node_modules/@deepseek-ai/*`.
2. **Đường dẫn `$DSH_HOME` phát hiện thực tế (Read-Only):** `C:\Users\hoang\.dsh`
   - Profile hoạt động: `C:\Users\hoang\.dsh\profiles\desktop`
   - `package.json` gốc của profile: `dsh.profile.bundles = ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app"]`
   - `cordis.yml`: `[]` (mảng rỗng gốc; các bundle áp patch lên trên, tiếp theo là `cordis.patch.yml` của người dùng).
   - `$DSH_AGENTS_HOME` phát hiện thực tế: `C:\Users\hoang\.agents`, trong đó `C:\Users\hoang\.agents\skills` là junction trỏ thẳng tới `D:\AI-Global\skills` (nhờ vậy `dsh-skill-filesystem` tự động nhìn thấy các skill dùng chung như `graphify`, `ui-ux-pro-max`, `ponytail*` ở `USER_AGENTS_RANK = 500`, trong khi skill `lean-adaptive-coding` của bundle được ưu tiên ở `CUSTOM_RANK = 300`).
   - `$DSH_HOME\AGENTS.md` & `C:\Users\hoang\.agents\AGENTS.md`: Hiện chưa tạo file vật lý tại hai vị trí này; khi người dùng liên kết hoặc tạo `AGENTS.md`, `@deepseek-ai/dsh-agent-instructions` sẽ tự nạp vào message đầu phiên (`<system-reminder>`), nên plugin tuyệt đối không tiêm lặp lại.
   - **Trạng thái MCP `graphify-mcp.exe` trong profile hiện tại:** Trong `C:\Users\hoang\.dsh\profiles\desktop\cordis.patch.yml` hiện chưa khai báo dòng `@deepseek-ai/dsh-mcp-client` cho `graphify-mcp.exe`. Tuy nhiên, cơ chế kế thừa MCP từ tầng Host (`ctx.tools` global `ScopedLayers`) sang `preset-lean-adaptive-coding` đã được giữ nguyên 100%; bất kỳ MCP server toàn cục nào được cấu hình trên Host đều tự động khả dụng dưới dạng `mcp__<serverName>__<tool>` mà không bị chặn.

---

## 3. Bảng đối chiếu API & Hợp đồng Kiểu đã xác minh từ Mã nguồn DSH

| Thành phần / Hợp đồng API | Chữ ký / Cơ chế sử dụng trong Bundle | Tệp nguồn xác minh thực tế (`D:\Deepseek Harness\resources\app.asar -> ...`) |
|---|---|---|
| Bundle Manifest (`package.json`) | `dsh: { manifestVersion: 1, bundle: { patch: "./cordis.patch.yml", listedByDefault: true } }`, `exports: { ".", "./package.json", "./locale/*.json", "./icon" }`, `"dependencies": {}` (0 external runtime deps để `routeLinked` không cần `peerDependencies`) | `dsh/node_modules/@deepseek-ai/dsh-package-manifest/README.md`, `dsh/node_modules/@deepseek-ai/dsh-app-boot/lib/index.js` (`L2462-L2516`, `L3002-L3033`), `dsh/node_modules/@deepseek-ai/dsh-plugin-manager/lib/index.js` (`L161-L206`, `L2329-L2342`) |
| Khai báo Preset (`dsh-agent-preset`) | `- insert: [{ id: preset-lean-adaptive-coding, name: '@deepseek-ai/dsh-agent-preset', config: { id: lean-adaptive-coding, name, description, order: 2, plugins: [...] } }]` | `dsh/node_modules/@deepseek-ai/dsh-agent-preset/lib/index.js` (`L7-L29`), `dsh/node_modules/@deepseek-ai/dsh-agent-preset-registry/lib/index.js` (`L219-L237`, `L486-L537`) |
| Chuẩn cấu thành `standard` & cô lập dịch vụ (`isolate`) | Bảo toàn nguyên vẹn 22 mục của `standard` + các nhóm `isolate: { planMode: true }`, `isolate: { compaction: true, toolResultPruner: true }`, `isolate: { workflowEngine: true }` | `dsh/node_modules/@deepseek-ai/dsh-web-app/presets/standard.patch.yml` (`L1-L130`), `dsh/node_modules/@deepseek-ai/dsh-web-app/cordis.patch.yml` (`L467-L593`) |
| Kế thừa MCP Server toàn cục (`dsh-mcp-client` + `dsh-tools`) | Host `dsh-mcp-client` đăng ký `mcp__<serverName>__<rawName>` vào `ToolsService.layers.global`; preset mở scope con qua `ScopedLayers` và giữ nguyên thứ tự từ điển (`compareToolNames`), không gọi `ctx.tools.restrict()` | `dsh/node_modules/@deepseek-ai/dsh-mcp-client/README.md` (`L28-L82`), `dsh/node_modules/@deepseek-ai/dsh-tools/lib/index.js` (`L381-L508`), `dsh/node_modules/@deepseek-ai/dsh-base/cordis.patch.yml` (`L492-L503`) |
| Lắp ghép System Prompt & Ngữ cảnh động (`dsh-system-prompt`) | `ctx.systemPrompt.section({ name, order: 10500, interpolate: false, text })` (sau `DEPLOYMENT_PERSONA_SUFFIX = 10200`) và `ctx.systemPrompt.context({ name, order: 300, interpolate: false, text })` | `dsh/node_modules/@deepseek-ai/dsh-system-prompt/lib/index.js` (`L10-L54`, `L119-L192`, `L255-L284`) |
| Làm mới Context sau `agent/pre-step` (`dsh-agent-loop`) | Nạp bất đồng bộ `ensureSessionBaselineFrozen()` trong `ctx.on('agent/pre-step', async (payload, next) => ...)` trước khi `refreshContext()` đọc callback bộ nhớ thuần | `dsh/node_modules/@deepseek-ai/dsh-system-prompt/README.md` (`L68-L71`), `dsh/node_modules/@deepseek-ai/dsh-agent-loop/lib/index.js` (`L236-L349`) |
| Bộ nạp `AGENTS.md` tự nhiên (`dsh-agent-instructions`) | Giữ nguyên `agent-instructions` (`maxBytes: 65536`) nạp `$DSH_HOME/AGENTS.md` -> `~/.agents/AGENTS.md` -> `AGENTS.md` dự án; không tiêm trùng lặp | `dsh/node_modules/@deepseek-ai/dsh-agent-instructions/README.md` (`L32-L77`, `L130-L163`) |
| Đăng ký Skill đi kèm Bundle (`dsh-skill-filesystem` + `dsh-tool-skill`) | Cấu hình `customSkillDirs` bằng biểu thức `!!js` chuẩn first-party phân giải `dsh-lean-adaptive-coding/package.json -> skills`; giữ `SKILL.md` < `8192` ký tự (`tool-result-pruner` threshold) | `dsh/node_modules/@deepseek-ai/dsh-web-app/presets/cordis.patch.yml` (`L105-L112`), `dsh/node_modules/@deepseek-ai/dsh-skill-filesystem/lib/index.js` (`L30-L43`, `L160-L198`), `dsh/node_modules/@deepseek-ai/dsh-agent-preset/README.md` (`L50`) |
| Slash Commands & Scoped Shadowing (`dsh-commands`) | `ctx.commands.register({ definitionId, name, description, input: { hint, attachments }, handler })` đặt bên trong preset để chỉ hiển thị cho phiên `Lean Adaptive Coding` | `dsh/node_modules/@deepseek-ai/dsh-commands/lib/index.js` (`L78-L204`, `L266-L395`), `dsh/node_modules/@deepseek-ai/dsh-client-ui-commands/lib/client.js` (`L710-L795`) |
| Điều phối Tác vụ tới Agent & Kiểm tra Bận (`dsh-agent` + `dsh-llm`) | `invocation.agent.followup(deepFrozenUserMessage)` đánh thức vòng lặp lượt kế tiếp; kiểm tra `ctx.agents.turnBoundaryOf(session).openTurnStartSeq !== null` để chặn gửi trùng | `dsh/node_modules/@deepseek-ai/dsh-agent/README.md` (`L56-L68`), `dsh/node_modules/@deepseek-ai/dsh-command-goal/lib/index.js` (`L98-L107`), `dsh/node_modules/@deepseek-ai/dsh-llm/lib/index.js` (`L38-L64`) |
| Thư mục làm việc theo Phiên (`dsh-working-directory`) | `ctx.workingDirectory.get(agent.session)` (fallback `agent.session.header.cwd ?? defaultWorkingDirectory`) | `dsh/node_modules/@deepseek-ai/dsh-working-directory/lib/index.js` (`L75-L83`) |
| Thống kê Token & Prompt Cache (`dsh-token-meter`) | Bắt sự kiện `session/event` (`assistant/message` -> `event.data.usage` với `cacheReadTokens`, `cacheWriteTokens`, `inputTokens`, `outputTokens`, `totalTokens` + fallback DeepSeek/Anthropic/OpenAI wire fields) | `dsh/node_modules/@deepseek-ai/dsh-token-meter/lib/types/turn-usage.js` (`L21-L102`, `L187-L202`) |

---

## 4. Các điểm cần xác minh trực tiếp (Live Verification) ở Stage 2 trong Creator Mode

Khi chuyển sang **Stage 2 (DeepSeek Harness Creator Mode)**, cần dùng `cordis_inspect_list`, `cordis_inspect_query` và `plugin_manager` để kiểm chứng thực tế 5 điểm sau:

1. **Cài đặt Bundle qua `plugin_manager`:**
   - Gọi `plugin_manager` với `action: "install_bundle"`, `target: "D:\\AI-Global\\Mode Creative Deepseek Harness\\dsh-lean-adaptive-coding"`.
   - Kiểm tra kết quả trả về đạt `application: "applied"` (hoặc khởi động lại nếu báo `restart-required`), không có cảnh báo metadata/icon, và `preset-lean-adaptive-coding` ở trạng thái `active` (không có `broken` diagnostic).
2. **Kiểm chứng `customSkillDirs` & Lệnh `skill({ name: "lean-adaptive-coding" })`:**
   - Dùng `cordis_inspect_query` (`Config.listConfigs`) trên dòng `preset-lean-adaptive-coding:skill-filesystem` để xác nhận biểu thức `!!js` trỏ đúng vào thư mục `skills` của bundle và công cụ `skill` tải thành công `lean-adaptive-coding` kèm `Base directory`.
3. **Kiểm chứng Kế thừa MCP (`graphify-mcp.exe`):**
   - Nếu người dùng đã/sẽ bật MCP `graphify` trên Host (`@deepseek-ai/dsh-mcp-client` với `transport: stdio`, `command: "D:\\AI-Global\\bin\\graphify-mcp.exe"`, `serverName: "graphify"`), xác nhận trong phiên `Lean Adaptive Coding` danh sách `Tool` có đầy đủ `mcp__graphify__query_graph`, `mcp__graphify__god_nodes`, `mcp__graphify__shortest_path` đúng thứ tự từ điển như `standard`.
4. **Kiểm chứng thứ tự `dsh-agent-instructions` & `ctx.systemPrompt`:**
   - Dùng `cordis_inspect_query` (`Service` / `Event`) xác nhận `lean-adaptive-coding:core-kernel` nằm ở `order: 10500` sau toàn bộ section gốc, giữ nguyên tiền tố KV cache chung với `standard`, và không trùng lặp `AGENTS.md`.
5. **Kiểm chứng thực tế 9 lệnh tiếng Việt + 9 alias tiếng Anh trên Web UI Composer:**
   - Gõ `/` trong khung chat của phiên `Lean Adaptive Coding` để xác nhận menu gợi ý hiển thị đủ 18 lệnh (không xuất hiện ở phiên `standard`), thử nghiệm `/tro-giup`, `/trang-thai`, `/khoi-tao-du-an`, `/nghien-cuu`, `/xay-dung`, `/sua-loi`, `/thuc-thi` (gồm cả kịch bản Prompt 2 Nhánh Nhánh A / Nhánh B và nút Stop hủy giữa chừng chuyển `BUILDING -> INTERRUPTED`).

---

## 5. Kết quả Build, Typecheck, Test Ngoại tuyến & Kiểm chứng Cô lập

- **TypeScript Typecheck (`npm run typecheck`):** `PASS` (`exit code 0`, 0 lỗi).
- **Production Build (`npm run build` -> `dist/`):** `PASS` (`exit code 0`, 100% chỉ dùng Node built-ins `node:*` và import tương đối nội bộ).
- **Offline Unit / Integration / Contract Tests (`npm test`):** `PASS` (`14/14` subtests đạt `ok`, `0 fail`, thời gian chạy `~1.07s`):
  1. Manifest `package.json`, `exports`, `icon.svg`, `locale/en.json` & `vi.json`, 0 runtime dependencies.
  2. `cordis.patch.yml` không can thiệp `standard`, bảo toàn 22 thành phần + `isolate` realms + biểu thức `!!js` `customSkillDirs` + kế thừa MCP `graphify`.
  3. Bảo toàn nguyên bản byte-for-byte `QUY_TAC_CODEX_AGENT_LEAN_ADAPTIVE.md` (`19,477` bytes), `SKILL.md` < `8192` chars, đánh chỉ mục đủ Mục `1–17` & `17.1–17.13` kể cả Markdown escape (`\#`, `\##`, `\-`, `1\.`).
  4. Core Kernel mã hóa đầy đủ Thang ưu tiên 5 bậc và 9 quy tắc tích hợp `GLOBAL_RULES.md`.
  5. Chốt chặn Multi-Repo Container (`Manage-Account-FB/`, `So-Thu-Chi-React/`, `TTCPython/`) và cô lập `projectId` đa dự án.
  6. Khởi tạo `/khoi-tao-du-an` sinh `prompt-template.md` 7 mục giàu metadata Mục 17.3 + `ACCEPTANCE MATRIX`, chỉ trích xuất tên biến từ `.env.example`, không đọc `.env` thật, bảo toàn sửa đổi của user.
  7. Mã băm LF-normalized SHA-256 bất biến `CRLF <-> LF`, bảo toàn kiểu xuống dòng gốc khi ghi, chặn sửa trái phép `Static Prefix`, và xác nhận `/dong-bo --rebaseline`.
  8. Hợp đồng Prompt Cache: `section()` bất biến giữa nhiều repo & Level 1/2/3, `order: 10500`, `interpolate: false` an toàn với `{{...}}`, 0 I/O đồng bộ trong callback, đóng băng đầu phiên + delta append-only, không lặp `AGENTS.md`.
  9. Bộ phân tích Cache Telemetry đa nhà cung cấp (`dsh-normalized`, `deepseek`, `anthropic`, `openai`).
  10. Parser `/nghien-cuu` đa tính năng/nhiều dòng tiếng Việt (không tách dấu phẩy `,`, chặn trùng ID, bảo vệ file đã sửa).
  11. Máy trạng thái tính năng (`RESEARCHED -> REVIEW -> BUILDING -> PASS/FAIL/BLOCKED/INTERRUPTED`, gộp tối đa 3 câu hỏi mở kèm mặc định, khôi phục khi hủy).
  12. `/thuc-thi` Direct Execution: structured, tự do, **Prompt 2 Nhánh Nhánh A (khóa cứng Mục 6, chỉ static checks, không auto-sync sớm, không báo FAIL giả) & Nhánh B (chỉ đọc code sản xuất)**, repo chưa khởi tạo auto-sync là no-op sạch, dùng chung Shared Coding Engine.
  13. Đầy đủ 9 lệnh tiếng Việt + 9 alias tiếng Anh dùng chung handler, các lệnh tra cứu chạy 0 lượt gọi AI, chống gửi trùng khi đang chạy, hủy an toàn và giải phóng tài nguyên khi unload.
- **Kiểm chứng Cô lập Workspace (`Isolation Verification`):** `PASS` — **0 tệp** bị tạo mới, chỉnh sửa hoặc xóa bên ngoài `D:\AI-Global\Mode Creative Deepseek Harness\dsh-lean-adaptive-coding` (`D:\AI-Global\GLOBAL_RULES.md`, các thư mục skill chung, `D:\Deepseek Harness\` và `C:\Users\hoang\.dsh` nguyên vẹn 100%).
