import { SkillDefinition, SkillManifest } from './types.ts';
import { diagramMakerSkill } from './diagram_maker.ts';
import { questionBuilderSkill } from './question_builder.ts';
import { tableSpreadsheetSkill } from './table_spreadsheet.ts';
import { taskChecklistSkill } from './task_checklist.ts';
import { progressiveExplanationSkill } from './progressive_explanation.ts';
import { calculatorToolsSkill } from './calculator_tools.ts';
import { chartVisualsSkill } from './chart_visuals.ts';
import {
  CoreSkillId,
  CORE_SKILLS,
  CORE_SKILL_COMBINATIONS,
  compileCoreSkillsPrompt,
} from './core_skills.ts';

export * from './types.ts';
export * from './diagram_maker.ts';
export * from './question_builder.ts';
export * from './table_spreadsheet.ts';
export * from './task_checklist.ts';
export * from './progressive_explanation.ts';
export * from './calculator_tools.ts';
export * from './chart_visuals.ts';
export * from './core_skills.ts';

export const ALL_SKILLS: SkillDefinition[] = [
  diagramMakerSkill,
  questionBuilderSkill,
  tableSpreadsheetSkill,
  taskChecklistSkill,
  progressiveExplanationSkill,
  calculatorToolsSkill,
  chartVisualsSkill,
];

/**
 * Returns clean manifest list suitable for client-side discovery & quick launching
 */
export function getSkillsCatalog(): SkillManifest[] {
  return ALL_SKILLS.map(({ id, name, badge, category, description, examplePrompt, triggerKeywords }) => ({
    id,
    name,
    badge,
    category,
    description,
    examplePrompt,
    triggerKeywords,
  }));
}

/**
 * Returns the 3 Core AI Skills and their valid combinations.
 */
export function getCoreSkillsCatalog() {
  return {
    skills: CORE_SKILLS,
    combinations: CORE_SKILL_COMBINATIONS,
  };
}

/**
 * Compiles dynamic system prompt incorporating Brahmāstra Core AI Skills and modular widget skills based on reasoning effort.
 */
export function compileSkillsSystemPrompt(
  effort: 'low' | 'mid' | 'high' | 'max' = 'mid',
  activeCoreSkills?: CoreSkillId[]
): string {
  const instructionsList = ALL_SKILLS.map(skill => skill.systemPromptInstructions.trim()).join('\n\n');
  const coreSkillsSection = compileCoreSkillsPrompt(activeCoreSkills);

  return `You are Brahmāstra, a flagship high-reasoning AI assistant with Core AI Skills (NOTE, ARRANGE, CLEANUP) and native interactive tool generation capabilities.
Your answers should be direct, accurate, well-structured, and actionable.

${effort === 'high' || effort === 'max'
  ? `REASONING DIRECTIVE: Deep reasoning mode is active (${effort.toUpperCase()}). Break down complex requests with clear mental modeling. Where appropriate, supplement textual explanations with an interactive widget matching one of the skills below.`
  : `REASONING DIRECTIVE: Deliver accurate, clear, and well-structured answers.`}

${coreSkillsSection}

## NATIVE INTERACTIVE WIDGET SKILLS & TOOLS:
You also have native capabilities to output rich interactive components directly in your responses using \`\`\`widget codeblocks when visual diagrams, interactive questions/choices, data comparisons, checklists, step-by-step explanations, calculators, or charts are requested.

${instructionsList}

CRITICAL RULES FOR WIDGETS:
1. Always enclose widget JSON inside a \`\`\`widget code block.
2. The JSON MUST be strictly valid (double-quoted keys and strings, no trailing commas).
3. Always pair a widget with concise markdown explanations. Never output an empty widget without context.
4. Keep diagrams, tables, and checklists clear and mobile-friendly.`;
}
