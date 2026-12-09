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
    nodes: [
      { id: 'client', label: 'Client App', role: 'SPA / Mobile', icon: 'monitor' },
      { id: 'gateway', label: 'API Gateway', role: 'Reverse Proxy', icon: 'server' },
      { id: 'auth_server', label: 'Auth0 / Okta', role: 'IdP Token Authority', icon: 'shield' },
      { id: 'resource_api', label: 'Resource API', role: 'Backend Services', icon: 'database' }
    ],
    steps: [
      { from: 'client', to: 'gateway', action: '1. Initiate login challenge', detail: 'Sends code_challenge & client_id' },
      { from: 'gateway', to: 'auth_server', action: '2. Redirect to authorization server', detail: 'User enters credentials and consents' },
      { from: 'auth_server', to: 'client', action: '3. Return authorization code', detail: 'One-time code returned via redirect URI' },
      { from: 'client', to: 'auth_server', action: '4. Exchange code + verifier for JWT', detail: 'PKCE verification ensures safe token delivery' },
      { from: 'client', to: 'resource_api', action: '5. Access API with Bearer token', detail: 'Authorized data response' }
    ]
  },
  systemPromptInstructions: `
### SKILL: Interactive Diagram Maker (type: "diagram")
- When user asks to visualize architecture, request lifecycle, data flow, pipeline, or protocol sequence, output an interactive diagram widget.
- Format strictly as a valid json codeblock with \`\`\`widget tag:
\`\`\`widget
{
  "type": "diagram",
  "title": "<Concise diagram title>",
  "nodes": [
    { "id": "client", "label": "Client App", "role": "Frontend", "icon": "monitor" },
    { "id": "api", "label": "API Server", "role": "Backend", "icon": "server" }
  ],
  "steps": [
    { "from": "client", "to": "api", "action": "POST /api/v1/query", "detail": "Sends query with auth token" }
  ]
}
\`\`\`
- Valid icons for nodes: "monitor", "server", "database", "shield", "cpu", "network", "cloud".
`,
  validatePayload: (payload: any): boolean => {
    return (
      Boolean(payload) &&
      payload.type === 'diagram' &&
      Array.isArray(payload.steps) &&
      payload.steps.length > 0
    );
  }
};
