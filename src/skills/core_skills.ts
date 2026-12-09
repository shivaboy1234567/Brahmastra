export type CoreSkillId = 'note' | 'arrange' | 'cleanup';

export interface CoreSkillDefinition {
  id: CoreSkillId;
  name: 'NOTE' | 'ARRANGE' | 'CLEANUP';
  label: string;
  purpose: string;
  corePrinciple: string;
  instructions: string[];
  triggerKeywords: string[];
  examplePrompt: string;
}

export interface CoreSkillCombination {
  id: string;
  skills: CoreSkillId[];
  label: string;
  outcome: string;
  description: string;
  examplePrompt: string;
}

export const CORE_SKILLS: CoreSkillDefinition[] = [
  {
    id: 'note',
    name: 'NOTE',
    label: 'Note',
    purpose: 'Capture and preserve information without losing important details.',
    corePrinciple: 'Remember the details. Never sacrifice accuracy for brevity.',
    instructions: [
      'Read the complete provided content before creating notes.',
      'Capture every meaningful detail, including names, dates, numbers, decisions, requirements, constraints and examples.',
      'Never silently omit important information.',
      'Preserve the original meaning and context.',
      'Remove repetition only when it adds no information.',
      'Organize notes using clear headings and logical sections.',
      'Distinguish confirmed facts from assumptions and uncertain information.',
      'Never invent missing details.',
      'Keep notes detailed but readable.',
      'When information is too large, split it into logical sections without losing content.',
    ],
    triggerKeywords: [
      'take notes',
      'make notes',
      'create notes',
      'note this',
      'notes from',
      'capture all details',
      'meeting notes',
      'study notes',
      'preserve details',
      'key details',
      'document this',
      'record details',
    ],
    examplePrompt:
      'Use NOTE to capture every decision, name, date, number, requirement, and constraint from this text without omitting important details:\n\n',
  },
  {
    id: 'arrange',
    name: 'ARRANGE',
    label: 'Arrange',
    purpose: 'Transform scattered information into a logical, structured format.',
    corePrinciple: 'Make information organized, not different.',
    instructions: [
      'Understand all supplied information before organizing it.',
      'Identify related concepts, topics, tasks and dependencies.',
      'Group related information together.',
      'Create logical headings, subheadings and categories.',
      'Arrange steps in the correct sequence.',
      'Identify priorities when the source provides enough information.',
      'Separate unrelated information.',
      'Preserve all meaningful original information.',
      'Do not change facts or their intended meaning.',
      'Avoid unnecessary categories and excessive formatting.',
      'Make the result easy to understand, navigate and use.',
    ],
    triggerKeywords: [
      'arrange',
      'organize',
      'structure this',
      'categorize',
      'group these',
      'put in order',
      'sequence',
      'prioritize',
      'scattered',
      'sort this out',
      'logical structure',
    ],
    examplePrompt:
      'Use ARRANGE to transform these scattered points into a logical, structured outline with clear headings and sequence without changing the facts:\n\n',
  },
  {
    id: 'cleanup',
    name: 'CLEANUP',
    label: 'Cleanup',
    purpose: 'Remove useless information and unnecessary clutter.',
    corePrinciple: 'Remove the noise, not the knowledge.',
    instructions: [
      'Examine the entire provided content.',
      'Identify duplicates, irrelevant details, filler, redundant statements and unnecessary complexity.',
      'Remove information that provides no meaningful value.',
      'Combine repeated ideas when appropriate.',
      'Simplify unnecessarily complicated wording.',
      'Correct obvious formatting inconsistencies.',
      'Preserve important facts, requirements, context, decisions and dependencies.',
      'Never remove information merely because it is long or detailed.',
      'Never delete something whose importance is uncertain without flagging it.',
      'Do not introduce new information unless explicitly requested.',
    ],
    triggerKeywords: [
      'cleanup',
      'clean up',
      'remove clutter',
      'declutter',
      'remove noise',
      'deduplicate',
      'remove duplicates',
      'remove filler',
      'tidy up',
      'strip redundancy',
      'polish text',
    ],
    examplePrompt:
      'Use CLEANUP to remove duplicates, filler, and noise from this content while preserving every fact, requirement, and dependency (flagging anything uncertain):\n\n',
  },
];

