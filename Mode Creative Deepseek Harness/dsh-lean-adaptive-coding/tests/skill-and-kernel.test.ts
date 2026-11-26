import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import {
  CORE_KERNEL_SECTION_ORDER,
  CORE_KERNEL_TEXT,
  indexRuleSourceSections,
} from '../src/core-kernel.js';

const BUNDLE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const AUTHORITATIVE_SOURCE = resolve(BUNDLE_ROOT, '..', 'QUY_TAC_CODEX_AGENT_LEAN_ADAPTIVE.md');
const SKILL_DIR = join(BUNDLE_ROOT, 'skills', 'lean-adaptive-coding');

test('Skill layout, verbatim QUY_TAC_CODEX byte-identity, frontmatter, and <8192-char pruner safety', () => {
  const skillMdPath = join(SKILL_DIR, 'SKILL.md');
  const bundledSourcePath = join(SKILL_DIR, 'references', 'source', 'QUY_TAC_CODEX_AGENT_LEAN_ADAPTIVE.md');

  assert.ok(existsSync(skillMdPath), 'SKILL.md must exist');
  assert.ok(existsSync(bundledSourcePath), 'Bundled verbatim source rule file must exist');

  // Exact byte-for-byte identity with authoritative file
  const originalBytes = readFileSync(AUTHORITATIVE_SOURCE);
  const bundledBytes = readFileSync(bundledSourcePath);
  assert.ok(originalBytes.equals(bundledBytes), 'Bundled QUY_TAC_CODEX_AGENT_LEAN_ADAPTIVE.md must be 100% unaltered byte-for-byte');

  // Verify all 9 required reference modules exist
  const requiredReferences = [
    'task-classification.md',
    'repository-inspection.md',
    'root-cause-analysis.md',
    'implementation-guardrails.md',
    'testing-and-diff-gate.md',
    'loop-prevention.md',
    'handoff-and-escalation.md',
    'research-to-execution-contract.md',
    'production-gate.md',
  ];
  for (const refFile of requiredReferences) {
    const fullRef = join(SKILL_DIR, 'references', refFile);
    assert.ok(existsSync(fullRef), `Missing reference module: ${refFile}`);
    assert.ok(readFileSync(fullRef, 'utf8').trim().length > 300, `Reference module ${refFile} must contain substantive operational guidance`);
  }

  // Verify SKILL.md YAML frontmatter and size < 8192 chars (Standard tool-result-pruner threshold)
  const skillRaw = readFileSync(skillMdPath, 'utf8');
  assert.ok(skillRaw.length < 8192, `SKILL.md length (${skillRaw.length}) must stay below 8192 chars`);

  const fmMatch = /^---\r?\n([\s\S]*?)\r?\n---/.exec(skillRaw);
  assert.ok(fmMatch?.[1], 'SKILL.md must start with YAML frontmatter');
  const frontmatter = yaml.load(fmMatch[1]) as Record<string, unknown>;
  assert.equal(frontmatter.name, 'lean-adaptive-coding');
  assert.ok(typeof frontmatter.description === 'string' && frontmatter.description.length > 20);

  // Single Owner Boundary: Core Kernel does not paste verbatim SKILL.md or QUY_TAC_CODEX prose
  assert.ok(CORE_KERNEL_TEXT.length < skillRaw.length + 2500);
  assert.ok(!CORE_KERNEL_TEXT.includes('17.13. Final Responsibility'));
});

