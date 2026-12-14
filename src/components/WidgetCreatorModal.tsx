import React, { useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Calculator,
  CheckSquare,
  ClipboardList,
  Code2,
  Database,
  HelpCircle,
  Kanban,
  Layers,
  Network,
  Search,
  Send,
  Sparkles,
  Table as TableIcon,
  X,
} from 'lucide-react';
import { InteractiveWidget } from './InteractiveWidget.tsx';
import type { WidgetCategory, WidgetType } from '../lib/widgets/types.ts';
import { convertWidgetTemplateToToolDocument } from '../lib/builder/catalog.ts';
import type { ToolDocument } from '../lib/builder/types.ts';
import { ToolBuilderModal } from './builder/ToolBuilderModal.tsx';

interface WidgetCreatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInsertPrompt: (promptText: string) => void;
  userId?: string;
  selectedModel?: string;
  defaultStudioMode?: 'builder' | 'gallery';
}

interface StudioTemplate {
  id: WidgetType;
  name: string;
  category: WidgetCategory;
  badge: string;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
  defaultPrompt: string;
  sampleWidget: Record<string, unknown>;
}

const CATEGORY_TABS: { id: 'all' | WidgetCategory; label: string }[] = [
  { id: 'all', label: 'All (13)' },
  { id: 'productivity', label: 'Productivity' },
  { id: 'data', label: 'Data & Charts' },
  { id: 'learning', label: 'Learning' },
  { id: 'visuals', label: 'Visuals' },
  { id: 'tools', label: 'Forms & Tools' },
];

