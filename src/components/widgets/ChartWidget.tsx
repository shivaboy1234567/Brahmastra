import React, { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import type { ChartKind, ChartWidgetData } from '../../lib/widgets/types.ts';
import {
  WIDGET_BTN_SECONDARY,
  WIDGET_CARD_CLASS,
  WidgetEmptyState,
  WidgetHeader,
} from './WidgetShell.tsx';
import type { WidgetRuntimeContextProps } from './widgetProps.ts';

interface Props extends WidgetRuntimeContextProps {
  widget: ChartWidgetData;
}

const CHART_PALETTE = [
  '#f59e0b',
  '#3b82f6',
  '#10b981',
  '#ec4899',
  '#8b5cf6',
  '#ef4444',
  '#14b8a6',
  '#6366f1',
];

function formatChartValue(val: number, prefix?: string, suffix?: string): string {
  const abs = Math.abs(val);
  let numStr: string;
  if (abs >= 1_000_000) {
    numStr = `${(val / 1_000_000).toFixed(1)}M`;
  } else if (abs >= 10_000) {
    numStr = `${(val / 1_000).toFixed(1)}k`;
  } else {
    numStr = Number.isInteger(val) ? val.toLocaleString() : val.toFixed(2);
  }
  return `${prefix || ''}${numStr}${suffix || ''}`;
}

export const ChartWidget: React.FC<Props> = ({ widget }) => {
  const [activeKind, setActiveKind] = useState<ChartKind>(widget.chartType);
  const [showDataLabels, setShowDataLabels] = useState(true);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [hiddenLabels, setHiddenLabels] = useState<Record<string, boolean>>({});

  const hasSecondarySeries = useMemo(
    () => widget.data.some(d => typeof d.secondaryValue === 'number'),
    [widget.data]
  );

  const visibleData = useMemo(
    () => widget.data.filter(d => !hiddenLabels[d.label]),
    [widget.data, hiddenLabels]
  );

  if (widget.data.length === 0) {
    return (
      <div className={WIDGET_CARD_CLASS}>
        <WidgetHeader
          icon={<BarChart3 className="w-4 h-4" />}
          title={widget.title || 'Chart Visualization'}
          subtitle={widget.subtitle}
        />
        <WidgetEmptyState
          title="No chart data points provided"
          description="Supply numeric data points so Brahmāstra can plot an accurate visualization without inventing values."
        />
      </div>
    );
  }

  const maxValue = Math.max(
    1,
    ...visibleData.flatMap(d => [d.value, d.secondaryValue ?? 0])
  );
  const totalValue = visibleData.reduce((sum, d) => sum + Math.max(0, d.value), 0) || 1;

  const toggleLegendLabel = (label: string) => {
    setHiddenLabels(prev => {
      const next = { ...prev, [label]: !prev[label] };
      const remaining = widget.data.filter(d => !next[d.label]);
      if (remaining.length === 0) return prev;
      return next;
    });
  };

  const chartKinds: ChartKind[] = hasSecondarySeries
    ? ['comparison', 'bar', 'line', 'area']
    : ['bar', 'line', 'area', 'pie', 'donut'];

  const renderCartesianSvg = () => {
    const width = 560;
    const height = 240;
    const padLeft = 52;
    const padRight = 24;
    const padTop = 24;
    const padBottom = 42;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;
    const n = visibleData.length;

    const gridTicks = [0, 0.25, 0.5, 0.75, 1];

    if (activeKind === 'line' || activeKind === 'area') {
      const pointsPrimary = visibleData.map((d, idx) => {
        const x = n === 1 ? padLeft + plotW / 2 : padLeft + (idx / (n - 1)) * plotW;
        const y = padTop + plotH - (Math.max(0, d.value) / maxValue) * plotH;
        return { x, y, d, idx };
      });

      const linePath = pointsPrimary
        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
        .join(' ');
      const areaPath =
        pointsPrimary.length > 0
          ? `${linePath} L ${pointsPrimary[pointsPrimary.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${pointsPrimary[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
          : '';

      return (
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible">
          {gridTicks.map((t, i) => {
            const y = padTop + plotH - t * plotH;
            return (
              <g key={i}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="currentColor"
                  className="text-stone-200 dark:text-stone-800"
                  strokeDasharray="3 3"
                />
                <text
                  x={padLeft - 8}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-stone-400 text-[10px] font-mono tabular-nums"
                >
                  {formatChartValue(maxValue * t, widget.valuePrefix, widget.valueSuffix)}
                </text>
              </g>
            );
          })}

          {activeKind === 'area' && areaPath && (
            <path d={areaPath} fill="#f59e0b" fillOpacity={0.18} />
          )}
          {linePath && (
            <path d={linePath} fill="none" stroke="#f59e0b" strokeWidth={2.5} strokeLinecap="round" />
          )}

          {pointsPrimary.map(p => (
            <g
              key={p.idx}
              onMouseEnter={() => setHoveredIdx(p.idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            >
              <circle
                cx={p.x}
                cy={p.y}
                r={hoveredIdx === p.idx ? 6 : 4}
                fill="#f59e0b"
                stroke="#ffffff"
                strokeWidth={1.5}
              />
              {showDataLabels && (
                <text
                  x={p.x}
                  y={p.y - 10}
                  textAnchor="middle"
                  className="fill-stone-700 dark:fill-stone-200 text-[10px] font-mono tabular-nums font-semibold"
                >
                  {formatChartValue(p.d.value, widget.valuePrefix, widget.valueSuffix)}
                </text>
              )}
              <text
                x={p.x}
                y={height - 14}
                textAnchor="middle"
                className="fill-stone-500 dark:fill-stone-400 text-[10px]"
              >
                {p.d.label.slice(0, 12)}
              </text>
            </g>
          ))}
        </svg>
      );
    }

    // Bar or Comparison Bar
    const slotW = plotW / Math.max(1, n);
    const barW = activeKind === 'comparison' && hasSecondarySeries
      ? Math.min(26, slotW * 0.34)
      : Math.min(44, slotW * 0.56);

    return (
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible">
        {gridTicks.map((t, i) => {
          const y = padTop + plotH - t * plotH;
          return (
            <g key={i}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="currentColor"
                className="text-stone-200 dark:text-stone-800"
                strokeDasharray="3 3"
              />
              <text
                x={padLeft - 8}
                y={y + 3}
                textAnchor="end"
                className="fill-stone-400 text-[10px] font-mono tabular-nums"
              >
                {formatChartValue(maxValue * t, widget.valuePrefix, widget.valueSuffix)}
              </text>
            </g>
          );
        })}

        {visibleData.map((d, idx) => {
          const center = padLeft + slotW * idx + slotW / 2;
          const h1 = (Math.max(0, d.value) / maxValue) * plotH;
          const y1 = padTop + plotH - h1;
          const showTwo = activeKind === 'comparison' && typeof d.secondaryValue === 'number';
          const h2 = showTwo ? (Math.max(0, d.secondaryValue || 0) / maxValue) * plotH : 0;
          const y2 = padTop + plotH - h2;
          const x1 = showTwo ? center - barW - 2 : center - barW / 2;
          const x2 = center + 2;

          return (
            <g
              key={idx}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            >
              <rect
                x={x1}
                y={y1}
                width={barW}
                height={Math.max(2, h1)}
                rx={4}
                fill={showTwo ? '#f59e0b' : CHART_PALETTE[idx % CHART_PALETTE.length]}
                fillOpacity={hoveredIdx === idx ? 1 : 0.88}
              />
              {showTwo && (
                <rect
                  x={x2}
                  y={y2}
                  width={barW}
                  height={Math.max(2, h2)}
                  rx={4}
                  fill="#3b82f6"
                  fillOpacity={hoveredIdx === idx ? 1 : 0.88}
                />
              )}
              {showDataLabels && (
                <text
                  x={showTwo ? x1 + barW / 2 : center}
                  y={Math.max(12, y1 - 6)}
                  textAnchor="middle"
                  className="fill-stone-700 dark:fill-stone-200 text-[10px] font-mono tabular-nums font-semibold"
                >
                  {formatChartValue(d.value, widget.valuePrefix, widget.valueSuffix)}
                </text>
              )}
              <text
                x={center}
                y={height - 14}
                textAnchor="middle"
                className="fill-stone-500 dark:fill-stone-400 text-[10px]"
              >
                {d.label.slice(0, 12)}
              </text>
            </g>
          );
        })}
      </svg>
    );
  };

  const renderPieOrDonut = () => {
    const size = 220;
    const cx = size / 2;
    const cy = size / 2;
    const r = 82;
    const innerR = activeKind === 'donut' ? 46 : 0;
    let cumulativeAngle = -Math.PI / 2;

    return (
      <div className="flex flex-col sm:flex-row items-center justify-center gap-6 py-2">
        <svg viewBox={`0 0 ${size} ${size}`} className="w-48 h-48 shrink-0">
          {visibleData.map((d, idx) => {
            const fraction = Math.max(0, d.value) / totalValue;
            const sliceAngle = fraction * Math.PI * 2;
            const startAngle = cumulativeAngle;
            const endAngle = startAngle + sliceAngle;
            cumulativeAngle = endAngle;

            const largeArc = sliceAngle > Math.PI ? 1 : 0;
            const x1 = cx + r * Math.cos(startAngle);
            const y1 = cy + r * Math.sin(startAngle);
            const x2 = cx + r * Math.cos(endAngle);
            const y2 = cy + r * Math.sin(endAngle);

            const pathData =
              visibleData.length === 1
                ? `M ${cx - r} ${cy} A ${r} ${r} 0 1 0 ${cx + r} ${cy} A ${r} ${r} 0 1 0 ${cx - r} ${cy}`
                : innerR > 0
                  ? [
                      `M ${x1} ${y1}`,
                      `A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2}`,
                      `L ${cx + innerR * Math.cos(endAngle)} ${cy + innerR * Math.sin(endAngle)}`,
                      `A ${innerR} ${innerR} 0 ${largeArc} 0 ${cx + innerR * Math.cos(startAngle)} ${cy + innerR * Math.sin(startAngle)}`,
                      'Z',
                    ].join(' ')
                  : `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;

            return (
              <path
                key={idx}
                d={pathData}
                fill={CHART_PALETTE[idx % CHART_PALETTE.length]}
                fillOpacity={hoveredIdx === idx ? 1 : 0.88}
                stroke="#ffffff"
                strokeWidth={1.5}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer transition-opacity"
              />
            );
          })}
          {activeKind === 'donut' && (
            <text
              x={cx}
              y={cy + 4}
              textAnchor="middle"
              className="fill-stone-800 dark:fill-stone-100 text-xs font-mono font-semibold tabular-nums"
            >
              {formatChartValue(totalValue, widget.valuePrefix, widget.valueSuffix)}
            </text>
          )}
        </svg>

        <div className="space-y-1.5 w-full sm:w-auto min-w-[180px]">
          {visibleData.map((d, idx) => {
            const pct = ((Math.max(0, d.value) / totalValue) * 100).toFixed(1);
            return (
              <div
                key={idx}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="flex items-center justify-between gap-3 text-xs px-2 py-1 rounded-md hover:bg-stone-100/80 dark:hover:bg-stone-800/50"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: CHART_PALETTE[idx % CHART_PALETTE.length] }}
                  />
                  <span className="truncate text-stone-700 dark:text-stone-200">{d.label}</span>
                </div>
                <span className="font-mono tabular-nums text-stone-500 dark:text-stone-400">
                  {formatChartValue(d.value, widget.valuePrefix, widget.valueSuffix)} ({pct}%)
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const hoveredItem = hoveredIdx !== null ? visibleData[hoveredIdx] : null;

  return (
    <div className={WIDGET_CARD_CLASS}>
      <WidgetHeader
        icon={<BarChart3 className="w-4 h-4" />}
        title={widget.title || 'Data Chart'}
        subtitle={widget.subtitle}
        meta={`${visibleData.length}/${widget.data.length} series`}
        actions={
          <>
            <select
              value={activeKind}
              onChange={e => setActiveKind(e.target.value as ChartKind)}
              aria-label="Chart visualization type"
              className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs text-stone-700 dark:text-stone-200 outline-none"
            >
              {chartKinds.map(k => (
                <option key={k} value={k}>
                  {k.charAt(0).toUpperCase() + k.slice(1)}
                </option>
              ))}
            </select>
            {activeKind !== 'pie' && activeKind !== 'donut' && (
              <button
                type="button"
                onClick={() => setShowDataLabels(prev => !prev)}
                className={WIDGET_BTN_SECONDARY}
              >
                {showDataLabels ? 'Hide labels' : 'Show labels'}
              </button>
            )}
          </>
        }
      />

      <div className="p-4 space-y-3">
        {/* Interactive Tooltip Readout Bar */}
        <div className="min-h-[24px] flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
          {hoveredItem ? (
            <div className="font-mono tabular-nums text-stone-800 dark:text-stone-100">
              <strong>{hoveredItem.label}:</strong>{' '}
              {formatChartValue(hoveredItem.value, widget.valuePrefix, widget.valueSuffix)}
              {typeof hoveredItem.secondaryValue === 'number' &&
                ` · ${widget.secondarySeriesLabel || 'Compare'}: ${formatChartValue(hoveredItem.secondaryValue, widget.valuePrefix, widget.valueSuffix)}`}
            </div>
          ) : (
            <span>Hover any data point to inspect exact values</span>
          )}
          {widget.yAxisLabel && (
            <span className="text-[11px] font-mono text-stone-400">Y: {widget.yAxisLabel}</span>
          )}
        </div>

        {activeKind === 'pie' || activeKind === 'donut' ? renderPieOrDonut() : renderCartesianSvg()}

        {widget.xAxisLabel && activeKind !== 'pie' && activeKind !== 'donut' && (
          <p className="text-center text-[11px] font-mono text-stone-400">
            {widget.xAxisLabel}
          </p>
        )}

        {/* Clickable Legend Filtering */}
        {widget.data.length > 1 && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-stone-100 dark:border-stone-800/70">
            {hasSecondarySeries && activeKind === 'comparison' && (
              <div className="flex items-center gap-3 mr-3 text-xs font-medium text-stone-700 dark:text-stone-200">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" />
                  {widget.primarySeriesLabel || 'Primary'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-blue-500" />
                  {widget.secondarySeriesLabel || 'Comparison'}
                </span>
              </div>
            )}
            {widget.data.map((d, idx) => {
              const hidden = Boolean(hiddenLabels[d.label]);
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => toggleLegendLabel(d.label)}
                  className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] transition-opacity cursor-pointer ${
                    hidden
                      ? 'opacity-45 border-stone-200 dark:border-stone-800 text-stone-400'
                      : 'border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 bg-stone-50/70 dark:bg-stone-800/40'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-xs"
                    style={{ backgroundColor: CHART_PALETTE[idx % CHART_PALETTE.length] }}
                  />
                  <span>{d.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
