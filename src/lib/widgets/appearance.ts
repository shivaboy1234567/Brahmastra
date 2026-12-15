import type {
  WidgetAppearance,
  WidgetDensity,
  WidgetEmphasis,
  WidgetPalette,
  WidgetPreset,
  WidgetSize,
} from './types.ts';

export const VALID_WIDGET_PALETTES: readonly WidgetPalette[] = [
  'warm',
  'ocean',
  'forest',
  'sunset',
  'violet',
  'monochrome',
] as const;

export const VALID_WIDGET_SIZES: readonly WidgetSize[] = [
  'compact',
  'standard',
  'wide',
] as const;

export const VALID_WIDGET_DENSITIES: readonly WidgetDensity[] = [
  'compact',
  'comfortable',
  'spacious',
] as const;

export const VALID_WIDGET_PRESETS: readonly WidgetPreset[] = [
  'minimal',
  'editorial',
  'dashboard',
  'playful',
  'professional',
] as const;

export const VALID_WIDGET_EMPHASIS: readonly WidgetEmphasis[] = [
  'subtle',
  'balanced',
  'bold',
] as const;

export interface PaletteTokens {
  primary: string;
  secondary: string;
  accent: string;
  series: readonly string[];
  seriesDark: readonly string[];
}

export const DEFAULT_WIDGET_APPEARANCE: Required<
  Pick<WidgetAppearance, 'palette' | 'size' | 'density' | 'preset' | 'emphasis'>
> = {
  palette: 'warm',
  size: 'standard',
  density: 'comfortable',
  preset: 'professional',
  emphasis: 'balanced',
};

export const WIDGET_PALETTES: Record<WidgetPalette, PaletteTokens> = {
  warm: {
    primary: '#d97706',
    secondary: '#2563eb',
    accent: '#f5b82e',
    series: ['#d97706', '#2563eb', '#059669', '#dc2626', '#7c3aed', '#0891b2', '#ea580c', '#4f46e5'],
    seriesDark: ['#f59e0b', '#60a5fa', '#34d399', '#f87171', '#a78bfa', '#22d3ee', '#fb923c', '#818cf8'],
  },
  ocean: {
    primary: '#0284c7',
    secondary: '#0d9488',
    accent: '#0284c7',
    series: ['#0284c7', '#0d9488', '#2563eb', '#6366f1', '#0891b2', '#14b8a6', '#3b82f6', '#0369a1'],
    seriesDark: ['#38bdf8', '#2dd4bf', '#60a5fa', '#818cf8', '#22d3ee', '#5eead4', '#93c5fd', '#0ea5e9'],
  },
  forest: {
    primary: '#15803d',
    secondary: '#0f766e',
    accent: '#16a34a',
    series: ['#15803d', '#0f766e', '#65a30d', '#0284c7', '#059669', '#ca8a04', '#047857', '#2563eb'],
    seriesDark: ['#4ade80', '#2dd4bf', '#a3e635', '#38bdf8', '#34d399', '#facc15', '#6ee7b7', '#60a5fa'],
  },
  sunset: {
    primary: '#ea580c',
    secondary: '#e11d48',
    accent: '#ea580c',
    series: ['#ea580c', '#e11d48', '#d97706', '#9333ea', '#f59e0b', '#f43f5e', '#c2410c', '#7c3aed'],
    seriesDark: ['#fb923c', '#fb7185', '#fbbf24', '#c084fc', '#fcd34d', '#fda4af', '#f97316', '#a78bfa'],
  },
  violet: {
    primary: '#7c3aed',
    secondary: '#0284c7',
    accent: '#7c3aed',
    series: ['#7c3aed', '#0284c7', '#db2777', '#4f46e5', '#8b5cf6', '#0891b2', '#ec4899', '#6366f1'],
    seriesDark: ['#a78bfa', '#38bdf8', '#f472b6', '#818cf8', '#c4b5fd', '#22d3ee', '#f9a8d4', '#a5b4fc'],
  },
  monochrome: {
    primary: '#52525b',
    secondary: '#94a3b8',
    accent: '#52525b',
    series: ['#27272a', '#52525b', '#71717a', '#94a3b8', '#3f3f46', '#64748b', '#a1a1aa', '#cbd5e1'],
    seriesDark: ['#f4f4f5', '#a1a1aa', '#cbd5e1', '#71717a', '#d4d4d8', '#94a3b8', '#e4e4e7', '#64748b'],
  },
};

const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function isValidHexColor(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  return HEX_COLOR_RE.test(value.trim());
}

