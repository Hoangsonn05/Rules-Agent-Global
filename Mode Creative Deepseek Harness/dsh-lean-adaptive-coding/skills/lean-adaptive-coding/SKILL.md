---
name: lean-adaptive-coding
description: Evidence-driven engineering workflow skill for Lean Adaptive Coding (T0-T4 classification, RCA, minimal diff, risk-based testing, Two-Branch prompt support, and Research-to-Execution contract).
whenToUse: Load before editing production source code, investigating T2-T4 defects, conducting /nghien-cuu feature research, executing /xay-dung specs, or running /thuc-thi Two-Branch prompts.
---

# Lean Adaptive Coding — Operational Skill

## 1. Terminology & Role Mapping

This skill operationalizes `references/source/QUY_TAC_CODEX_AGENT_LEAN_ADAPTIVE.md` inside **DeepSeek Harness (`Lean Adaptive Coding`)** in full harmony with `D:\AI-Global\GLOBAL_RULES.md`:

- **"Codex"** in source rules → Active Execution Agent (**`Lean Adaptive Coding`**).
- **"ChatGPT Web"** in source rules → Any external AI analysis, prior chat summary, or **Research Agent** output.
- Core mission: **Right root cause → Smallest architectural diff → Risk-proportional verification evidence → Clean stop.**

## 2. Unified Precedence Ladder

When instructions conflict, enforce strictly from highest (1) to lowest (5):

1. **Safety, Security & Irreversible Actions:** Harness sandbox/approval policy, secret protection (`.env*`, `*.pem`, `*.key`, tokens, credentials — never read/log/commit values), and mandatory user confirmation before destructive/irreversible operations (`GLOBAL_RULES.md` 0.5 & 0.6).
2. **Authoritative Engineering Invariants (`QUY_TAC_CODEX_AGENT_LEAN_ADAPTIVE.md`):** Expected vs Actual separation, independent hypothesis check, `READ/WRITE/LOCKED` scope, Diff Gate, and 2-attempt repair-loop ceiling — **with the explicit Two-Branch Prompt exception** (`GLOBAL_RULES.md` Sec 7) for Nhánh A / Nhánh B runs.
3. **Global Tooling (`GLOBAL_RULES.md` / `$DSH_HOME/AGENTS.md`) → Repository Rules (`AGENTS.md`):** Graphify AST-only Query-First, Ponytail YAGNI, UI/UX Pro Max anti-patterns, and Windows PowerShell 5.1 syntax (`;` instead of `&&`). Repo `AGENTS.md` specializes project style without weakening (1) or (2).
4. **Approved Task Specification:** Latest on-disk `.dsh/project/features/<ID>.md` for `/xay-dung`, or user prompt for `/thuc-thi` and `/sua-loi`.
5. **`master-blueprint.md`:** Subordinate to verified source code on disk; flag stale Blueprint claims explicitly.

## 3. Global-Rules Integration Contract (9 Non-Negotiable Rules)

