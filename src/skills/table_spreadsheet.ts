import { SkillDefinition } from './types.ts';

export const tableSpreadsheetSkill: SkillDefinition = {
  id: 'table_spreadsheet',
  name: 'Sortable Data Table & Spreadsheet',
  badge: 'Tables',
  category: 'data',
  description: 'Generates structured data grids with column sorting, live search filter, and CSV export capabilities.',
  triggerKeywords: ['table', 'spreadsheet', 'matrix', 'comparison', 'benchmark', 'grid', 'columns', 'rows'],
  examplePrompt: 'Create a comparative benchmark table of the top 5 open source LLMs',
  schemaExample: {
    type: 'table',
    title: 'NVIDIA NIM Open Weight Inference Benchmarks',
    subtitle: 'Verified benchmark comparison',
    columns: ['Model', 'Parameters', 'Throughput (tps)', 'TTFT (ms)', 'Context'],
    rows: [
      ['GPT-OSS 20B', '20B', '152', '180ms', '128k'],
      ['DeepSeek V4.1 Flash', '16B MoE', '140', '210ms', '64k'],
      ['Nemotron 3.5 Lightning', '30B', '168', '160ms', '32k'],
      ['Llama 3.3 70B', '70B', '54', '420ms', '128k'],
      ['Gemma 4 31B', '31B', '88', '310ms', '64k'],
    ],
    sortable: true,
    searchable: true,
    appearance: {
      palette: 'monochrome',
      preset: 'professional',
      size: 'wide',
      density: 'compact',
    },
  },
  systemPromptInstructions: `
### SKILL: Sortable Data Table & Spreadsheet (type: "table")
- When comparing options, presenting benchmarks, tabular datasets, or matrices, generate a sortable table widget.
- Use \`appearance.size: "wide"\` and \`density: "compact"\` for tables with 5+ columns; use \`"monochrome"\` or \`"ocean"\` with \`"professional"\` preset for benchmarks and financial grids.
- Users can sort columns, filter rows with a search input, and copy or download CSV.
- Format strictly as a valid json codeblock with \`\`\`widget tag:
\`\`\`widget
{
  "type": "table",
  "title": "<Concise descriptive title>",
  "appearance": { "palette": "monochrome", "preset": "professional", "size": "wide", "density": "compact" },
  "columns": ["Col 1", "Col 2", "Col 3"],
  "rows": [
    ["Row 1 Cell 1", "Row 1 Cell 2", "Row 1 Cell 3"],
    ["Row 2 Cell 1", "Row 2 Cell 2", "Row 2 Cell 3"]
  ],
  "sortable": true,
  "searchable": true
}
\`\`\`
`,
  validatePayload: (payload: any): boolean => {
    return (
      Boolean(payload) &&
      payload.type === 'table' &&
      Array.isArray(payload.columns) &&
      Array.isArray(payload.rows)
    );
  },
};
