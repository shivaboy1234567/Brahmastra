import React, { useState, useEffect } from 'react';
import {
  Calculator,
  BarChart3,
  Sliders,
  Send,
  Check,
  ChevronRight,
  TrendingUp,
  ArrowRight,
  Play,
  Pause,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Copy,
  Table as TableIcon,
  CheckSquare,
  Search,
  ArrowUpDown,
  Info,
  Network,
  Sparkles,
} from 'lucide-react';
import { evaluateSafeFormula } from '../lib/safeFormula.ts';

export interface WidgetProps {
  data: any;
  onSendMessage?: (message: string) => void;
}

export const InteractiveWidget: React.FC<WidgetProps> = ({ data, onSendMessage }) => {
  if (!data || typeof data !== 'object') {
    return null;
  }

  const rawType = String(data.type || data.widgetType || '').toLowerCase();

  switch (rawType) {
    case 'checklist':
    case 'tasks':
    case 'todo':
      return <ChecklistWidget data={data} onSendMessage={onSendMessage} />;

    case 'diagram':
    case 'architecture':
    case 'lifecycle':
    case 'request_lifecycle':
      return <InteractiveDiagramWidget data={data} onSendMessage={onSendMessage} />;

    case 'progressive':
    case 'how_it_works':
    case 'live_explanation':
    case 'stepper':
      return <ProgressiveResponseWidget data={data} onSendMessage={onSendMessage} />;

    case 'table':
    case 'table_diagram':
    case 'grid':
      return <TableDiagramWidget data={data} onSendMessage={onSendMessage} />;

    case 'svg':
    case 'architecture_sketch':
      return <SvgWidget data={data} />;

    case 'chart':
      return <ChartWidget data={data} />;

    case 'calculator':
      return <CalculatorWidget data={data} onSendMessage={onSendMessage} />;

    case 'form':
      return <FormWidget data={data} onSendMessage={onSendMessage} />;

    case 'buttons':
    case 'question':
    case 'choice':
      return <ButtonsWidget data={data} onSendMessage={onSendMessage} />;

    default:
      // If it looks like a diagram with steps
      if (Array.isArray(data.steps) && data.steps.length > 0) {
        return <InteractiveDiagramWidget data={data} onSendMessage={onSendMessage} />;
      }
      // If it looks like a checklist with items containing checked/done
      if (Array.isArray(data.items) && data.items.some((i: any) => 'done' in i || 'checked' in i)) {
        return <ChecklistWidget data={data} onSendMessage={onSendMessage} />;
      }
      // If it looks like a table with columns and rows
      if (Array.isArray(data.columns) && Array.isArray(data.rows)) {
        return <TableDiagramWidget data={data} onSendMessage={onSendMessage} />;
      }
      return null;
  }
};

/* =========================================================================
   1. Interactive Task Checklist Widget
   ========================================================================= */
interface TaskItem {
  id?: string;
  text: string;
  done: boolean;
  tag?: string;
}

