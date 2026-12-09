import React, { useState } from 'react';
import {
  X,
  Sparkles,
  CheckSquare,
  Network,
  Table as TableIcon,
  BarChart3,
  Calculator,
  Sliders,
  Send,
  Code2,
  ArrowRight,
  Eye,
} from 'lucide-react';
import { InteractiveWidget } from './InteractiveWidget.tsx';

interface WidgetCreatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInsertPrompt: (promptText: string) => void;
}

type ComponentCategory =
  | 'checklist'
  | 'diagram'
  | 'progressive'
  | 'table'
  | 'svg'
  | 'chart'
  | 'calculator'
  | 'form'
  | 'buttons';

interface TemplateOption {
  id: ComponentCategory;
  name: string;
  badge: string;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
  defaultPrompt: string;
  sampleWidget: any;
}

const TEMPLATES: TemplateOption[] = [
  {
    id: 'checklist',
    name: 'Interactive Task Checklist',
    badge: 'Productivity',
    icon: CheckSquare,
    description: 'Dynamic to-do list with progress bar, filter tabs, and click-to-toggle checkboxes.',
    defaultPrompt: 'Generate an interactive task checklist for our launch sprint with progress tracking and priorities.',
    sampleWidget: {
      type: 'checklist',
      title: 'Q4 Product Launch Checklist',
      items: [
        { text: 'Finalize core API schemas and contract tests', done: true, tag: 'Backend' },
        { text: 'Implement interactive UI widgets & vector SVG', done: true, tag: 'Frontend' },
        { text: 'Configure watchdog timer for first-token response', done: true, tag: 'Reliability' },
        { text: 'Run multi-user stress benchmark across NIM nodes', done: false, tag: 'QA' },
        { text: 'Publish documentation and public changelog', done: false, tag: 'Docs' },
      ],
    },
  },
  {
    id: 'diagram',
    name: 'Request Lifecycle Explorer',
    badge: 'Architecture',
    icon: Network,
    description: 'Multi-stage system diagram with clickable nodes, latency inspection, and auto-play.',
    defaultPrompt: 'Create an interactive diagram showing how a user request travels through our edge proxy, server, and NVIDIA NIM inference model.',
    sampleWidget: {
      type: 'diagram',
      title: 'End-to-End Request Lifecycle',
      steps: [
        { title: '1. Composer Dispatch', desc: 'User dispatches prompt with effort settings and web search toggle.', tech: 'React SPA', latency: '2ms' },
        { title: '2. Express Gateway', desc: 'Server synthesizes search sources and verifies API token credentials.', tech: 'Node.js Express', latency: '14ms' },
        { title: '3. NVIDIA NIM Cluster', desc: 'GPU cluster runs autoregressive inference with FP8 tensor cores.', tech: 'TensorRT-LLM', latency: '210ms' },
        { title: '4. Brahmāstra Engine', desc: 'Client streams tokens, parses widgets, and mounts interactive components.', tech: 'Widget Parser', latency: '1ms' },
      ],
    },
  },
  {
    id: 'progressive',
    name: 'Progressive Live Explanation',
    badge: 'Education',
    icon: Sparkles,
    description: 'Step-by-step interactive lesson with animated playback, timeline scrub, and key takeaways.',
    defaultPrompt: 'Provide a progressive live explanation of how MoE (Mixture of Experts) dynamic token routing works.',
    sampleWidget: {
      type: 'progressive',
      title: 'How Mixture-of-Experts (MoE) Routing Works',
      steps: [
        {
          title: 'Step 1: Router Gating Network',
          explanation: 'A lightweight linear softmax gating layer calculates affinity logits for all available expert subnetworks.',
          keyTakeaway: 'The router learns which experts are best at code, math, or natural language.',
        },
        {
          title: 'Step 2: Top-K Expert Selection',
          explanation: 'Only the top-2 highest scoring experts are activated for the current token, saving 80% of active FLOPs.',
          keyTakeaway: 'Inference speed matches a much smaller dense model while retaining vast capacity.',
        },
        {
          title: 'Step 3: Weighted Representation Fusion',
          explanation: 'The outputs from chosen experts are combined using their normalized gating scores.',
          keyTakeaway: 'Residual streams pass seamlessly to the next transformer block.',
        },
      ],
    },
  },
  {
    id: 'table',
    name: 'Interactive Table Diagram',
    badge: 'Data Matrix',
    icon: TableIcon,
    description: 'Filterable, sortable comparison table with CSV export and quick search.',
    defaultPrompt: 'Generate a comparative table matrix evaluating the latency, memory, and performance of top LLM architectures.',
    sampleWidget: {
      type: 'table',
      title: 'LLM Architecture Benchmarks & Specs',
      columns: [
        { key: 'model', label: 'Model' },
        { key: 'type', label: 'Architecture' },
        { key: 'context', label: 'Context' },
        { key: 'ttft', label: 'TTFT Latency' },
        { key: 'bestFor', label: 'Recommended For' },
      ],
      rows: [
        { model: 'OpenAI GPT-OSS 20B', type: 'MoE Reasoning', context: '128k', ttft: '140ms', bestFor: 'Code synthesis' },
        { model: 'NVIDIA Nemotron 3.5 30B', type: 'Dense Lightning', context: '64k', ttft: '85ms', bestFor: 'Fast chat' },
        { model: 'Moonshot AI Kimi K3', type: 'Multimodal Agent', context: '256k', ttft: '210ms', bestFor: 'Long docs' },
        { model: 'Z-AI GLM 5.3 Flash', type: 'Bilingual Flash', context: '128k', ttft: '110ms', bestFor: 'Data pipelines' },
      ],
    },
  },
  {
    id: 'svg',
    name: 'SVG Architecture Sketch',
    badge: 'Vector Graphics',
    icon: Code2,
    description: 'Crisp, scalable vector system diagram with zoom and copy controls.',
    defaultPrompt: 'Draw a high-resolution SVG diagram sketching a microservices event-driven architecture.',
    sampleWidget: {
      type: 'svg',
      title: 'Event-Driven Microservices Architecture',
      content: `<svg viewBox="0 0 460 110" xmlns="http://www.w3.org/2000/svg">
  <rect x="10" y="25" width="90" height="55" rx="10" fill="#FDE047" stroke="#1c1917" stroke-width="2"/>
  <text x="55" y="58" font-size="12" font-family="sans-serif" font-weight="bold" text-anchor="middle" fill="#1c1917">Web Client</text>
  <path d="M 105 52 L 145 52" stroke="#eab308" stroke-width="2" stroke-dasharray="4"/>
  <rect x="150" y="25" width="95" height="55" rx="10" fill="#292524" stroke="#eab308" stroke-width="2"/>
  <text x="197" y="58" font-size="12" font-family="sans-serif" font-weight="bold" text-anchor="middle" fill="#fef08a">Kafka Bus</text>
  <path d="M 250 52 L 290 52" stroke="#eab308" stroke-width="2" stroke-dasharray="4"/>
  <rect x="295" y="10" width="150" height="40" rx="8" fill="#1c1917" stroke="#78716c" stroke-width="1.5"/>
  <text x="370" y="34" font-size="11" font-family="sans-serif" font-weight="bold" text-anchor="middle" fill="#fafaf9">Worker Service A</text>
  <rect x="295" y="60" width="150" height="40" rx="8" fill="#1c1917" stroke="#78716c" stroke-width="1.5"/>
  <text x="370" y="84" font-size="11" font-family="sans-serif" font-weight="bold" text-anchor="middle" fill="#fafaf9">Inference Service B</text>
</svg>`,
    },
  },
  {
    id: 'chart',
    name: 'Interactive Chart',
    badge: 'Data Visual',
    icon: BarChart3,
    description: 'Dynamic bar, donut, or pie chart with hover tooltips and metric breakdowns.',
    defaultPrompt: 'Create an interactive comparison chart showing monthly active users and conversion metrics.',
    sampleWidget: {
      type: 'chart',
      variant: 'bar',
      title: 'Quarterly Cloud Compute Efficiency (Tokens/Watt)',
      items: [
        { label: 'H100 NVL', value: 92 },
        { label: 'B200 Blackwell', value: 160 },
        { label: 'L40S Edge', value: 74 },
        { label: 'A100 SXM', value: 58 },
      ],
    },
  },
  {
    id: 'calculator',
    name: 'Live Calculator & Mini-Tool',
    badge: 'Calculation',
    icon: Calculator,
    description: 'Instant financial or split calculator with live range sliders and chat export.',
    defaultPrompt: 'Embed a dinner bill and tip splitting calculator for a group of 5 people.',
    sampleWidget: {
      type: 'calculator',
      variant: 'split_bill',
      title: 'Dinner Bill & Tip Splitter',
      defaultBill: 165,
      defaultTip: 20,
      defaultPeople: 5,
    },
  },
  {
    id: 'form',
    name: 'Configuration Form',
    badge: 'Input Controls',
    icon: Sliders,
    description: 'Customizable form with text inputs, select dropdowns, and range sliders.',
    defaultPrompt: 'Present an interactive configuration form to customize our application deployment settings.',
    sampleWidget: {
      type: 'form',
      title: 'Deployment & Scaling Parameters',
      submitLabel: 'Apply Configuration',
      fields: [
        { id: 'env', label: 'Environment', type: 'select', options: ['Production', 'Staging', 'Development'], defaultValue: 'Production' },
        { id: 'nodes', label: 'GPU Replica Count', type: 'range', min: 1, max: 16, defaultValue: 4 },
        { id: 'alertEmail', label: 'DevOps Alert Email', type: 'text', defaultValue: 'ops@brahmastra.ai' },
      ],
    },
  },
  {
    id: 'buttons',
    name: 'Decision & Action Buttons',
    badge: 'Interactive Flow',
    icon: Send,
    description: 'Clickable action chips that send follow-up prompts or update local choices.',
    defaultPrompt: 'Present selectable decision options for next steps in our system design.',
    sampleWidget: {
      type: 'buttons',
      prompt: 'Select next exploration phase:',
      options: [
        { label: 'Explore Architecture SVG', action: 'send_message' },
        { label: 'Generate Unit Tests', action: 'send_message' },
        { label: 'Run Performance Benchmark', action: 'send_message' },
      ],
    },
  },
];

