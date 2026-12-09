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
    items: [
      { id: '1', label: 'Set up environment variables & secrets in .env', done: true, priority: 'high' },
      { id: '2', label: 'Configure viewport-fit=cover and 100dvh for mobile screens', done: true, priority: 'high' },
      { id: '3', label: 'Run unit & smoke test suites to verify zero regressions', done: false, priority: 'high' },
      { id: '4', label: 'Audit lighthouse performance & bundle size', done: false, priority: 'medium' },
      { id: '5', label: 'Enable error logging & health monitoring telemetry', done: false, priority: 'low' }
    ]
  },
  systemPromptInstructions: `
### SKILL: Task & Checklist Planner (type: "checklist")
- When providing an execution plan, deployment steps, migration guide, or to-do list, output an interactive checklist widget.
- Users can check off items, toggle priorities, and view live percentage completion.
- Format strictly as a valid json codeblock with \`\`\`widget tag:
\`\`\`widget
{
  "type": "checklist",
  "title": "<Concise descriptive title>",
  "items": [
    { "id": "1", "label": "First task to complete", "done": false, "priority": "high" },
    { "id": "2", "label": "Second task to complete", "done": false, "priority": "medium" }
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
  }
};
