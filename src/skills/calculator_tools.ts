import { SkillDefinition } from './types.ts';

export const calculatorToolsSkill: SkillDefinition = {
  id: 'calculator_tools',
  name: 'Live Calculators & Mini-Tools',
  badge: 'Calculator',
  category: 'interactive',
  description: 'Interactive mathematical models and financial sandboxes with dynamic sliders and live formula evaluations.',
  triggerKeywords: ['calculator', 'estimate', 'cost', 'mortgage', 'loan', 'compound', 'split', 'formula', 'roi'],
  examplePrompt: 'Build an interactive monthly loan payment calculator with interest and tenure sliders',
  schemaExample: {
    type: 'calculator',
    title: 'Monthly Loan Payment Estimator',
    subtitle: 'Interactive principal, interest, and term model',
    formula: '(principal * (rate / 1200) * pow(1 + (rate / 1200), tenure)) / (pow(1 + (rate / 1200), tenure) - 1)',
    inputs: [
      { id: 'principal', label: 'Loan Amount ($)', min: 5000, max: 1000000, value: 250000, step: 5000, prefix: '$' },
      { id: 'rate', label: 'Annual Interest Rate (%)', min: 1, max: 15, value: 6.5, step: 0.1, suffix: '%' },
      { id: 'tenure', label: 'Loan Tenure (Months)', min: 12, max: 360, value: 360, step: 12, suffix: ' mo' },
    ],
    resultLabel: 'Monthly Payment',
    prefix: '$',
    suffix: ' / month',
    appearance: {
      palette: 'ocean',
      preset: 'professional',
      size: 'compact',
      density: 'comfortable',
    },
  },
  systemPromptInstructions: `
### SKILL: Live Calculators & Mini-Tools (type: "calculator")
- When user asks to calculate costs, loan payments, split bills, ROI, or token consumption, output an interactive calculator widget with sliders.
- For financial calculators, prefer \`"professional"\` preset with \`"monochrome"\` or \`"ocean"\` palette and \`size: "compact"\`.
- Format strictly as a valid json codeblock with \`\`\`widget tag:
\`\`\`widget
{
  "type": "calculator",
  "title": "<Calculator Title>",
  "formula": "<Safe math expression using input ids, e.g. var1 * var2>",
  "inputs": [
    { "id": "var1", "label": "Label 1", "min": 0, "max": 100, "value": 20, "step": 1 },
    { "id": "var2", "label": "Label 2", "min": 1, "max": 10, "value": 5, "step": 1 }
  ],
  "resultLabel": "Result",
  "prefix": "$",
  "suffix": " / mo",
  "appearance": { "palette": "ocean", "preset": "professional", "size": "compact" }
}
\`\`\`
`,
  validatePayload: (payload: any): boolean => {
    return (
      Boolean(payload) &&
      payload.type === 'calculator' &&
      typeof payload.formula === 'string' &&
      Array.isArray(payload.inputs) &&
      payload.inputs.length > 0
    );
  },
};
