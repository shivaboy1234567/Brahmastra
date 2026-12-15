import React, { useId, useMemo, useState } from 'react';
import { ArrowLeftRight, BarChart3 } from 'lucide-react';
import type { ChartKind, ChartOrientation, ChartWidgetData } from '../../lib/widgets/types.ts';
import { hexToRgba, resolveWidgetAppearance } from '../../lib/widgets/appearance.ts';
import {
  buildSmoothLinePath,
  computeChartBounds,
  computeChartTicks,
  computeComparisonDelta,
  computeLabelStep,
  formatChartValue,
  truncateChartLabel,
} from '../../lib/widgets/chartHelpers.ts';
import {
  WIDGET_BTN_SECONDARY,
  WIDGET_INPUT_CLASS,
  WidgetCard,
  WidgetEmptyState,
  WidgetHeader,
  useDarkMode,
} from './WidgetShell.tsx';
import type { WidgetRuntimeContextProps } from './widgetProps.ts';

interface Props extends WidgetRuntimeContextProps {
  widget: ChartWidgetData;
}

interface TooltipState {
  xPct: number;
  yPct: number;
  label: string;
  value: number;
  secondaryValue?: number;
  category?: string;
  color: string;
}

export const ChartWidget: React.FC<Props> = ({ widget }) => {
  const isDark = useDarkMode();
  const theme = useMemo(
    () => resolveWidgetAppearance(widget.appearance, isDark),
    [widget.appearance, isDark]
  );
  const gradientId = useId().replace(/[^a-zA-Z0-9_-]/g, '');

  const [activeKind, setActiveKind] = useState<ChartKind>(widget.chartType);
  const [orientation, setOrientation] = useState<ChartOrientation>(
    widget.orientation || 'vertical'
  );
  const [showDataLabels, setShowDataLabels] = useState<boolean>(
    widget.showDataLabels !== undefined ? widget.showDataLabels : widget.data.length <= 12
  );
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [hiddenLabels, setHiddenLabels] = useState<Record<string, boolean>>({});

  const showGrid = widget.showGrid !== false;
  const showAxisLabels = widget.showAxisLabels !== false;
  const legendPosition = widget.legendPosition || 'bottom';
  const configuredHeight =
    widget.height ||
    (theme.size === 'compact' ? 220 : theme.size === 'wide' ? 300 : 264);

  const hasSecondarySeries = useMemo(
    () => widget.data.some(d => typeof d.secondaryValue === 'number'),
    [widget.data]
  );

  const visibleData = useMemo(
    () => widget.data.filter(d => !hiddenLabels[d.label]),
    [widget.data, hiddenLabels]
  );

  const showLegend =
    widget.showLegend !== undefined
      ? widget.showLegend
      : widget.data.length > 1 || hasSecondarySeries;

  const primaryColor = widget.primaryColor ?? theme.primaryColor;
  const secondaryColor = widget.secondaryColor ?? theme.secondaryColor;
  const seriesColors = useMemo(() => {
    const base = [...theme.seriesColors];
    if (widget.primaryColor) base[0] = widget.primaryColor;
    if (widget.secondaryColor) base[1] = widget.secondaryColor;
    return base;
  }, [theme.seriesColors, widget.primaryColor, widget.secondaryColor]);

  const formatVal = (val: number) =>
    formatChartValue(val, {
      prefix: widget.valuePrefix,
      suffix: widget.valueSuffix,
      format: widget.valueFormat,
    });

  if (widget.data.length === 0) {
    return (
      <WidgetCard appearance={widget.appearance}>
        <WidgetHeader
          appearance={widget.appearance}
          icon={<BarChart3 className="w-4 h-4" />}
          title={widget.title || 'Chart Visualization'}
          subtitle={widget.subtitle}
        />
        <WidgetEmptyState
          title="No chart data points provided"
          description="Supply numeric data points so Brahmāstra can plot an accurate visualization without inventing values."
        />
      </WidgetCard>
    );
  }

  const allValues = visibleData.flatMap(d =>
    typeof d.secondaryValue === 'number' ? [d.value, d.secondaryValue] : [d.value]
  );
  const { min: boundMin, max: boundMax } = computeChartBounds(allValues);
  const valueSpan = Math.max(1e-6, boundMax - boundMin);
  const yTicks = computeChartTicks(boundMin, boundMax, 4);

  const totalValue = visibleData.reduce((sum, d) => sum + Math.max(0, d.value), 0) || 1;
  const numericValues = visibleData.map(d => d.value);
  const sumPrimary = numericValues.reduce((a, b) => a + b, 0);
  const avgPrimary = numericValues.length > 0 ? sumPrimary / numericValues.length : 0;
  const peakDatum = visibleData.reduce(
    (best, d) => (d.value > best.value ? d : best),
    visibleData[0]
  );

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

  const isCartesian = activeKind !== 'pie' && activeKind !== 'donut';
  const canSwitchOrientation = activeKind === 'bar' || activeKind === 'comparison';

  const renderHorizontalBars = (): { element: React.ReactNode; tooltip: TooltipState | null } => {
    const width = 580;
    const n = visibleData.length;
    const isComparison = activeKind === 'comparison' && hasSecondarySeries;
    const rowH = isComparison ? 44 : n > 10 ? 30 : 35;
    const padTop = 14;
    const padBottom = 30;
    const longestLabel = Math.max(6, ...visibleData.map(d => Math.min(20, d.label.length)));
    const padLeft = Math.min(148, Math.max(92, longestLabel * 6.5 + 16));
    const padRight = 64;
    const height = Math.max(configuredHeight, padTop + padBottom + n * rowH);
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;
    const hMax = Math.max(1, ...visibleData.flatMap(d => [Math.max(0, d.value), Math.max(0, d.secondaryValue ?? 0)]));
    const gridTicks = [0, 0.25, 0.5, 0.75, 1];

    let tooltip: TooltipState | null = null;
    if (hoveredIdx !== null && visibleData[hoveredIdx]) {
      const hd = visibleData[hoveredIdx];
      const slotTop = padTop + hoveredIdx * rowH;
      const w1 = (Math.max(0, hd.value) / hMax) * plotW;
      tooltip = {
        xPct: Math.min(78, Math.max(24, ((padLeft + w1) / width) * 100)),
        yPct: Math.max(10, ((slotTop + rowH / 2) / height) * 100),
        label: hd.label,
        value: hd.value,
        secondaryValue: hd.secondaryValue,
        category: hd.category,
        color: isComparison ? primaryColor : seriesColors[hoveredIdx % seriesColors.length],
      };
    }

    const element = (
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible">
        {gridTicks.map((t, i) => {
          const x = padLeft + t * plotW;
          return (
            <g key={i}>
              {showGrid && (
                <line
                  x1={x}
                  y1={padTop}
                  x2={x}
                  y2={padTop + plotH}
                  stroke="var(--border-hairline)"
                  strokeDasharray={t === 0 ? undefined : '3 3'}
                />
              )}
              {showAxisLabels && (
                <text
                  x={x}
                  y={height - 10}
                  textAnchor="middle"
                  className="fill-[#8A8A84] dark:fill-[#777A80] text-[10px] font-mono tabular-nums"
                >
                  {formatVal(hMax * t)}
                </text>
              )}
            </g>
          );
        })}

        {visibleData.map((d, idx) => {
          const slotTop = padTop + idx * rowH;
          const barH = isComparison ? 12 : Math.min(20, rowH * 0.58);
          const w1 = Math.max(3, (Math.max(0, d.value) / hMax) * plotW);
          const showTwo = isComparison && typeof d.secondaryValue === 'number';
          const w2 = showTwo ? Math.max(3, (Math.max(0, d.secondaryValue || 0) / hMax) * plotW) : 0;
          const y1 = showTwo ? slotTop + 6 : slotTop + (rowH - barH) / 2;
          const y2 = slotTop + 21;
          const isHovered = hoveredIdx === idx;
          const barFill1 = showTwo ? primaryColor : seriesColors[idx % seriesColors.length];

          return (
            <g
              key={idx}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            >
              {isHovered && (
                <rect
                  x={padLeft}
                  y={slotTop + 1}
                  width={plotW}
                  height={rowH - 2}
                  rx={6}
                  fill="var(--surface-subtle)"
                  fillOpacity={0.85}
                />
              )}
              {showAxisLabels && (
                <text
                  x={padLeft - 10}
                  y={slotTop + rowH / 2 + 3.5}
                  textAnchor="end"
                  className={`text-[11px] transition-colors ${
                    isHovered
                      ? 'fill-[#18181A] dark:fill-[#F3F3F0] font-semibold'
                      : 'fill-[#5C5C57] dark:fill-[#A4A4A0]'
                  }`}
                >
                  <title>{d.label}</title>
                  {truncateChartLabel(d.label, 20)}
                </text>
              )}
              <rect
                x={padLeft}
                y={y1}
                width={w1}
                height={barH}
                rx={4}
                fill={barFill1}
                fillOpacity={hoveredIdx === null || isHovered ? 0.94 : 0.42}
              />
              {showTwo && (
                <rect
                  x={padLeft}
                  y={y2}
                  width={w2}
                  height={barH}
                  rx={4}
                  fill={secondaryColor}
                  fillOpacity={hoveredIdx === null || isHovered ? 0.92 : 0.42}
                />
              )}
              {(showDataLabels || isHovered) && (
                <text
                  x={padLeft + Math.max(w1, w2) + 8}
                  y={showTwo ? y1 + 10 : slotTop + rowH / 2 + 3.5}
                  textAnchor="start"
                  className="fill-[#18181A] dark:fill-[#F3F3F0] text-[10px] font-mono tabular-nums font-semibold"
                >
                  {formatVal(d.value)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    );
    return { element, tooltip };
  };

  const renderCartesianSvg = (): { element: React.ReactNode; tooltip: TooltipState | null } => {
    if (canSwitchOrientation && orientation === 'horizontal') {
      return renderHorizontalBars();
    }

    const width = 580;
    const height = configuredHeight;
    const n = visibleData.length;
    const needsAngledLabels =
      showAxisLabels && n > 12 && visibleData.some(d => d.label.length > 7);
    const padLeft = 60;
    const padRight = 24;
    const padTop = 26;
    const padBottom = needsAngledLabels ? 54 : 42;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;
    const labelStep = computeLabelStep(n, 'vertical');

    const yFor = (val: number) => padTop + plotH - ((val - boundMin) / valueSpan) * plotH;
    const zeroY = yFor(0);

    if (activeKind === 'line' || activeKind === 'area') {
      const pointsPrimary = visibleData.map((d, idx) => {
        const x = n === 1 ? padLeft + plotW / 2 : padLeft + (idx / (n - 1)) * plotW;
        const y = yFor(d.value);
        const ySec = typeof d.secondaryValue === 'number' ? yFor(d.secondaryValue) : null;
        return { x, y, ySec, d, idx };
      });

      const linePath = buildSmoothLinePath(pointsPrimary);
      const areaPath =
        pointsPrimary.length > 0
          ? `${linePath} L ${pointsPrimary[pointsPrimary.length - 1].x.toFixed(1)} ${zeroY.toFixed(1)} L ${pointsPrimary[0].x.toFixed(1)} ${zeroY.toFixed(1)} Z`
          : '';

      const secPoints = pointsPrimary
        .filter((p): p is typeof p & { ySec: number } => p.ySec !== null)
        .map(p => ({ x: p.x, y: p.ySec }));
      const secLinePath = secPoints.length > 1 ? buildSmoothLinePath(secPoints) : '';
      const hitSlotW = plotW / Math.max(1, n);

      let tooltip: TooltipState | null = null;
      if (hoveredIdx !== null && pointsPrimary[hoveredIdx]) {
        const hp = pointsPrimary[hoveredIdx];
        tooltip = {
          xPct: Math.min(82, Math.max(18, (hp.x / width) * 100)),
          yPct: Math.max(12, Math.min(76, (hp.y / height) * 100)),
          label: hp.d.label,
          value: hp.d.value,
          secondaryValue: hp.d.secondaryValue,
          category: hp.d.category,
          color: primaryColor,
        };
      }

      const element = (
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible">
          <defs>
            <linearGradient id={`area-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={primaryColor} stopOpacity={0.34} />
              <stop offset="85%" stopColor={primaryColor} stopOpacity={0.04} />
              <stop offset="100%" stopColor={primaryColor} stopOpacity={0} />
            </linearGradient>
          </defs>

          {yTicks.map((tickVal, i) => {
            const y = yFor(tickVal);
            const isZero = Math.abs(tickVal) < 1e-6;
            return (
              <g key={i}>
                {showGrid && (
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={width - padRight}
                    y2={y}
                    stroke={isZero ? 'var(--border-strong)' : 'var(--border-hairline)'}
                    strokeDasharray={isZero ? undefined : '3 3'}
                  />
                )}
                {showAxisLabels && (
                  <text
                    x={padLeft - 9}
                    y={y + 3.5}
                    textAnchor="end"
                    className="fill-[#8A8A84] dark:fill-[#777A80] text-[10px] font-mono tabular-nums"
                  >
                    {formatVal(tickVal)}
                  </text>
                )}
              </g>
            );
          })}

          {activeKind === 'area' && areaPath && (
            <path d={areaPath} fill={`url(#area-${gradientId})`} />
          )}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke={primaryColor}
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {secLinePath && (
            <path
              d={secLinePath}
              fill="none"
              stroke={secondaryColor}
              strokeWidth={2}
              strokeDasharray="5 3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {hoveredIdx !== null && pointsPrimary[hoveredIdx] && (
            <line
              x1={pointsPrimary[hoveredIdx].x}
              y1={padTop}
              x2={pointsPrimary[hoveredIdx].x}
              y2={padTop + plotH}
              stroke="var(--border-strong)"
              strokeDasharray="3 3"
            />
          )}

          {pointsPrimary.map(p => {
            const isHovered = hoveredIdx === p.idx;
            const showTickLabel =
              showAxisLabels && (p.idx % labelStep === 0 || p.idx === n - 1 || isHovered);

            return (
              <g
                key={p.idx}
                onMouseEnter={() => setHoveredIdx(p.idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                <rect
                  x={p.x - hitSlotW / 2}
                  y={padTop}
                  width={Math.max(16, hitSlotW)}
                  height={plotH + 28}
                  fill="transparent"
                />
                {isHovered && (
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={10}
                    fill={primaryColor}
                    fillOpacity={0.18}
                  />
                )}
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={isHovered ? 5.5 : n > 20 ? 3 : 4}
                  fill={primaryColor}
                  stroke="var(--surface-card)"
                  strokeWidth={1.75}
                />
                {p.ySec !== null && (
                  <circle
                    cx={p.x}
                    cy={p.ySec}
                    r={isHovered ? 5 : 3.25}
                    fill={secondaryColor}
                    stroke="var(--surface-card)"
                    strokeWidth={1.5}
                  />
                )}
                {showDataLabels && (p.idx % labelStep === 0 || isHovered) && (
                  <text
                    x={p.x}
                    y={Math.max(12, p.y - 11)}
                    textAnchor="middle"
                    className="fill-[#18181A] dark:fill-[#F3F3F0] text-[10px] font-mono tabular-nums font-semibold"
                  >
                    {formatVal(p.d.value)}
                  </text>
                )}
                {showTickLabel && (
                  <text
                    x={p.x}
                    y={height - (needsAngledLabels ? 18 : 14)}
                    textAnchor={needsAngledLabels ? 'end' : 'middle'}
                    transform={
                      needsAngledLabels
                        ? `rotate(-25 ${p.x} ${height - 18})`
                        : undefined
                    }
                    className={`text-[10px] ${
                      isHovered
                        ? 'fill-[#18181A] dark:fill-[#F3F3F0] font-semibold'
                        : 'fill-[#5C5C57] dark:fill-[#A4A4A0]'
                    }`}
                  >
                    <title>{p.d.label}</title>
                    {truncateChartLabel(p.d.label, n > 10 ? 10 : 14)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      );
      return { element, tooltip };
    }

    const slotW = plotW / Math.max(1, n);
    const barW =
      activeKind === 'comparison' && hasSecondarySeries
        ? Math.min(28, slotW * 0.34)
        : Math.min(46, slotW * 0.58);

    let tooltip: TooltipState | null = null;
    if (hoveredIdx !== null && visibleData[hoveredIdx]) {
      const hd = visibleData[hoveredIdx];
      const center = padLeft + slotW * hoveredIdx + slotW / 2;
      const topY = Math.min(yFor(hd.value), zeroY);
      tooltip = {
        xPct: Math.min(82, Math.max(18, (center / width) * 100)),
        yPct: Math.max(12, Math.min(72, (topY / height) * 100)),
        label: hd.label,
        value: hd.value,
        secondaryValue: hd.secondaryValue,
        category: hd.category,
        color:
          activeKind === 'comparison' && hasSecondarySeries
            ? primaryColor
            : seriesColors[hoveredIdx % seriesColors.length],
      };
    }

    const element = (
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible">
        {yTicks.map((tickVal, i) => {
          const y = yFor(tickVal);
          const isZero = Math.abs(tickVal) < 1e-6;
          return (
            <g key={i}>
              {showGrid && (
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke={isZero ? 'var(--border-strong)' : 'var(--border-hairline)'}
                  strokeDasharray={isZero ? undefined : '3 3'}
                />
              )}
              {showAxisLabels && (
                <text
                  x={padLeft - 9}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-[#8A8A84] dark:fill-[#777A80] text-[10px] font-mono tabular-nums"
                >
                  {formatVal(tickVal)}
                </text>
              )}
            </g>
          );
        })}

        {visibleData.map((d, idx) => {
          const center = padLeft + slotW * idx + slotW / 2;
          const valY = yFor(d.value);
          const y1 = Math.min(valY, zeroY);
          const h1 = Math.max(2, Math.abs(zeroY - valY));

          const showTwo = activeKind === 'comparison' && typeof d.secondaryValue === 'number';
          const secValY = showTwo ? yFor(d.secondaryValue || 0) : zeroY;
          const y2 = Math.min(secValY, zeroY);
          const h2 = showTwo ? Math.max(2, Math.abs(zeroY - secValY)) : 0;

          const x1 = showTwo ? center - barW - 2 : center - barW / 2;
          const x2 = center + 2;
          const isHovered = hoveredIdx === idx;
          const showTickLabel =
            showAxisLabels && (idx % labelStep === 0 || idx === n - 1 || isHovered);

          return (
            <g
              key={idx}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            >
              {isHovered && (
                <rect
                  x={padLeft + slotW * idx + 2}
                  y={padTop}
                  width={Math.max(8, slotW - 4)}
                  height={plotH}
                  rx={6}
                  fill="var(--surface-subtle)"
                  fillOpacity={0.65}
                />
              )}
              <rect
                x={x1}
                y={y1}
                width={barW}
                height={h1}
                rx={4}
                fill={showTwo ? primaryColor : seriesColors[idx % seriesColors.length]}
                fillOpacity={hoveredIdx === null || isHovered ? 0.94 : 0.44}
              />
              {showTwo && (
                <rect
                  x={x2}
                  y={y2}
                  width={barW}
                  height={h2}
                  rx={4}
                  fill={secondaryColor}
                  fillOpacity={hoveredIdx === null || isHovered ? 0.92 : 0.44}
                />
              )}
              {(showDataLabels || isHovered) && (idx % labelStep === 0 || isHovered) && (
                <text
                  x={showTwo ? x1 + barW / 2 : center}
                  y={d.value >= 0 ? Math.max(12, y1 - 6) : Math.min(padTop + plotH - 4, y1 + h1 + 12)}
                  textAnchor="middle"
                  className="fill-[#18181A] dark:fill-[#F3F3F0] text-[10px] font-mono tabular-nums font-semibold"
                >
                  {formatVal(d.value)}
                </text>
              )}
              {showTickLabel && (
                <text
                  x={center}
                  y={height - (needsAngledLabels ? 18 : 14)}
                  textAnchor={needsAngledLabels ? 'end' : 'middle'}
                  transform={
                    needsAngledLabels
                      ? `rotate(-25 ${center} ${height - 18})`
                      : undefined
                  }
                  className={`text-[10px] ${
                    isHovered
                      ? 'fill-[#18181A] dark:fill-[#F3F3F0] font-semibold'
                      : 'fill-[#5C5C57] dark:fill-[#A4A4A0]'
                  }`}
                >
                  <title>{d.label}</title>
                  {truncateChartLabel(d.label, n > 10 ? 10 : 14)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    );
    return { element, tooltip };
  };

  const renderPieOrDonut = () => {
    const size = Math.min(260, Math.max(200, configuredHeight));
    const cx = size / 2;
    const cy = size / 2;
    const r = size * 0.38;
    const innerR = activeKind === 'donut' ? size * 0.22 : 0;
    let cumulativeAngle = -Math.PI / 2;

    const hoveredSlice = hoveredIdx !== null ? visibleData[hoveredIdx] : null;
    const hoveredPct = hoveredSlice
      ? ((Math.max(0, hoveredSlice.value) / totalValue) * 100).toFixed(1)
      : null;

    return (
      <div className="flex flex-col sm:flex-row items-center justify-center gap-6 py-2">
        <svg viewBox={`0 0 ${size} ${size}`} className="w-52 h-52 sm:w-56 sm:h-56 shrink-0">
          {visibleData.map((d, idx) => {
            const fraction = Math.max(0, d.value) / totalValue;
            const sliceAngle = fraction * Math.PI * 2;
            const startAngle = cumulativeAngle;
            const endAngle = startAngle + sliceAngle;
            const midAngle = startAngle + sliceAngle / 2;
            cumulativeAngle = endAngle;

            const isHovered = hoveredIdx === idx;
            const activeR = isHovered ? r + 5 : r;
            const largeArc = sliceAngle > Math.PI ? 1 : 0;
            const x1 = cx + activeR * Math.cos(startAngle);
            const y1 = cy + activeR * Math.sin(startAngle);
            const x2 = cx + activeR * Math.cos(endAngle);
            const y2 = cy + activeR * Math.sin(endAngle);

            const pathData =
              visibleData.length === 1
                ? `M ${cx - activeR} ${cy} A ${activeR} ${activeR} 0 1 0 ${cx + activeR} ${cy} A ${activeR} ${activeR} 0 1 0 ${cx - activeR} ${cy}`
                : innerR > 0
                  ? [
                      `M ${x1} ${y1}`,
                      `A ${activeR} ${activeR} 0 ${largeArc} 1 ${x2} ${y2}`,
                      `L ${cx + innerR * Math.cos(endAngle)} ${cy + innerR * Math.sin(endAngle)}`,
                      `A ${innerR} ${innerR} 0 ${largeArc} 0 ${cx + innerR * Math.cos(startAngle)} ${cy + innerR * Math.sin(startAngle)}`,
                      'Z',
                    ].join(' ')
                  : `M ${cx} ${cy} L ${x1} ${y1} A ${activeR} ${activeR} 0 ${largeArc} 1 ${x2} ${y2} Z`;

            const labelR = innerR > 0 ? (activeR + innerR) / 2 : activeR * 0.64;
            const lx = cx + labelR * Math.cos(midAngle);
            const ly = cy + labelR * Math.sin(midAngle);
            const pctNum = Math.round(fraction * 100);

            return (
              <g
                key={idx}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                <path
                  d={pathData}
                  fill={seriesColors[idx % seriesColors.length]}
                  fillOpacity={hoveredIdx === null || isHovered ? 0.95 : 0.44}
                  stroke="var(--surface-card)"
                  strokeWidth={2}
                  className="transition-opacity"
                />
                {showDataLabels && fraction >= 0.08 && (
                  <text
                    x={lx}
                    y={ly + 3}
                    textAnchor="middle"
                    className="fill-white text-[10px] font-mono font-semibold tabular-nums pointer-events-none"
                    style={{ textShadow: '0 1px 2px rgba(0,0,0,0.45)' }}
                  >
                    {pctNum}%
                  </text>
                )}
              </g>
            );
          })}
          {activeKind === 'donut' && (
            <g>
              <text
                x={cx}
                y={cy - 4}
                textAnchor="middle"
                className="fill-[#18181A] dark:fill-[#F3F3F0] text-xs font-mono font-semibold tabular-nums"
              >
                {hoveredSlice ? formatVal(hoveredSlice.value) : formatVal(totalValue)}
              </text>
              <text
                x={cx}
                y={cy + 12}
                textAnchor="middle"
                className="fill-[#8A8A84] dark:fill-[#777A80] text-[10px] tabular-nums"
              >
                {hoveredSlice ? `${hoveredPct}%` : `${visibleData.length} slices`}
              </text>
            </g>
          )}
        </svg>

        <div className="space-y-1.5 w-full sm:w-auto min-w-[200px]">
          {visibleData.map((d, idx) => {
            const pct = ((Math.max(0, d.value) / totalValue) * 100).toFixed(1);
            const isHovered = hoveredIdx === idx;
            const color = seriesColors[idx % seriesColors.length];
            return (
              <div
                key={idx}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                style={
                  isHovered
                    ? { backgroundColor: hexToRgba(color, 0.12) }
                    : undefined
                }
                className="flex items-center justify-between gap-3 text-xs px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer hover:bg-[#F6F5F0]/70 dark:hover:bg-[#24262A]/60"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: color }}
                  />
                  <span className="truncate text-[#18181A] dark:text-[#F3F3F0]">{d.label}</span>
                </div>
                <span className="tabular-nums font-mono text-[11px] text-[#5C5C57] dark:text-[#A4A4A0]">
                  {formatVal(d.value)} ({pct}%)
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const cartesianRendered = isCartesian ? renderCartesianSvg() : null;
  const chartSvgElement = cartesianRendered ? cartesianRendered.element : renderPieOrDonut();
  const tooltipState = cartesianRendered ? cartesianRendered.tooltip : null;
  const hoveredItem = hoveredIdx !== null ? visibleData[hoveredIdx] : null;
  const hoveredDelta = hoveredItem
    ? computeComparisonDelta(hoveredItem.value, hoveredItem.secondaryValue)
    : null;

  const legendBlock = showLegend ? (
    <div
      className={
        legendPosition === 'right'
          ? 'flex flex-col gap-1.5 sm:w-44 shrink-0 sm:border-l sm:border-[var(--border-hairline)] sm:pl-3.5'
          : 'flex flex-wrap items-center gap-2 pt-2.5 border-t border-[var(--border-hairline)]'
      }
    >
      {hasSecondarySeries && (
        <div className="flex flex-wrap items-center gap-3 mr-2 text-xs font-medium text-[#18181A] dark:text-[#F3F3F0]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: primaryColor }} />
            {widget.primarySeriesLabel || 'Primary'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: secondaryColor }} />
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
            onMouseEnter={() => {
              const visIdx = visibleData.findIndex(v => v.label === d.label);
              if (visIdx >= 0) setHoveredIdx(visIdx);
            }}
            onMouseLeave={() => setHoveredIdx(null)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B82E] ${
              hidden
                ? 'opacity-45 border-[var(--border-hairline)] text-[#8A8A84] dark:text-[#777A80]'
                : 'border-[var(--border-hairline)] text-[#18181A] dark:text-[#F3F3F0] bm-surface-subtle'
            }`}
          >
            <span
              className="w-2 h-2 rounded-xs shrink-0"
              style={{ backgroundColor: seriesColors[idx % seriesColors.length] }}
            />
            <span className="truncate max-w-[120px]">{d.label}</span>
          </button>
        );
      })}
    </div>
  ) : null;

  const showAnalyticsStrip =
    (theme.preset === 'dashboard' || theme.preset === 'professional') &&
    visibleData.length >= 2;

  return (
    <WidgetCard appearance={widget.appearance}>
      <WidgetHeader
        appearance={widget.appearance}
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
              className={WIDGET_INPUT_CLASS}
            >
              {chartKinds.map(k => (
                <option key={k} value={k}>
                  {k.charAt(0).toUpperCase() + k.slice(1)}
                </option>
              ))}
            </select>
            {canSwitchOrientation && (
              <button
                type="button"
                onClick={() => setOrientation(o => (o === 'vertical' ? 'horizontal' : 'vertical'))}
                className={WIDGET_BTN_SECONDARY}
                title="Toggle bar orientation"
                aria-label="Toggle bar orientation"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>{orientation === 'vertical' ? 'Horizontal' : 'Vertical'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowDataLabels(prev => !prev)}
              className={WIDGET_BTN_SECONDARY}
            >
              {showDataLabels ? 'Hide labels' : 'Show labels'}
            </button>
          </>
        }
      />

      {showAnalyticsStrip && (
        <div className={`${theme.densityTokens.sectionPad} border-b border-[var(--border-hairline)] bm-surface-subtle grid grid-cols-3 gap-3 text-xs`}>
          <div>
            <span className="text-[11px] text-[#8A8A84] dark:text-[#777A80] block">Total</span>
            <span className="font-mono tabular-nums font-semibold text-[#18181A] dark:text-[#F3F3F0]">
              {formatVal(sumPrimary)}
            </span>
          </div>
          <div>
            <span className="text-[11px] text-[#8A8A84] dark:text-[#777A80] block">Average</span>
            <span className="font-mono tabular-nums font-semibold text-[#18181A] dark:text-[#F3F3F0]">
              {formatVal(avgPrimary)}
            </span>
          </div>
          <div>
            <span className="text-[11px] text-[#8A8A84] dark:text-[#777A80] block">Peak</span>
            <span className="font-mono tabular-nums font-semibold text-[#18181A] dark:text-[#F3F3F0] truncate block">
              {truncateChartLabel(peakDatum.label, 12)} · {formatVal(peakDatum.value)}
            </span>
          </div>
        </div>
      )}

      <div className={`${theme.densityTokens.bodyPad} space-y-3`}>
        <div className="min-h-[26px] flex items-center justify-between gap-2 text-xs text-[#5C5C57] dark:text-[#A4A4A0] flex-wrap">
          {hoveredItem ? (
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bm-surface-subtle border border-[var(--border-hairline)] tabular-nums text-[#18181A] dark:text-[#F3F3F0] font-medium">
              <span>
                <strong>{hoveredItem.label}:</strong> {formatVal(hoveredItem.value)}
              </span>
              {typeof hoveredItem.secondaryValue === 'number' && (
                <span className="text-[#5C5C57] dark:text-[#A4A4A0]">
                  · {widget.secondarySeriesLabel || 'Compare'}: {formatVal(hoveredItem.secondaryValue)}
                  {hoveredDelta?.pct !== null && hoveredDelta
                    ? ` (${hoveredDelta.diff >= 0 ? '+' : ''}${hoveredDelta.pct.toFixed(1)}%)`
                    : ''}
                </span>
              )}
            </div>
          ) : (
            <span>Hover any data point to inspect exact values</span>
          )}
          {showAxisLabels && widget.yAxisLabel && isCartesian && (
            <span className="text-[11px] text-[#8A8A84] dark:text-[#777A80]">
              Y: {widget.yAxisLabel}
            </span>
          )}
        </div>

        {legendPosition === 'top' && legendBlock}

        <div className={legendPosition === 'right' ? 'flex flex-col sm:flex-row gap-4 items-start' : ''}>
          <div className="relative flex-1 w-full min-w-0">
            {chartSvgElement}

            {isCartesian && tooltipState && (
              <div
                className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full px-2.5 py-1.5 rounded-lg bm-popover border border-[var(--border-strong)] shadow-sm text-[11px] whitespace-nowrap"
                style={{
                  left: `${tooltipState.xPct}%`,
                  top: `${Math.max(18, tooltipState.yPct)}%`,
                }}
              >
                <div className="flex items-center gap-1.5 font-semibold text-[#18181A] dark:text-[#F3F3F0]">
                  <span
                    className="w-2 h-2 rounded-xs shrink-0"
                    style={{ backgroundColor: tooltipState.color }}
                  />
                  <span>{tooltipState.label}</span>
                </div>
                <div className="mt-0.5 font-mono tabular-nums text-[#18181A] dark:text-[#F3F3F0]">
                  {widget.primarySeriesLabel ? `${widget.primarySeriesLabel}: ` : ''}
                  {formatVal(tooltipState.value)}
                </div>
                {typeof tooltipState.secondaryValue === 'number' && (
                  <div className="font-mono tabular-nums text-[#5C5C57] dark:text-[#A4A4A0]">
                    {widget.secondarySeriesLabel ? `${widget.secondarySeriesLabel}: ` : 'Compare: '}
                    {formatVal(tooltipState.secondaryValue)}
                  </div>
                )}
              </div>
            )}

            {showAxisLabels && widget.xAxisLabel && isCartesian && (
              <p className="text-center text-[11px] text-[#8A8A84] dark:text-[#777A80] mt-1">
                {widget.xAxisLabel}
              </p>
            )}
          </div>
          {legendPosition === 'right' && legendBlock}
        </div>

        {legendPosition === 'bottom' && legendBlock}
      </div>
    </WidgetCard>
  );
};
