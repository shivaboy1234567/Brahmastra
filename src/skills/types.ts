export type SkillCategory = 'visual' | 'interactive' | 'data' | 'productivity';

export interface SkillManifest {
  id: string;
  name: string;
  badge: string;
  category: SkillCategory;
  description: string;
  examplePrompt: string;
  triggerKeywords: string[];
}

export interface SkillDefinition extends SkillManifest {
  systemPromptInstructions: string;
  schemaExample: Record<string, any>;
  validatePayload?: (payload: any) => boolean;
}