export const CORE_SKILL_COMBINATIONS: CoreSkillCombination[] = [
  {
    id: 'note_arrange',
    skills: ['note', 'arrange'],
    label: 'NOTE + ARRANGE',
    outcome: 'Detailed, structured notes.',
    description: 'Captures all meaningful facts, numbers, and decisions, then organizes them into clear sections and sequence.',
    examplePrompt:
      'Apply NOTE + ARRANGE to produce detailed, structured notes from this material without losing any facts or altering meaning:\n\n',
  },
  {
    id: 'note_cleanup',
    skills: ['note', 'cleanup'],
    label: 'NOTE + CLEANUP',
    outcome: 'Clean, comprehensive notes.',
    description: 'Preserves every essential detail and decision while stripping filler, repetition, and formatting noise.',
    examplePrompt:
      'Apply NOTE + CLEANUP to create clean, comprehensive notes that keep all important details and remove clutter:\n\n',
  },
  {
    id: 'arrange_cleanup',
    skills: ['arrange', 'cleanup'],
    label: 'ARRANGE + CLEANUP',
    outcome: 'Organized, clutter-free information.',
    description: 'Eliminates duplicates and noise, then groups related items under logical headings and priorities.',
    examplePrompt:
      'Apply ARRANGE + CLEANUP to remove noise and organize this scattered information into a clean, navigable structure:\n\n',
  },
  {
    id: 'note_arrange_cleanup',
    skills: ['note', 'arrange', 'cleanup'],
    label: 'NOTE + ARRANGE + CLEANUP',
    outcome: 'Complete, organized and refined knowledge.',
    description: 'Full refinement pipeline: preserves complete knowledge, structures it logically, and removes all noise.',
    examplePrompt:
      'Apply NOTE + ARRANGE + CLEANUP to turn this raw material into complete, organized, and refined knowledge:\n\n',
  },
];

export const GLOBAL_SKILL_RULES = [
  'Only these three core skills exist: NOTE, ARRANGE and CLEANUP.',
  'The AI can activate one skill or combine multiple skills.',
  'Select the appropriate skill based on the user\'s request.',
  'Never activate a skill unnecessarily.',
  'Follow the user\'s requested output format.',
  'Never fabricate, silently alter or misrepresent source information.',
  'When combining skills, preserve the purpose of each skill.',
];

const CANONICAL_ORDER: CoreSkillId[] = ['note', 'arrange', 'cleanup'];

/**
 * Normalizes a list of CoreSkillIds into canonical order without duplicates.
 */
export function normalizeCoreSkills(skills?: CoreSkillId[] | null): CoreSkillId[] {
  if (!Array.isArray(skills) || skills.length === 0) return [];
  const validSet = new Set<CoreSkillId>();
  for (const s of skills) {
    if (s === 'note' || s === 'arrange' || s === 'cleanup') {
      validSet.add(s);
    }
  }
  return CANONICAL_ORDER.filter(id => validSet.has(id));
}

/**
 * Resolves the active skill combination label and expected outcome.
 */
export function resolveCoreSkillCombination(skills?: CoreSkillId[] | null): {
  skills: CoreSkillId[];
  label: string;
  outcome: string;
} {
  const ordered = normalizeCoreSkills(skills);
  if (ordered.length === 0) {
    return {
      skills: [],
      label: 'Auto',
      outcome: 'Standard reasoning; core skills activate only when needed.',
    };
  }

  if (ordered.length === 1) {
    const def = CORE_SKILLS.find(s => s.id === ordered[0])!;
    return {
      skills: ordered,
      label: def.name,
      outcome: def.purpose,
    };
  }

  const key = ordered.join('_');
  const combo = CORE_SKILL_COMBINATIONS.find(c => c.id === key);
  if (combo) {
    return {
      skills: ordered,
      label: combo.label,
      outcome: combo.outcome,
    };
  }

  return {
    skills: ordered,
    label: ordered.map(id => id.toUpperCase()).join(' + '),
    outcome: 'Combined knowledge processing.',
  };
}

/**
 * Detects when a user's prompt genuinely calls for NOTE, ARRANGE, and/or CLEANUP.
 * Strictly obeys Global Skill Rule #4: Never activate a skill unnecessarily.
 */
