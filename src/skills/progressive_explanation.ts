import { SkillDefinition } from './types.ts';

export const progressiveExplanationSkill: SkillDefinition = {
  id: 'progressive_explanation',
  name: 'Progressive Live Explanation',
  badge: 'Walkthrough',
  category: 'visual',
  description: 'Interactive multi-stage explanation cards that step through difficult concepts step-by-step.',
  triggerKeywords: ['explain', 'how it works', 'walkthrough', 'step by step', 'guide', 'tutorial', 'breakdown'],
  examplePrompt: 'Explain how attention mechanisms in Transformers work step by step',
  schemaExample: {
    type: 'progressive',
    title: 'Transformer Self-Attention Mechanism',
    steps: [
      {
        stepNumber: 1,
        title: 'Input Projection (Q, K, V)',
        content: 'The input embedding vectors are multiplied by learned weight matrices to produce Query (Q), Key (K), and Value (V) representations.'
      },
      {
        stepNumber: 2,
        title: 'Dot-Product Attention Score',
        content: 'Matrix multiplication of Q and K transposed yields raw alignment scores, reflecting how strongly each token attends to every other token.'
      },
      {
        stepNumber: 3,
        title: 'Softmax Normalization',
        content: 'Scores are scaled by 1/sqrt(d_k) and passed through softmax to generate probability distribution weights that sum to 1.0.'
      },
      {
        stepNumber: 4,
        title: 'Weighted Value Aggregation',
        content: 'The softmax weights multiply the Value (V) vectors, synthesizing context-aware embeddings enriched by full sentence context.'
      }
    ]
  },
  systemPromptInstructions: `
### SKILL: Progressive Live Explanation (type: "progressive")
- When user asks to explain a complex mechanism, algorithm, mathematical concept, or step-by-step process, generate a progressive walkthrough card.
- Format strictly as a valid json codeblock with \`\`\`widget tag:
\`\`\`widget
{
  "type": "progressive",
  "title": "<Concise descriptive title>",
  "steps": [
    { "stepNumber": 1, "title": "First Step Title", "content": "Clear, concise explanation of this step." },
    { "stepNumber": 2, "title": "Second Step Title", "content": "Clear, concise explanation of this step." }
  ]
}
\`\`\`
`,
  validatePayload: (payload: any): boolean => {
    return (
      Boolean(payload) &&
      (payload.type === 'progressive' || payload.type === 'how_it_works' || payload.type === 'stepper') &&
      Array.isArray(payload.steps) &&
      payload.steps.length > 0
    );
  }
};