export const WidgetCreatorModal: React.FC<WidgetCreatorModalProps> = ({
  isOpen,
  onClose,
  onInsertPrompt,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<ComponentCategory>('checklist');
  const activeTemplate = TEMPLATES.find(t => t.id === selectedCategory) || TEMPLATES[0];

  if (!isOpen) return null;

  const handleInsert = () => {
    onInsertPrompt(activeTemplate.defaultPrompt);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/60 backdrop-blur-xs">
      <div className="relative w-full max-w-4xl max-h-[92dvh] sm:max-h-[90vh] bg-white dark:bg-[#1f1f1d] rounded-2xl sm:rounded-3xl shadow-2xl border border-stone-200 dark:border-stone-800 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 sm:px-6 sm:py-4 border-b border-stone-200/80 dark:border-stone-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-400 text-stone-950 flex items-center justify-center shadow-xs shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                Interactive Component Creator
              </h3>
              <p className="text-[11px] sm:text-xs text-stone-500 dark:text-stone-400 truncate">
                Generate and embed live UI widgets, checklists, diagrams, and tools
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 min-w-[32px] min-h-[32px] flex items-center justify-center rounded-xl hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 transition-colors cursor-pointer shrink-0 ml-2"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mobile Horizontal Category Strip (Fast thumb carousel on mobile) */}
        <div className="md:hidden flex items-center gap-1.5 overflow-x-auto no-scrollbar p-2.5 border-b border-stone-200/80 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-900/40 shrink-0">
          {TEMPLATES.map(item => {
            const Icon = item.icon;
            const isSelected = selectedCategory === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedCategory(item.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-amber-400 text-stone-950 font-bold shadow-xs'
                    : 'bg-white dark:bg-stone-800 text-stone-600 dark:text-stone-300 border border-stone-200/60 dark:border-stone-700/60'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.name.replace('Interactive ', '')}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-stone-200/80 dark:divide-stone-800">
          {/* Left: Template Catalog (Desktop only) */}
          <div className="hidden md:block md:col-span-4 p-4 space-y-1.5 overflow-y-auto max-h-[60vh]">
            <p className="text-[11px] font-semibold text-stone-400 dark:text-stone-500 uppercase tracking-wider px-2 mb-2">
              Available Components ({TEMPLATES.length})
            </p>
            {TEMPLATES.map(item => {
              const Icon = item.icon;
              const isSelected = selectedCategory === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedCategory(item.id)}
                  className={`w-full text-left p-2.5 rounded-2xl transition-all cursor-pointer flex items-start gap-2.5 border ${
                    isSelected
                      ? 'bg-amber-400/15 dark:bg-amber-400/10 border-amber-400 shadow-2xs'
                      : 'border-transparent hover:bg-stone-100 dark:hover:bg-stone-800/60'
                  }`}
                >
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                      isSelected
                        ? 'bg-amber-400 text-stone-950 font-bold'
                        : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                        {item.name}
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 line-clamp-1 mt-0.5">
                      {item.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Live Interactive Preview */}
          <div className="md:col-span-8 p-3 sm:p-5 flex flex-col justify-between overflow-y-auto max-h-[70dvh] md:max-h-[60vh]">
            <div>
              <div className="flex items-center justify-between mb-2.5 sm:mb-3">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-700 dark:text-amber-300 font-semibold uppercase">
                    {activeTemplate.badge}
                  </span>
                  <h4 className="text-xs sm:text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                    {activeTemplate.name}
                  </h4>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-stone-400 shrink-0">
                  <Eye className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Live Sandbox Preview</span>
                </div>
              </div>

              {/* Render live widget preview */}
              <div className="bg-stone-50/50 dark:bg-stone-900/30 p-2 rounded-2xl border border-stone-200/60 dark:border-stone-800/80 overflow-x-auto">
                <InteractiveWidget data={activeTemplate.sampleWidget} />
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="pt-3 sm:pt-4 mt-3 sm:mt-4 border-t border-stone-200/80 dark:border-stone-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
              <div className="text-xs text-stone-500 max-w-sm truncate hidden md:block">
                Prompt: "{activeTemplate.defaultPrompt}"
              </div>
              <div className="flex items-center gap-2 justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 sm:flex-initial px-4 py-2.5 sm:py-1.5 rounded-xl border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 text-xs font-medium hover:bg-stone-100 dark:hover:bg-stone-800 active:scale-98 transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleInsert}
                  className="flex-2 sm:flex-initial px-4 py-2.5 sm:py-1.5 rounded-xl bg-amber-400 text-stone-950 text-xs font-bold hover:bg-amber-300 active:scale-98 transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-xs min-h-[40px] sm:min-h-0"
                >
                  <span>Insert Prompt</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
