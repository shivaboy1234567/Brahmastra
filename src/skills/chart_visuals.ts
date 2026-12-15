import { SkillDefinition } from './types.ts';

export const chartVisualsSkill: SkillDefinition = {
  id: 'chart_visuals',
  name: 'Interactive Charts & Metrics',
  badge: 'Charts',
  category: 'data',
  description: 'Generates polished SVG bar, horizontal bar, line, area, pie, donut, and comparison charts with configurable palettes, formatting, and legends.',
  triggerKeywords: ['chart', 'bar chart', 'line chart', 'area chart', 'donut', 'pie', 'graph', 'metrics', 'distribution', 'percentage', 'visualization'],
  examplePrompt: 'Create a bar chart comparing latency between the top inference models',
  schemaExample: {
    type: 'chart',
    chartType: 'bar',
    orientation: 'horizontal',
    title: 'Model TTFT Latency (ms)',
    subtitle: 'Lower is faster across NVIDIA NIM endpoints',
    valueSuffix: 'ms',
    showGrid: true,
    showDataLabels: true,
    appearance: {
      palette: 'ocean',
      preset: 'dashboard',
      size: 'standard',
      density: 'comfortable',
    },
    data: [
      { label: 'Nemotron 3.5', value: 160 },
      { label: 'GPT-OSS 20B', value: 180 },
      { label: 'DeepSeek V4.1', value: 210 },
      { label: 'Gemma 4 31B', value: 310 },
      { label: 'Llama 3.3 70B', value: 420 },
    ],
  },
  systemPromptInstructions: `
### SKILL: Interactive Charts & Metrics (type: "chart")
- Use \`chart\` whenever visual trends, comparisons, rankings, or distributions clarify real numeric data. Never invent missing numbers.
- Pick the right \`chartType\`:
  - Time-series / progression -> \`"line"\` or \`"area"\`
  - Category comparisons -> \`"bar"\` (use \`"orientation": "horizontal"\` when category names are long or ranked)
  - Before/after or dual-metric comparison -> \`"comparison"\` with \`secondaryValue\`, \`primarySeriesLabel\`, \`secondarySeriesLabel\`, and distinct \`primaryColor\` / \`secondaryColor\`
  - Part-to-whole shares (<= 7 items) -> \`"pie"\` or \`"donut"\`
- Use \`valueFormat\` (\`"auto" | "compact" | "standard" | "currency" | "percent"\`), \`showLegend\`, \`legendPosition\` (\`"top" | "bottom" | "right"\`), \`showGrid\`, \`showDataLabels\`, \`showAxisLabels\`, and \`appearance\` (\`palette\`, \`preset\`, \`size\`, \`density\`, \`emphasis\`) intentionally.
- Format strictly as a valid json codeblock with \`\`\`widget tag:
\`\`\`widget
{
  "type": "chart",
  "chartType": "bar",
  "orientation": "vertical",
  "title": "<Chart Title>",
  "subtitle": "<Optional context>",
  "valueFormat": "auto",
  "showGrid": true,
  "showDataLabels": true,
  "appearance": { "palette": "ocean", "preset": "dashboard", "size": "standard" },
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
  },
};
