import React, { Component, ErrorInfo, ReactNode, useEffect, useState } from 'react';
import { AlertTriangle, Inbox, Loader2, RotateCcw } from 'lucide-react';
import type { WidgetAppearance } from '../../lib/widgets/types.ts';
import { resolveWidgetAppearance } from '../../lib/widgets/appearance.ts';

export function useDarkMode(): boolean {
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    return document.documentElement.classList.contains('dark');
  });

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const el = document.documentElement;
    const sync = () => setIsDark(el.classList.contains('dark'));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(el, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  return isDark;
}

export const WIDGET_CARD_CLASS =
  'my-4 rounded-2xl bm-card border transition-colors';

export const WIDGET_HEADER_CLASS =
  'px-4 py-3 rounded-t-2xl bg-[#F6F5F0]/80 dark:bg-[#24262A]/60 border-b border-[var(--border-hairline)] flex items-center justify-between gap-3 flex-wrap';

export const WIDGET_FOOTER_CLASS =
  'px-4 py-2.5 rounded-b-2xl bg-[#F6F5F0]/70 dark:bg-[#24262A]/45 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2 flex-wrap';

export const WIDGET_BTN_SECONDARY =
  'inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[30px] rounded-[10px] border border-[var(--border-hairline)] bm-card text-xs font-medium text-[#5C5C57] dark:text-[#A4A4A0] hover:border-[var(--border-strong)] hover:text-[#18181A] dark:hover:text-[#F3F3F0] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B82E]';

export const WIDGET_BTN_PRIMARY =
  'inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[30px] rounded-[10px] bg-[#F5B82E] hover:bg-[#F7C752] text-[#18181A] text-xs font-semibold transition-colors cursor-pointer shadow-2xs disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B82E]';

export const WIDGET_INPUT_CLASS =
  'px-2.5 py-1.5 min-h-[32px] rounded-[10px] border border-[var(--border-hairline)] bg-[#FAF9F6] dark:bg-[#191A1D] text-xs text-[#18181A] dark:text-[#F3F3F0] transition-colors focus:border-[#F5B82E] focus:outline-hidden';

export const WidgetCard: React.FC<{
  appearance?: WidgetAppearance;
  className?: string;
  asForm?: boolean;
  onSubmit?: (e: React.FormEvent) => void;
  noValidate?: boolean;
  children: ReactNode;
}> = ({ appearance, className = '', asForm, onSubmit, noValidate, children }) => {
  const isDark = useDarkMode();
  const theme = resolveWidgetAppearance(appearance, isDark);
  const cardStyles = {
    '--bm-w-accent': theme.accentColor,
    '--bm-w-accent-soft': theme.accentSoft,
    '--bm-w-accent-border': theme.accentBorder,
    '--bm-w-primary': theme.primaryColor,
    '--bm-w-secondary': theme.secondaryColor,
    ...(theme.emphasis === 'bold' ? { borderTopWidth: '3px', borderTopColor: theme.accentColor } : {}),
  } as React.CSSProperties;

  const classes = `my-4 bm-card border overflow-hidden transition-colors ${theme.sizeClass} ${theme.presetTokens.cardClass} ${theme.emphasisBorderClass} ${className}`.trim();

  if (asForm) {
    return (
      <form onSubmit={onSubmit} noValidate={noValidate} className={classes} style={cardStyles}>
        {children}
      </form>
    );
  }

  return (
    <div className={classes} style={cardStyles}>
      {children}
    </div>
  );
};

interface WidgetShellHeaderProps {
  icon: ReactNode;
  title: string;
  subtitle?: string;
  meta?: string;
  actions?: ReactNode;
  appearance?: WidgetAppearance;
}

