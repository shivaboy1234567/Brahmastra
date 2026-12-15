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
    subtitle: 'Interactive step-by-step conceptual breakdown',
    appearance: {
      palette: 'violet',
      preset: 'editorial',
      size: 'standard',
      density: 'comfortable',
    },
    steps: [
      {
        title: 'Input Projection (Q, K, V)',
        summary: 'Embeddings are projected into Query, Key, and Value vectors.',
        detail: 'The input embedding vectors are multiplied by learned weight matrices to produce Query (Q), Key (K), and Value (V) representations.',
        takeaways: ['Queries express what a token looks for', 'Keys advertise what a token contains'],
      },
      {
        title: 'Dot-Product Attention Score',
        summary: 'Alignment scores measure token-to-token relevance.',
        detail: 'Matrix multiplication of Q and K transposed yields raw alignment scores, reflecting how strongly each token attends to every other token.',
      },
      {
        title: 'Softmax Normalization',
        summary: 'Scaled scores become attention weights summing to 1.0.',
        detail: 'Scores are scaled by 1/sqrt(d_k) and passed through softmax to generate probability distribution weights that sum to 1.0.',
      },
      {
        title: 'Weighted Value Aggregation',
        summary: 'Attention weights blend Value vectors into context-rich outputs.',
        detail: 'The softmax weights multiply the Value (V) vectors, synthesizing context-aware embeddings enriched by full sentence context.',
      },
    ],
  },
  systemPromptInstructions: `
### SKILL: Progressive Live Explanation (type: "progressive")
- When user asks to explain a complex mechanism, algorithm, mathematical concept, or step-by-step process, generate a progressive walkthrough card.
- Use \`preset: "editorial"\` with an approachable palette (\`"violet"\`, \`"forest"\`, or \`"warm"\`) for educational explanations.
- Format strictly as a valid json codeblock with \`\`\`widget tag:
\`\`\`widget
{
  "type": "progressive",
  "title": "<Concise descriptive title>",
  "appearance": { "palette": "violet", "preset": "editorial" },
  "steps": [
    { "title": "First Step Title", "summary": "1-sentence overview", "detail": "Clear, deeper explanation of this step.", "takeaways": ["Key point"] },
    { "title": "Second Step Title", "summary": "1-sentence overview", "detail": "Clear, deeper explanation of this step." }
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
  },
};
