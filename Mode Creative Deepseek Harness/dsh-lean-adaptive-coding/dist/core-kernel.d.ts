/**
 * Layer A1 — Global Invariant Core Kernel (`ctx.systemPrompt.section()`).
 *
 * Strict Cache-Coherency Guarantees:
 * 1. 100% repository-agnostic and byte-for-byte invariant across all sessions,
 *    repositories, turns, and Adaptive Context Levels (Level 1 / 2 / 3).
 * 2. Registered at `order: 10500` (strictly after built-in Harness identity `-1000`,
 *    persona prefix `0`, tool sections `1000..3000`, MCP server instructions `3100`,
 *    Tools SDK `5000`, deliverable references `9000`, structured output `9900`,
 *    harness/web surface `10000..10100`, and deployment persona suffix `10200`).
 * 3. Always registered with `interpolate: false` so literal `{{...}}` never throws.
 * 4. Single Owner Boundary: compact kernel invariants & prompt-level routing live here;
 *    detailed operational prose lives in `skills/lean-adaptive-coding/`.
 */
export declare const CORE_KERNEL_SECTION_NAME = "lean-adaptive-coding:core-kernel";
export declare const CORE_KERNEL_SECTION_ORDER = 10500;
export declare const CORE_KERNEL_TEXT: string;
export interface IndexedRuleSection {
    readonly number: string;
    readonly title: string;
    readonly line: number;
    readonly referenceModule: string;
}
/**
 * Unescape Markdown structural tokens (`\#`, `\##`, `\-`, `1\.`) for indexing
 * while keeping the original source file untouched on disk.
 */
export declare function normalizeEscapedMarkdownLine(line: string): string;
/**
 * Index all numbered sections (`1`..`17` and `17.1`..`17.13`) from
 * `QUY_TAC_CODEX_AGENT_LEAN_ADAPTIVE.md`, handling both standard Markdown
 * and escaped Markdown tokens (`\#`, `\##`, `\-`, `1\.`) identically.
 */
export declare function indexRuleSourceSections(markdown: string): readonly IndexedRuleSection[];