export const WidgetHeader: React.FC<WidgetShellHeaderProps> = ({
  icon,
  title,
  subtitle,
  meta,
  actions,
  appearance,
}) => {
  const isDark = useDarkMode();
  const theme = resolveWidgetAppearance(appearance, isDark);
  const hasCustomAccent = Boolean(
    appearance?.palette || appearance?.primaryColor || appearance?.accentColor || (appearance?.colors && appearance.colors.length > 0)
  );

  return (
    <div
      className={`${theme.densityTokens.headerPad} ${theme.presetTokens.headerClass} border-b border-[var(--border-hairline)] flex items-center justify-between gap-3 flex-wrap`}
      style={
        theme.emphasis === 'bold'
          ? { backgroundColor: theme.accentSoft }
          : undefined
      }
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <span
          className={`mt-0.5 shrink-0 ${hasCustomAccent ? '' : 'text-[#8F5E00] dark:text-[#F5B82E]'}`}
          style={hasCustomAccent ? { color: theme.accentColor } : undefined}
        >
          {icon}
        </span>
        <div className="min-w-0">
          <div className="flex items-baseline gap-2 flex-wrap">
            <h4 className={`${theme.presetTokens.titleClass} text-[#18181A] dark:text-[#F3F3F0] leading-snug`}>
              {title}
            </h4>
            {meta && (
              <span className="text-[11px] tabular-nums text-[#8A8A84] dark:text-[#777A80]">
                · {meta}
              </span>
            )}
          </div>
          {subtitle && (
            <p className="text-xs text-[#5C5C57] dark:text-[#A4A4A0] mt-0.5 leading-snug">
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {actions && <div className="flex items-center gap-1.5 flex-wrap">{actions}</div>}
    </div>
  );
};

export const WidgetFooter: React.FC<{
  appearance?: WidgetAppearance;
  className?: string;
  children: ReactNode;
}> = ({ appearance, className = '', children }) => {
  const isDark = useDarkMode();
  const theme = resolveWidgetAppearance(appearance, isDark);
  return (
    <div
      className={`${theme.densityTokens.footerPad} ${theme.presetTokens.footerClass} border-t border-[var(--border-hairline)] flex items-center justify-between gap-2 flex-wrap ${className}`.trim()}
    >
      {children}
    </div>
  );
};

export const WidgetPrimaryButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    appearance?: WidgetAppearance;
  }
> = ({ appearance, className = '', style, children, ...rest }) => {
  const isDark = useDarkMode();
  const theme = resolveWidgetAppearance(appearance, isDark);
  const useThemedColor = Boolean(
    appearance?.palette && appearance.palette !== 'warm'
  ) || Boolean(appearance?.primaryColor || appearance?.accentColor || (appearance?.colors && appearance.colors.length > 0));

  return (
    <button
      {...rest}
      className={`${WIDGET_BTN_PRIMARY} ${useThemedColor ? 'hover:opacity-90' : ''} ${className}`.trim()}
      style={
        useThemedColor
          ? {
              backgroundColor: theme.accentColor,
              color: theme.accentTextColor,
              ...style,
            }
          : style
      }
    >
      {children}
    </button>
  );
};

export const WidgetEmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, actionLabel, onAction }) => (
  <div className="px-4 py-8 text-center flex flex-col items-center justify-center gap-2">
    <Inbox className="w-6 h-6 text-[#8A8A84] dark:text-[#777A80]" />
    <p className="text-xs font-semibold text-[#18181A] dark:text-[#F3F3F0]">{title}</p>
    <p className="text-xs text-[#5C5C57] dark:text-[#A4A4A0] max-w-sm leading-relaxed">{description}</p>
    {actionLabel && onAction && (
      <button type="button" onClick={onAction} className={`${WIDGET_BTN_SECONDARY} mt-1`}>
        <RotateCcw className="w-3.5 h-3.5" />
        <span>{actionLabel}</span>
      </button>
    )}
  </div>
);

export const WidgetLoadingCard: React.FC<{ label?: string }> = ({
  label = 'Building interactive widget…',
}) => (
  <div className={WIDGET_CARD_CLASS}>
    <div className="px-4 py-3.5 flex items-center gap-2.5 text-xs text-[#5C5C57] dark:text-[#A4A4A0]">
      <Loader2 className="w-4 h-4 text-[#F5B82E] animate-spin shrink-0" />
      <span className="font-medium">{label}</span>
    </div>
  </div>
);

export const WidgetErrorCard: React.FC<{
  title?: string;
  error: string;
  fallbackText?: string;
  rawPayload?: string;
}> = ({ title = 'Unable to render widget', error, fallbackText, rawPayload }) => {
  const [showRaw, setShowRaw] = React.useState(false);

  return (
    <div className="my-3.5 rounded-2xl border border-amber-300/80 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/25 overflow-hidden">
      <div className="px-4 py-3 flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-1">
            <h4 className="text-xs font-semibold text-[#18181A] dark:text-[#F3F3F0]">{title}</h4>
            <p className="text-xs text-[#5C5C57] dark:text-[#A4A4A0]">{error}</p>
            {fallbackText && (
              <p className="text-xs text-[#18181A] dark:text-[#F3F3F0] whitespace-pre-wrap pt-1 border-t border-amber-200/70 dark:border-amber-800/50">
                {fallbackText}
              </p>
            )}
          </div>
        </div>
        {rawPayload && (
          <button
            type="button"
            onClick={() => setShowRaw(prev => !prev)}
            className={WIDGET_BTN_SECONDARY}
          >
            {showRaw ? 'Hide details' : 'View details'}
          </button>
        )}
      </div>
      {showRaw && rawPayload && (
        <pre className="px-4 py-3 text-[11px] font-mono bg-[#18181A] text-[#F3F3F0] overflow-x-auto border-t border-[var(--border-hairline)] max-h-52">
          {rawPayload}
        </pre>
      )}
    </div>
  );
};

interface BoundaryProps {
  fallbackTitle?: string;
  fallbackText?: string;
  children: ReactNode;
}

interface BoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class WidgetErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(err: Error): BoundaryState {
    return { hasError: true, errorMessage: err?.message || 'Unexpected rendering error.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('WidgetErrorBoundary caught error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <WidgetErrorCard
          title={this.props.fallbackTitle || 'Widget recovered from an error'}
          error={this.state.errorMessage}
          fallbackText={this.props.fallbackText}
        />
      );
    }
    return this.props.children;
  }
}
