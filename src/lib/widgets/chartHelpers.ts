import type { ChartOrientation, ChartValueFormat } from './types.ts';

export interface FormatChartValueOptions {
  prefix?: string;
  suffix?: string;
  format?: ChartValueFormat;
}

export function formatChartValue(
  val: number,
  optionsOrPrefix?: FormatChartValueOptions | string,
  legacySuffix?: string
): string {
  const opts: FormatChartValueOptions =
    typeof optionsOrPrefix === 'string' || optionsOrPrefix === undefined
      ? { prefix: optionsOrPrefix, suffix: legacySuffix, format: 'auto' }
      : optionsOrPrefix;

  const prefix = opts.prefix || (opts.format === 'currency' ? '$' : '');
  const suffix = opts.suffix || (opts.format === 'percent' ? '%' : '');
  const format = opts.format || 'auto';
  const sign = val < 0 ? '-' : '';
  const abs = Math.abs(val);

  let numStr: string;
  if (format === 'compact' || (format === 'auto' && abs >= 10_000)) {
    if (abs >= 1_000_000_000) {
      numStr = `${(abs / 1_000_000_000).toFixed(1)}B`;
    } else if (abs >= 1_000_000) {
      numStr = `${(abs / 1_000_000).toFixed(1)}M`;
    } else if (abs >= 1_000) {
      numStr = `${(abs / 1_000).toFixed(1)}k`;
    } else {
      numStr = Number.isInteger(abs) ? abs.toLocaleString() : abs.toFixed(1);
    }
  } else if (format === 'currency') {
    numStr = abs.toLocaleString(undefined, {
      minimumFractionDigits: Number.isInteger(abs) ? 0 : 2,
      maximumFractionDigits: 2,
    });
  } else if (format === 'percent') {
    numStr = Number.isInteger(abs) ? String(abs) : abs.toFixed(1);
  } else {
    numStr = Number.isInteger(abs)
      ? abs.toLocaleString()
      : abs.toLocaleString(undefined, { maximumFractionDigits: 2 });
  }

  return `${sign}${prefix}${numStr}${suffix}`;
}

export function computeLabelStep(count: number, orientation: ChartOrientation = 'vertical'): number {
  if (count <= 0) return 1;
  if (orientation === 'horizontal') return 1;
  if (count <= 8) return 1;
  if (count <= 16) return 2;
  if (count <= 28) return 3;
  return Math.ceil(count / 8);
}

export function truncateChartLabel(label: string, maxChars = 14): string {
  const trimmed = label.trim();
  if (trimmed.length <= maxChars) return trimmed;
  return `${trimmed.slice(0, Math.max(1, maxChars - 1))}…`;
}

export function computeChartBounds(values: number[]): { min: number; max: number } {
  if (values.length === 0) return { min: 0, max: 1 };
  const rawMin = Math.min(0, ...values);
  const rawMax = Math.max(0, ...values);
  if (rawMin === rawMax) return { min: 0, max: Math.max(1, rawMax || 1) };
  return { min: rawMin, max: rawMax };
}

export function computeChartTicks(min: number, max: number, steps = 4): number[] {
  const safeMax = max === min ? min + 1 : max;
  const ticks: number[] = [];
  for (let i = 0; i <= steps; i++) {
    ticks.push(min + ((safeMax - min) * i) / steps);
  }
  return ticks;
}

export function buildSmoothLinePath(points: ReadonlyArray<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  if (points.length === 2) {
    return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)} L ${points[1].x.toFixed(1)} ${points[1].y.toFixed(1)}`;
  }

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

export function computeComparisonDelta(
  primary: number,
  secondary?: number
): { diff: number; pct: number | null } | null {
  if (typeof secondary !== 'number' || !Number.isFinite(secondary)) return null;
  const diff = primary - secondary;
  const pct = secondary !== 0 ? (diff / Math.abs(secondary)) * 100 : null;
  return { diff, pct };
}
