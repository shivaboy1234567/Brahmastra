import { SkillDefinition } from './types.ts';

export const diagramMakerSkill: SkillDefinition = {
  id: 'diagram_maker',
  name: 'Interactive Diagram Maker',
  badge: 'Diagrams',
  category: 'visual',
  description: 'Generates step-by-step interactive architecture flows, request lifecycles, and system node diagrams.',
  triggerKeywords: ['diagram', 'architecture', 'flow', 'lifecycle', 'sequence', 'pipeline', 'network'],
  examplePrompt: 'Draw an interactive architecture diagram of OAuth 2.0 PKCE auth flow',
  schemaExample: {
    type: 'diagram',
    title: 'OAuth 2.0 PKCE Authorization Lifecycle',
    subtitle: 'Secure browser-to-API token exchange',
    appearance: {
      palette: 'ocean',
      preset: 'dashboard',
      size: 'wide',
      density: 'comfortable',
    },
    steps: [
      {
        id: 'client',
        label: 'Client App',
        role: 'SPA / Mobile',
        status: 'ready',
        detail: 'Generates code_verifier and code_challenge before initiating login.',
        connectsTo: ['gateway'],
      },
      {
        id: 'gateway',
        label: 'API Gateway',
        role: 'Reverse Proxy',
        latency: '8ms',
        detail: 'Routes auth redirects and enforces TLS & rate limits.',
        connectsTo: ['auth_server'],
      },
      {
        id: 'auth_server',
        label: 'Authorization Server',
        role: 'IdP Token Authority',
        latency: '42ms',
        detail: 'Authenticates user and issues short-lived one-time authorization code.',
        connectsTo: ['resource_api'],
      },
      {
        id: 'resource_api',
        label: 'Resource API',
        role: 'Backend Services',
        latency: '14ms',
        detail: 'Validates JWT signature and serves authorized user data.',
      },
    ],
  },
  systemPromptInstructions: `
### SKILL: Interactive Diagram Maker (type: "diagram")
- When user asks to visualize architecture, request lifecycle, data flow, pipeline, or protocol sequence, output an interactive diagram widget.
- Choose \`appearance.size: "wide"\` when 4+ nodes appear in sequence, and pair technical flows with \`"ocean"\` or \`"monochrome"\` palettes (or \`"forest"\`/\`"violet"\` for educational flows).
- Format strictly as a valid json codeblock with \`\`\`widget tag:
\`\`\`widget
{
  "type": "diagram",
  "title": "<Concise diagram title>",
  "appearance": { "palette": "ocean", "preset": "dashboard", "size": "wide" },
  "steps": [
    { "id": "client", "label": "Client App", "role": "Frontend", "latency": "12ms", "detail": "Sends authenticated request", "connectsTo": ["api"] },
    { "id": "api", "label": "API Server", "role": "Backend", "status": "healthy", "detail": "Processes and validates payload" }
  ]
}
\`\`\`
`,
  validatePayload: (payload: any): boolean => {
    return (
      Boolean(payload) &&
      payload.type === 'diagram' &&
      Array.isArray(payload.steps) &&
      payload.steps.length > 0
    );
  },
};
