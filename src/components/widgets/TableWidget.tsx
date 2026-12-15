import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Columns,
  Copy,
  Download,
  Search,
  Table as TableIcon,
} from 'lucide-react';
import type { TableWidgetData } from '../../lib/widgets/types.ts';
import { resolveWidgetAppearance } from '../../lib/widgets/appearance.ts';
import { buildCsvContent, queryTableData } from '../../lib/widgets/helpers.ts';
import {
  WIDGET_BTN_SECONDARY,
  WIDGET_INPUT_CLASS,
  WidgetCard,
  WidgetEmptyState,
  WidgetFooter,
  WidgetHeader,
  useDarkMode,
} from './WidgetShell.tsx';
import type { WidgetRuntimeContextProps } from './widgetProps.ts';

interface Props extends WidgetRuntimeContextProps {
  widget: TableWidgetData;
}

export const TableWidget: React.FC<Props> = ({ widget }) => {
  const isDark = useDarkMode();
  const theme = useMemo(() => resolveWidgetAppearance(widget.appearance, isDark), [widget.appearance, isDark]);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterColIndex, setFilterColIndex] = useState<number>(0);
  const [filterValue, setFilterValue] = useState('');
  const [sortColIndex, setSortColIndex] = useState<number | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [hiddenCols, setHiddenCols] = useState<Record<number, boolean>>({});
  const [showColumnMenu, setShowColumnMenu] = useState(false);
  const [selectedRowIndices, setSelectedRowIndices] = useState<Record<number, boolean>>({});
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null);

  const visibleColIndices = useMemo(
    () => widget.columns.map((_, idx) => idx).filter(idx => !hiddenCols[idx]),
    [widget.columns, hiddenCols]
  );

  const distinctFilterOptions = useMemo(() => {
    const vals = new Set<string>();
    for (const row of widget.rows) {
      const cell = String(row[filterColIndex] ?? '').trim();
      if (cell) vals.add(cell);
      if (vals.size >= 30) break;
    }
    return Array.from(vals).sort();
  }, [widget.rows, filterColIndex]);

  const queried = useMemo(
    () =>
      queryTableData(widget.rows, {
        search: searchQuery,
        filterColumnIndex: filterValue ? filterColIndex : null,
        filterValue,
        sortColumnIndex: sortColIndex,
        sortDirection: sortDir,
        page,
        pageSize: widget.pageSize,
      }),
    [widget.rows, searchQuery, filterColIndex, filterValue, sortColIndex, sortDir, page, widget.pageSize]
  );

  const handleSort = (colIdx: number) => {
    if (!widget.sortable) return;
    if (sortColIndex === colIdx) {
      setSortDir(d => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortColIndex(colIdx);
      setSortDir('asc');
    }
  };

  const handleExportCsv = () => {
    const cols = visibleColIndices.map(i => widget.columns[i]);
    const rows = queried.filteredRows.map(r => visibleColIndices.map(i => r[i] ?? ''));
    const csv = buildCsvContent(cols, rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(widget.title || 'table').toLowerCase().replace(/[^a-z0-9]+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const selectedIndices = Object.entries(selectedRowIndices)
    .filter(([, checked]) => checked)
    .map(([k]) => Number(k));

  const handleCopyRows = () => {
    const cols = visibleColIndices.map(i => widget.columns[i]);
    const sourceRows =
      selectedIndices.length > 0
        ? selectedIndices.map(idx => queried.pagedRows[idx]).filter(Boolean)
        : queried.filteredRows;
    const csv = buildCsvContent(
      cols,
      sourceRows.map(r => visibleColIndices.map(i => r[i] ?? ''))
    );
    navigator.clipboard.writeText(csv);
    setCopiedNotice(selectedIndices.length > 0 ? `Copied ${selectedIndices.length} rows` : 'Copied CSV');
    setTimeout(() => setCopiedNotice(null), 1800);
  };

  if (widget.columns.length === 0) {
    return (
      <WidgetCard appearance={widget.appearance}>
        <WidgetHeader
          appearance={widget.appearance}
          icon={<TableIcon className="w-4 h-4" />}
          title={widget.title || 'Data Table'}
          subtitle={widget.subtitle}
        />
        <WidgetEmptyState
          title="No table columns provided"
          description="This table widget did not include column definitions."
        />
      </WidgetCard>
    );
  }

  return (
    <WidgetCard appearance={widget.appearance}>
      <WidgetHeader
        appearance={widget.appearance}
        icon={<TableIcon className="w-4 h-4" />}
        title={widget.title || 'Interactive Table'}
        subtitle={widget.subtitle}
        meta={`${queried.filteredRows.length} rows`}
        actions={
          <div className="relative flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setShowColumnMenu(prev => !prev)}
              aria-expanded={showColumnMenu}
              className={WIDGET_BTN_SECONDARY}
            >
              <Columns className="w-3.5 h-3.5" />
              <span>Columns</span>
            </button>
            <button type="button" onClick={handleCopyRows} className={WIDGET_BTN_SECONDARY}>
              {copiedNotice ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedNotice || (selectedIndices.length > 0 ? `Copy (${selectedIndices.length})` : 'Copy CSV')}</span>
            </button>
            <button type="button" onClick={handleExportCsv} className={WIDGET_BTN_SECONDARY}>
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>

            {showColumnMenu && (
              <div className="absolute right-0 top-9 z-30 w-52 rounded-xl bm-popover p-2 space-y-1">
                {widget.columns.map((col, idx) => (
                  <label
                    key={idx}
                    className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-[#F6F5F0] dark:hover:bg-[#24262A] text-xs text-[#18181A] dark:text-[#F3F3F0] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={!hiddenCols[idx]}
                      style={{ accentColor: theme.accentColor }}
                      onChange={() => {
                        if (!hiddenCols[idx] && visibleColIndices.length <= 1) return;
                        setHiddenCols(prev => ({ ...prev, [idx]: !prev[idx] }));
                      }}
                    />
                    <span className="truncate">{col}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        }
      />

      {/* Search & Column Filter Toolbar */}
      {widget.searchable && (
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
              placeholder="Search table rows…"
              aria-label="Search table rows"
              className={`${WIDGET_INPUT_CLASS} w-full pl-8`}
            />
          </div>

          <select
            value={filterColIndex}
            onChange={e => {
              setFilterColIndex(Number(e.target.value));
              setFilterValue('');
              setPage(1);
            }}
            aria-label="Select column to filter"
            className={WIDGET_INPUT_CLASS}
          >
            {widget.columns.map((col, idx) => (
              <option key={idx} value={idx}>
                {col}
              </option>
            ))}
          </select>

          <select
            value={filterValue}
            onChange={e => {
              setFilterValue(e.target.value);
              setPage(1);
            }}
            aria-label="Filter column value"
            className={`${WIDGET_INPUT_CLASS} max-w-[160px]`}
          >
            <option value="">All values</option>
            {distinctFilterOptions.map(opt => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Table Content */}
      {widget.rows.length === 0 ? (
        <WidgetEmptyState
          title="No rows provided"
          description="This table currently contains zero data rows."
        />
      ) : queried.pagedRows.length === 0 ? (
        <WidgetEmptyState
          title="No matching rows"
          description="Try clearing your search or column filter."
          actionLabel="Clear filters"
          onAction={() => {
            setSearchQuery('');
            setFilterValue('');
            setPage(1);
          }}
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-[#F6F5F0]/80 dark:bg-[#24262A]/65 border-b border-[var(--border-hairline)]">
              <tr>
                <th className={`${theme.densityTokens.cellPad} w-8`}>
                  <span className="sr-only">Select</span>
                </th>
                {visibleColIndices.map(colIdx => {
                  const colName = widget.columns[colIdx];
                  const isSorted = sortColIndex === colIdx;
                  return (
                    <th key={colIdx} className={`${theme.densityTokens.cellPad} font-semibold text-[#18181A] dark:text-[#F3F3F0] whitespace-nowrap`}>
                      <button
                        type="button"
                        onClick={() => handleSort(colIdx)}
                        className={`inline-flex items-center gap-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B82E] ${
                          widget.sortable ? 'cursor-pointer hover:opacity-80' : 'cursor-default'
                        }`}
                        style={isSorted ? { color: theme.accentColor } : undefined}
                      >
                        <span>{colName}</span>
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
              {queried.pagedRows.map((row, rIdx) => {
                const isSelected = Boolean(selectedRowIndices[rIdx]);
                return (
                  <tr
                    key={rIdx}
                    style={isSelected ? { backgroundColor: theme.accentSoft } : undefined}
                    className={`transition-colors ${
                      isSelected ? '' : 'hover:bg-[#F6F5F0]/60 dark:hover:bg-[#24262A]/40'
                    }`}
                  >
                    <td className={theme.densityTokens.cellPad}>
                      <input
                        type="checkbox"
                        aria-label={`Select row ${rIdx + 1}`}
                        checked={isSelected}
                        style={{ accentColor: theme.accentColor }}
                        onChange={() =>
                          setSelectedRowIndices(prev => ({ ...prev, [rIdx]: !prev[rIdx] }))
                        }
                      />
                    </td>
                    {visibleColIndices.map(colIdx => (
                      <td
                        key={colIdx}
                        className={`${theme.densityTokens.cellPad} text-[#5C5C57] dark:text-[#D5D5D0] tabular-nums whitespace-nowrap`}
                      >
                        {String(row[colIdx] ?? '—')}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination Footer */}
      {queried.totalPages > 1 && (
        <WidgetFooter appearance={widget.appearance}>
          <span className="text-[11px] tabular-nums text-[#8A8A84] dark:text-[#777A80]">
            Page {queried.safePage} of {queried.totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={queried.safePage <= 1}
              onClick={() => setPage(p => Math.max(1, p - 1))}
              className={WIDGET_BTN_SECONDARY}
            >
              Prev
            </button>
            <button
              type="button"
              disabled={queried.safePage >= queried.totalPages}
              onClick={() => setPage(p => Math.min(queried.totalPages, p + 1))}
              className={WIDGET_BTN_SECONDARY}
            >
              Next
            </button>
          </div>
        </WidgetFooter>
      )}
    </WidgetCard>
  );
};
