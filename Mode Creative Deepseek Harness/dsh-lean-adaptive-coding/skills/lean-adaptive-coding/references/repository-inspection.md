# Repository Inspection, Scope & Graphify Navigation (`Sections 4, 6`)

## 1. Minimal Task Startup Sequence (Section 4)

1. Check `git status --short` and existing `git diff`; separate pre-existing user edits from task edits (never overwrite or revert user work).
2. Respect native workspace instructions (`$DSH_HOME/AGENTS.md`, `~/.agents/AGENTS.md`, repo `AGENTS.md`) already loaded by Harness — do not re-dump them.
3. Read the concrete error/stack trace/failing test and locate the exact entry point or symbol.
4. Read files directly on the execution path (bounded line ranges for large files).
5. Open callers, callees, configs, contracts, schemas, or extra tests **only** when dependency or evidence requires them.

Never scan the entire repository, build artifacts (`dist/`, `node_modules/`, `.next/`, `coverage/`), or long logs when the execution path is already localized.

## 2. Layer C Graphify Query-First Rules (`GLOBAL_RULES.md` Sec 1 & 2)

- **Skip Graphify** on `T0–T1` tasks, single-file edits, general questions, or repositories with **< ~25 code files**.
- **Division of Responsibility:**
  - `master-blueprint.md` owns business domain, tech stack conventions, DB schema status, and feature progress.
  - **Graphify** owns Layer C structural code navigation on `T2–T4` tasks for repos ≥ ~25 code files:
    - Prefer MCP tools (`mcp__graphify__query_graph`, `mcp__graphify__shortest_path`, `mcp__graphify__get_node`, `mcp__graphify__get_neighbors`, `mcp__graphify__god_nodes`, `mcp__graphify__graph_stats`, `mcp__graphify__get_community`, always passing `project_path`) before broad `grep`.
    - Use CLI `D:\AI-Global\bin\graphify.exe affected "Symbol"` before changing shared function/class/module signatures or behavior.
    - If `graphify-out/graph.json` already exists and `git status --porcelain` shows uncommitted code edits, run `graphify update .` once (or `--force` only after intentional code deletion).
- **Mandatory Graphify Guardrails:**
  - **AST-Only:** Never run `graphify extract` without `--code-only` (avoids paid LLM API calls).
  - **Working-Tree Hygiene:** Before bootstrapping a new graph, append `graphify-out/` to `.git/info/exclude` (never dirty tracked files). During scoped tasks (`/xay-dung`, `/sua-loi`, `/thuc-thi`), **NEVER** auto-create `.graphifyignore` in the repository root (would violate `WRITE` scope / Diff Gate), and **skip** slow `graphify extract` bootstrap when target files/execution path are already known.
  - **Forbidden Commands:** Never run `graphify watch`, `graphify install`, `graphify <platform> install`, or `--mode deep` / unapproved LLM labeling.
  - **Graph Is Only a Map (`GLOBAL_RULES.md` 0.8):** Always read the actual source lines on disk before making any edit.

## 3. `READ / WRITE / LOCKED` Scope Discipline (Section 6)

- `READ`: Allowed to inspect for context, callers, contracts, and types.
- `WRITE`: Expected files to create or modify (`WRITE` is a boundary, not an excuse to patch the wrong layer).
- `LOCKED`: Strictly off-limits — never edit.

### Out-of-`WRITE` Expansion Policy
- **Standard Single-Branch Workflows (`/xay-dung`, `/sua-loi`, standard `/thuc-thi`):**
  - Direct dependency sharing the same contract with no material risk increase → allow minimal expansion and document explicitly under `SCOPE` in handoff.
  - Public contract, DB schema, auth, production config, live data, or architecture change → **STOP** and request user decision (max 3 bundled questions with recommended defaults).
- **Two-Branch Prompt Nhánh A (`GLOBAL_RULES.md` Sec 7):**
  - **ZERO expansion allowed.** Touching any file outside Section 6 (`WRITE` / `NEW`) is strictly prohibited — **STOP** immediately per Section 19 if required.
- Unrelated bugs discovered along the way: record under `OUT-OF-SCOPE` only; never fix opportunistically.
