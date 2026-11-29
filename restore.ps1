# ==============================================================================
# SCRIPT KHÔI PHỤC TỰ ĐỘNG ANTIGRAVITY, OPENAI CODEX, DEEPSEEK HARNESS & CURSOR (D:\AI-Global)
# Hỗ trợ khôi phục tức thì sau khi cài lại Windows mà không cần quyền Administrator.
# Tương thích 100% với Windows PowerShell 5.1 và PowerShell 7+.
# ==============================================================================

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = "Stop"
$utf8NoBom = [System.Text.UTF8Encoding]::new($false)

Write-Host "====================================================" -ForegroundColor Cyan
Write-Host "   BẮT ĐẦU KHÔI PHỤC HỆ THỐNG TỪ D:\AI-Global      " -ForegroundColor Cyan
Write-Host "   (Hỗ trợ: Antigravity | OpenAI Codex | DeepSeek | Cursor)" -ForegroundColor Cyan
Write-Host "====================================================" -ForegroundColor Cyan

# ------------------------------------------------------------------------------
# KHAI BÁO BIẾN ĐƯỜNG DẪN GỐC VÀ CÁC AGENT
# ------------------------------------------------------------------------------
$GlobalRoot     = "D:\AI-Global"
$BinDir         = "$GlobalRoot\bin"
$UvToolDir      = "$GlobalRoot\uv-tools"
$PluginsDir     = "$GlobalRoot\plugins"
$SkillsDir      = "$GlobalRoot\skills"
$ReposDir       = "$GlobalRoot\repos"
$RulesFile      = "$GlobalRoot\GLOBAL_RULES.md"
$TemplatesDir   = "$GlobalRoot\templates"
$TemplateMcpJson= "$TemplatesDir\mcp_antigravity.json"
$TemplateCodexToml = "$TemplatesDir\mcp_codex.toml"
$TemplateDeepseekJson = "$TemplatesDir\mcp_deepseek.json"
$TemplateCursorJson = "$TemplatesDir\mcp_cursor.json"

$HomeDir        = [Environment]::GetFolderPath("UserProfile")

# 1. Antigravity Paths
$GeminiDir      = Join-Path $HomeDir ".gemini"
$GeminiConfigDir= Join-Path $GeminiDir "config"
$GeminiAntiDir  = Join-Path $GeminiDir "antigravity"
$GeminiSkillsLink1 = Join-Path $GeminiConfigDir "skills"
$GeminiSkillsLink2 = Join-Path $GeminiAntiDir "skills"
$GeminiRules    = Join-Path $GeminiDir "GEMINI.md"
$GeminiMcp1     = Join-Path $GeminiConfigDir "mcp_config.json"
$GeminiMcp2     = Join-Path $GeminiAntiDir "mcp_config.json"

# 2. OpenAI Codex Paths
$CodexDir       = Join-Path $HomeDir ".codex"
$AgentsDir      = Join-Path $HomeDir ".agents"
$CodexSkills    = Join-Path $CodexDir "skills"
$AgentsSkills   = Join-Path $AgentsDir "skills"
$CodexConfigToml= Join-Path $CodexDir "config.toml"
$CodexRules     = Join-Path $CodexDir "AGENTS.md"

# 3. DeepSeek Harness Paths
$DeepseekDir    = Join-Path $HomeDir ".deepseek"
$ConfigDir      = Join-Path $HomeDir ".config"
$ConfigDeepseek = Join-Path $ConfigDir "deepseek"
$DeepseekSkills = Join-Path $DeepseekDir "skills"
$DeepseekMcp1   = Join-Path $DeepseekDir "mcp.json"
$DeepseekMcp2   = Join-Path $DeepseekDir "config.json"
$DeepseekRules1 = Join-Path $DeepseekDir "AGENTS.md"
$DeepseekRules2 = Join-Path $DeepseekDir "DEEPSEEK.md"

