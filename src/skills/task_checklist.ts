import { SkillDefinition } from './types.ts';

export const taskChecklistSkill: SkillDefinition = {
  id: 'task_checklist',
  name: 'Task & Checklist Planner',
  badge: 'Tasks',
  category: 'productivity',
  description: 'Interactive checklists with clickable checkboxes, progress tracking bar, and priority flags.',
  triggerKeywords: ['todo', 'task', 'checklist', 'milestones', 'roadmap', 'steps', 'action items'],
  examplePrompt: 'Give me an actionable checklist for launching a production React application',
  schemaExample: {
    type: 'checklist',
    title: 'Production Readiness Checklist',
    subtitle: 'Track pre-launch verification tasks',
    appearance: {
      palette: 'forest',
      preset: 'professional',
      size: 'standard',
      density: 'comfortable',
    },
    items: [
      { id: '1', text: 'Set up environment variables & secrets in .env', done: true, priority: 'high', category: 'Infra' },
      { id: '2', text: 'Configure viewport-fit=cover and 100dvh for mobile screens', done: true, priority: 'high', category: 'UI' },
      { id: '3', text: 'Run unit & smoke test suites to verify zero regressions', done: false, priority: 'high', category: 'QA' },
      { id: '4', text: 'Audit lighthouse performance & bundle size', done: false, priority: 'medium', category: 'Perf' },
      { id: '5', text: 'Enable error logging & health monitoring telemetry', done: false, priority: 'low', category: 'Ops' },
    ],
  },
  systemPromptInstructions: `
### SKILL: Task & Checklist Planner (type: "checklist")
- When providing an execution plan, deployment steps, migration guide, or to-do list, output an interactive checklist widget.
- Use \`palette: "forest"\` or \`"ocean"\` with \`density: "compact"\` for long launch checklists (8+ items) and \`"comfortable"\` otherwise.
- Format strictly as a valid json codeblock with \`\`\`widget tag:
\`\`\`widget
{
  "type": "checklist",
  "title": "<Concise descriptive title>",
  "appearance": { "palette": "forest", "preset": "professional", "density": "comfortable" },
  "items": [
    { "id": "1", "text": "First task to complete", "done": false, "priority": "high", "category": "Core" },
    { "id": "2", "text": "Second task to complete", "done": false, "priority": "medium" }
  ]
}
\`\`\`
`,
  validatePayload: (payload: any): boolean => {
    return (
      Boolean(payload) &&
      (payload.type === 'checklist' || payload.type === 'tasks' || payload.type === 'todo') &&
      Array.isArray(payload.items) &&
      payload.items.length > 0
    );
  },
};
