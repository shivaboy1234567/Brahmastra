import { SkillDefinition } from './types.ts';

export const chartVisualsSkill: SkillDefinition = {
  id: 'chart_visuals',
  name: 'Interactive Charts & Metrics',
  badge: 'Charts',
  category: 'data',
  description: 'Generates responsive SVG bar charts, donuts, and comparative visual breakdowns.',
  triggerKeywords: ['chart', 'bar chart', 'graph', 'metrics', 'distribution', 'percentage', 'visualization'],
  examplePrompt: 'Create a bar chart comparing latency between the top inference models',
  schemaExample: {
    type: 'chart',
    chartType: 'bar',
    title: 'Model TTFT Latency (ms)',
    data: [
      { label: 'Nemotron 3.5', value: 160 },
      { label: 'GPT-OSS 20B', value: 180 },
      { label: 'DeepSeek V4.1', value: 210 },
      { label: 'Gemma 4 31B', value: 310 },
      { label: 'Llama 3.3 70B', value: 420 }
    ]
  },
  systemPromptInstructions: `
### SKILL: Interactive Charts & Metrics (type: "chart")
- When user asks for graphical visualization, distribution breakdown, or metrics comparison, generate an interactive chart widget.
- Format strictly as a valid json codeblock with \`\`\`widget tag:
\`\`\`widget
{
  "type": "chart",
  "chartType": "bar",
  "title": "<Chart Title>",
  "data": [
    { "label": "Item A", "value": 45 },
    { "label": "Item B", "value": 80 }
  ]
}
\`\`\`
`,
  validatePayload: (payload: any): boolean => {
    return (
      Boolean(payload) &&
      payload.type === 'chart' &&
      Array.isArray(payload.data) &&
      payload.data.length > 0
    );
  }
};
