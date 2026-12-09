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
import { buildCsvContent, queryTableData } from '../../lib/widgets/helpers.ts';
import {
  WIDGET_BTN_SECONDARY,
  WIDGET_CARD_CLASS,
  WIDGET_FOOTER_CLASS,
  WidgetEmptyState,
  WidgetHeader,
} from './WidgetShell.tsx';
import type { WidgetRuntimeContextProps } from './widgetProps.ts';

interface Props extends WidgetRuntimeContextProps {
  widget: TableWidgetData;
}

export const TableWidget: React.FC<Props> = ({ widget }) => {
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
      <div className={WIDGET_CARD_CLASS}>
        <WidgetHeader icon={<TableIcon className="w-4 h-4" />} title={widget.title || 'Data Table'} />
        <WidgetEmptyState
          title="No table columns provided"
          description="This table widget did not include column definitions."
        />
      </div>
    );
  }

  return (
    <div className={WIDGET_CARD_CLASS}>
      <WidgetHeader
        icon={<TableIcon className="w-4 h-4" />}
        title={widget.title || 'Interactive Table'}
        subtitle={widget.subtitle}
        meta={`${queried.filteredRows.length} rows`}
        actions={
          <div className="relative flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setShowColumnMenu(prev => !prev)}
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
              <div className="absolute right-0 top-9 z-20 w-48 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 shadow-lg p-2 space-y-1">
                {widget.columns.map((col, idx) => (
                  <label
                    key={idx}
                    className="flex items-center gap-2 px-2 py-1 rounded-md hover:bg-stone-100 dark:hover:bg-stone-800 text-xs text-stone-700 dark:text-stone-200 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={!hiddenCols[idx]}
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
        <div className="px-4 py-2.5 border-b border-stone-100 dark:border-stone-800/70 flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[160px]">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search table rows…"
              aria-label="Search table rows"
              className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50/70 dark:bg-stone-800/50 text-xs text-stone-800 dark:text-stone-100 outline-none focus:border-amber-400"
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
            className="px-2 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs text-stone-700 dark:text-stone-200 outline-none"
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
            className="px-2 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs text-stone-700 dark:text-stone-200 outline-none max-w-[150px]"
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
            <thead className="bg-stone-100/80 dark:bg-stone-800/70 border-b border-stone-200 dark:border-stone-700">
              <tr>
                <th className="px-3 py-2.5 w-8">
                  <span className="sr-only">Select</span>
                </th>
                {visibleColIndices.map(colIdx => {
                  const colName = widget.columns[colIdx];
                  const isSorted = sortColIndex === colIdx;
                  return (
                    <th key={colIdx} className="px-3.5 py-2.5 font-semibold text-stone-800 dark:text-stone-200 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSort(colIdx)}
                        className={`inline-flex items-center gap-1 ${widget.sortable ? 'cursor-pointer hover:text-amber-600 dark:hover:text-amber-400' : 'cursor-default'}`}
                      >
                        <span>{colName}</span>
                        {isSorted &&
                          (sortDir === 'asc' ? (
                            <ArrowUp className="w-3 h-3 text-amber-500" />
                          ) : (
                            <ArrowDown className="w-3 h-3 text-amber-500" />
                          ))}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800/60">
              {queried.pagedRows.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  className={`transition-colors ${
                    selectedRowIndices[rIdx]
                      ? 'bg-amber-50/70 dark:bg-amber-950/20'
                      : 'hover:bg-stone-50/70 dark:hover:bg-stone-800/35'
                  }`}
                >
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      aria-label={`Select row ${rIdx + 1}`}
                      checked={Boolean(selectedRowIndices[rIdx])}
                      onChange={() =>
                        setSelectedRowIndices(prev => ({ ...prev, [rIdx]: !prev[rIdx] }))
                      }
                    />
                  </td>
                  {visibleColIndices.map(colIdx => (
                    <td
                      key={colIdx}
                      className="px-3.5 py-2 text-stone-700 dark:text-stone-300 tabular-nums whitespace-nowrap"
                    >
                      {String(row[colIdx] ?? '—')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination Footer */}
      {queried.totalPages > 1 && (
        <div className={WIDGET_FOOTER_CLASS}>
          <span className="text-[11px] font-mono tabular-nums text-stone-500 dark:text-stone-400">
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
        </div>
      )}
    </div>
  );
};