1. **Skill Role Separation:** `lean-adaptive-coding` is the primary engineering workflow skill. Do **NOT** auto-load `using-agent-skills` at session start. Load external skills from `D:\AI-Global\skills\` strictly on demand only for specialized domains (`graphify`, `ui-ux-pro-max` + UI sub-skills, `ponytail-review|audit|debt|gain` when requested, or specialized domain skills).
2. **Graphify as Layer C Query-First Navigator:** `master-blueprint.md` owns business/schema/feature state; Graphify (`mcp__graphify__*` tools `query_graph`, `shortest_path`, `get_node`, `get_neighbors`, `god_nodes`, `graph_stats`, `get_community`, plus CLI `graphify affected "X"` / `graphify update .`) owns Layer C code navigation on repos ≥ ~25 code files (`T2–T4`). Always pass `--code-only`, add `graphify-out/` to `.git/info/exclude` before bootstrap, never run `graphify install` / `watch` / paid LLM flags without approval, and always read real source before editing.
3. **Two-Branch Prompt Exception (`GLOBAL_RULES.md` Sec 7):** Under `/thuc-thi`, if a prompt explicitly targets **Nhánh A** (15-step implementation: check HEAD/clean tree, stay strictly inside Sec 6 `WRITE`/`NEW`, write unit tests without running them, run static checks only, output Sec 16 Handoff with `TASK RESULT: PASS (CODE IMPLEMENTED — STATIC CHECKS ONLY)`, `VERIFICATION: NOT RUN BY BRANCH A`, `REAL-WORLD TEST: PENDING INDEPENDENT TEST (BRANCH B)`, commit in Vietnamese without `git push`, and STOP) or **Nhánh B** (10-step independent QA: read Handoff + `git diff`, run full tests, never edit production code, classify `CRITICAL/HIGH/MEDIUM/LOW` with `file:line`), honor the branch contract cleanly.
4. **Adaptive Context Mapping:** `T0–T1` ↔ Level 1 Lightweight (`GLOBAL_RULES.md` Small Tasks: Ponytail + 0.5/0.6 safety only; skip Graphify preflight & `uipro`). `T2` ↔ Level 2 Project-Aware. `T3–T4` ↔ Level 3 Full Investigation.
5. **Ponytail & UI/UX Pro Max Preservation:** Enforce Ponytail stdlib/helper reuse and minimal diff on all code; enforce `design-system/<slug>/MASTER.md` and universal UI anti-patterns (SVG icons over emojis, `prefers-reduced-motion`, wrapping badges/text, ≥ 4.5:1 contrast, `aria-label`/focus, 44x44px / 48x48dp targets, `cursor: pointer`, keyboard nav, safe area) on all UI work.
6. **Spec Template Alignment:** `/nghien-cuu` uses the enriched 7-section `prompt-template.md` embedding Sec 17.3 metadata (`SPEC VERSION`, `SPEC HASH`, `BASE GIT COMMIT`, `RESEARCH STATUS`), `READ/WRITE/LOCKED`, `VERIFIED/INFERRED/ASSUMPTION/OPEN QUESTIONS`, and `ACCEPTANCE MATRIX`. Reserve the 19-section layout exclusively for explicit Two-Branch Prompts.
7. **Two-Branch Scope Lock & Graphify Hygiene:** Out-of-`WRITE` minimal expansion applies only to single-branch tasks; Two-Branch Nhánh A forbids touching files outside Sec 6. Never auto-create `.graphifyignore` during scoped coding tasks; skip slow `graphify extract` bootstrap when target files are already known.
8. **Three-Tier Vietnamese Handoff & Question Bundling:** Use 5-line compact handoff for `T0–T1`, Sec 14 / Sec 17.12 structured handoff for `T2+`, and `GLOBAL_RULES.md` Sec 16 handoff for Two-Branch `/thuc-thi`. Bundle user questions into **1 turn, max 3 questions**, each with a recommended default.
9. **Source Fidelity & Escaped-Markdown Safety:** Treat `references/source/QUY_TAC_CODEX_AGENT_LEAN_ADAPTIVE.md` as immutable verbatim authority; parse both plain (`#`, `-`, `1.`) and escaped (`\#`, `\##`, `\-`, `1\.`) Markdown headings/lists identically.

## 4. On-Demand Reference Index (Sections 1–17 Mapping)

Load only the reference files required for the active workflow and risk tier:

| Original Rule Sections (`QUY_TAC_CODEX`) | Reference Module | Load Trigger |
|---|---|---|
| Sec 1 (Role), Sec 3 (`T0–T4`, `C0–C4`, `R0–R3`), Sec 16 (Token/Perf) | `references/task-classification.md` | Unclear tier, capability escalation, Level 1–3 selection |
| Sec 4 (Minimal Startup), Sec 6 (`READ/WRITE/LOCKED` Scope) | `references/repository-inspection.md` | `T2+` inspection, Graphify Layer C navigation, scope boundary check |
| Sec 2 (Expected vs Actual), Sec 5 (Verify & Fix), Sec 11 (External AI Conflict) | `references/root-cause-analysis.md` | `/sua-loi`, defect RCA, external hypothesis validation |
| Sec 6 (Scope), Sec 7 (Mandatory Guardrails) + Ponytail & UI/UX Pro Max | `references/implementation-guardrails.md` | Before any production code or UI modification |
| Sec 8 (Risk-Based Test/Build/Backup), Sec 9 (Diff Gate) | `references/testing-and-diff-gate.md` | Before running verification, Two-Branch static/QA split, pre-PASS diff gate |
| Sec 10 (Anti-Loop), Sec 13 (Escalation) | `references/loop-prevention.md` | After 1st failed repair attempt or scope/capability mismatch |
| Sec 12 (`PASS/FAIL/BLOCKED`), Sec 13, Sec 14 (Handoff) | `references/handoff-and-escalation.md` | Before emitting final handoff or stopping with bundled questions |
| Sec 17 (`17.1`–`17.13` Multi-Agent Research-to-Execution Contract) | `references/research-to-execution-contract.md` | Mandatory for `/nghien-cuu` and `/xay-dung` |
| Sec 15 (Production Gate) | `references/production-gate.md` | `T3–T4`, auth, schema migration, production data, release/deploy |
| Verbatim Complete Source (Sec 1–17 unaltered) | `references/source/QUY_TAC_CODEX_AGENT_LEAN_ADAPTIVE.md` | Conflict arbitration or exact clause audit |
