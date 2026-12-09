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
    formula: '(principal * (rate / 1200) * Math.pow(1 + (rate / 1200), tenure)) / (Math.pow(1 + (rate / 1200), tenure) - 1)',
    inputs: [
      { name: 'principal', label: 'Loan Amount ($)', min: 5000, max: 1000000, default: 250000, step: 5000 },
      { name: 'rate', label: 'Annual Interest Rate (%)', min: 1, max: 15, default: 6.5, step: 0.1 },
      { name: 'tenure', label: 'Loan Tenure (Months)', min: 12, max: 360, default: 360, step: 12 }
    ],
    outputPrefix: '$',
    outputSuffix: ' / month'
  },
  systemPromptInstructions: `
### SKILL: Live Calculators & Mini-Tools (type: "calculator")
- When user asks to calculate costs, loan payments, split bills, ROI, or token consumption, output an interactive calculator widget with sliders.
- Format strictly as a valid json codeblock with \`\`\`widget tag:
\`\`\`widget
{
  "type": "calculator",
  "title": "<Calculator Title>",
  "formula": "<Valid JavaScript Math expression using input names>",
  "inputs": [
    { "name": "var1", "label": "Label 1", "min": 0, "max": 100, "default": 20, "step": 1 },
    { "name": "var2", "label": "Label 2", "min": 1, "max": 10, "default": 5, "step": 1 }
  ],
  "outputPrefix": "$",
  "outputSuffix": " / mo"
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
  }
};
