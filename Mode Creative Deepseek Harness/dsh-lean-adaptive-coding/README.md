# dsh-lean-adaptive-coding (v3.1.0)

Bundle chế độ tác tử lập trình độc lập **`Lean Adaptive Coding`** (`lean-adaptive-coding`) dành cho **DeepSeek Harness / Cordis (Windows)**.

## Tính năng cốt lõi

1. **Preset độc lập (`lean-adaptive-coding`):** Giữ nguyên toàn bộ công cụ lập trình của `standard`, tự động kế thừa toàn bộ MCP servers toàn cục (bao gồm `graphify-mcp.exe` qua `ScopedLayers`), không ghi đè `standard` và không đổi quyền sandbox mặc định.
2. **Kiến trúc 3 tầng bảo toàn KV Prompt Cache:**
   - **Layer A1 (`ctx.systemPrompt.section`, `order: 10500`, `interpolate: false`):** Core Kernel bất biến 100% giữa mọi phiên, dự án và cấp độ ngữ cảnh (`Level 1 / 2 / 3`), đặt sau toàn bộ section gốc của Harness (`-1000..10200`).
   - **Layer A2 (`ctx.systemPrompt.context`, `order: 300`, `interpolate: false`):** Bản chụp `Static Prefix` của `master-blueprint.md` được nạp bất đồng bộ ở `agent/pre-step` và đóng băng suốt phiên (không I/O đồng bộ trong callback, không nạp trùng `AGENTS.md` / `GLOBAL_RULES.md`).
   - **Layer B & C:** Cập nhật giữa phiên qua message nối thêm (append-only) và đọc mã nguồn theo nhu cầu (Graphify Query-First `--code-only`, UI/UX Pro Max `MASTER.md`, Ponytail minimal-diff).
3. **Bốn quy trình kỹ thuật trên một Shared Coding Engine duy nhất:**
   - `/nghien-cuu` (`/feature-research`): Phân tích tính năng mới (hỗ trợ nhiều tính năng/nhiều dòng tiếng Việt), chỉ đọc mã nguồn, sinh `.dsh/project/features/<ID>.md` ở trạng thái `RESEARCHED`.
   - `/xay-dung <ID>` (`/feature-build <ID>`): Đọc trực tiếp file `.md` mới nhất trên đĩa, tự phát hiện `RESEARCHED -> REVIEW`, kiểm chứng xung đột, thực thi 22 bước và cập nhật `Dynamic State` khi `PASS`.
   - `/sua-loi` (`/bug-fix`): Điều tra lỗi, kiểm chứng độc lập giả thuyết bên ngoài (`CONFIRMED | PARTIAL | REJECTED`), chống vòng lặp 2 lần thử.
   - `/thuc-thi` (`/execute-task`): Thực thi trực tiếp prompt có cấu trúc, tự do hoặc **Prompt 2 Nhánh (`GLOBAL_RULES.md` Mục 7 — Nhánh A / Nhánh B)** mà không bắt buộc `/khoi-tao-du-an` hay `/nghien-cuu`.
4. **Quản lý ngữ cảnh đa dự án & bảo vệ bất biến:**
   - Chốt chặn thư mục cha chứa nhiều Git repo (`Multi-Repo Container Guard`).
   - Kiểm tra mã băm SHA-256 chuẩn hóa LF (`CRLF <-> LF` bất biến) cho `Static Prefix`; yêu cầu xác nhận `/dong-bo --rebaseline` trước khi cập nhật hash nền.

## Cài đặt trong Stage 2 (DeepSeek Harness Creator Mode)

Gọi công cụ `plugin_manager` với:
- `action`: `"install_bundle"`
- `target`: `"D:\\AI-Global\\Mode Creative Deepseek Harness\\dsh-lean-adaptive-coding"`

## Phát triển & Kiểm thử ngoại tuyến

```powershell
Set-Location -LiteralPath "D:\AI-Global\Mode Creative Deepseek Harness\dsh-lean-adaptive-coding";
npm run typecheck;
npm run build;
npm test
```