# 4. Cursor Paths
$CursorDir        = Join-Path $HomeDir ".cursor"
$CursorSkills     = Join-Path $CursorDir "skills"
$CursorMcp        = Join-Path $CursorDir "mcp.json"
$CursorRulesDir   = Join-Path $CursorDir "rules"
$CursorRuleFile   = Join-Path $CursorRulesDir "global-ai.mdc"

# ------------------------------------------------------------------------------
# 1. THIẾT LẬP BIẾN MÔI TRƯỜNG USER
# ------------------------------------------------------------------------------
Write-Host "`n[1/5] Cấu hình biến môi trường User (PATH, UV_TOOL_DIR, UV_TOOL_BIN_DIR)..." -ForegroundColor Yellow
$userPath = [Environment]::GetEnvironmentVariable("Path", [EnvironmentVariableTarget]::User)
if (-not $userPath) { $userPath = "" }
if ($userPath -split ';' -notcontains $BinDir) {
    $newUserPath = if ($userPath.Trim().Length -gt 0) { "$userPath;$BinDir" } else { $BinDir }
    [Environment]::SetEnvironmentVariable("Path", $newUserPath, [EnvironmentVariableTarget]::User)
    Write-Host "  -> Đã thêm $BinDir vào User PATH" -ForegroundColor Green
} else {
    Write-Host "  -> $BinDir đã có trong User PATH" -ForegroundColor Gray
}

[Environment]::SetEnvironmentVariable("UV_TOOL_DIR", $UvToolDir, [EnvironmentVariableTarget]::User)
[Environment]::SetEnvironmentVariable("UV_TOOL_BIN_DIR", $BinDir, [EnvironmentVariableTarget]::User)
Write-Host "  -> Đã gán UV_TOOL_DIR=$UvToolDir và UV_TOOL_BIN_DIR=$BinDir" -ForegroundColor Green

# Cập nhật session hiện hành
if ($env:PATH -split ';' -notcontains $BinDir) {
    $env:PATH = "$BinDir;$env:PATH"
}
$env:UV_TOOL_DIR = $UvToolDir
$env:UV_TOOL_BIN_DIR = $BinDir

# Đảm bảo các wrapper CLI tiện ích trong $BinDir luôn sẵn sàng
$uiproCmd = "@echo off`r`npython `"$SkillsDir\ui-ux-pro-max\scripts\search.py`" %*"
$uiproCmdPath = Join-Path $BinDir "uipro.cmd"
$uiUxSearchCmdPath = Join-Path $BinDir "ui-ux-search.cmd"
if (-not (Test-Path -LiteralPath $uiproCmdPath)) {
    [System.IO.File]::WriteAllText($uiproCmdPath, $uiproCmd, $utf8NoBom)
    Write-Host "  -> Đã tạo CLI wrapper: $uiproCmdPath" -ForegroundColor Green
}
if (-not (Test-Path -LiteralPath $uiUxSearchCmdPath)) {
    [System.IO.File]::WriteAllText($uiUxSearchCmdPath, $uiproCmd, $utf8NoBom)
    Write-Host "  -> Đã tạo CLI wrapper: $uiUxSearchCmdPath" -ForegroundColor Green
}

# ------------------------------------------------------------------------------
# 2. TẠO CÁC THƯ MỤC CẤU HÌNH CẦN THIẾT
# ------------------------------------------------------------------------------
Write-Host "`n[2/5] Đảm bảo cấu trúc thư mục cấu hình tồn tại cho cả 4 Agent..." -ForegroundColor Yellow
$dirsToCreate = @(
    (Join-Path $GeminiConfigDir "plugins"),
    $GeminiAntiDir,
    $CodexDir,
    $AgentsDir,
    $DeepseekDir,
    $ConfigDir,
    $CursorDir,
    $CursorRulesDir
)

foreach ($d in $dirsToCreate) {
    if (-not (Test-Path -LiteralPath $d)) {
        $null = New-Item -ItemType Directory -Path $d -Force
        Write-Host "  -> Đã tạo thư mục: $d" -ForegroundColor Green
    }
}
Write-Host "  -> Thư mục cấu hình cho Antigravity, Codex, DeepSeek và Cursor đã sẵn sàng" -ForegroundColor Gray