const TEMPLATES: StudioTemplate[] = [
  {
    id: 'checklist',
    name: 'Checklist Pro',
    category: 'productivity',
    badge: 'Productivity',
    icon: CheckSquare,
    description: 'Add/edit/delete tasks, priority tags, filtering, reordering, progress tracking, and Markdown/JSON export.',
    defaultPrompt:
      'Create an interactive checklist widget for preparing a production web release with priorities, categories, and verification steps.',
    sampleWidget: {
      type: 'checklist',
      schemaVersion: '2',
      title: 'Release Readiness Checklist',
      subtitle: 'Interactive preview — toggle, add, reorder, or export tasks',
      persistState: false,
      items: [
        { id: 'c1', text: 'Run full TypeScript typecheck and unit test suite', done: true, priority: 'high', category: 'QA' },
        { id: 'c2', text: 'Verify server-side rate limiting and auth checks', done: true, priority: 'high', category: 'Security' },
        { id: 'c3', text: 'Review mobile viewport spacing and safe areas', done: false, priority: 'medium', category: 'UI' },
        { id: 'c4', text: 'Publish release notes and changelog entry', done: false, priority: 'low', category: 'Docs' },
      ],
    },
  },
  {
    id: 'kanban',
    name: 'Kanban Board',
    category: 'productivity',
    badge: 'Productivity',
    icon: Kanban,
    description: 'Multi-column workflow board with card creation, inline editing, priority labels, and column movement.',
    defaultPrompt:
      'Build an interactive Kanban board widget with To Do, In Progress, and Done columns for a two-week feature sprint.',
    sampleWidget: {
      type: 'kanban',
      schemaVersion: '2',
      title: 'Sprint Execution Board',
      subtitle: 'Move cards across columns or add new items',
      persistState: false,
      columns: [
        { id: 'todo', title: 'To Do' },
        { id: 'doing', title: 'In Progress' },
        { id: 'done', title: 'Done' },
      ],
      cards: [
        { id: 'k1', title: 'Draft API error contract', priority: 'high', columnId: 'done', tag: 'Backend' },
        { id: 'k2', title: 'Add keyboard focus indicators', priority: 'medium', columnId: 'doing', tag: 'A11y' },
        { id: 'k3', title: 'Benchmark CSV export memory', priority: 'low', columnId: 'todo', tag: 'Perf' },
      ],
    },
  },
  {
    id: 'diagram',
    name: 'Interactive Diagram',
    category: 'visuals',
    badge: 'Visuals',
    icon: Network,
    description: 'Pan and zoom architecture explorer with clickable nodes, relationship highlights, and step playback.',
    defaultPrompt:
      'Create an interactive diagram widget showing how a request moves from client UI through Express middleware, context assembly, and model streaming.',
    sampleWidget: {
      type: 'diagram',
      schemaVersion: '2',
      title: 'Request Streaming Pipeline',
      subtitle: 'Click nodes or use Play flow to inspect each stage',
      steps: [
        { id: 'ui', label: 'React Client', role: 'Browser', status: 'Active', latency: '4ms', detail: 'Captures prompt and opens authenticated fetch SSE stream.', connectsTo: ['api'] },
        { id: 'api', label: 'Express Proxy', role: 'Server', status: 'Verified', latency: '12ms', detail: 'Validates Firebase token, applies rate limits, and prepares context.', connectsTo: ['nim'] },
        { id: 'nim', label: 'Inference Engine', role: 'Model', status: 'Streaming', latency: '210ms', detail: 'Streams tokens and structured widget blocks back over SSE.' },
      ],
    },
  },
  {
    id: 'svg',
    name: 'SVG Viewer Pro',
    category: 'visuals',
    badge: 'Visuals',
    icon: Code2,
    description: 'Allowlist-sanitized scalable vector viewer with zoom, pan, fit-to-screen, copy SVG, and .svg download.',
    defaultPrompt:
      'Draw a clean SVG architecture diagram illustrating a frontend app connected to a REST API gateway and primary database.',
    sampleWidget: {
      type: 'svg',
      schemaVersion: '2',
      title: 'System Topology Sketch',
      content: `<svg viewBox="0 0 460 150" xmlns="http://www.w3.org/2000/svg">
  <rect x="20" y="42" width="110" height="64" rx="12" fill="#fef3c7" stroke="#f59e0b" stroke-width="2" />
  <text x="75" y="72" text-anchor="middle" font-size="13" font-weight="600" fill="#1c1917">Web App</text>
  <text x="75" y="90" text-anchor="middle" font-size="10" fill="#57534e">React + Vite</text>
  <line x1="130" y1="74" x2="175" y2="74" stroke="#78716c" stroke-width="2" />
  <rect x="175" y="42" width="110" height="64" rx="12" fill="#e0f2fe" stroke="#0284c7" stroke-width="2" />
  <text x="230" y="72" text-anchor="middle" font-size="13" font-weight="600" fill="#0c4a6e">API Server</text>
  <text x="230" y="90" text-anchor="middle" font-size="10" fill="#0369a1">Express SSE</text>
  <line x1="285" y1="74" x2="330" y2="74" stroke="#78716c" stroke-width="2" />
  <rect x="330" y="42" width="110" height="64" rx="12" fill="#dcfce7" stroke="#16a34a" stroke-width="2" />
  <text x="385" y="72" text-anchor="middle" font-size="13" font-weight="600" fill="#14532d">Storage</text>
  <text x="385" y="90" text-anchor="middle" font-size="10" fill="#166534">Firestore</text>
</svg>`,
    },
  },
  {
    id: 'table',
    name: 'Table Pro',
    category: 'data',
    badge: 'Data',
    icon: TableIcon,
    description: 'Sortable columns, search, column value filtering, pagination, column visibility picker, and CSV export.',
    defaultPrompt:
      'Generate an interactive table widget comparing SQLite, PostgreSQL, and Firestore across concurrency, hosting, and ideal use cases.',
    sampleWidget: {
      type: 'table',
      schemaVersion: '2',
      title: 'Database Engine Comparison',
      columns: ['Engine', 'Model', 'Typical Hosting', 'Best Use Case'],
      rows: [
        ['PostgreSQL', 'Relational SQL', 'Managed Cloud SQL', 'Complex joins & ACID transactions'],
        ['Firestore', 'Document NoSQL', 'Serverless Firebase', 'Realtime sync & flexible documents'],
        ['SQLite', 'Embedded SQL', 'Local Single File', 'Edge caches & single-node tools'],
      ],
      searchable: true,
      sortable: true,
      pageSize: 10,
    },
  },
  {
    id: 'chart',
    name: 'Chart Pro',
    category: 'data',
    badge: 'Data',
    icon: BarChart3,
    description: 'Switch between bar, line, area, pie, donut, and comparison charts with hover tooltips and legend filtering.',
    defaultPrompt:
      'Create an interactive chart widget comparing monthly cloud infrastructure costs across compute, storage, and bandwidth.',
    sampleWidget: {
      type: 'chart',
      schemaVersion: '2',
      title: 'Quarterly Compute vs Storage Trend',
      chartType: 'comparison',
      primarySeriesLabel: 'Compute ($)',
      secondarySeriesLabel: 'Storage ($)',
      valuePrefix: '$',
      data: [
        { label: 'Q1', value: 420, secondaryValue: 180 },
        { label: 'Q2', value: 510, secondaryValue: 210 },
        { label: 'Q3', value: 480, secondaryValue: 245 },
        { label: 'Q4', value: 620, secondaryValue: 290 },
      ],
    },
  },
  {
    id: 'data_explorer',
    name: 'Data Explorer',
    category: 'data',
    badge: 'Data',
    icon: Database,
    description: 'Toggleable table and chart views with automatic numeric summary stats (count, min, max, avg, sum) and CSV export.',
    defaultPrompt:
      'Create a Data Explorer widget summarizing latency, throughput, and error count across API endpoints so I can sort and inspect metrics.',
    sampleWidget: {
      type: 'data_explorer',
      schemaVersion: '2',
      title: 'Endpoint Performance Snapshot',
      columns: ['Endpoint', 'p95 Latency (ms)', 'Requests/min', 'Tier'],
      rows: [
        ['/api/chat', 240, 145, 'Core'],
        ['/api/models', 38, 410, 'Metadata'],
        ['/api/health', 12, 890, 'Probe'],
        ['/api/models/test', 180, 28, 'Diagnostics'],
      ],
      defaultView: 'table',
      labelColumn: 'Endpoint',
      valueColumn: 'p95 Latency (ms)',
    },
  },
  {
    id: 'quiz',
    name: 'Quiz Engine',
    category: 'learning',
    badge: 'Learning',
    icon: Award,
    description: 'Multi-question assessment with single/multiple answers, instant explanations, score tracking, and shuffle retry.',
    defaultPrompt:
      'Create an interactive 4-question quiz widget testing TypeScript type narrowing, React hooks, and HTTP status codes.',
    sampleWidget: {
      type: 'quiz',
      schemaVersion: '2',
      title: 'Web Engineering Quick Check',
      instantFeedback: true,
      persistState: false,
      questions: [
        {
          id: 'q1',
          question: 'Which HTTP status code indicates an unauthenticated request missing valid credentials?',
          options: [
            { id: 'a', label: '401 Unauthorized', isCorrect: true },
            { id: 'b', label: '404 Not Found', isCorrect: false },
            { id: 'c', label: '503 Service Unavailable', isCorrect: false },
          ],
          explanation: '401 indicates missing or invalid authentication credentials; 403 indicates insufficient permissions.',
        },
        {
          id: 'q2',
          question: 'Which TypeScript type safely requires runtime narrowing before property access?',
          options: [
            { id: 'a', label: 'any', isCorrect: false },
            { id: 'b', label: 'unknown', isCorrect: true },
            { id: 'c', label: 'object', isCorrect: false },
          ],
          explanation: 'unknown forces explicit type checks before accessing properties or calling methods.',
        },
      ],
    },
  },
  {
    id: 'flashcard',
    name: 'Flashcard Deck',
    category: 'learning',
    badge: 'Learning',
    icon: BookOpen,
    description: 'Front/back flip cards with hints, shuffle, learned vs needs-review tracking, and mastery filters.',
    defaultPrompt:
      'Generate a flashcard deck widget of 6 essential HTTP caching headers and directives for quick review.',
    sampleWidget: {
      type: 'flashcard',
      schemaVersion: '2',
      title: 'HTTP Caching Essentials',
      persistState: false,
      cards: [
        {
          id: 'f1',
          front: 'What does Cache-Control: no-store instruct caches to do?',
          back: 'Never store any part of the request or response in any persistent or shared cache.',
          hint: 'Strongest privacy directive',
          category: 'Headers',
        },
        {
          id: 'f2',
          front: 'What is the purpose of an ETag header?',
          back: 'Provides a version identifier so clients can revalidate cached responses using If-None-Match (304 Not Modified).',
          category: 'Validation',
        },
      ],
    },
  },
  {
    id: 'progressive',
    name: 'Progressive Guide',
    category: 'learning',
    badge: 'Learning',
    icon: Layers,
    description: 'Step-by-step walkthrough with clickable progress bars, autoplay, expandable deep dives, and key takeaways.',
    defaultPrompt:
      'Explain how TLS 1.3 handshake establishes an encrypted session using an interactive progressive guide widget.',
    sampleWidget: {
      type: 'progressive',
      schemaVersion: '2',
      title: 'How TLS 1.3 Secures Connections',
      steps: [
        {
          title: 'ClientHello & Key Share',
          summary: 'Client proposes cipher suites and sends an ephemeral Diffie-Hellman key share in round 1.',
          detail: 'Because TLS 1.3 bundles the key share into the initial ClientHello, full key agreement happens in 1-RTT instead of 2.',
          takeaways: ['1-RTT handshake reduces startup latency', 'Forward secrecy is mandatory'],
        },
        {
          title: 'ServerHello & Encrypted Extensions',
          summary: 'Server selects parameters, sends its certificate, and derives session traffic keys.',
          detail: 'All handshake messages after ServerHello are encrypted, protecting server identity certificates from passive inspection.',
          takeaways: ['Legacy weak ciphers removed', 'Handshake certificates are encrypted'],
        },
      ],
    },
  },
  {
    id: 'question',
    name: 'Question & Choice',
    category: 'learning',
    badge: 'Learning',
    icon: HelpCircle,
    description: 'Single-select, multi-select, or quiz check questions that send structured selections directly back to chat.',
    defaultPrompt:
      'Ask me a structured single-choice question widget to pick my preferred backend database stack before designing a schema.',
    sampleWidget: {
      type: 'question',
      schemaVersion: '2',
      title: 'Architecture Preference',
      question: 'Which persistence strategy fits your next module best?',
      isMultiSelect: false,
      options: [
        { id: 'opt1', label: 'Browser localStorage', description: 'Zero setup for local preferences and single-device state' },
        { id: 'opt2', label: 'Cloud Firestore', description: 'Multi-device sync with Firebase Auth user scoping' },
        { id: 'opt3', label: 'PostgreSQL / Cloud SQL', description: 'Strict relational joins and transactional SQL' },
      ],
    },
  },
  {
    id: 'calculator',
    name: 'Calculator Pro',
    category: 'tools',
    badge: 'Tools',
    icon: Calculator,
    description: 'Paired sliders and direct number inputs with multi-output safe formulas, reset, and Send result to chat.',
    defaultPrompt:
      'Build an interactive SaaS unit economics calculator widget with sliders for monthly users, conversion rate, and price to compute MRR and ARR.',
    sampleWidget: {
      type: 'calculator',
      schemaVersion: '2',
      title: 'Compound Savings Estimator',
      variant: 'compound_interest',
      persistState: false,
      initialValues: { principal: 5000, monthly: 300, rate: 7, years: 10 },
      inputs: [],
    },
  },
  {
    id: 'form',
    name: 'Dynamic Form Pro',
    category: 'tools',
    badge: 'Tools',
    icon: ClipboardList,
    description: 'Structured forms supporting text, numbers, selects, checkboxes, radio groups, sliders, validation, and reset.',
    defaultPrompt:
      'Create an interactive project scoping form widget collecting target platform, timeline weeks, and key constraints.',
    sampleWidget: {
      type: 'form',
      schemaVersion: '2',
      title: 'Deployment Specification Form',
      submitLabel: 'Send spec to assistant',
      persistState: false,
      fields: [
        { id: 'env', label: 'Target Environment', type: 'select', required: true, options: ['Production', 'Staging', 'Local Dev'], defaultValue: 'Staging' },
        { id: 'replicas', label: 'Worker Instances', type: 'range', min: 1, max: 16, step: 1, defaultValue: 3 },
        { id: 'tls', label: 'Enforce strict HTTPS redirects', type: 'checkbox', defaultValue: true },
      ],
    },
  },
];

