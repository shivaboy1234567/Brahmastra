import type {
  ChecklistItemData,
  ChecklistPriority,
  QuizQuestionData,
  WidgetActionEvent,
  WidgetActionType,
} from './types.ts';

const ALLOWED_ACTION_TYPES = new Set<WidgetActionType>([
  'checklist_progress',
  'calculator_result',
  'quiz_result',
  'flashcard_progress',
  'kanban_summary',
  'form_submit',
  'question_answer',
  'data_explorer_analyze',
]);

export function validateWidgetActionEvent(event: unknown): event is WidgetActionEvent {
  if (!event || typeof event !== 'object') return false;
  const candidate = event as Record<string, unknown>;
  if (typeof candidate.widgetType !== 'string' || !candidate.widgetType) return false;
  if (typeof candidate.actionType !== 'string' || !ALLOWED_ACTION_TYPES.has(candidate.actionType as WidgetActionType)) {
    return false;
  }
  if (typeof candidate.summary !== 'string' || !candidate.summary.trim()) return false;
  if (!candidate.data || typeof candidate.data !== 'object') return false;
  return true;
}

export function formatWidgetActionMessage(event: WidgetActionEvent): string {
  return event.summary.trim().slice(0, 4000);
}

export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  // Neutralize spreadsheet formula prefixes and properly quote fields with commas/quotes/newlines
  const safeStr = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safeStr.replace(/"/g, '""')}"`;
}

export function buildCsvContent(columns: string[], rows: Array<Array<string | number>>): string {
  const headerLine = columns.map(escapeCsvCell).join(',');
  const rowLines = rows.map(row => columns.map((_, idx) => escapeCsvCell(row[idx] ?? '')).join(','));
  return [headerLine, ...rowLines].join('\n');
}

export function computeChecklistStats(items: ChecklistItemData[]): {
  total: number;
  completed: number;
  pending: number;
  percent: number;
} {
  const total = items.length;
  const completed = items.filter(i => i.done).length;
  const pending = total - completed;
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  return { total, completed, pending, percent };
}

export function filterChecklistItems(
  items: ChecklistItemData[],
  options: {
    search?: string;
    status?: 'all' | 'pending' | 'completed';
    priority?: 'all' | ChecklistPriority;
  }
): ChecklistItemData[] {
  const query = (options.search || '').trim().toLowerCase();
  const status = options.status || 'all';
  const priority = options.priority || 'all';

  return items.filter(item => {
    if (status === 'pending' && item.done) return false;
    if (status === 'completed' && !item.done) return false;
    if (priority !== 'all' && item.priority !== priority) return false;
    if (query) {
      const haystack = `${item.text} ${item.category || ''} ${item.priority}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}

export function reorderArrayItem<T>(items: T[], index: number, direction: -1 | 1): T[] {
  const targetIndex = index + direction;
  if (index < 0 || index >= items.length || targetIndex < 0 || targetIndex >= items.length) {
    return items;
  }
  const copy = [...items];
  const [moved] = copy.splice(index, 1);
  copy.splice(targetIndex, 0, moved);
  return copy;
}

export function queryTableData(
  rows: Array<Array<string | number>>,
  options: {
    search?: string;
    filterColumnIndex?: number | null;
    filterValue?: string;
    sortColumnIndex?: number | null;
    sortDirection?: 'asc' | 'desc';
    page?: number;
    pageSize?: number;
  }
): {
  filteredRows: Array<Array<string | number>>;
  pagedRows: Array<Array<string | number>>;
  totalPages: number;
  safePage: number;
} {
  const search = (options.search || '').trim().toLowerCase();
  const filterIdx = options.filterColumnIndex ?? null;
  const filterVal = (options.filterValue || '').trim().toLowerCase();

  let filtered = rows.filter(row => {
    if (filterIdx !== null && filterIdx >= 0 && filterVal) {
      const cell = String(row[filterIdx] ?? '').toLowerCase();
      if (cell !== filterVal) return false;
    }
    if (search) {
      const matches = row.some(cell => String(cell ?? '').toLowerCase().includes(search));
      if (!matches) return false;
    }
    return true;
  });

  if (options.sortColumnIndex !== null && options.sortColumnIndex !== undefined && options.sortColumnIndex >= 0) {
    const colIdx = options.sortColumnIndex;
    const dir = options.sortDirection === 'desc' ? -1 : 1;
    filtered = [...filtered].sort((a, b) => {
      const rawA = a[colIdx] ?? '';
      const rawB = b[colIdx] ?? '';
      const numA = typeof rawA === 'number' ? rawA : Number(String(rawA).replace(/[$,%\s,]/g, ''));
      const numB = typeof rawB === 'number' ? rawB : Number(String(rawB).replace(/[$,%\s,]/g, ''));
      if (String(rawA).trim() !== '' && String(rawB).trim() !== '' && !Number.isNaN(numA) && !Number.isNaN(numB)) {
        return (numA - numB) * dir;
      }
      return String(rawA).localeCompare(String(rawB)) * dir;
    });
  }

  const pageSize = Math.max(1, options.pageSize || 10);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(Math.max(1, options.page || 1), totalPages);
  const start = (safePage - 1) * pageSize;
  const pagedRows = filtered.slice(start, start + pageSize);

  return { filteredRows: filtered, pagedRows, totalPages, safePage };
}

export function computeQuizScore(
  questions: QuizQuestionData[],
  selections: Record<string, string[]>
): {
  total: number;
  answeredCount: number;
  correctCount: number;
  percent: number;
  perQuestion: Record<string, boolean>;
} {
  const perQuestion: Record<string, boolean> = {};
  let answeredCount = 0;
  let correctCount = 0;

  for (const q of questions) {
    const selected = selections[q.id] || [];
    if (selected.length > 0) answeredCount++;

    const correctIds = q.options.filter(o => o.isCorrect).map(o => o.id).sort();
    const selectedSorted = [...selected].sort();

    const isExactMatch =
      correctIds.length > 0 &&
      correctIds.length === selectedSorted.length &&
      correctIds.every((id, idx) => id === selectedSorted[idx]);

    perQuestion[q.id] = isExactMatch;
    if (isExactMatch) correctCount++;
  }

  const total = questions.length;
  const percent = total > 0 ? Math.round((correctCount / total) * 100) : 0;
  return { total, answeredCount, correctCount, percent, perQuestion };
}

export function computeNumericColumnStats(
  rows: Array<Array<string | number>>,
  columnIndex: number
): { count: number; min: number; max: number; sum: number; avg: number } | null {
  const nums: number[] = [];
  for (const row of rows) {
    const raw = row[columnIndex];
    if (raw === undefined || raw === null || raw === '') continue;
    const val = typeof raw === 'number' ? raw : Number(String(raw).replace(/[$,%\s,]/g, ''));
    if (Number.isFinite(val)) {
      nums.push(val);
    }
  }
  if (nums.length === 0) return null;
  let min = nums[0];
  let max = nums[0];
  let sum = 0;
  for (const n of nums) {
    if (n < min) min = n;
    if (n > max) max = n;
    sum += n;
  }
  return {
    count: nums.length,
    min,
    max,
    sum,
    avg: sum / nums.length,
  };
}
