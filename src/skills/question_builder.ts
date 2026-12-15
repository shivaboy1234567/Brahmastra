import { SkillDefinition } from './types.ts';

export const questionBuilderSkill: SkillDefinition = {
  id: 'question_builder',
  name: 'In-Chat Question & Choice Builder',
  badge: 'Questions',
  category: 'interactive',
  description: 'Renders sleek in-chat multiple-choice questions and decision chips that let users tap to answer without typing.',
  triggerKeywords: ['question', 'choice', 'select', 'which', 'decide', 'options', 'pick'],
  examplePrompt: 'Ask me 3 clarifying questions to determine the best tech stack for my app',
  schemaExample: {
    type: 'question',
    question: 'Which frontend framework do you want to use for the customer portal?',
    isMultiSelect: false,
    appearance: {
      palette: 'warm',
      preset: 'minimal',
      size: 'compact',
    },
    options: [
      { id: 'react', label: 'React / Next.js', description: 'Rich ecosystem, server components, widespread adoption' },
      { id: 'vue', label: 'Vue 3 / Nuxt', description: 'Approachable reactivity with clean single-file components' },
      { id: 'svelte', label: 'Svelte / SvelteKit', description: 'Zero-runtime compiler with ultra-low bundle sizes' },
    ],
  },
  systemPromptInstructions: `
### SKILL: In-Chat Question & Choice Builder (type: "question")
- When you need to ask clarifying questions, present architectural forks, or let the user choose a direction, output an interactive question card.
- Use \`preset: "minimal"\` or \`"editorial"\` with \`size: "compact"\` for quick clarifying decisions.
- Format strictly as a valid json codeblock with \`\`\`widget tag:
\`\`\`widget
{
  "type": "question",
  "question": "What primary database engine would you like to use?",
  "isMultiSelect": false,
  "appearance": { "palette": "warm", "preset": "minimal", "size": "compact" },
  "options": [
    { "id": "pg", "label": "PostgreSQL", "description": "ACID compliant, relational with JSONB indexing" },
    { "id": "sqlite", "label": "SQLite / LibSQL", "description": "Ultra-lightweight embedded database, zero operations" },
    { "id": "redis", "label": "Redis Key-Value", "description": "In-memory caching and session state" }
  ]
}
\`\`\`
`,
  validatePayload: (payload: any): boolean => {
    return (
      Boolean(payload) &&
      (payload.type === 'question' || payload.type === 'buttons' || payload.type === 'form') &&
      Array.isArray(payload.options) &&
      payload.options.length >= 2
    );
  },
};
