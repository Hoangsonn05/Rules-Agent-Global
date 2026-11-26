/**
 * Direct Execution Engine (`/thuc-thi`, alias `/execute-task`) — Section 7.4 (MANDATORY)
 *
 * Capabilities:
 * - Accepts structured prompts (`TASK / GOAL / EVIDENCE / SCOPE / VERIFY / CONSTRAINTS`),
 *   Two-Branch Prompts (`GLOBAL_RULES.md` Section 7 — Nhánh A / Nhánh B), and
 *   unstructured multi-paragraph natural-language coding prompts without forcing
 *   schema conversion.
 * - Never invokes `/nghien-cuu`, never creates Feature `.md` files, never requires
 *   `prompt-template.md`, and never requires prior `/khoi-tao-du-an`.
 * - Enforces Two-Branch Nhánh A (strict Section 6 `WRITE`/`NEW` lock, static checks only,
 *   Vietnamese commit without `git push`, exact Section 16 Handoff with
 *   `VERIFICATION: NOT RUN BY BRANCH A`, clean stop without false `FAIL`, zero premature
 *   auto-sync completion) and Nhánh B (read-only production implementation source,
 *   independent QA test execution, `CRITICAL/HIGH/MEDIUM/LOW` severity classification).
 * - Uses the exact same `SharedCodingEngine` as Feature Build and Bug Fix.
 */
import { type TaskClassification } from '../shared-coding-engine.js';
import type { TwoBranchMode } from '../types.js';
export type DirectPromptFormat = 'two-branch-a' | 'two-branch-b' | 'structured' | 'unstructured';
export declare function detectDirectPromptFormat(promptText: string): {
    readonly format: DirectPromptFormat;
    readonly twoBranchMode: TwoBranchMode;
};
export interface PrepareDirectExecutionOutcome {
    readonly ok: boolean;
    readonly errorText?: string;
    readonly format?: DirectPromptFormat;
    readonly classification?: TaskClassification;
    readonly isInitializedProject?: boolean;
    readonly turnPrompt?: string;
}
export declare function prepareDirectExecutionWorkflow(workingDirectory: string, rawInput: string): Promise<PrepareDirectExecutionOutcome>;
