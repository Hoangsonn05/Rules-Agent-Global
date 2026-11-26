# AI-Global (`D:\AI-Global`)

Kho lưu trữ tập trung **chỉ thị toàn cục (Global Rules)**, **kỹ năng (Skills)**, **công cụ CLI/MCP** và **script khôi phục môi trường** cho các AI Coding Agent: **Antigravity**, **OpenAI Codex**, **DeepSeek Harness** và **Cursor**.

Mục tiêu của dự án là chuẩn hóa quy trình làm việc của Agent: **đúng quy trình, an toàn, tiết kiệm token/chi phí** và đồng bộ cấu hình tức thì trên máy Windows (kể cả sau khi cài lại hệ điều hành).

---

## 1. Công dụng chính

- **Chỉ thị toàn cục thống nhất ([`GLOBAL_RULES.md`](GLOBAL_RULES.md)):**
  - **An toàn & Phân loại tác vụ:** Bảo vệ dữ liệu nhạy cảm (`.env*`, key, token), hỏi trước các hành động không thể hoàn tác, tách tác vụ nhỏ (sửa nhanh) với tác vụ vừa/lớn.
  - **Graphify (Query-First):** Xây dựng đồ thị mã nguồn cục bộ (`--code-only`, không tốn phí LLM) để Agent tra cứu kiến trúc/quan hệ trước khi đọc file hàng loạt.
  - **Ponytail (YAGNI / Minimal Diff):** Ưu tiên giải pháp đơn giản nhất, diff nhỏ nhất, không thêm abstraction hay dependency thừa.
  - **Agent Skills:** Quy trình kỹ thuật chuyên sâu theo từng giai đoạn (lập kế hoạch, TDD, debug, review code, bảo mật...).
  - **UI/UX Pro Max:** Chuẩn thiết kế giao diện, token, accessibility và anti-patterns cho web/mobile.
- **Khôi phục tự động (`restore.ps1`):** Tự động liên kết (symlink) thư mục `skills`, nạp `GLOBAL_RULES.md` và cấu hình MCP cho cả 4 nền tảng (Antigravity, Codex, DeepSeek, Cursor) mà **không cần quyền Administrator**.

---

## 2. Cấu trúc thư mục

| Thành phần | Mô tả |
|---|---|
| [`GLOBAL_RULES.md`](GLOBAL_RULES.md) | Tài liệu chỉ thị toàn cục (v5) dành cho các Agent. |
| [`restore.ps1`](restore.ps1) | Script PowerShell khôi phục toàn bộ cấu hình, skills và MCP. |
| `bin/` | Công cụ CLI/MCP cục bộ: `graphify.exe`, `graphify-mcp.exe`, `uipro.cmd`, `uipro`, `ui-ux-search.cmd`. |
| `skills/` | Kho 40 kỹ năng (Agent Skills) dùng chung qua symlink. |
| `plugins/` | Các gói plugin nguồn: `agent-skills`, `ponytail`, `ui-ux-pro-max`. |
| `templates/` | File cấu hình MCP mẫu: `mcp_antigravity.json`, `mcp_codex.toml`, `mcp_cursor.json`, `mcp_deepseek.json`. |
| `uv-tools/` | Thư mục chứa công cụ Python cài qua `uv`. |
| `repos/`, `backup/`, `Mode Creative Deepseek Harness/` | Mã nguồn tham chiếu, bản sao lưu và cấu hình bổ sung. |

---

## 3. Cách sử dụng

### Khôi phục hoặc cài đặt mới trên máy Windows
Mở **PowerShell** (5.1 hoặc 7+, không cần Run as Administrator) và chạy:

```powershell
cd D:\AI-Global
.\restore.ps1
```

Script sẽ tự động thiết lập đường dẫn `skills`, cấu hình `MCP` từ `templates/` và đồng bộ rules cho Antigravity, OpenAI Codex, DeepSeek Harness và Cursor.

### Sử dụng các công cụ CLI chính

- **Graphify (lập đồ thị code cục bộ, không tốn API):**
  ```powershell
  # Tạo graph lần đầu cho dự án (nhớ thêm graphify-out/ vào .git/info/exclude)
  D:\AI-Global\bin\graphify.exe extract . --code-only

  # Cập nhật graph khi có thay đổi code
  D:\AI-Global\bin\graphify.exe update .

  # Truy vấn kiến trúc hoặc kiểm tra ảnh hưởng trước khi sửa symbol
  D:\AI-Global\bin\graphify.exe query "luồng xác thực"
  D:\AI-Global\bin\graphify.exe affected "TenHam"
  ```
- **UI/UX Pro Max (tra cứu design system / stack):**
  ```powershell
  D:\AI-Global\bin\uipro.cmd "dashboard tài chính" --design-system -p "TenDuAn" --persist -o "."
  ```

---

## 4. Lưu ý vận hành

- **Không sửa trực tiếp** `GLOBAL_RULES.md` tự động bởi Agent; chỉ cập nhật thủ công khi cần thay đổi quy tắc chung.
- **Luôn dùng `--code-only`** khi chạy `graphify extract` để tránh gọi LLM ngoài ý muốn.
- **Không commit** thư mục `graphify-out/` hoặc các file nhạy cảm (`.env*`, `*.pem`, `*.key`) lên Git.