export function detectCoreSkillsFromPrompt(userMessage: string): CoreSkillId[] {
  if (!userMessage || userMessage.trim().length < 4) return [];

  const text = userMessage.trim().toLowerCase();

  // Never activate for simple greetings or casual short prompts
  const greetings = ['hi', 'hello', 'hey', 'good morning', 'good evening', 'test', 'ping', 'thanks', 'thank you'];
  if (greetings.includes(text)) return [];

  // Do not activate on pure code-writing or math-solving prompts unless they ask to organize/cleanup/take notes
  const isPureCodeOrMath =
    /^(write|build|create|fix|debug|solve|calculate|compute)\s+(a|the|my|this)?\s*(code|function|class|script|regex|sql|query|\d+)/i.test(text) &&
    !/\b(note|notes|arrange|organize|cleanup|clean up|declutter|clutter)\b/i.test(text);
  if (isPureCodeOrMath) return [];

  const detected = new Set<CoreSkillId>();

  // Explicit skill name references or strong semantic triggers
  if (
    /\b(use|apply|activate|with)\s+note\b/i.test(text) ||
    /\b(take|make|create|write|capture|extract|turn into)\s+(detailed\s+|structured\s+|clean\s+|comprehensive\s+)?notes\b/i.test(text) ||
    /\b(meeting notes|lecture notes|study notes|preserve (all )?(the )?details|capture every detail|don'?t lose any details)\b/i.test(text)
  ) {
    detected.add('note');
  }

  if (
    /\b(use|apply|activate|with)\s+arrange\b/i.test(text) ||
    /\b(arrange|rearrange|organize|reorganize|structure|categorize|group related|put in order|logical structure|sequence these|scattered (notes|info|information|thoughts|points))\b/i.test(text)
  ) {
    detected.add('arrange');
  }

  if (
    /\b(use|apply|activate|with)\s+cleanup\b/i.test(text) ||
    /\b(cleanup|clean up|clean this up|declutter|remove (the )?(clutter|noise|filler|duplicates|redundancy)|deduplicate|tidy up|strip noise|remove useless)\b/i.test(text)
  ) {
    detected.add('cleanup');
  }

  // Handle explicit "+" combination syntax like "NOTE + ARRANGE" or "NOTE + ARRANGE + CLEANUP"
  if (/\bnote\s*\+/i.test(text)) detected.add('note');
  if (/\+\s*arrange\b|\barrange\s*\+/i.test(text)) detected.add('arrange');
  if (/\+\s*cleanup\b/i.test(text)) detected.add('cleanup');

  return CANONICAL_ORDER.filter(id => detected.has(id));
}

/**
 * Compiles the BRAHMĀSTRA — CORE AI SKILLS section for the system prompt.
 */
export function compileCoreSkillsPrompt(activeCoreSkills?: CoreSkillId[]): string {
  const normalized = normalizeCoreSkills(activeCoreSkills);

  const skillBlocks = CORE_SKILLS.map(skill => {
    const isActive = normalized.includes(skill.id);
    return `### ${skill.name}${isActive ? ' [ACTIVE]' : ''}
Purpose: ${skill.purpose}
Core principle: ${skill.corePrinciple}
Instructions:
${skill.instructions.map(inst => `- ${inst}`).join('\n')}`;
  }).join('\n\n');

  const rulesBlock = GLOBAL_SKILL_RULES.map((rule, idx) => `${idx + 1}. ${rule}`).join('\n');

  const combination = resolveCoreSkillCombination(normalized);
  const activeDirective =
    normalized.length > 0
      ? `\n\nACTIVE CORE SKILL EXECUTION:
- Active Skills: ${combination.label}
- Target Outcome: ${combination.outcome}
- Execution Mandate: Apply the active skill instructions above strictly to the user's supplied content. Preserve every meaningful fact, number, name, date, decision, requirement, constraint, and dependency. Never fabricate, silently alter, or misrepresent source information, and follow the user's requested output format.`
      : `\n\nCORE SKILL EXECUTION MODE:
- Mode: Auto (activate NOTE, ARRANGE, and/or CLEANUP only if the user's request genuinely requires capturing detailed notes, organizing scattered information, or cleaning up clutter. Never activate a skill unnecessarily for ordinary Q&A, greetings, or coding requests).`;

  return `## BRAHMĀSTRA — CORE AI SKILLS

${skillBlocks}

### GLOBAL SKILL RULES
${rulesBlock}

Skill combinations:
- NOTE + ARRANGE = Detailed, structured notes.
- NOTE + CLEANUP = Clean, comprehensive notes.
- ARRANGE + CLEANUP = Organized, clutter-free information.
- NOTE + ARRANGE + CLEANUP = Complete, organized and refined knowledge.

Final principle: Preserve knowledge. Improve its structure. Remove its noise.${activeDirective}`;
}