export const WidgetCreatorModal: React.FC<WidgetCreatorModalProps> = ({
  isOpen,
  onClose,
  onInsertPrompt,
  userId = 'guest',
  selectedModel,
  defaultStudioMode = 'builder',
}) => {
  const [studioMode, setStudioMode] = useState<'builder' | 'gallery'>(defaultStudioMode);
  const [builderSeedTool, setBuilderSeedTool] = useState<ToolDocument | null>(null);
  const [selectedId, setSelectedId] = useState<WidgetType>('checklist');
  const [categoryFilter, setCategoryFilter] = useState<'all' | WidgetCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [promptInput, setPromptInput] = useState(TEMPLATES[0].defaultPrompt);
  const [customTopic, setCustomTopic] = useState('');

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return TEMPLATES.filter(t => {
      if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
      if (q) {
        return (
          t.name.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          t.badge.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [categoryFilter, searchQuery]);

  if (!isOpen) return null;

  if (studioMode === 'builder') {
    return (
      <ToolBuilderModal
        isOpen={isOpen}
        onClose={() => {
          setBuilderSeedTool(null);
          onClose();
        }}
        userId={userId}
        selectedModel={selectedModel}
        initialTool={builderSeedTool}
        onSendToChat={text => onInsertPrompt(text)}
        onOpenQuickWidgets={() => setStudioMode('gallery')}
      />
    );
  }

  const activeTemplate =
    TEMPLATES.find(t => t.id === selectedId) || filteredTemplates[0] || TEMPLATES[0];

  const handleSelectTemplate = (tpl: StudioTemplate) => {
    setSelectedId(tpl.id);
    setPromptInput(tpl.defaultPrompt);
  };

  const handleCustomizeInBuilder = (tpl: StudioTemplate) => {
    const converted = convertWidgetTemplateToToolDocument(
      tpl.sampleWidget,
      userId,
      tpl.name,
      tpl.description
    );
    setBuilderSeedTool(converted);
    setStudioMode('builder');
  };

  const handleGenerateInChat = (e: React.FormEvent) => {
    e.preventDefault();
    const finalPrompt = customTopic.trim()
      ? `Generate a ${activeTemplate.name} (\`\`\`widget type "${activeTemplate.id}") tailored to: ${customTopic.trim()}. ${promptInput.trim()}`
      : promptInput.trim() || activeTemplate.defaultPrompt;
    onInsertPrompt(finalPrompt);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/50 backdrop-blur-xs">
      <div className="relative w-full max-w-5xl max-h-[92dvh] bm-canvas border border-[var(--border-strong)] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] flex items-center justify-between gap-3 bm-card">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-400/20 border border-amber-400/40 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-amber-500" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                Brahmāstra Widget Studio · 13 Quick Widgets
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                Preview 13 interactive mini-apps, customize them in the Visual Tool Builder, or send to chat
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setBuilderSeedTool(null);
                setStudioMode('builder');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 text-xs font-semibold cursor-pointer shadow-2xs"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Visual Tool Builder</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              aria-label="Close Widget Studio"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Category Filter Tabs & Search */}
        <div className="px-5 py-2.5 border-b border-[var(--border-hairline)] bg-stone-50/70 dark:bg-stone-900/40 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {CATEGORY_TABS.map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryFilter(tab.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                  categoryFilter === tab.id
                    ? 'bg-amber-400 text-stone-950 font-semibold'
                    : 'text-stone-600 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-stone-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-60">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search 13 widgets…"
              aria-label="Search widget catalog"
              className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs text-stone-900 dark:text-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            />
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 min-h-0">
          {/* Left Catalog */}
          <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-[var(--border-hairline)] p-3.5 space-y-2 overflow-y-auto max-h-[300px] lg:max-h-none bg-stone-50/40 dark:bg-stone-900/20 min-h-0">
            {filteredTemplates.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <p className="text-xs font-medium text-stone-600 dark:text-stone-300">
                  No widgets matched &ldquo;{searchQuery}&rdquo;
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setCategoryFilter('all');
                  }}
                  className="px-3 py-1 rounded-lg border border-stone-200 dark:border-stone-700 text-xs text-stone-600 dark:text-stone-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              filteredTemplates.map(tpl => {
                const Icon = tpl.icon;
                const isSelected = tpl.id === activeTemplate.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleSelectTemplate(tpl)}
                    className={`w-full p-3 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                      isSelected
                        ? 'bm-card border-amber-400 shadow-xs'
                        : 'bg-white/60 dark:bg-stone-900/50 border-stone-200/80 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700'
                    }`}
                  >
                    <div
                      className={`p-2 rounded-lg shrink-0 ${
                        isSelected
                          ? 'bg-amber-400 text-stone-950'
                          : 'bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                          {tpl.name}
                        </span>
                        <span className="text-[11px] text-stone-400 shrink-0">
                          {tpl.badge}
                        </span>
                      </div>
                      <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 line-clamp-2 leading-snug">
                        {tpl.description}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Right Live Interactive Preview & Prompt Builder */}
          <div className="lg:col-span-7 p-4 sm:p-5 space-y-4 overflow-y-auto min-h-0">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-stone-900 dark:text-stone-100">
                  Live Interactive Preview
                </span>
                <span className="text-stone-400">·</span>
                <span className="text-amber-600 dark:text-amber-400 font-medium">
                  Sample data
                </span>
              </div>
              <span className="text-[11px] font-mono text-stone-400">
                type: &quot;{activeTemplate.id}&quot;
              </span>
            </div>

            <InteractiveWidget
              key={activeTemplate.id}
              data={activeTemplate.sampleWidget}
              widgetId={`studio_${activeTemplate.id}`}
              conversationId="studio"
              onSendMessage={msg => {
                onInsertPrompt(msg);
                onClose();
              }}
            />

            {/* Custom Prompt Builder */}
            <form
              onSubmit={handleGenerateInChat}
              className="p-3.5 rounded-xl bm-card space-y-2.5"
            >
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  Custom Topic or Data (Optional)
                </label>
                <input
                  type="text"
                  value={customTopic}
                  onChange={e => setCustomTopic(e.target.value)}
                  placeholder={`e.g. "PostgreSQL indexing study deck" or "Q3 budget allocation"`}
                  className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50/60 dark:bg-stone-800/60 text-xs text-stone-900 dark:text-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  Prompt to Send to Brahmāstra
                </label>
                <textarea
                  rows={2}
                  value={promptInput}
                  onChange={e => setPromptInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50/60 dark:bg-stone-800/60 text-xs text-stone-900 dark:text-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 resize-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => handleCustomizeInBuilder(activeTemplate)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-400/70 bg-amber-400/15 hover:bg-amber-400/25 text-amber-900 dark:text-amber-300 text-xs font-semibold cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  <span>Customize in Tool Builder</span>
                </button>
                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-3 py-1.5 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 text-xs font-semibold cursor-pointer shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Generate in Chat</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
