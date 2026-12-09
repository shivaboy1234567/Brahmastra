import type { WidgetActionEvent } from '../../lib/widgets/types.ts';

export interface WidgetRuntimeContextProps {
  storageKey: string | null;
  widgetId: string;
  onEmitAction: (event: WidgetActionEvent) => void;
}
