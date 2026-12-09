import React, { useMemo } from 'react';
import { validateAndNormalizeWidget } from '../lib/widgets/validator.ts';
import {
  buildWidgetStorageKey,
  computeDeterministicWidgetId,
} from '../lib/widgets/persistence.ts';
import {
  formatWidgetActionMessage,
  validateWidgetActionEvent,
} from '../lib/widgets/helpers.ts';
import type { WidgetActionEvent } from '../lib/widgets/types.ts';
import { WIDGET_REGISTRY } from './widgets/registry.tsx';
import {
  WidgetErrorBoundary,
  WidgetErrorCard,
  WidgetLoadingCard,
} from './widgets/WidgetShell.tsx';

export interface InteractiveWidgetProps {
  data: unknown;
  rawContent?: string;
  widgetId?: string;
  conversationId?: string;
  userId?: string;
  isStreaming?: boolean;
  onSendMessage?: (text: string) => void;
  onWidgetAction?: (event: WidgetActionEvent) => void;
}

export const InteractiveWidget: React.FC<InteractiveWidgetProps> = ({
  data,
  rawContent,
  widgetId,
  conversationId,
  userId,
  isStreaming,
  onSendMessage,
  onWidgetAction,
}) => {
  const resolvedWidgetId = useMemo(() => {
    if (widgetId && widgetId.trim()) return widgetId.trim();
    try {
      const seed = rawContent || JSON.stringify(data) || 'widget';
      return computeDeterministicWidgetId(seed);
    } catch {
      return 'widget_default';
    }
  }, [widgetId, rawContent, data]);

  const storageKey = useMemo(
    () =>
      buildWidgetStorageKey({
        userId,
        conversationId,
        widgetId: resolvedWidgetId,
      }),
    [userId, conversationId, resolvedWidgetId]
  );

  const validation = useMemo(() => validateAndNormalizeWidget(data), [data]);

  const handleEmitAction = (event: WidgetActionEvent) => {
    if (!validateWidgetActionEvent(event)) return;
    if (onWidgetAction) {
      onWidgetAction(event);
    } else if (onSendMessage) {
      onSendMessage(formatWidgetActionMessage(event));
    }
  };

  if (isStreaming && !validation.ok) {
    return <WidgetLoadingCard label="Streaming interactive widget…" />;
  }

  if (!validation.ok) {
    return (
      <WidgetErrorCard
        title="Interactive widget could not be rendered"
        error={validation.error}
        fallbackText={validation.readableFallback}
        rawPayload={rawContent}
      />
    );
  }

  const entry = WIDGET_REGISTRY[validation.widget.type];
  if (!entry) {
    return (
      <WidgetErrorCard
        title="Unsupported widget type"
        error={`No renderer registered for widget type "${validation.widget.type}".`}
        rawPayload={rawContent}
      />
    );
  }

  return (
    <WidgetErrorBoundary
      fallbackTitle={validation.widget.title || entry.label}
      fallbackText={validation.widget.subtitle}
    >
      {entry.render(validation.widget, {
        storageKey,
        widgetId: resolvedWidgetId,
        onEmitAction: handleEmitAction,
      })}
    </WidgetErrorBoundary>
  );
};

export default InteractiveWidget;
