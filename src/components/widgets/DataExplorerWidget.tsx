import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Database,
  Download,
  Search,
  Send,
  Table as TableIcon,
} from 'lucide-react';
import type { DataExplorerWidgetData } from '../../lib/widgets/types.ts';
import { resolveWidgetAppearance } from '../../lib/widgets/appearance.ts';
import {
  buildCsvContent,
  computeNumericColumnStats,
  queryTableData,
} from '../../lib/widgets/helpers.ts';
import {
  WIDGET_BTN_SECONDARY,
  WIDGET_INPUT_CLASS,
  WidgetCard,
  WidgetEmptyState,
  WidgetFooter,
  WidgetHeader,
  WidgetPrimaryButton,
  useDarkMode,
} from './WidgetShell.tsx';
import type { WidgetRuntimeContextProps } from './widgetProps.ts';

interface Props extends WidgetRuntimeContextProps {
  widget: DataExplorerWidgetData;
}

export const DataExplorerWidget: React.FC<Props> = ({
  widget,
  widgetId,
  onEmitAction,
}) => {
  const isDark = useDarkMode();
  const theme = useMemo(() => resolveWidgetAppearance(widget.appearance, isDark), [widget.appearance, isDark]);

  const numericColIndices = useMemo(() => {
    const indices: number[] = [];
    for (let c = 0; c < widget.columns.length; c++) {
      if (computeNumericColumnStats(widget.rows, c) !== null) {
        indices.push(c);
      }
    }
    return indices;
  }, [widget.columns, widget.rows]);

  const initialValueIdx = useMemo(() => {
    if (widget.valueColumn) {
      const found = widget.columns.indexOf(widget.valueColumn);
      if (found >= 0) return found;
    }
    return numericColIndices[0] ?? -1;
  }, [widget.columns, widget.valueColumn, numericColIndices]);

  const initialLabelIdx = useMemo(() => {
    if (widget.labelColumn) {
      const found = widget.columns.indexOf(widget.labelColumn);
      if (found >= 0) return found;
    }
    return 0;
  }, [widget.columns, widget.labelColumn]);

  const [viewMode, setViewMode] = useState<'table' | 'chart'>(
    widget.defaultView === 'chart' && initialValueIdx >= 0 ? 'chart' : 'table'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [sortColIdx, setSortColIdx] = useState<number | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [selectedMetricCol, setSelectedMetricCol] = useState<number>(initialValueIdx);
  const [selectedLabelCol, setSelectedLabelCol] = useState<number>(initialLabelIdx);

  const queried = useMemo(
    () =>
      queryTableData(widget.rows, {
        search: searchQuery,
        sortColumnIndex: sortColIdx,
        sortDirection: sortDir,
        page,
        pageSize: widget.pageSize,
      }),
    [widget.rows, searchQuery, sortColIdx, sortDir, page, widget.pageSize]
  );

  const activeStats = useMemo(() => {
    if (selectedMetricCol < 0) return null;
    return computeNumericColumnStats(queried.filteredRows, selectedMetricCol);
  }, [queried.filteredRows, selectedMetricCol]);

  const handleSort = (colIdx: number) => {
    if (sortColIdx === colIdx) {
      setSortDir(d => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortColIdx(colIdx);
      setSortDir('asc');
    }
  };

  const handleExportCsv = () => {
    const csv = buildCsvContent(widget.columns, queried.filteredRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(widget.title || 'dataset').toLowerCase().replace(/[^a-z0-9]+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const chartPoints = useMemo(() => {
    if (selectedMetricCol < 0) return [];
    return queried.filteredRows.slice(0, 20).flatMap((row, idx) => {
      const rawNum = row[selectedMetricCol];
      const num =
        typeof rawNum === 'number'
          ? rawNum
          : Number(String(rawNum ?? '').replace(/[$,%\s,]/g, ''));
      if (!Number.isFinite(num)) return [];
      const label = String(row[selectedLabelCol] ?? `Row ${idx + 1}`);
      return [{ label, value: num }];
    });
  }, [queried.filteredRows, selectedMetricCol, selectedLabelCol]);

  if (widget.columns.length === 0) {
    return (
      <WidgetCard appearance={widget.appearance}>
        <WidgetHeader
          appearance={widget.appearance}
          icon={<Database className="w-4 h-4" />}
          title={widget.title || 'Data Explorer'}
          subtitle={widget.subtitle}
        />
        <WidgetEmptyState
          title="No dataset provided"
          description="Supply structured columns and rows to explore, aggregate, and chart your dataset."
        />
      </WidgetCard>
    );
  }

  const chartMax = Math.max(1, ...chartPoints.map(p => p.value));

  return (
    <WidgetCard appearance={widget.appearance}>
      <WidgetHeader
        appearance={widget.appearance}
        icon={<Database className="w-4 h-4" />}
        title={widget.title || 'Dataset Explorer'}
        subtitle={widget.subtitle}
        meta={`${queried.filteredRows.length} / ${widget.rows.length} rows`}
        actions={
          <>
            <div className="inline-flex items-center rounded-lg border border-[var(--border-hairline)] bm-card p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                style={
                  viewMode === 'table'
                    ? { backgroundColor: theme.accentColor, color: theme.accentTextColor }
                    : undefined
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B82E] ${
                  viewMode === 'table'
                    ? 'font-semibold'
                    : 'text-[#5C5C57] dark:text-[#A4A4A0] hover:text-[#18181A] dark:hover:text-[#F3F3F0]'
                }`}
              >
                <TableIcon className="w-3.5 h-3.5" />
                <span>Table</span>
              </button>
              <button
                type="button"
                disabled={numericColIndices.length === 0}
                onClick={() => setViewMode('chart')}
                style={
                  viewMode === 'chart'
                    ? { backgroundColor: theme.accentColor, color: theme.accentTextColor }
                    : undefined
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B82E] ${
                  viewMode === 'chart'
                    ? 'font-semibold'
                    : 'text-[#5C5C57] dark:text-[#A4A4A0] hover:text-[#18181A] dark:hover:text-[#F3F3F0]'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Chart</span>
              </button>
            </div>
            <button type="button" onClick={handleExportCsv} className={WIDGET_BTN_SECONDARY}>
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
          </>
        }
      />

      {/* Search + Numeric Metric Selector */}
      <div className={`${theme.densityTokens.sectionPad} border-b border-[var(--border-hairline)] flex flex-wrap items-center gap-2`}>
        <div className="relative flex-1 min-w-[160px]">
          <Search className="w-3.5 h-3.5 text-[#8A8A84] dark:text-[#777A80] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search records…"
            aria-label="Search dataset"
            className={`${WIDGET_INPUT_CLASS} w-full pl-8`}
          />
        </div>

        {numericColIndices.length > 0 && (
          <select
            value={selectedMetricCol}
            onChange={e => setSelectedMetricCol(Number(e.target.value))}
            aria-label="Numeric metric column"
            className={WIDGET_INPUT_CLASS}
          >
            {numericColIndices.map(idx => (
              <option key={idx} value={idx}>
                Metric: {widget.columns[idx]}
              </option>
            ))}
          </select>
        )}

        {viewMode === 'chart' && (
          <select
            value={selectedLabelCol}
            onChange={e => setSelectedLabelCol(Number(e.target.value))}
            aria-label="Chart label column"
            className={WIDGET_INPUT_CLASS}
          >
            {widget.columns.map((c, idx) => (
              <option key={idx} value={idx}>
                Label: {c}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Grounded Summary Stats Strip */}
      {activeStats && (
        <div className={`${theme.densityTokens.sectionPad} border-b border-[var(--border-hairline)] bm-surface-subtle grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs`}>
          <div>
            <span className="text-[11px] text-[#8A8A84] dark:text-[#777A80] block">Count</span>
            <span className="font-mono tabular-nums font-semibold text-[#18181A] dark:text-[#F3F3F0]">
              {activeStats.count}
            </span>
          </div>
          <div>
            <span className="text-[11px] text-[#8A8A84] dark:text-[#777A80] block">Min</span>
            <span className="font-mono tabular-nums font-semibold text-[#18181A] dark:text-[#F3F3F0]">
              {activeStats.min.toLocaleString(undefined, { maximumFractionDigits: 2 })}
            </span>
          </div>
          <div>
            <span className="text-[11px] text-[#8A8A84] dark:text-[#777A80] block">Max</span>
            <span className="font-mono tabular-nums font-semibold text-[#18181A] dark:text-[#F3F3F0]">
              {activeStats.max.toLocaleString(undefined, { maximumFractionDigits: 2 })}
            </span>
          </div>
          <div>
            <span className="text-[11px] text-[#8A8A84] dark:text-[#777A80] block">Average</span>
            <span className="font-mono tabular-nums font-semibold text-[#18181A] dark:text-[#F3F3F0]">
              {activeStats.avg.toLocaleString(undefined, { maximumFractionDigits: 2 })}
            </span>
          </div>
          <div>
            <span className="text-[11px] text-[#8A8A84] dark:text-[#777A80] block">Sum</span>
            <span className="font-mono tabular-nums font-semibold text-[#18181A] dark:text-[#F3F3F0]">
              {activeStats.sum.toLocaleString(undefined, { maximumFractionDigits: 2 })}
            </span>
          </div>
        </div>
      )}

      {/* Body: Table or Chart */}
      {queried.filteredRows.length === 0 ? (
        <WidgetEmptyState
          title="No matching records"
          description="Try clearing your search filter."
          actionLabel="Reset search"
          onAction={() => setSearchQuery('')}
        />
      ) : viewMode === 'chart' ? (
        <div className={`${theme.densityTokens.bodyPad} space-y-2.5`}>
          {chartPoints.length === 0 ? (
            <WidgetEmptyState
              title="No numeric rows to chart"
              description="Switch back to Table view or select a numeric column."
            />
          ) : (
            <div className={theme.densityTokens.rowGap}>
              {chartPoints.map((pt, idx) => {
                const widthPct = Math.max(2, Math.round((Math.max(0, pt.value) / chartMax) * 100));
                const barColor = theme.seriesColors[idx % theme.seriesColors.length];
                return (
                  <div key={idx} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#5C5C57] dark:text-[#D5D5D0] truncate max-w-[65%]">
                        {pt.label}
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-[#18181A] dark:text-[#F3F3F0]">
                        {pt.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-[#F6F5F0] dark:bg-[#24262A] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${widthPct}%`, backgroundColor: barColor }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-[#F6F5F0]/80 dark:bg-[#24262A]/65 border-b border-[var(--border-hairline)]">
              <tr>
                {widget.columns.map((col, idx) => {
                  const isSorted = sortColIdx === idx;
                  return (
                    <th key={idx} className={`${theme.densityTokens.cellPad} font-semibold text-[#18181A] dark:text-[#F3F3F0] whitespace-nowrap`}>
                      <button
                        type="button"
                        onClick={() => handleSort(idx)}
                        style={isSorted ? { color: theme.accentColor } : undefined}
                        className="inline-flex items-center gap-1 cursor-pointer hover:opacity-80 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B82E]"
                      >
                        <span>{col}</span>
                        {isSorted &&
                          (sortDir === 'asc' ? (
                            <ArrowUp className="w-3 h-3" style={{ color: theme.accentColor }} />
                          ) : (
                            <ArrowDown className="w-3 h-3" style={{ color: theme.accentColor }} />
                          ))}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {queried.pagedRows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-[#F6F5F0]/60 dark:hover:bg-[#24262A]/40">
                  {widget.columns.map((_, cIdx) => (
                    <td
                      key={cIdx}
                      className={`${theme.densityTokens.cellPad} text-[#5C5C57] dark:text-[#D5D5D0] tabular-nums whitespace-nowrap`}
                    >
                      {String(row[cIdx] ?? '—')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <WidgetFooter appearance={widget.appearance}>
        <div className="flex items-center gap-2">
          {queried.totalPages > 1 && viewMode === 'table' && (
            <>
              <button
                type="button"
                disabled={queried.safePage <= 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
                className={WIDGET_BTN_SECONDARY}
              >
                Prev
              </button>
              <span className="text-[11px] tabular-nums text-[#8A8A84] dark:text-[#777A80]">
                {queried.safePage}/{queried.totalPages}
              </span>
              <button
                type="button"
                disabled={queried.safePage >= queried.totalPages}
                onClick={() => setPage(p => Math.min(queried.totalPages, p + 1))}
                className={WIDGET_BTN_SECONDARY}
              >
                Next
              </button>
            </>
          )}
        </div>
        <WidgetPrimaryButton
          type="button"
          appearance={widget.appearance}
          disabled={queried.filteredRows.length === 0}
          onClick={() => {
            const metricName = selectedMetricCol >= 0 ? widget.columns[selectedMetricCol] : undefined;
            const statsNote =
              activeStats && metricName
                ? ` (${metricName}: count=${activeStats.count}, min=${activeStats.min}, max=${activeStats.max}, avg=${activeStats.avg.toFixed(2)}, sum=${activeStats.sum})`
                : '';
            onEmitAction({
              widgetType: 'data_explorer',
              widgetId,
              actionType: 'data_explorer_analyze',
              summary: `Analyze dataset slice "${widget.title || 'Dataset'}" (${queried.filteredRows.length} rows${searchQuery ? `, filter="${searchQuery}"` : ''})${statsNote}. Highlight key insights and outliers.`,
              data: {
                title: widget.title,
                rowCount: queried.filteredRows.length,
                searchQuery,
                stats: activeStats,
              },
            });
          }}
        >
          <Send className="w-3.5 h-3.5" />
          <span>Analyze with assistant</span>
        </WidgetPrimaryButton>
      </WidgetFooter>
    </WidgetCard>
  );
};