test('indexRuleSourceSections indexes all Sections 1..17 and 17.1..17.13, including escaped Markdown tokens', () => {
  const rawSource = readFileSync(
    join(SKILL_DIR, 'references', 'source', 'QUY_TAC_CODEX_AGENT_LEAN_ADAPTIVE.md'),
    'utf8',
  );
  const indexed = indexRuleSourceSections(rawSource);
  const numbers = new Set(indexed.map((s) => s.number));

  for (let major = 1; major <= 17; major += 1) {
    assert.ok(numbers.has(String(major)), `Missing major section ${major}`);
  }
  for (let sub = 1; sub <= 13; sub += 1) {
    assert.ok(numbers.has(`17.${sub}`), `Missing Section 17.${sub}`);
  }

  // Test escaped Markdown variants (`\# 17\.`, `\## 17\.3\.`, `\-`, `1\.`)
  const escapedFixture = [
    '\\# 17\\. MULTI-AGENT RESEARCH-TO-EXECUTION CONTRACT',
    '\\## 17\\.1\\. Purpose',
    '\\- RESEARCH AGENT',
    '1\\. Understanding business requirements.',
    '\\## 17\\.12\\. Handoff Contract',
  ].join('\n');
  const escapedIndexed = indexRuleSourceSections(escapedFixture);
  assert.deepEqual(
    escapedIndexed.map((s) => s.number),
    ['17', '17.1', '17.12'],
  );
});

test('Core Kernel encodes Unified Precedence Ladder and all 9 Global-Rules Integration Contract rules', () => {
  assert.ok(CORE_KERNEL_SECTION_ORDER > 10200, 'Core Kernel order must follow DEPLOYMENT_PERSONA_SUFFIX (10200)');

  // Terminology mapping (Rule 9)
  assert.match(CORE_KERNEL_TEXT, /"Codex".*Lean Adaptive Coding/);
  assert.match(CORE_KERNEL_TEXT, /"ChatGPT Web".*Research Agent/);

  // Skill role separation — no `using-agent-skills` auto-load (Rule 1)
  assert.match(CORE_KERNEL_TEXT, /Do \*\*NOT\*\* auto-load the meta-skill `using-agent-skills`/);

  // Graphify Layer C Query-First & safety guardrails (Rules 2 & 7)
  assert.match(CORE_KERNEL_TEXT, /--code-only/);
  assert.match(CORE_KERNEL_TEXT, /\.git\/info\/exclude/);
  assert.match(CORE_KERNEL_TEXT, /Never auto-create `\.graphifyignore`/);
  assert.match(CORE_KERNEL_TEXT, /never run `graphify install` \/ `watch`/i);

  // Two-Branch Prompt exception (Rules 3, 7, 8)
  assert.match(CORE_KERNEL_TEXT, /TASK RESULT: PASS \(CODE IMPLEMENTED — STATIC CHECKS ONLY\)/);
  assert.match(CORE_KERNEL_TEXT, /VERIFICATION: NOT RUN BY BRANCH A/);
  assert.match(CORE_KERNEL_TEXT, /PENDING INDEPENDENT TEST \(BRANCH B\)/);
  assert.match(CORE_KERNEL_TEXT, /CRITICAL`\/`HIGH`\/`MEDIUM`\/`LOW`/);

  // Adaptive Context mapping + Ponytail + UI/UX Pro Max + PowerShell `;` (Rules 4 & 5)
  assert.match(CORE_KERNEL_TEXT, /Level 1 Lightweight/);
  assert.match(CORE_KERNEL_TEXT, /Level 2 Project-Aware/);
  assert.match(CORE_KERNEL_TEXT, /Level 3 Full Investigation/);
  assert.match(CORE_KERNEL_TEXT, /design-system\/<slug>\/MASTER\.md/);
  assert.match(CORE_KERNEL_TEXT, /prefers-reduced-motion/);
  assert.match(CORE_KERNEL_TEXT, /44x44px/);
  assert.match(CORE_KERNEL_TEXT, /`;` instead of `&&`/);

  // Spec alignment + 3-tier handoff + max-3 bundled questions (Rules 6 & 8)
  assert.match(CORE_KERNEL_TEXT, /ACCEPTANCE MATRIX/);
  assert.match(CORE_KERNEL_TEXT, /19-section layout/);
  assert.match(CORE_KERNEL_TEXT, /max 3 questions/);
});
