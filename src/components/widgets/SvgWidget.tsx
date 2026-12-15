import React, { useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  Maximize2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { resolveWidgetAppearance } from '../../lib/widgets/appearance.ts';
import type { SvgWidgetData } from '../../lib/widgets/types.ts';
import {
  WIDGET_BTN_SECONDARY,
  WidgetCard,
  WidgetEmptyState,
  WidgetHeader,
  useDarkMode,
} from './WidgetShell.tsx';
import type { WidgetRuntimeContextProps } from './widgetProps.ts';

interface Props extends WidgetRuntimeContextProps {
  widget: SvgWidgetData;
}

export const SvgWidget: React.FC<Props> = ({ widget }) => {
  const isDark = useDarkMode();
  const theme = useMemo(() => resolveWidgetAppearance(widget.appearance, isDark), [widget.appearance, isDark]);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragOrigin, setDragOrigin] = useState<{ x: number; y: number } | null>(null);
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(widget.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    const blob = new Blob([widget.content], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(widget.title || 'brahmastra_graphic').toLowerCase().replace(/[^a-z0-9]+/g, '_')}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFit = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  if (!widget.content.trim()) {
    return (
      <WidgetCard appearance={widget.appearance}>
        <WidgetHeader
          appearance={widget.appearance}
          icon={<Code2 className="w-4 h-4" />}
          title={widget.title || 'SVG Graphic'}
          subtitle={widget.subtitle}
        />
        <WidgetEmptyState
          title="No SVG content to display"
          description="The SVG payload was empty or contained no safe vector elements."
        />
      </WidgetCard>
    );
  }

  return (
    <WidgetCard appearance={widget.appearance}>
      <WidgetHeader
        appearance={widget.appearance}
        icon={<Code2 className="w-4 h-4" />}
        title={widget.title || 'Interactive SVG Graphic'}
        subtitle={widget.subtitle}
        meta={`${Math.round(zoom * 100)}%`}
        actions={
          <>
            <button
              type="button"
              onClick={() => setZoom(z => Math.max(0.5, Number((z - 0.2).toFixed(2))))}
              className={WIDGET_BTN_SECONDARY}
              aria-label="Zoom out SVG"
              title="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(z => Math.min(2.6, Number((z + 0.2).toFixed(2))))}
              className={WIDGET_BTN_SECONDARY}
              aria-label="Zoom in SVG"
              title="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleFit}
              className={WIDGET_BTN_SECONDARY}
              aria-label="Fit SVG to screen"
              title="Fit to screen"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Fit</span>
            </button>
            <button type="button" onClick={handleCopy} className={WIDGET_BTN_SECONDARY}>
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy SVG'}</span>
            </button>
            <button type="button" onClick={handleDownload} className={WIDGET_BTN_SECONDARY}>
              <Download className="w-3.5 h-3.5" />
              <span>.SVG</span>
            </button>
          </>
        }
      />

      <div
        className={`${theme.densityTokens.bodyPad} bg-[#FAF9F6] dark:bg-[#141518]/80 overflow-hidden flex items-center justify-center min-h-[220px] cursor-grab active:cursor-grabbing select-none`}
        style={
          theme.preset === 'dashboard' || theme.preset === 'editorial'
            ? {
                backgroundImage: `radial-gradient(${isDark ? 'rgba(255,255,255,0.08)' : 'rgba(24,24,26,0.08)'} 1px, transparent 1px)`,
                backgroundSize: '16px 16px',
              }
            : undefined
        }
        onPointerDown={e => setDragOrigin({ x: e.clientX - pan.x, y: e.clientY - pan.y })}
        onPointerMove={e => {
          if (!dragOrigin) return;
          setPan({ x: e.clientX - dragOrigin.x, y: e.clientY - dragOrigin.y });
        }}
        onPointerUp={() => setDragOrigin(null)}
        onPointerLeave={() => setDragOrigin(null)}
      >
        <div
          className="max-w-full flex items-center justify-center transition-transform duration-150"
          style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
          dangerouslySetInnerHTML={{ __html: widget.content }}
        />
      </div>
    </WidgetCard>
  );
};
