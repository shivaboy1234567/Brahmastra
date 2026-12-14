import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Maximize2,
  Network,
  Pause,
  Play,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { DiagramWidgetData } from '../../lib/widgets/types.ts';
import {
  WIDGET_BTN_PRIMARY,
  WIDGET_BTN_SECONDARY,
  WIDGET_CARD_CLASS,
  WIDGET_FOOTER_CLASS,
  WidgetEmptyState,
  WidgetHeader,
} from './WidgetShell.tsx';
import type { WidgetRuntimeContextProps } from './widgetProps.ts';

interface Props extends WidgetRuntimeContextProps {
  widget: DiagramWidgetData;
}

export const DiagramWidget: React.FC<Props> = ({ widget }) => {
  const steps = widget.steps;
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragOrigin, setDragOrigin] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!isPlaying || steps.length <= 1) return;
    const timer = setInterval(() => {
      setSelectedIndex(prev => {
        if (prev >= steps.length - 1) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 1500);
    return () => clearInterval(timer);
  }, [isPlaying, steps.length]);

  const activeNode = steps[selectedIndex] || steps[0];

  const handleReset = () => {
    setIsPlaying(false);
    setSelectedIndex(0);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  if (steps.length === 0) {
    return (
      <div className={WIDGET_CARD_CLASS}>
        <WidgetHeader
          icon={<Network className="w-4 h-4" />}
          title={widget.title || 'Interactive Diagram'}
          subtitle={widget.subtitle}
        />
        <WidgetEmptyState
          title="No diagram nodes provided"
          description="Ask Brahmāstra to include architecture stages or steps to visualize the flow."
        />
      </div>
    );
  }

  return (
    <div className={WIDGET_CARD_CLASS}>
      <WidgetHeader
        icon={<Network className="w-4 h-4" />}
        title={widget.title || 'Interactive Architecture Diagram'}
        subtitle={widget.subtitle}
        meta={`${selectedIndex + 1}/${steps.length} nodes · ${Math.round(zoom * 100)}%`}
        actions={
          <>
            <button
              type="button"
              onClick={() => setZoom(z => Math.max(0.65, Number((z - 0.15).toFixed(2))))}
              className={WIDGET_BTN_SECONDARY}
              aria-label="Zoom out diagram"
              title="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(z => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
              className={WIDGET_BTN_SECONDARY}
              aria-label="Zoom in diagram"
              title="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              className={WIDGET_BTN_SECONDARY}
              aria-label="Fit diagram to view"
              title="Fit to view"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleReset}
              className={WIDGET_BTN_SECONDARY}
              aria-label="Reset diagram"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </>
        }
      />

      {/* Interactive Pan/Zoom Node Canvas */}
      <div
        className="p-4 bg-stone-50/60 dark:bg-stone-950/40 overflow-hidden cursor-grab active:cursor-grabbing select-none border-b border-[var(--border-hairline)]"
        onPointerDown={e => setDragOrigin({ x: e.clientX - pan.x, y: e.clientY - pan.y })}
        onPointerMove={e => {
          if (!dragOrigin) return;
          setPan({ x: e.clientX - dragOrigin.x, y: e.clientY - dragOrigin.y });
        }}
        onPointerUp={() => setDragOrigin(null)}
        onPointerLeave={() => setDragOrigin(null)}
      >
        <div
          className="flex flex-wrap sm:flex-nowrap items-center gap-2 transition-transform duration-150 origin-center"
          style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
        >
          {steps.map((node, index) => {
            const isActive = index === selectedIndex;
            const isConnected =
              activeNode?.connectsTo?.includes(node.id) ||
              node.connectsTo?.includes(activeNode?.id || '');

            return (
              <React.Fragment key={node.id || index}>
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setSelectedIndex(index);
                  }}
                  className={`flex-1 min-w-[130px] p-3 rounded-xl border text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    isActive
                      ? 'bg-amber-50 dark:bg-amber-950/35 border-amber-400 shadow-xs ring-1 ring-amber-400/40'
                      : isConnected
                        ? 'bg-white dark:bg-stone-900 border-amber-300/70 dark:border-amber-700/60'
                        : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className="text-[11px] font-mono tabular-nums text-stone-400">
                      0{index + 1}
                    </span>
                    {node.latency && (
                      <span className="text-[11px] font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                        {node.latency}
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                    {node.label}
                  </p>
                  {node.role && (
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate mt-0.5">
                      {node.role}
                    </p>
                  )}
                </button>
                {index < steps.length - 1 && (
                  <ArrowRight className="w-4 h-4 text-stone-400 shrink-0 hidden sm:block" />
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Node Inspector Details */}
      {activeNode && (
        <div className="p-4 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h5 className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                {activeNode.label}
                {activeNode.role ? ` — ${activeNode.role}` : ''}
              </h5>
              {activeNode.status && (
                <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 tabular-nums">
                  Status: <span className="font-medium text-stone-700 dark:text-stone-300">{activeNode.status}</span>
                  {activeNode.latency ? ` · Latency: ${activeNode.latency}` : ''}
                </p>
              )}
            </div>
            {activeNode.connectsTo && activeNode.connectsTo.length > 0 && (
              <span className="text-[11px] font-mono text-stone-500 dark:text-stone-400">
                → {activeNode.connectsTo.join(', ')}
              </span>
            )}
          </div>
          <p className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed">
            {activeNode.detail}
          </p>
        </div>
      )}

      {/* Playback Controls */}
      <div className={WIDGET_FOOTER_CLASS}>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={selectedIndex <= 0}
            onClick={() => {
              setIsPlaying(false);
              setSelectedIndex(i => Math.max(0, i - 1));
            }}
            className={WIDGET_BTN_SECONDARY}
          >
            Previous
          </button>
          <button
            type="button"
            disabled={selectedIndex >= steps.length - 1}
            onClick={() => {
              setIsPlaying(false);
              setSelectedIndex(i => Math.min(steps.length - 1, i + 1));
            }}
            className={WIDGET_BTN_SECONDARY}
          >
            Next
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            if (isPlaying) {
              setIsPlaying(false);
            } else {
              if (selectedIndex >= steps.length - 1) setSelectedIndex(0);
              setIsPlaying(true);
            }
          }}
          className={WIDGET_BTN_PRIMARY}
        >
          {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          <span>{isPlaying ? 'Pause flow' : 'Play flow'}</span>
        </button>
      </div>
    </div>
  );
};