export function normalizeHexColor(value: unknown): string | undefined {
  if (!isValidHexColor(value)) return undefined;
  const trimmed = value.trim().toLowerCase();
  if (trimmed.length === 4) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return trimmed;
}

export function hexToRgba(hex: string, alpha: number): string {
  const norm = normalizeHexColor(hex);
  if (!norm) return `rgba(245, 184, 46, ${alpha})`;
  const r = parseInt(norm.slice(1, 3), 16);
  const g = parseInt(norm.slice(3, 5), 16);
  const b = parseInt(norm.slice(5, 7), 16);
  const safeAlpha = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${safeAlpha})`;
}

export function getContrastTextColor(hex: string): '#18181A' | '#FAF9F6' {
  const norm = normalizeHexColor(hex);
  if (!norm) return '#18181A';
  const r = parseInt(norm.slice(1, 3), 16) / 255;
  const g = parseInt(norm.slice(3, 5), 16) / 255;
  const b = parseInt(norm.slice(5, 7), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const luminance = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return luminance > 0.42 ? '#18181A' : '#FAF9F6';
}

export interface DensityTokens {
  bodyPad: string;
  sectionPad: string;
  headerPad: string;
  footerPad: string;
  cellPad: string;
  rowGap: string;
  gridGap: string;
}

export const DENSITY_TOKENS: Record<WidgetDensity, DensityTokens> = {
  compact: {
    bodyPad: 'p-3',
    sectionPad: 'px-3 py-2',
    headerPad: 'px-3.5 py-2.5',
    footerPad: 'px-3.5 py-2',
    cellPad: 'px-2.5 py-1.5',
    rowGap: 'space-y-2',
    gridGap: 'gap-2',
  },
  comfortable: {
    bodyPad: 'p-4',
    sectionPad: 'px-4 py-2.5',
    headerPad: 'px-4 py-3',
    footerPad: 'px-4 py-2.5',
    cellPad: 'px-3.5 py-2',
    rowGap: 'space-y-3',
    gridGap: 'gap-3',
  },
  spacious: {
    bodyPad: 'p-5 sm:p-6',
    sectionPad: 'px-5 py-3.5',
    headerPad: 'px-5 py-3.5',
    footerPad: 'px-5 py-3',
    cellPad: 'px-4 py-2.5',
    rowGap: 'space-y-4',
    gridGap: 'gap-4',
  },
};

export const SIZE_CLASSES: Record<WidgetSize, string> = {
  compact: 'w-full max-w-lg',
  standard: 'w-full',
  wide: 'w-full max-w-none',
};

export interface PresetTokens {
  cardClass: string;
  headerClass: string;
  footerClass: string;
  titleClass: string;
}

export const PRESET_TOKENS: Record<WidgetPreset, PresetTokens> = {
  minimal: {
    cardClass: 'rounded-xl shadow-none',
    headerClass: 'rounded-t-xl bg-transparent',
    footerClass: 'rounded-b-xl bg-transparent',
    titleClass: 'text-sm font-medium tracking-[-0.01em]',
  },
  editorial: {
    cardClass: 'rounded-2xl shadow-none',
    headerClass: 'rounded-t-2xl bg-[#F6F5F0]/65 dark:bg-[#24262A]/45',
    footerClass: 'rounded-b-2xl bg-[#F6F5F0]/45 dark:bg-[#24262A]/30',
    titleClass: 'text-[15px] font-semibold tracking-[-0.018em]',
  },
  dashboard: {
    cardClass: 'rounded-xl shadow-xs',
    headerClass: 'rounded-t-xl bg-[#F6F5F0]/90 dark:bg-[#24262A]/75',
    footerClass: 'rounded-b-xl bg-[#F6F5F0]/75 dark:bg-[#24262A]/55',
    titleClass: 'text-sm font-semibold tracking-[-0.01em]',
  },
  playful: {
    cardClass: 'rounded-2xl shadow-xs',
    headerClass: 'rounded-t-2xl bg-[#F6F5F0]/80 dark:bg-[#24262A]/60',
    footerClass: 'rounded-b-2xl bg-[#F6F5F0]/70 dark:bg-[#24262A]/45',
    titleClass: 'text-sm font-semibold',
  },
  professional: {
    cardClass: 'rounded-2xl',
    headerClass: 'rounded-t-2xl bg-[#F6F5F0]/80 dark:bg-[#24262A]/60',
    footerClass: 'rounded-b-2xl bg-[#F6F5F0]/70 dark:bg-[#24262A]/45',
    titleClass: 'text-sm font-semibold',
  },
};

export interface ResolvedWidgetAppearance {
  palette: WidgetPalette;
  size: WidgetSize;
  density: WidgetDensity;
  preset: WidgetPreset;
  emphasis: WidgetEmphasis;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  accentTextColor: '#18181A' | '#FAF9F6';
  accentSoft: string;
  accentBorder: string;
  seriesColors: string[];
  seriesColorsDark: string[];
  sizeClass: string;
  densityTokens: DensityTokens;
  presetTokens: PresetTokens;
  emphasisBorderClass: string;
}

export function resolveWidgetAppearance(
  appearance?: WidgetAppearance,
  isDark = false
): ResolvedWidgetAppearance {
  const palette: WidgetPalette =
    appearance?.palette && VALID_WIDGET_PALETTES.includes(appearance.palette)
      ? appearance.palette
      : DEFAULT_WIDGET_APPEARANCE.palette;
  const size: WidgetSize =
    appearance?.size && VALID_WIDGET_SIZES.includes(appearance.size)
      ? appearance.size
      : DEFAULT_WIDGET_APPEARANCE.size;
  const density: WidgetDensity =
    appearance?.density && VALID_WIDGET_DENSITIES.includes(appearance.density)
      ? appearance.density
      : DEFAULT_WIDGET_APPEARANCE.density;
  const preset: WidgetPreset =
    appearance?.preset && VALID_WIDGET_PRESETS.includes(appearance.preset)
      ? appearance.preset
      : DEFAULT_WIDGET_APPEARANCE.preset;
  const emphasis: WidgetEmphasis =
    appearance?.emphasis && VALID_WIDGET_EMPHASIS.includes(appearance.emphasis)
      ? appearance.emphasis
      : DEFAULT_WIDGET_APPEARANCE.emphasis;

  const paletteTokens = WIDGET_PALETTES[palette];
  const customPrimary = normalizeHexColor(appearance?.primaryColor);
  const customSecondary = normalizeHexColor(appearance?.secondaryColor);
  const customAccent = normalizeHexColor(appearance?.accentColor);
  const customColors = Array.isArray(appearance?.colors)
    ? appearance.colors.map(c => normalizeHexColor(c)).filter((c): c is string => Boolean(c))
    : [];

  const primaryColor = customPrimary ?? customColors[0] ?? customAccent ?? paletteTokens.primary;
  const secondaryColor = customSecondary ?? customColors[1] ?? paletteTokens.secondary;
  const accentColor =
    customAccent ??
    customPrimary ??
    customColors[0] ??
    (isDark && palette === 'monochrome' ? '#a1a1aa' : paletteTokens.accent);

  const seriesColors =
    customColors.length > 0
      ? [...customColors, ...paletteTokens.series.filter(c => !customColors.includes(c))]
      : [...paletteTokens.series];
  if (customPrimary) seriesColors[0] = customPrimary;
  if (customSecondary) seriesColors[1] = customSecondary;

  const seriesColorsDark =
    customColors.length > 0
      ? [...customColors, ...paletteTokens.seriesDark.filter(c => !customColors.includes(c))]
      : [...paletteTokens.seriesDark];
  if (customPrimary) seriesColorsDark[0] = customPrimary;
  if (customSecondary) seriesColorsDark[1] = customSecondary;

  const activeSeries = isDark ? seriesColorsDark : seriesColors;

  const alphaSoft = emphasis === 'bold' ? 0.16 : emphasis === 'subtle' ? 0.07 : 0.11;
  const alphaBorder = emphasis === 'bold' ? 0.65 : emphasis === 'subtle' ? 0.35 : 0.5;
  const emphasisBorderClass =
    emphasis === 'bold'
      ? 'border-[var(--border-strong)] shadow-xs'
      : 'border-[var(--border-hairline)]';

  return {
    palette,
    size,
    density,
    preset,
    emphasis,
    primaryColor: isDark && palette === 'monochrome' && !customPrimary ? '#d4d4d8' : primaryColor,
    secondaryColor: isDark && palette === 'monochrome' && !customSecondary ? '#94a3b8' : secondaryColor,
    accentColor,
    accentTextColor: getContrastTextColor(accentColor),
    accentSoft: hexToRgba(accentColor, alphaSoft),
    accentBorder: hexToRgba(accentColor, alphaBorder),
    seriesColors: activeSeries,
    seriesColorsDark,
    sizeClass: SIZE_CLASSES[size],
    densityTokens: DENSITY_TOKENS[density],
    presetTokens: PRESET_TOKENS[preset],
    emphasisBorderClass,
  };
}
