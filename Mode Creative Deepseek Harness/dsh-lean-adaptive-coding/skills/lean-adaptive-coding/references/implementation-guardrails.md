# Implementation Guardrails, Ponytail & UI/UX Standards (`Sections 6, 7`)

## 1. Mandatory Engineering Guardrails (Section 7)

Strictly forbidden in all workflows:
- Adding silent fallbacks, hardcoded values, or mock/fake data to mask underlying errors.
- Swallowing exceptions (`catch {}`) or bypassing input validation, auth, or security checks.
- Adding unbounded retries or retries without evidence of a transient failure mode.
- Weakening, skipping (`.skip`), or deleting valid tests to force a green suite.
- Editing expected test assertions merely to match broken implementation behavior.
- Writing secrets, API keys, passwords, tokens, or 2FA seeds into source files, specs, Blueprints, tests, or logs (document environment variable names only).
- Running DB migrations, deleting data, or mutating production state without explicit user authorization (`GLOBAL_RULES.md` 0.5).
- Refactoring stable code or adding speculative layers/helpers/services unrelated to the root cause.
- Leaving dead legacy logic running alongside new logic in a way that creates split-brain behavior.

## 2. Ponytail Minimal-Diff & YAGNI Standards (`GLOBAL_RULES.md` Sec 4)

Applied implicitly across every coding and refactoring task:
- Prefer language standard library and existing repository utilities/components over new dependencies or custom wrappers.
- Zero speculative abstractions, future-proofing layers, or single-use indirection (YAGNI).
- Smallest surgical diff at the exact responsibility boundary — **never** cut validation, error handling, security, or tests to save lines.

## 3. UI/UX Pro Max Standards (`GLOBAL_RULES.md` Sec 5)

- **Small UI Fixes (`T0–T1`):** Reuse existing design tokens, CSS variables, theme configs, and components without running external lookups; still enforce all universal anti-patterns below.
- **New Screens / Components / Themes (`T2+`):**
  1. Check existing `design-system/<project-slug>/MASTER.md` and `design-system/<project-slug>/pages/<page>.md` (page overrides take priority over `MASTER.md`) or framework theme files first.
  2. Only when creating new UI with no existing design system, generate once via `D:\AI-Global\bin\uipro.cmd "<product>" --design-system -p "<name>" --persist -o "<project-root>"` (never pass `--force` or `--full` unless requested).
- **Universal UI Anti-Patterns (Mandatory on ALL UI Edits):**
  - Never use emojis as UI icons; use SVG/vector icon sets (Lucide, Heroicons, framework icons).
  - Respect system reduced-motion preferences (`prefers-reduced-motion`).
  - Allow badges, chips, and labels to wrap cleanly without meaning-destroying truncation.
  - Maintain ≥ 4.5:1 text/control contrast, accessible labels (`aria-label` / semantics), and visible focus states.
  - Enforce minimum touch targets: `44x44px` (web/iOS) or `48x48dp` (Android).
  - Web: set `cursor: pointer` on interactive controls and preserve full keyboard navigation.
  - Mobile: provide touch feedback (ripple/highlight) and respect safe-area insets.

## 4. Windows PowerShell 5.1 Shell Discipline (`GLOBAL_RULES.md` Sec 6)

- On Windows PowerShell, chain sequential commands with `;` (or separate lines/checks), **never** `&&` when targeting PowerShell 5.1.
- Quote paths containing spaces (such as `"D:\AI-Global\Mode Creative Deepseek Harness\..."`) and bound command outputs (`Select-Object -First N`).