# ------------------------------------------------------------------------------
# 3. TẠO DIRECTORY JUNCTIONS TỚI D:\AI-Global
# ------------------------------------------------------------------------------
Write-Host "`n[3/5] Tạo các Windows Directory Junctions kết nối tới D:\AI-Global..." -ForegroundColor Yellow

function Ensure-Junction([string]$linkPath, [string]$targetPath) {
    if (Test-Path -LiteralPath $linkPath) {
        $item = Get-Item -LiteralPath $linkPath -Force
        if ($item.LinkType -eq "Junction") {
            $normalizedTarget = $targetPath.TrimEnd('\', '/')
            $currentTargets = @($item.Target)
            $isSameTarget = $false
            foreach ($t in $currentTargets) {
                if ($null -ne $t -and ([string]$t).TrimEnd('\', '/') -eq $normalizedTarget) {
                    $isSameTarget = $true
                    break
                }
            }
            if ($isSameTarget) {
                Write-Host "  -> Junction đã trỏ chính xác: $linkPath -> $targetPath" -ForegroundColor Gray
                return
            }
        }
        # Nếu là thư mục thường (chưa phải Junction), sao lưu sang $GlobalRoot\backup\<tên_an_toàn>_<timestamp> trước khi xóa
        if ($item.LinkType -ne "Junction") {
            $trimmedLink = $linkPath.TrimEnd('\', '/')
            $leafName = Split-Path -Leaf $trimmedLink
            $parentPath = Split-Path -Parent $trimmedLink
            $parentName = if ($parentPath) { Split-Path -Leaf $parentPath } else { "" }
            $rawName = if ($parentName) { "${parentName}_${leafName}" } else { $leafName }
            $safeName = ([regex]::Replace($rawName, '[^a-zA-Z0-9._-]', '_')).Trim('.', '_')
            if ([string]::IsNullOrWhiteSpace($safeName)) { $safeName = "junction_backup" }
            $timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
            $backupRoot = Join-Path $GlobalRoot "backup"
            $backupDir = Join-Path $backupRoot "${safeName}_${timestamp}"

            try {
                $null = New-Item -ItemType Directory -Path $backupDir -Force -ErrorAction Stop
                $children = @(Get-ChildItem -LiteralPath $linkPath -Force -ErrorAction Stop)
                foreach ($child in $children) {
                    Copy-Item -LiteralPath $child.FullName -Destination $backupDir -Recurse -Force -ErrorAction Stop
                }
            } catch {
                throw "Sao lưu thư mục '$linkPath' sang '$backupDir' thất bại: $($_.Exception.Message)"
            }

            if (-not (Test-Path -LiteralPath $backupDir)) {
                throw "Sao lưu thất bại: Không tìm thấy thư mục backup '$backupDir' cho '$linkPath'."
            }
            if ($children.Count -gt 0 -and @(Get-ChildItem -LiteralPath $backupDir -Force).Count -eq 0) {
                throw "Sao lưu thất bại: Thư mục backup '$backupDir' rỗng sau khi sao lưu từ '$linkPath'."
            }
            Write-Host "  -> Đã sao lưu thư mục cũ: $linkPath -> $backupDir" -ForegroundColor Yellow
        }
        Remove-Item -LiteralPath $linkPath -Recurse -Force
    }
    $parent = Split-Path -Parent $linkPath
    if ($parent -and -not (Test-Path -LiteralPath $parent)) {
        $null = New-Item -ItemType Directory -Path $parent -Force
    }
    cmd /c mklink /J "$linkPath" "$targetPath" | Out-Null
    Write-Host "  -> Đã tạo Junction: $linkPath -> $targetPath" -ForegroundColor Green
}

# Antigravity Plugins (Tự động quét & nối toàn bộ plugin trong D:\AI-Global\plugins)
if (Test-Path -LiteralPath $PluginsDir) {
    $geminiPluginsRoot = Join-Path $GeminiConfigDir "plugins"
    Get-ChildItem -Path $PluginsDir -Directory | ForEach-Object {
        $pluginLink = Join-Path $geminiPluginsRoot $_.Name
        Ensure-Junction -linkPath $pluginLink -targetPath $_.FullName
    }
}

# Antigravity Skills
Ensure-Junction -linkPath $GeminiSkillsLink1 -targetPath $SkillsDir
Ensure-Junction -linkPath $GeminiSkillsLink2 -targetPath $SkillsDir

# OpenAI Codex & Agents Junctions
Ensure-Junction -linkPath $CodexSkills -targetPath $SkillsDir
Ensure-Junction -linkPath $AgentsSkills -targetPath $SkillsDir

# DeepSeek Harness Junctions
Ensure-Junction -linkPath $DeepseekSkills -targetPath $SkillsDir
Ensure-Junction -linkPath $ConfigDeepseek -targetPath $DeepseekDir

# Cursor Junctions
Ensure-Junction -linkPath $CursorSkills -targetPath $SkillsDir

# ------------------------------------------------------------------------------
# 4. ĐỒNG BỘ TRỰC TIẾP GLOBAL RULES VÀO PROMPT CỦA CÁC AGENT (DIRECT SYNC)
# ------------------------------------------------------------------------------
Write-Host "`n[4/5] Đồng bộ trực tiếp nội dung Global Rules vào hệ thống file rules của các Agent..." -ForegroundColor Yellow

if (-not (Test-Path -LiteralPath $RulesFile)) {
    throw "Không tìm thấy file Global Rules gốc: $RulesFile"
}

$BeginTag = "<!-- BEGIN_AI_GLOBAL_RULES -->"
$EndTag   = "<!-- END_AI_GLOBAL_RULES -->"

# Kiến trúc 2 Tầng: trích xuất bản Core Trigger Rules rút gọn từ cặp marker
# <!-- CORE_RULES_BEGIN --> ... <!-- CORE_RULES_END --> trong $RulesFile (D:\AI-Global\GLOBAL_RULES.md)
# để đồng bộ vào System Prompt của các client, đảm bảo 100% thực thi ngay Turn 0.
function Get-CoreRules([string]$rulesFile) {
    $rawContent = [System.IO.File]::ReadAllText($rulesFile, [System.Text.Encoding]::UTF8)
    $coreBeginMarker = "<!-- CORE_RULES_BEGIN -->"
    $coreEndMarker   = "<!-- CORE_RULES_END -->"

    $beginMatches = [regex]::Matches($rawContent, [regex]::Escape($coreBeginMarker))
    if ($beginMatches.Count -ne 1) {
        throw "Lỗi định dạng '$rulesFile': Phải có đúng 1 marker '$coreBeginMarker' (tìm thấy $($beginMatches.Count))."
    }

    $endMatches = [regex]::Matches($rawContent, [regex]::Escape($coreEndMarker))
    if ($endMatches.Count -ne 1) {
        throw "Lỗi định dạng '$rulesFile': Phải có đúng 1 marker '$coreEndMarker' (tìm thấy $($endMatches.Count))."
    }

    $beginIndex = $beginMatches[0].Index
    $endIndex   = $endMatches[0].Index
    if ($endIndex -lt $beginIndex) {
        throw "Lỗi định dạng '$rulesFile': Marker '$coreEndMarker' đứng trước '$coreBeginMarker'."
    }

    $contentStart  = $beginIndex + $coreBeginMarker.Length
    $extractedCore = $rawContent.Substring($contentStart, $endIndex - $contentStart).Trim()

    if ([string]::IsNullOrWhiteSpace($extractedCore)) {
        throw "Lỗi định dạng '$rulesFile': Nội dung Core Trigger Rules giữa hai marker bị rỗng."
    }

    if ($extractedCore.IndexOf("BEGIN_AI_GLOBAL_RULES", [System.StringComparison]::Ordinal) -ge 0 -or
        $extractedCore.IndexOf("END_AI_GLOBAL_RULES", [System.StringComparison]::Ordinal) -ge 0) {
        throw "Lỗi định dạng '$rulesFile': Nội dung Core Trigger Rules không được chứa thẻ client 'BEGIN_AI_GLOBAL_RULES' hoặc 'END_AI_GLOBAL_RULES'."
    }

    return $extractedCore
}

$coreGlobalRules = Get-CoreRules -rulesFile $RulesFile

$instructionBlock = "$BeginTag`r`n$($coreGlobalRules.Trim())`r`n$EndTag"

function Clean-LegacyGlobalPointers([string]$text) {
    if ([string]::IsNullOrEmpty($text)) { return "" }

    # 1. Xóa khối Direct Sync cũ được bọc bởi cặp thẻ đánh dấu
    $cleaned = [System.Text.RegularExpressions.Regex]::Replace(
        $text,
        "(?s)<!-- BEGIN_AI_GLOBAL_RULES -->.*?<!-- END_AI_GLOBAL_RULES -->",
        ""
    )

    # 2. Dọn sạch các tiêu đề và đoạn pointer cũ bị nhân bản do regex legacy
    $cleaned = [System.Text.RegularExpressions.Regex]::Replace(
        $cleaned,
        "(?m)^#\s*CHỈ THỊ TOÀN CỤC BẮT BUỘC:.*?(?:\r?\n|$)",
        ""
    )
    $cleaned = [System.Text.RegularExpressions.Regex]::Replace(
        $cleaned,
        "(?s)Mỗi khi bắt đầu phiên làm việc ở \*\*bất kỳ workspace/dự án nào\*\*.*?được quy định chi tiết trong file trên\.",
        ""
    )

    # 3. Dọn dấu phân cách '---' thừa ở đầu hoặc cuối phần quy tắc cá nhân còn lại
    $cleaned = $cleaned.Trim()
    if ($cleaned -eq "---") { return "" }
    $cleaned = [System.Text.RegularExpressions.Regex]::Replace($cleaned, "^(?:---\s*(?:\r?\n)+)+", "")
    $cleaned = [System.Text.RegularExpressions.Regex]::Replace($cleaned, "(?:(?:\r?\n)+\s*---)+$", "")
    $cleaned = $cleaned.Trim()
    if ($cleaned -eq "---") { return "" }

    return $cleaned
}

function Ensure-GlobalRules([string]$filePath, [bool]$prepend = $true) {
    $parent = Split-Path -Parent $filePath
    if ($parent -and -not (Test-Path -LiteralPath $parent)) {
        $null = New-Item -ItemType Directory -Path $parent -Force
    }

    if (-not (Test-Path -LiteralPath $filePath)) {
        $newContent = $instructionBlock + [Environment]::NewLine
        [System.IO.File]::WriteAllText($filePath, $newContent, $utf8NoBom)
        Write-Host "  -> Đã tạo mới file rules (Direct Sync): $filePath" -ForegroundColor Green
        return
    }

    $existingRules = [System.IO.File]::ReadAllText($filePath, [System.Text.Encoding]::UTF8)
    $customPart = Clean-LegacyGlobalPointers -text $existingRules

    if ([string]::IsNullOrWhiteSpace($customPart)) {
        $finalContent = $instructionBlock + [Environment]::NewLine
    } elseif ($prepend) {
        $finalContent = $instructionBlock + "`r`n`r`n---`r`n`r`n" + $customPart + [Environment]::NewLine
    } else {
        $finalContent = $customPart + "`r`n`r`n---`r`n`r`n" + $instructionBlock + [Environment]::NewLine
    }

    if ($finalContent -ne $existingRules) {
        [System.IO.File]::WriteAllText($filePath, $finalContent, $utf8NoBom)
        Write-Host "  -> Đã đồng bộ trực tiếp Global Rules (sạch, không lặp): $filePath" -ForegroundColor Green
    } else {
        Write-Host "  -> File đã đồng bộ Global Rules mới nhất: $filePath" -ForegroundColor Gray
    }
}

function Ensure-CursorRule([string]$filePath) {
    $parent = Split-Path -Parent $filePath
    if ($parent -and -not (Test-Path -LiteralPath $parent)) {
        $null = New-Item -ItemType Directory -Path $parent -Force
    }
    $frontmatter = "---`r`ndescription: Global AI Rules - Graphify, Agent Skills, Ponytail & UI/UX Pro Max`r`nalwaysApply: true`r`n---"
    $cursorRuleContent = $frontmatter + "`r`n`r`n" + $instructionBlock + [Environment]::NewLine

    $existing = if (Test-Path -LiteralPath $filePath) { [System.IO.File]::ReadAllText($filePath, [System.Text.Encoding]::UTF8) } else { "" }
    if ($cursorRuleContent -ne $existing) {
        [System.IO.File]::WriteAllText($filePath, $cursorRuleContent, $utf8NoBom)
        Write-Host "  -> Đã đồng bộ trực tiếp Cursor rules (.mdc): $filePath" -ForegroundColor Green
    } else {
        Write-Host "  -> Cursor rules (.mdc) đã đồng bộ mới nhất: $filePath" -ForegroundColor Gray
    }
}

# Antigravity (GEMINI.md) - đặt Global Rules lên đầu để ưu tiên cao nhất
Ensure-GlobalRules -filePath $GeminiRules -prepend $true

# OpenAI Codex (AGENTS.md)
Ensure-GlobalRules -filePath $CodexRules -prepend $true

# DeepSeek Harness (AGENTS.md & DEEPSEEK.md)
Ensure-GlobalRules -filePath $DeepseekRules1 -prepend $true
Ensure-GlobalRules -filePath $DeepseekRules2 -prepend $true

# Cursor (~/.cursor/rules/global-ai.mdc)
Ensure-CursorRule -filePath $CursorRuleFile

# ------------------------------------------------------------------------------
# 5. CẬP NHẬT CẤU HÌNH MCP CHO CẢ 4 AGENT
# ------------------------------------------------------------------------------
Write-Host "`n[5/5] Cập nhật cấu hình MCP Server graphify cho cả 4 Agent..." -ForegroundColor Yellow

# Helper xử lý JSON MCP Config (Antigravity, DeepSeek & Cursor)
function Update-JsonMcpConfig([string]$filePath) {
    $parent = Split-Path -Parent $filePath
    if ($parent -and -not (Test-Path -LiteralPath $parent)) {
        $null = New-Item -ItemType Directory -Path $parent -Force
    }

    $mcpObj = $null
    if (Test-Path -LiteralPath $filePath) {
        $content = [System.IO.File]::ReadAllText($filePath, [System.Text.Encoding]::UTF8)
        if (-not [string]::IsNullOrWhiteSpace($content)) {
            try {
                $mcpObj = $content | ConvertFrom-Json -ErrorAction Stop
            } catch {
                throw "Lỗi cú pháp JSON trong file cấu hình MCP '$filePath': $($_.Exception.Message)"
            }
        }
    }
    
    if (-not $mcpObj) {
        $mcpObj = [PSCustomObject]@{
            mcpServers = [PSCustomObject]@{}
        }
    }
    if (-not $mcpObj.PSObject.Properties['mcpServers'] -or $null -eq $mcpObj.mcpServers) {
        $mcpObj | Add-Member -MemberType NoteProperty -Name 'mcpServers' -Value ([PSCustomObject]@{}) -Force
    }
    
    $serverObj = [PSCustomObject]@{
        command = "$BinDir\graphify-mcp.exe"
        args    = @()
    }

    if ($mcpObj.mcpServers.PSObject.Properties['graphify']) {
        $mcpObj.mcpServers.graphify = $serverObj
    } else {
        $mcpObj.mcpServers | Add-Member -MemberType NoteProperty -Name 'graphify' -Value $serverObj
    }

    $jsonOutput = $mcpObj | ConvertTo-Json -Depth 10
    [System.IO.File]::WriteAllText($filePath, $jsonOutput + [Environment]::NewLine, $utf8NoBom)
    Write-Host "  -> Cập nhật thành công JSON MCP: $filePath" -ForegroundColor Green
}

# Helper xử lý TOML MCP Config (OpenAI Codex)
function Update-TomlMcpConfig([string]$filePath, [string]$templatePath) {
    if (-not (Test-Path -LiteralPath $filePath)) {
        if (Test-Path -LiteralPath $templatePath) {
            $templateContent = [System.IO.File]::ReadAllText($templatePath, [System.Text.Encoding]::UTF8)
            [System.IO.File]::WriteAllText($filePath, $templateContent, $utf8NoBom)
            Write-Host "  -> Đã tạo mới file TOML từ template: $filePath" -ForegroundColor Green
        }
        return
    }

    $content = [System.IO.File]::ReadAllText($filePath, [System.Text.Encoding]::UTF8)
    if ($content -match "\[mcp_servers\.graphify\]") {
        Write-Host "  -> Cấu hình graphify đã tồn tại trong TOML: $filePath" -ForegroundColor Gray
        return
    }

    $templateContent = [System.IO.File]::ReadAllText($templatePath, [System.Text.Encoding]::UTF8)
    $templateTrimmed = $templateContent.Trim()

    $lines = [System.Collections.Generic.List[string]]($content -split "`r?`n")
    $lastMcpIndex = -1
    for ($i = 0; $i -lt $lines.Count; $i++) {
        if ($lines[$i] -match "^\s*\[mcp_servers\.") {
            $lastMcpIndex = $i
        }
    }

    if ($lastMcpIndex -ge 0) {
        $insertIndex = $lines.Count
        for ($j = $lastMcpIndex + 1; $j -lt $lines.Count; $j++) {
            if ($lines[$j] -match "^\s*\[(?!mcp_servers\.)") {
                $insertIndex = $j
                break
            }
        }
        $lines.Insert($insertIndex, "")
        $lines.Insert($insertIndex + 1, $templateTrimmed)
        $lines.Insert($insertIndex + 2, "")
        $newContent = [string]::Join("`r`n", $lines)
    } else {
        $newContent = $content.TrimEnd() + "`r`n`r`n" + $templateTrimmed + "`r`n"
    }

    [System.IO.File]::WriteAllText($filePath, $newContent, $utf8NoBom)
    Write-Host "  -> Đã gộp cấu hình graphify vào TOML: $filePath" -ForegroundColor Green
}

# Antigravity MCP Configs
Update-JsonMcpConfig -filePath $GeminiMcp1
Update-JsonMcpConfig -filePath $GeminiMcp2

# OpenAI Codex MCP Config
Update-TomlMcpConfig -filePath $CodexConfigToml -templatePath $TemplateCodexToml

# DeepSeek Harness MCP Configs
Update-JsonMcpConfig -filePath $DeepseekMcp1
Update-JsonMcpConfig -filePath $DeepseekMcp2

# Cursor MCP Config
Update-JsonMcpConfig -filePath $CursorMcp

Write-Host "`n====================================================" -ForegroundColor Cyan
Write-Host "   KHÔI PHỤC HOÀN TẤT CHO CẢ 4 AGENT!               " -ForegroundColor Cyan
Write-Host "   1. Google Antigravity                            " -ForegroundColor Green
Write-Host "   2. OpenAI Codex                                  " -ForegroundColor Green
Write-Host "   3. DeepSeek Harness                              " -ForegroundColor Green
Write-Host "   4. Cursor IDE                                    " -ForegroundColor Green
Write-Host "====================================================" -ForegroundColor Cyan