const ChecklistWidget: React.FC<{ data: any; onSendMessage?: (msg: string) => void }> = ({
  data,
  onSendMessage,
}) => {
  const initialItems: TaskItem[] = (
    Array.isArray(data.items)
      ? data.items.map((item: any, idx: number) => ({
          id: item.id || `task_${idx}`,
          text:
            typeof item === 'string'
              ? item
              : item.text || item.label || item.title || item.task || 'Task',
          done: Boolean(item.done ?? item.checked ?? item.completed ?? false),
          tag: item.tag || item.priority,
        }))
      : [
          { id: '1', text: 'Define system architecture & data contracts', done: true, tag: 'Architecture' },
          { id: '2', text: 'Implement interactive UI widgets & parsers', done: true, tag: 'Frontend' },
          { id: '3', text: 'Verify first-token connection watchdog', done: true, tag: 'Backend' },
          { id: '4', text: 'Deploy model diagnostics probe suite', done: false, tag: 'Testing' },
          { id: '5', text: 'Conduct performance & end-to-end stress run', done: false, tag: 'Release' },
        ]
  );

  const [items, setItems] = useState<TaskItem[]>(initialItems);
  const [filter, setFilter] = useState<'all' | 'pending' | 'completed'>('all');
  const [newTaskText, setNewTaskText] = useState('');

  const completedCount = items.filter(i => i.done).length;
  const progressPercent = items.length > 0 ? Math.round((completedCount / items.length) * 100) : 0;

  const toggleTask = (id: string) => {
    setItems(prev =>
      prev.map(item => (item.id === id ? { ...item, done: !item.done } : item))
    );
  };

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskText.trim()) return;
    setItems(prev => [
      ...prev,
      { id: `custom_${Date.now()}`, text: newTaskText.trim(), done: false },
    ]);
    setNewTaskText('');
  };

  const filteredItems = items.filter(item => {
    if (filter === 'pending') return !item.done;
    if (filter === 'completed') return item.done;
    return true;
  });

  return (
    <div className="my-4 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white/95 dark:bg-[#1c1c1a] p-4 shadow-xs">
      <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-stone-800/80 mb-3">
        <div className="flex items-center gap-2">
          <CheckSquare className="w-4 h-4 text-amber-500 dark:text-amber-400" />
          <h4 className="text-xs font-semibold text-stone-900 dark:text-stone-100">
            {data.title || 'Interactive Task Checklist'}
          </h4>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-mono text-stone-500 dark:text-stone-400">
            {completedCount}/{items.length} completed ({progressPercent}%)
          </span>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="w-full bg-stone-100 dark:bg-stone-800 rounded-full h-1.5 mb-3 overflow-hidden">
        <div
          className="bg-amber-400 h-1.5 rounded-full transition-all duration-300"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-1">
          {(['all', 'pending', 'completed'] as const).map(tab => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-2 py-0.5 rounded-md text-[10px] font-medium transition-colors capitalize cursor-pointer ${
                filter === tab
                  ? 'bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900'
                  : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* Tasks List */}
      <div className="space-y-1.5 mb-3 max-h-60 overflow-y-auto pr-1">
        {filteredItems.map((item, idx) => (
          <div
            key={item.id || idx}
            onClick={() => toggleTask(item.id || `task_${idx}`)}
            className={`flex items-start gap-2.5 p-2 rounded-xl transition-all cursor-pointer border ${
              item.done
                ? 'bg-amber-50/40 dark:bg-amber-950/20 border-amber-200/50 dark:border-amber-900/30 text-stone-500 dark:text-stone-400'
                : 'bg-stone-50/70 dark:bg-stone-900/60 border-stone-200/60 dark:border-stone-800 hover:border-amber-400/80 text-stone-800 dark:text-stone-200'
            }`}
          >
            <span
              className={`w-4 h-4 mt-0.5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                item.done
                  ? 'bg-amber-400 border-amber-400 text-stone-950'
                  : 'border-stone-400 dark:border-stone-600'
              }`}
            >
              {item.done && <Check className="w-3 h-3 stroke-[3]" />}
            </span>
            <div className="flex-1 min-w-0 text-xs">
              <span className={item.done ? 'line-through text-stone-400 dark:text-stone-500' : ''}>
                {item.text}
              </span>
            </div>
            {item.tag && (
              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-stone-200/70 dark:bg-stone-800 text-stone-600 dark:text-stone-400 shrink-0">
                {item.tag}
              </span>
            )}
          </div>
        ))}
      </div>

      {/* Add Item Row */}
      <form onSubmit={handleAddTask} className="flex items-center gap-1.5 pt-2 border-t border-stone-100 dark:border-stone-800">
        <input
          type="text"
          value={newTaskText}
          onChange={e => setNewTaskText(e.target.value)}
          placeholder="Add a new checklist item..."
          className="flex-1 px-2.5 py-1 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-hidden"
        />
        <button
          type="submit"
          className="px-2.5 py-1 text-xs font-medium rounded-lg bg-stone-800 dark:bg-stone-200 text-white dark:text-stone-900 hover:bg-stone-900 dark:hover:bg-white transition-colors cursor-pointer"
        >
          Add
        </button>
        {onSendMessage && (
          <button
            type="button"
            onClick={() =>
              onSendMessage(
                `Checklist update: ${completedCount}/${items.length} tasks completed (${progressPercent}%). Remaining: ${items
                  .filter(i => !i.done)
                  .map(i => i.text)
                  .join('; ')}`
              )
            }
            className="px-2.5 py-1 text-xs font-medium rounded-lg bg-amber-400 text-stone-950 hover:bg-amber-300 transition-colors cursor-pointer"
          >
            Send Status
          </button>
        )}
      </form>
    </div>
  );
};

/* =========================================================================
   2. Interactive Diagram – Request Lifecycle Explorer
   ========================================================================= */
interface LifecycleNode {
  id?: string;
  title: string;
  desc: string;
  tech?: string;
  latency?: string;
  status?: string;
  icon?: string;
}

const InteractiveDiagramWidget: React.FC<{ data: any; onSendMessage?: (msg: string) => void }> = ({
  data,
  onSendMessage,
}) => {
  const defaultSteps: LifecycleNode[] = [
    {
      id: 'client',
      title: '1. Client Composer',
      desc: 'User dispatches query with effort level & live web search options via client UI.',
      tech: 'React / Vite SPA',
      latency: '~2ms',
      status: 'Active',
    },
    {
      id: 'gateway',
      title: '2. Node.js Proxy',
      desc: 'Validates API keys, performs live Serper/Brave search synthesis, and applies system guardrails.',
      tech: 'Express.js Backend',
      latency: '~15ms',
      status: 'Verified',
    },
    {
      id: 'nim',
      title: '3. NVIDIA NIM Inference',
      desc: 'Selected LLM processes conversation history on NVIDIA TensorRT-LLM cluster with FP8 acceleration.',
      tech: 'NVIDIA NIM Cluster',
      latency: '~280ms (TTFT)',
      status: 'Streaming',
    },
    {
      id: 'parser',
      title: '4. Interactive UI Parser',
      desc: 'Streaming tokens are parsed for markdown, SVG vector graphics, and live interactive widget blocks.',
      tech: 'Brahmāstra Widget Engine',
      latency: '~1ms',
      status: 'Rendered',
    },
  ];

  const rawSteps = Array.isArray(data.steps) ? data.steps : Array.isArray(data.nodes) ? data.nodes : defaultSteps;
  const steps: LifecycleNode[] = rawSteps.map((s: any, idx: number) => ({
    id: s.id || `node_${idx}`,
    title: s.title || s.name || s.action || s.label || `Node ${idx + 1}`,
    desc: s.desc || s.description || s.details || s.detail || s.role || '',
    tech: s.tech || s.technology || s.component || (s.from && s.to ? `${s.from} → ${s.to}` : undefined),
    latency: s.latency || s.timing,
    status: s.status || 'Active',
  }));

  const [activeIdx, setActiveIdx] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  useEffect(() => {
    if (!isPlaying) return;
    const interval = setInterval(() => {
      setActiveIdx(prev => (prev + 1) % steps.length);
    }, 2500);
    return () => clearInterval(interval);
  }, [isPlaying, steps.length]);

  const activeNode = steps[activeIdx] || steps[0];

  return (
    <div className="my-4 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white/95 dark:bg-[#1c1c1a] p-4 shadow-xs">
      <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-stone-800/80 mb-3">
        <div className="flex items-center gap-2">
          <Network className="w-4 h-4 text-amber-500 dark:text-amber-400" />
          <h4 className="text-xs font-semibold text-stone-900 dark:text-stone-100">
            {data.title || 'Interactive Request Lifecycle Explorer'}
          </h4>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsPlaying(prev => !prev)}
            className="flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-200 cursor-pointer"
          >
            {isPlaying ? <Pause className="w-3 h-3 text-amber-500" /> : <Play className="w-3 h-3 text-emerald-500" />}
            <span>{isPlaying ? 'Pause' : 'Auto Play'}</span>
          </button>
        </div>
      </div>

      {/* Visual Pipeline Nodes */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
        {steps.map((step, idx) => {
          const isActive = activeIdx === idx;
          return (
            <div
              key={step.id || idx}
              onClick={() => {
                setActiveIdx(idx);
                setIsPlaying(false);
              }}
              className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer relative ${
                isActive
                  ? 'bg-amber-400/15 dark:bg-amber-400/10 border-amber-400 shadow-2xs ring-1 ring-amber-400/40'
                  : 'bg-stone-50/70 dark:bg-stone-900/60 border-stone-200/60 dark:border-stone-800 hover:border-stone-400 dark:hover:border-stone-600'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10px] font-mono text-stone-400 dark:text-stone-500">
                  Step 0{idx + 1}
                </span>
                {isActive && (
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
                )}
              </div>
              <p className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                {step.title}
              </p>
              {step.tech && (
                <p className="text-[10px] font-mono text-stone-500 dark:text-stone-400 truncate mt-0.5">
                  {step.tech}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Node Inspector Card */}
      {activeNode && (
        <div className="bg-stone-50 dark:bg-stone-900/80 rounded-xl p-3 border border-stone-200/60 dark:border-stone-800 text-xs">
          <div className="flex items-center justify-between mb-1.5">
            <div className="flex items-center gap-2">
              <span className="px-1.5 py-0.5 rounded bg-amber-400 text-stone-950 font-bold text-[10px]">
                Stage {activeIdx + 1} of {steps.length}
              </span>
              <span className="font-semibold text-stone-900 dark:text-stone-100">
                {activeNode.title}
              </span>
            </div>
            {activeNode.latency && (
              <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded">
                ⚡ {activeNode.latency}
              </span>
            )}
          </div>
          <p className="text-stone-600 dark:text-stone-300 leading-relaxed mb-2">
            {activeNode.desc}
          </p>
          <div className="flex items-center justify-between pt-2 border-t border-stone-200/60 dark:border-stone-800 text-[11px] text-stone-500">
            <span>Click any node above to inspect its lifecycle metrics</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={activeIdx === 0}
                onClick={() => setActiveIdx(p => Math.max(0, p - 1))}
                className="px-2 py-0.5 rounded border border-stone-300 dark:border-stone-700 disabled:opacity-30 hover:bg-stone-200 dark:hover:bg-stone-800 cursor-pointer"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={activeIdx === steps.length - 1}
                onClick={() => setActiveIdx(p => Math.min(steps.length - 1, p + 1))}
                className="px-2 py-0.5 rounded border border-stone-300 dark:border-stone-700 disabled:opacity-30 hover:bg-stone-200 dark:hover:bg-stone-800 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* =========================================================================
   3. Progressive Responses – How It Works (Live Explanation)
   ========================================================================= */
interface ProgressiveStep {
  title: string;
  explanation?: string;
  content?: string;
  codeSnippet?: string;
  keyTakeaway?: string;
}

const ProgressiveResponseWidget: React.FC<{ data: any; onSendMessage?: (msg: string) => void }> = ({
  data,
}) => {
  const steps: ProgressiveStep[] = Array.isArray(data.steps) && data.steps.length > 0
    ? data.steps
    : [
        {
          title: 'Step 1: Input Ingestion & Tokenization',
          explanation: 'The user prompt is encoded into numerical subword tokens and passed with system prompts into attention layers.',
          keyTakeaway: 'Tokens preserve semantic density across multilingual vocabularies.',
        },
        {
          title: 'Step 2: Key-Value (KV) Cache Memory Allocation',
          explanation: 'Prior token activations are cached in GPU HBM to avoid quadratic compute re-evaluation during autoregression.',
          keyTakeaway: 'PagedAttention or flash decoding prevents out-of-memory overhead.',
        },
        {
          title: 'Step 3: MoE Routing & Feed-Forward Dispatch',
          explanation: 'A top-k gating network dynamically routes token representations to specialized expert subnetworks.',
          keyTakeaway: 'Only a fraction of parameters are active per token, accelerating throughput.',
        },
        {
          title: 'Step 4: Token Generation & Streaming SSE',
          explanation: 'Logits are sampled with temperature/top-p and pushed over Server-Sent Events to Brahmāstra in real time.',
          keyTakeaway: 'First token begins rendering within hundreds of milliseconds.',
        },
      ];

  const [currentStep, setCurrentStep] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = setInterval(() => {
      setCurrentStep(prev => {
        if (prev >= steps.length - 1) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 3000);
    return () => clearInterval(timer);
  }, [isPlaying, steps.length]);

  const active = steps[currentStep] || steps[0];

  return (
    <div className="my-4 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white/95 dark:bg-[#1c1c1a] p-4 shadow-xs">
      <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-stone-800/80 mb-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-amber-500 dark:text-amber-400" />
          <h4 className="text-xs font-semibold text-stone-900 dark:text-stone-100">
            {data.title || 'Live Explanation: How It Works'}
          </h4>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsPlaying(prev => !prev)}
            className="flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-medium bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-200 cursor-pointer"
          >
            {isPlaying ? <Pause className="w-3 h-3 text-amber-500" /> : <Play className="w-3 h-3 text-emerald-500" />}
            <span>{isPlaying ? 'Pause' : 'Play Simulation'}</span>
          </button>
        </div>
      </div>

      {/* Step Indicators */}
      <div className="flex items-center gap-1 mb-3">
        {steps.map((_, idx) => (
          <div
            key={idx}
            onClick={() => {
              setCurrentStep(idx);
              setIsPlaying(false);
            }}
            className={`h-1.5 flex-1 rounded-full cursor-pointer transition-all ${
              idx <= currentStep ? 'bg-amber-400' : 'bg-stone-200 dark:bg-stone-800'
            }`}
          />
        ))}
      </div>

      {/* Active Step Content */}
      <div className="bg-stone-50 dark:bg-stone-900/60 p-3.5 rounded-xl border border-stone-200/60 dark:border-stone-800">
        <div className="flex items-center justify-between mb-2">
          <h5 className="text-xs font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 flex items-center justify-center text-[10px] font-bold">
              {currentStep + 1}
            </span>
            <span>{active.title}</span>
          </h5>
          <span className="text-[10px] font-mono text-stone-400">
            {currentStep + 1} / {steps.length}
          </span>
        </div>

        <p className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed mb-3">
          {active.explanation || active.content || ''}
        </p>

        {active.keyTakeaway && (
          <div className="flex items-start gap-2 p-2 rounded-lg bg-amber-400/10 dark:bg-amber-400/5 border border-amber-400/20 text-[11px] text-amber-900 dark:text-amber-200">
            <Info className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <span>
              <strong>Key takeaway:</strong> {active.keyTakeaway}
            </span>
          </div>
        )}

        {/* Navigation buttons */}
        <div className="flex items-center justify-between pt-3 mt-3 border-t border-stone-200/60 dark:border-stone-800 text-xs">
          <button
            type="button"
            disabled={currentStep === 0}
            onClick={() => {
              setCurrentStep(p => Math.max(0, p - 1));
              setIsPlaying(false);
            }}
            className="px-2.5 py-1 rounded border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300 disabled:opacity-30 hover:bg-stone-200 dark:hover:bg-stone-800 cursor-pointer"
          >
            Previous
          </button>
          <div className="flex items-center gap-2">
            {currentStep === steps.length - 1 ? (
              <button
                type="button"
                onClick={() => {
                  setCurrentStep(0);
                  setIsPlaying(false);
                }}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-stone-800 dark:bg-stone-200 text-white dark:text-stone-900 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Restart</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setCurrentStep(p => Math.min(steps.length - 1, p + 1));
                  setIsPlaying(false);
                }}
                className="flex items-center gap-1 px-3 py-1 rounded bg-amber-400 text-stone-950 font-semibold hover:bg-amber-300 cursor-pointer"
              >
                <span>Next Step</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/* =========================================================================
   4. Table Diagram & Interactive Data Grid Widget
   ========================================================================= */
const TableDiagramWidget: React.FC<{ data: any; onSendMessage?: (msg: string) => void }> = ({
  data,
}) => {
  const columns: Array<{ key: string; label: string; align?: 'left' | 'center' | 'right' }> =
    Array.isArray(data.columns)
      ? data.columns.map((col: any) =>
          typeof col === 'string'
            ? { key: col.toLowerCase().replace(/\s+/g, '_'), label: col }
            : { key: col.key || col.id, label: col.label || col.name, align: col.align }
        )
      : [
          { key: 'model', label: 'Model Architecture' },
          { key: 'type', label: 'Paradigm' },
          { key: 'context', label: 'Context Window' },
          { key: 'ttft', label: 'TTFT Latency' },
          { key: 'recommended', label: 'Best Use Case' },
        ];

  const rawRows = Array.isArray(data.rows) ? data.rows : [];
  const normalizedRows: Array<Record<string, any>> = rawRows.map((r: any) => {
    if (Array.isArray(r)) {
      const obj: Record<string, any> = {};
      columns.forEach((col, idx) => {
        obj[col.key] = r[idx] !== undefined ? r[idx] : '';
      });
      return obj;
    }
    if (typeof r === 'object' && r !== null) {
      return r;
    }
    return {};
  });

  const initialRows = normalizedRows.length > 0 ? normalizedRows : [
    { model: 'OpenAI GPT-OSS 20B', type: 'MoE Reasoning', context: '128k', ttft: '140ms', recommended: 'Real-time coding & math' },
    { model: 'NVIDIA Nemotron 3.5 30B', type: 'Dense Lightning', context: '64k', ttft: '85ms', recommended: 'Low-latency conversational QA' },
    { model: 'Moonshot AI Kimi K3', type: 'Multimodal Agent', context: '256k', ttft: '210ms', recommended: 'Document analysis & research' },
    { model: 'Z-AI GLM 5.3 Flash', type: 'Bilingual Flash', context: '128k', ttft: '110ms', recommended: 'Enterprise workflow automation' },
    { model: 'Meta Llama 3.2 90B Vision', type: 'Multimodal Vision', context: '128k', ttft: '320ms', recommended: 'Diagram & image comprehension' },
  ];

  const [rows] = useState<Array<Record<string, any>>>(initialRows);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortAsc, setSortAsc] = useState<boolean>(true);
  const [copied, setCopied] = useState(false);

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortAsc(prev => !prev);
    } else {
      setSortKey(key);
      setSortAsc(true);
    }
  };

  const filteredRows = rows
    .filter(row => {
      if (!searchTerm.trim()) return true;
      return Object.values(row).some(val =>
        String(val).toLowerCase().includes(searchTerm.toLowerCase())
      );
    })
    .sort((a, b) => {
      if (!sortKey) return 0;
      const valA = String(a[sortKey] || '');
      const valB = String(b[sortKey] || '');
      return sortAsc ? valA.localeCompare(valB) : valB.localeCompare(valA);
    });

  const exportAsCsv = () => {
    const header = columns.map(c => `"${c.label}"`).join(',');
    const body = filteredRows
      .map(r => columns.map(c => `"${r[c.key] || ''}"`).join(','))
      .join('\n');
    const csvContent = `${header}\n${body}`;

    navigator.clipboard.writeText(csvContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="my-4 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white/95 dark:bg-[#1c1c1a] p-4 shadow-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-stone-100 dark:border-stone-800/80 mb-3 gap-2">
        <div className="flex items-center gap-2">
          <TableIcon className="w-4 h-4 text-amber-500 dark:text-amber-400" />
          <h4 className="text-xs font-semibold text-stone-900 dark:text-stone-100">
            {data.title || 'Interactive Comparison & Table Diagram'}
          </h4>
        </div>
        <div className="flex items-center gap-2">
          {/* Quick search in table */}
          <div className="relative">
            <Search className="w-3 h-3 absolute left-2 top-2 text-stone-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder="Search table..."
              className="pl-6 pr-2 py-1 text-[11px] rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-hidden w-28 sm:w-36"
            />
          </div>
          <button
            type="button"
            onClick={exportAsCsv}
            className="flex items-center gap-1 px-2 py-1 text-[11px] rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300 transition-colors cursor-pointer"
            title="Copy as CSV"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? 'Copied' : 'CSV'}</span>
          </button>
        </div>
      </div>

      {/* Table Container */}
      <div className="overflow-x-auto rounded-xl border border-stone-200/70 dark:border-stone-800">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="bg-stone-100/80 dark:bg-stone-800/80 border-b border-stone-200/80 dark:border-stone-700/80">
              {columns.map(col => (
                <th
                  key={col.key}
                  onClick={() => handleSort(col.key)}
                  className="px-3 py-2 text-[11px] font-semibold text-stone-700 dark:text-stone-300 cursor-pointer select-none hover:bg-stone-200/50 dark:hover:bg-stone-700/50 transition-colors"
                >
                  <div className="flex items-center gap-1">
                    <span>{col.label}</span>
                    <ArrowUpDown className="w-2.5 h-2.5 text-stone-400" />
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100 dark:divide-stone-800/60">
            {filteredRows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-3 py-4 text-center text-stone-400">
                  No matching entries found.
                </td>
              </tr>
            ) : (
              filteredRows.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  className="hover:bg-amber-400/5 dark:hover:bg-amber-400/5 transition-colors"
                >
                  {columns.map(col => (
                    <td key={col.key} className="px-3 py-2 text-stone-800 dark:text-stone-200">
                      {row[col.key] !== undefined ? String(row[col.key]) : '—'}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between pt-2 mt-1 text-[10px] text-stone-400 font-mono">
        <span>Showing {filteredRows.length} of {rows.length} records</span>
        <span>Click column headers to sort</span>
      </div>
    </div>
  );
};

/* =========================================================================
   5. Safe SVG Graphics Renderer with Zoom & Copy
   ========================================================================= */
const SvgWidget: React.FC<{ data: any }> = ({ data }) => {
  const content = typeof data.content === 'string' ? data.content : data.svg || '';
  const [zoom, setZoom] = useState<number>(1);
  const [copied, setCopied] = useState<boolean>(false);

  // Basic SVG safety sanitize
  const sanitized = content
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/on\w+="[^"]*"/gi, '');

  const handleCopySvg = () => {
    navigator.clipboard.writeText(sanitized);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="my-4 p-4 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white/95 dark:bg-[#1c1c1a] shadow-xs">
      <div className="flex items-center justify-between pb-2.5 border-b border-stone-100 dark:border-stone-800/80 mb-3">
        <h4 className="text-xs font-semibold text-stone-900 dark:text-stone-100">
          {data.title || 'SVG Architecture & Schematic Sketch'}
        </h4>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom(z => Math.max(0.6, z - 0.2))}
            className="p-1 rounded text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            title="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-[10px] font-mono text-stone-400 w-8 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom(z => Math.min(2.0, z + 0.2))}
            className="p-1 rounded text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            title="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleCopySvg}
            className="p-1 ml-1 rounded text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            title="Copy SVG XML"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      <div className="w-full flex items-center justify-center p-3 bg-stone-50/80 dark:bg-stone-900/60 rounded-xl overflow-x-auto border border-stone-200/50 dark:border-stone-800">
        <div
          style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
          className="transition-transform duration-200 max-w-full flex items-center justify-center [&_svg]:max-w-full [&_svg]:h-auto"
          dangerouslySetInnerHTML={{ __html: sanitized }}
        />
      </div>
    </div>
  );
};

/* =========================================================================
   6. Interactive Chart Widget
   ========================================================================= */
const CHART_COLORS = ['#FDE047', '#38BDF8', '#34D399', '#F472B6', '#A78BFA', '#FB923C'];

const ChartWidget: React.FC<{ data: any }> = ({ data }) => {
  const chartType = data.variant || data.chartType || 'bar';
  const title = data.title || 'Interactive Data Chart';
  const rawItems = Array.isArray(data.items)
    ? data.items
    : Array.isArray(data.data)
    ? data.data
    : null;
  const items: Array<{ label: string; value: number; color?: string }> = rawItems
    ? rawItems.map((entry: any, idx: number) => ({
        label: String(entry.label || entry.name || `Item ${idx + 1}`),
        value: Number(entry.value) || 0,
        color: entry.color,
      }))
    : [
        { label: 'Q1', value: 45 },
        { label: 'Q2', value: 78 },
        { label: 'Q3', value: 62 },
        { label: 'Q4', value: 94 },
      ];

  const [activeItem, setActiveItem] = useState<number | null>(null);
  const maxValue = Math.max(...items.map(i => i.value), 1);

  return (
    <div className="my-4 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white/95 dark:bg-[#1c1c1a] p-4 shadow-xs">
      <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-stone-800/80 mb-3">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-amber-500 dark:text-amber-400" />
          <h4 className="text-xs font-semibold text-stone-900 dark:text-stone-100">
            {title}
          </h4>
        </div>
        <span className="text-[10px] font-mono text-stone-400 capitalize">
          {chartType} chart
        </span>
      </div>

      {chartType === 'donut' || chartType === 'pie' ? (
        <div className="flex flex-col sm:flex-row items-center justify-around gap-4 py-2">
          <div className="relative w-28 h-28 shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 36 36" className="w-full h-full -rotate-90">
              {(() => {
                const total = items.reduce((acc, cur) => acc + cur.value, 0) || 1;
                let accumulatedPercent = 0;

                return items.map((item, idx) => {
                  const percent = (item.value / total) * 100;
                  const strokeDasharray = `${percent} ${100 - percent}`;
                  const strokeDashoffset = -accumulatedPercent;
                  accumulatedPercent += percent;
                  const isHovered = activeItem === idx;

                  return (
                    <circle
                      key={idx}
                      cx="18"
                      cy="18"
                      r="15.9155"
                      fill="transparent"
                      stroke={item.color || CHART_COLORS[idx % CHART_COLORS.length]}
                      strokeWidth={isHovered ? 4.5 : 3.5}
                      strokeDasharray={strokeDasharray}
                      strokeDashoffset={strokeDashoffset}
                      className="transition-all duration-200 cursor-pointer"
                      onMouseEnter={() => setActiveItem(idx)}
                      onMouseLeave={() => setActiveItem(null)}
                    />
                  );
                });
              })()}
            </svg>
            <div className="absolute text-center pointer-events-none">
              <span className="text-xs font-mono font-bold text-stone-800 dark:text-stone-200">
                {activeItem !== null ? `${items[activeItem].value}` : `${items.reduce((a, b) => a + b.value, 0)}`}
              </span>
              <p className="text-[9px] text-stone-400 leading-none">
                {activeItem !== null ? items[activeItem].label : 'Total'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 w-full max-w-xs">
            {items.map((item, idx) => {
              return (
                <div
                  key={idx}
                  onMouseEnter={() => setActiveItem(idx)}
                  onMouseLeave={() => setActiveItem(null)}
                  className={`flex items-center justify-between text-xs p-1 rounded-md transition-colors cursor-pointer ${
                    activeItem === idx ? 'bg-stone-100 dark:bg-stone-800' : ''
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: item.color || CHART_COLORS[idx % CHART_COLORS.length] }}
                    />
                    <span className="truncate text-stone-700 dark:text-stone-300 text-[11px]">
                      {item.label}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] font-semibold text-stone-900 dark:text-stone-100 ml-2">
                    {item.value}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-2 pt-2">
          <div className="h-32 flex items-end gap-2 sm:gap-3 px-2 pt-4 pb-2 border-b border-stone-200 dark:border-stone-800">
            {items.map((item, idx) => {
              const heightPercent = Math.max(6, Math.round((item.value / maxValue) * 100));
              const isHovered = activeItem === idx;

              return (
                <div
                  key={idx}
                  className="flex-1 flex flex-col items-center h-full justify-end group cursor-pointer relative"
                  onMouseEnter={() => setActiveItem(idx)}
                  onMouseLeave={() => setActiveItem(null)}
                >
                  {isHovered && (
                    <div className="absolute -top-7 z-10 px-2 py-0.5 rounded bg-stone-900 text-stone-100 text-[10px] font-mono whitespace-nowrap shadow-md pointer-events-none">
                      {item.label}: {item.value}
                    </div>
                  )}
                  <div
                    style={{ height: `${heightPercent}%` }}
                    className={`w-full rounded-t-md transition-all duration-200 ${
                      isHovered
                        ? 'bg-amber-400'
                        : 'bg-stone-300 dark:bg-stone-700 hover:bg-amber-400/80'
                    }`}
                  />
                </div>
              );
            })}
          </div>

          <div className="flex justify-between gap-2 px-2 text-[10px] text-stone-500 dark:text-stone-400 font-mono">
            {items.map((item, idx) => (
              <div key={idx} className="flex-1 text-center truncate" title={item.label}>
                {item.label}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

/* =========================================================================
   7. Calculators and Mini-Tools
   ========================================================================= */
const CalculatorWidget: React.FC<{ data: any; onSendMessage?: (msg: string) => void }> = ({
  data,
  onSendMessage,
}) => {
  if (typeof data.formula === 'string' && Array.isArray(data.inputs) && data.inputs.length > 0) {
    return <FormulaCalculator data={data} onSendMessage={onSendMessage} />;
  }

  const variant = data.variant || 'split_bill';

  if (variant === 'loan') {
    return <LoanCalculator data={data} onSendMessage={onSendMessage} />;
  }

  if (variant === 'compound_interest') {
    return <CompoundInterestCalculator data={data} onSendMessage={onSendMessage} />;
  }

  return <BillSplitCalculator data={data} onSendMessage={onSendMessage} />;
};

interface FormulaInputDef {
  name: string;
  label?: string;
  min?: number;
  max?: number;
  default?: number;
  step?: number;
}

const FormulaCalculator: React.FC<{ data: any; onSendMessage?: (msg: string) => void }> = ({
  data,
  onSendMessage,
}) => {
  const inputs: FormulaInputDef[] = (data.inputs as any[])
    .filter(inp => inp && typeof inp.name === 'string')
    .map(inp => ({
      name: inp.name,
      label: inp.label || inp.name,
      min: Number.isFinite(Number(inp.min)) ? Number(inp.min) : 0,
      max: Number.isFinite(Number(inp.max)) ? Number(inp.max) : 100,
      default: Number.isFinite(Number(inp.default)) ? Number(inp.default) : 0,
      step: Number.isFinite(Number(inp.step)) && Number(inp.step) > 0 ? Number(inp.step) : 1,
    }));

  const [values, setValues] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    for (const inp of inputs) {
      init[inp.name] = inp.default ?? inp.min ?? 0;
    }
    return init;
  });

  const computed = evaluateSafeFormula(data.formula, values);
  const formattedResult =
    computed !== null
      ? computed.toLocaleString(undefined, { maximumFractionDigits: 2 })
      : 'N/A';
  const outputPrefix = typeof data.outputPrefix === 'string' ? data.outputPrefix : '';
  const outputSuffix = typeof data.outputSuffix === 'string' ? data.outputSuffix : '';

  return (
    <div className="my-4 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white/95 dark:bg-[#1c1c1a] p-4 shadow-xs">
      <div className="flex items-center justify-between pb-2.5 border-b border-stone-100 dark:border-stone-800/80 mb-3">
        <div className="flex items-center gap-2">
          <Calculator className="w-4 h-4 text-amber-500 dark:text-amber-400" />
          <h4 className="text-xs font-semibold text-stone-900 dark:text-stone-100">
            {data.title || 'Interactive Calculator'}
          </h4>
        </div>
        <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded">
          {outputPrefix}{formattedResult}{outputSuffix}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4 text-xs">
        {inputs.map(inp => {
          const currentVal = values[inp.name] ?? inp.default ?? 0;
          return (
            <div key={inp.name}>
              <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400 mb-1">
                <span>{inp.label}</span>
                <span className="font-mono text-stone-900 dark:text-stone-100 font-medium">
                  {currentVal.toLocaleString()}
                </span>
              </div>
              <input
                type="range"
                min={inp.min}
                max={inp.max}
                step={inp.step}
                value={currentVal}
                onChange={e =>
                  setValues(prev => ({ ...prev, [inp.name]: Number(e.target.value) }))
                }
                className="w-full accent-amber-400 cursor-pointer"
              />
            </div>
          );
        })}
      </div>

      <div className="bg-stone-50 dark:bg-stone-800/60 rounded-lg p-2.5 flex items-center justify-between text-xs font-mono">
        <span className="text-[11px] text-stone-500 dark:text-stone-400">Result</span>
        <span className="font-bold text-emerald-600 dark:text-emerald-400 text-sm">
          {outputPrefix}{formattedResult}{outputSuffix}
        </span>
      </div>

      {onSendMessage && computed !== null && (
        <div className="mt-2.5 flex justify-end">
          <button
            type="button"
            onClick={() => {
              const inputsSummary = inputs
                .map(inp => `${inp.label}: ${values[inp.name]}`)
                .join(', ');
              onSendMessage(
                `${data.title || 'Calculation'} (${inputsSummary}) = ${outputPrefix}${formattedResult}${outputSuffix}`
              );
            }}
            className="text-[10px] text-stone-500 hover:text-stone-900 dark:hover:text-stone-200 transition-colors flex items-center gap-1 cursor-pointer"
          >
            <span>Send result to chat</span>
            <ArrowRight className="w-2.5 h-2.5" />
          </button>
        </div>
      )}
    </div>
  );
};

const BillSplitCalculator: React.FC<{ data: any; onSendMessage?: (msg: string) => void }> = ({
  data,
  onSendMessage,
}) => {
  const [bill, setBill] = useState<number>(Number(data.defaultBill) || 85);
  const [tipPercent, setTipPercent] = useState<number>(Number(data.defaultTip) || 18);
  const [people, setPeople] = useState<number>(Number(data.defaultPeople) || 3);

  const tipAmount = (bill * tipPercent) / 100;
  const total = bill + tipAmount;
  const perPerson = people > 0 ? total / people : total;

  return (
    <div className="my-4 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white/95 dark:bg-[#1c1c1a] p-4 shadow-xs">
      <div className="flex items-center justify-between pb-2.5 border-b border-stone-100 dark:border-stone-800/80 mb-3">
        <div className="flex items-center gap-2">
          <Calculator className="w-4 h-4 text-amber-500 dark:text-amber-400" />
          <h4 className="text-xs font-semibold text-stone-900 dark:text-stone-100">
            {data.title || 'Bill Splitter & Tip Calculator'}
          </h4>
        </div>
        <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded">
          ${perPerson.toFixed(2)} / person
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4 text-xs">
        <div>
          <label className="block text-[11px] text-stone-500 dark:text-stone-400 mb-1">
            Bill Amount ($)
          </label>
          <input
            type="number"
            min="1"
            max="10000"
            value={bill}
            onChange={e => setBill(Math.max(0, Number(e.target.value)))}
            className="w-full px-2.5 py-1.5 rounded-md border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-mono text-stone-900 dark:text-stone-100 text-xs focus:outline-hidden"
          />
        </div>

        <div>
          <label className="block text-[11px] text-stone-500 dark:text-stone-400 mb-1">
            Tip: {tipPercent}% (${tipAmount.toFixed(2)})
          </label>
          <input
            type="range"
            min="0"
            max="30"
            step="1"
            value={tipPercent}
            onChange={e => setTipPercent(Number(e.target.value))}
            className="w-full accent-amber-400 cursor-pointer mt-2"
          />
        </div>

        <div>
          <label className="block text-[11px] text-stone-500 dark:text-stone-400 mb-1">
            Split Party ({people} people)
          </label>
          <input
            type="range"
            min="1"
            max="12"
            value={people}
            onChange={e => setPeople(Number(e.target.value))}
            className="w-full accent-amber-400 cursor-pointer mt-2"
          />
        </div>
      </div>

      <div className="bg-stone-50 dark:bg-stone-800/60 rounded-lg p-2.5 flex items-center justify-between text-xs font-mono">
        <div>
          <span className="text-[10px] text-stone-400 block">Total with Tip</span>
          <span className="font-semibold text-stone-900 dark:text-stone-100">${total.toFixed(2)}</span>
        </div>
        <div className="text-right">
          <span className="text-[10px] text-stone-400 block">Each Person Pays</span>
          <span className="font-bold text-emerald-600 dark:text-emerald-400 text-sm">
            ${perPerson.toFixed(2)}
          </span>
        </div>
      </div>

      {onSendMessage && (
        <div className="mt-2.5 flex justify-end">
          <button
            type="button"
            onClick={() =>
              onSendMessage(
                `For a $${bill} bill with ${tipPercent}% tip split among ${people} people, each person pays $${perPerson.toFixed(2)} (total: $${total.toFixed(2)}).`
              )
            }
            className="text-[10px] text-stone-500 hover:text-stone-900 dark:hover:text-stone-200 transition-colors flex items-center gap-1 cursor-pointer"
          >
            <span>Send breakdown to chat</span>
            <ArrowRight className="w-2.5 h-2.5" />
          </button>
        </div>
      )}
    </div>
  );
};

const LoanCalculator: React.FC<{ data: any; onSendMessage?: (msg: string) => void }> = ({
  data,
}) => {
  const [principal, setPrincipal] = useState<number>(Number(data.defaultPrincipal) || 25000);
  const [annualRate, setAnnualRate] = useState<number>(Number(data.defaultRate) || 6.5);
  const [years, setYears] = useState<number>(Number(data.defaultYears) || 5);

  const monthlyRate = annualRate / 100 / 12;
  const totalMonths = years * 12;
  const monthlyPayment =
    monthlyRate > 0
      ? (principal * monthlyRate * Math.pow(1 + monthlyRate, totalMonths)) /
        (Math.pow(1 + monthlyRate, totalMonths) - 1)
      : principal / totalMonths;

  const totalCost = monthlyPayment * totalMonths;
  const totalInterest = totalCost - principal;

  return (
    <div className="my-4 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white/95 dark:bg-[#1c1c1a] p-4 shadow-xs">
      <div className="flex items-center justify-between pb-2.5 border-b border-stone-100 dark:border-stone-800/80 mb-3">
        <div className="flex items-center gap-2">
          <Calculator className="w-4 h-4 text-amber-500 dark:text-amber-400" />
          <h4 className="text-xs font-semibold text-stone-900 dark:text-stone-100">
            {data.title || 'Loan & Mortgage Payment Calculator'}
          </h4>
        </div>
        <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded">
          ${monthlyPayment.toFixed(2)} / mo
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4 text-xs">
        <div>
          <label className="block text-[11px] text-stone-500 dark:text-stone-400 mb-1">
            Principal ($)
          </label>
          <input
            type="number"
            min="1000"
            max="2000000"
            step="1000"
            value={principal}
            onChange={e => setPrincipal(Math.max(0, Number(e.target.value)))}
            className="w-full px-2.5 py-1.5 rounded-md border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-mono text-stone-900 dark:text-stone-100 text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] text-stone-500 dark:text-stone-400 mb-1">
            Interest Rate: {annualRate}%
          </label>
          <input
            type="range"
            min="1"
            max="18"
            step="0.25"
            value={annualRate}
            onChange={e => setAnnualRate(Number(e.target.value))}
            className="w-full accent-amber-400 cursor-pointer mt-2"
          />
        </div>
        <div>
          <label className="block text-[11px] text-stone-500 dark:text-stone-400 mb-1">
            Term: {years} years
          </label>
          <input
            type="range"
            min="1"
            max="30"
            value={years}
            onChange={e => setYears(Number(e.target.value))}
            className="w-full accent-amber-400 cursor-pointer mt-2"
          />
        </div>
      </div>

      <div className="bg-stone-50 dark:bg-stone-800/60 rounded-lg p-2.5 flex items-center justify-between text-xs font-mono">
        <div>
          <span className="text-[10px] text-stone-400 block">Total Interest</span>
          <span className="font-semibold text-stone-700 dark:text-stone-300">
            ${totalInterest.toFixed(2)}
          </span>
        </div>
        <div className="text-right">
          <span className="text-[10px] text-stone-400 block">Monthly Payment</span>
          <span className="font-bold text-emerald-600 dark:text-emerald-400 text-sm">
            ${monthlyPayment.toFixed(2)}
          </span>
        </div>
      </div>
    </div>
  );
};

const CompoundInterestCalculator: React.FC<{ data: any; onSendMessage?: (msg: string) => void }> = ({
  data,
}) => {
  const [initial, setInitial] = useState<number>(Number(data.defaultInitial) || 10000);
  const [monthly, setMonthly] = useState<number>(Number(data.defaultMonthly) || 500);
  const [rate, setRate] = useState<number>(Number(data.defaultRate) || 8);
  const [years, setYears] = useState<number>(Number(data.defaultYears) || 10);

  const months = years * 12;
  const monthlyRate = rate / 100 / 12;
  let futureValue = initial * Math.pow(1 + monthlyRate, months);
  for (let m = 1; m <= months; m++) {
    futureValue += monthly * Math.pow(1 + monthlyRate, months - m);
  }
  const totalContributed = initial + monthly * months;
  const interestEarned = futureValue - totalContributed;

  return (
    <div className="my-4 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white/95 dark:bg-[#1c1c1a] p-4 shadow-xs">
      <div className="flex items-center justify-between pb-2.5 border-b border-stone-100 dark:border-stone-800/80 mb-3">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-amber-500 dark:text-amber-400" />
          <h4 className="text-xs font-semibold text-stone-900 dark:text-stone-100">
            {data.title || 'Compound Growth Calculator'}
          </h4>
        </div>
        <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded">
          ${Math.round(futureValue).toLocaleString()} in {years}y
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-3 text-xs">
        <div>
          <label className="block text-[10px] text-stone-400 mb-0.5">Starting ($)</label>
          <input
            type="number"
            value={initial}
            onChange={e => setInitial(Number(e.target.value))}
            className="w-full px-2 py-1 rounded border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-mono text-xs"
          />
        </div>
        <div>
          <label className="block text-[10px] text-stone-400 mb-0.5">Monthly ($)</label>
          <input
            type="number"
            value={monthly}
            onChange={e => setMonthly(Number(e.target.value))}
            className="w-full px-2 py-1 rounded border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-mono text-xs"
          />
        </div>
        <div>
          <label className="block text-[10px] text-stone-400 mb-0.5">Return ({rate}%)</label>
          <input
            type="range"
            min="2"
            max="15"
            step="0.5"
            value={rate}
            onChange={e => setRate(Number(e.target.value))}
            className="w-full accent-amber-400 cursor-pointer mt-1"
          />
        </div>
        <div>
          <label className="block text-[10px] text-stone-400 mb-0.5">Time ({years}y)</label>
          <input
            type="range"
            min="1"
            max="30"
            value={years}
            onChange={e => setYears(Number(e.target.value))}
            className="w-full accent-amber-400 cursor-pointer mt-1"
          />
        </div>
      </div>

      <div className="bg-stone-50 dark:bg-stone-800/60 rounded-lg p-2.5 flex justify-between text-xs font-mono">
        <div>
          <span className="text-[10px] text-stone-400 block">Total Invested</span>
          <span className="text-stone-700 dark:text-stone-300">${Math.round(totalContributed).toLocaleString()}</span>
        </div>
        <div>
          <span className="text-[10px] text-stone-400 block">Interest Gained</span>
          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">+${Math.round(interestEarned).toLocaleString()}</span>
        </div>
        <div className="text-right">
          <span className="text-[10px] text-stone-400 block">Total Balance</span>
          <span className="font-bold text-stone-900 dark:text-stone-100">${Math.round(futureValue).toLocaleString()}</span>
        </div>
      </div>
    </div>
  );
};

/* =========================================================================
   8. Forms and Input Controls
   ========================================================================= */
const FormWidget: React.FC<{ data: any; onSendMessage?: (msg: string) => void }> = ({
  data,
  onSendMessage,
}) => {
  const fields = Array.isArray(data.fields) ? data.fields : [];
  const [formValues, setFormValues] = useState<Record<string, any>>(() => {
    const initial: Record<string, any> = {};
    for (const f of fields) {
      initial[f.id || f.name] = f.defaultValue ?? f.value ?? '';
    }
    return initial;
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSendMessage) return;
    const summary = Object.entries(formValues)
      .map(([k, v]) => `${k}: ${v}`)
      .join(', ');
    onSendMessage(`Submitted settings: ${summary}`);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="my-4 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white/95 dark:bg-[#1c1c1a] p-4 shadow-xs"
    >
      <div className="flex items-center gap-2 pb-2.5 border-b border-stone-100 dark:border-stone-800/80 mb-3">
        <Sliders className="w-4 h-4 text-amber-500 dark:text-amber-400" />
        <h4 className="text-xs font-semibold text-stone-900 dark:text-stone-100">
          {data.title || 'Interactive Preferences & Form'}
        </h4>
      </div>

      <div className="space-y-3 mb-4 text-xs">
        {fields.map((field: any, idx: number) => {
          const fieldId = field.id || field.name || `field_${idx}`;
          return (
            <div key={fieldId}>
              <label className="block text-[11px] font-medium text-stone-700 dark:text-stone-300 mb-1">
                {field.label || fieldId}
              </label>

              {field.type === 'select' ? (
                <select
                  value={formValues[fieldId]}
                  onChange={e => setFormValues(prev => ({ ...prev, [fieldId]: e.target.value }))}
                  className="w-full px-2.5 py-1.5 rounded-md border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-stone-100 text-xs focus:outline-hidden"
                >
                  {(field.options || []).map((opt: any, oIdx: number) => {
                    const val = typeof opt === 'object' ? opt.value : opt;
                    const label = typeof opt === 'object' ? opt.label : opt;
                    return (
                      <option key={oIdx} value={val}>
                        {label}
                      </option>
                    );
                  })}
                </select>
              ) : field.type === 'range' ? (
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={field.min ?? 0}
                    max={field.max ?? 100}
                    step={field.step ?? 1}
                    value={formValues[fieldId]}
                    onChange={e =>
                      setFormValues(prev => ({ ...prev, [fieldId]: Number(e.target.value) }))
                    }
                    className="flex-1 accent-amber-400 cursor-pointer"
                  />
                  <span className="font-mono text-[11px] text-stone-500 w-10 text-right">
                    {formValues[fieldId]}
                  </span>
                </div>
              ) : (
                <input
                  type={field.type || 'text'}
                  value={formValues[fieldId]}
                  onChange={e => setFormValues(prev => ({ ...prev, [fieldId]: e.target.value }))}
                  className="w-full px-2.5 py-1.5 rounded-md border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-stone-100 text-xs focus:outline-hidden"
                />
              )}
            </div>
          );
        })}
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          className="px-3 py-1.5 rounded-lg bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-xs font-semibold hover:bg-stone-800 dark:hover:bg-white transition-colors flex items-center gap-1.5 cursor-pointer"
        >
          <span>{data.submitLabel || 'Apply Settings'}</span>
          <Send className="w-3 h-3" />
        </button>
      </div>
    </form>
  );
};

/* =========================================================================
   9. Buttons and Selectable Options Widget
   ========================================================================= */
const ButtonsWidget: React.FC<{ data: any; onSendMessage?: (msg: string) => void }> = ({
  data,
  onSendMessage,
}) => {
  const options = Array.isArray(data.options) ? data.options : [];
  const questionTitle = data.question || data.prompt || data.title || '';
  const isMultiSelect = Boolean(data.isMultiSelect);
  const [selectedItems, setSelectedItems] = useState<string[]>([]);

  const handleClick = (opt: any) => {
    const text = typeof opt === 'string' ? opt : opt.label || opt.text || opt.id;
    const action = typeof opt === 'object' ? (opt.action || 'send_message') : 'send_message';

    if (isMultiSelect) {
      setSelectedItems(prev =>
        prev.includes(text) ? prev.filter(item => item !== text) : [...prev, text]
      );
      return;
    }

    setSelectedItems([text]);
    if (action === 'send_message' && onSendMessage) {
      onSendMessage(text);
    }
  };

  return (
    <div className="my-3 p-3.5 sm:p-4 rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#20201e] shadow-xs">
      {questionTitle && (
        <div className="mb-3">
          <div className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 uppercase tracking-wider mb-1">
            {isMultiSelect ? 'Select All That Apply' : 'Question & Choice'}
          </div>
          <p className="text-sm font-medium text-stone-900 dark:text-stone-100 leading-snug">
            {questionTitle}
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {options.map((opt: any, idx: number) => {
          const text = typeof opt === 'string' ? opt : opt.label || opt.text || opt.id;
          const detail = typeof opt === 'object' ? opt.detail : null;
          const isSelected = selectedItems.includes(text);

          return (
            <button
              key={idx}
              type="button"
              onClick={() => handleClick(opt)}
              className={`min-h-[44px] p-2.5 rounded-xl text-left transition-all cursor-pointer flex items-start gap-2.5 border active:scale-98 ${
                isSelected
                  ? 'bg-amber-400/20 text-stone-900 dark:text-stone-100 border-amber-400 font-semibold shadow-xs'
                  : 'bg-stone-50 dark:bg-stone-800/60 text-stone-800 dark:text-stone-200 border-stone-200/80 dark:border-stone-700/80 hover:border-amber-400 hover:bg-stone-100 dark:hover:bg-stone-800'
              }`}
            >
              <div
                className={`w-4 h-4 mt-0.5 flex items-center justify-center shrink-0 border ${
                  isMultiSelect ? 'rounded-md' : 'rounded-full'
                } ${
                  isSelected ? 'bg-amber-400 border-amber-500' : 'border-stone-300 dark:border-stone-600'
                }`}
              >
                {isSelected && <Check className="w-2.5 h-2.5 text-stone-950 stroke-[3]" />}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold leading-tight">{text}</div>
                {detail && (
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 font-normal mt-0.5 leading-normal">
                    {detail}
                  </p>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {isMultiSelect && onSendMessage && selectedItems.length > 0 && (
        <div className="mt-3 flex justify-end">
          <button
            type="button"
            onClick={() => onSendMessage(selectedItems.join(', '))}
            className="px-3 py-1.5 rounded-lg bg-amber-400 text-stone-950 text-xs font-semibold hover:bg-amber-300 transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <span>Submit Selection ({selectedItems.length})</span>
            <Send className="w-3 h-3" />
          </button>
        </div>
      )}
    </div>
  );
};
