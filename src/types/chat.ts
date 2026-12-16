import type { TaskPlan } from '../lib/tasks/types.ts';

export type Role = 'user' | 'assistant' | 'system';

export type EffortLevel = 'low' | 'mid' | 'high' | 'max';

export const EFFORT_OPTIONS: { level: EffortLevel; label: string; desc: string }[] = [
  { level: 'low', label: 'Low', desc: 'Fast & concise responses' },
  { level: 'mid', label: 'Medium', desc: 'Balanced speed and reasoning depth' },
  { level: 'high', label: 'High', desc: 'Thorough step-by-step reasoning' },
  { level: 'max', label: 'Max', desc: 'Deep analytical and code synthesis' },
];

export interface SearchSource {
  title: string;
  url: string;
  domain?: string;
  snippet: string;
  score?: number;
  publishedDate?: string;
}

export type ActivityStatus = 'pending' | 'running' | 'completed' | 'failed';

export type ActivityType =
  | 'init'
  | 'capability_route'
  | 'model_select'
  | 'search'
  | 'file_inspect'
  | 'file_output'
  | 'tool_call'
  | 'code_verify'
  | 'widget_prep'
  | 'generation';

export interface ActivityTechnicalDetails {
  argumentsSummary?: string;
  resultPreview?: string;
  metrics?: string[];
  logs?: string[];
}

export interface ActivityEvent {
  id: string;
  type: ActivityType;
  toolName?: string;
  callId?: string;
  title: string;
  detail?: string;
  status: ActivityStatus;
  startTime: number;
  completedTime?: number;
  durationMs?: number;
  resultSummary?: string;
  error?: string;
  logs?: string[];
  technicalDetails?: ActivityTechnicalDetails;
}

export type AttachedFileCategory =
  | 'document'
  | 'spreadsheet'
  | 'presentation'
  | 'code'
  | 'data'
  | 'text';

export interface ExtractedFileChunk {
  id: string;
  sourceRef: string;
  title?: string;
  index: number;
  text: string;
  charCount: number;
  keywords?: string[];
}

export interface AttachedFileMetadata {
  pageCount?: number;
  extractedPages?: number;
  sheetNames?: string[];
  headings?: string[];
  slideCount?: number;
  statsSummary?: string;
  warnings?: string[];
}

export interface AttachedFilePayload {
  id: string;
  name: string;
  extension: string;
  mimeType: string;
  sizeBytes: number;
  sizeLabel: string;
  category?: AttachedFileCategory;
  content: string;
  lineCount: number;
  truncated?: boolean;
  partialNote?: string;
  structureSummary?: string;
  metadata?: AttachedFileMetadata;
  chunks?: ExtractedFileChunk[];
}

export interface ChatMessage {
  id: string;
  role: Role;
  content: string;
  createdAt: string;
  attachments?: AttachedFilePayload[];
  usedWebSearch?: boolean;
  sources?: SearchSource[];
  activities?: ActivityEvent[];
  taskPlan?: TaskPlan;
  thinkingDurationMs?: number;
  totalDurationMs?: number;
  error?: boolean;
}

export interface Conversation {
  id: string;
  userId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  effort: EffortLevel;
  messages: ChatMessage[];
  pinned?: boolean;
}

export interface ModelOption {
  id: string;
  name: string;
  publisher?: string;
  tier?: 'fast' | 'balanced' | 'advanced';
  category?: 'chat' | 'specialized';
}

export type ModelHealthStatus =
  | 'unverified'
  | 'online'
  | 'offline'
  | 'checking'
  | 'rate_limited'
  | 'server_error'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'retired'
  | 'timeout';

export interface ModelStatus {
  id: string;
  name: string;
  publisher?: string;
  tier?: 'fast' | 'balanced' | 'advanced';
  category?: 'chat' | 'specialized';
  status: ModelHealthStatus;
  catalogVerified?: boolean;
  latencyMs?: number;
  error?: string;
  lastChecked?: number;
  statusCode?: number;
  isRateLimited?: boolean;
  retryAfterSec?: number;
}

export interface DiagnosticsProgress {
  completed: number;
  total: number;
  currentModel?: string;
  isTesting: boolean;
  lastUpdated?: number;
}

export interface ModelsHealthResponse {
  ok: boolean;
  isTesting?: boolean;
  onlineCount: number;
  totalCount: number;
  models: ModelStatus[];
  progress?: DiagnosticsProgress;
  lastUpdated?: number;
}

export interface ServerHealth {
  ok: boolean;
  hasApiKey: boolean;
  model: string;
  provider: string;
  availableModels?: ModelOption[];
}
