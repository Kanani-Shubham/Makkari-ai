'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  Maximize2,
  Minimize2,
  Download,
  Search,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Copy,
  Check,
  FileSpreadsheet,
  FileText,
  FileCode,
  Image as ImageIcon,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
} from 'lucide-react';
import { ChatAttachment } from '@/lib/ai/types';
import { FileIntelligence } from '@/lib/files/file-intelligence';
import { parseCsv, sanitizeCellForDisplay } from '@/lib/files/parsers/csv-parser';

interface FileViewerModalProps {
  isOpen: boolean;
  onClose: () => void;
  attachment: ChatAttachment | null;
  targetRowNumber?: number | null;
  onAskMakkari?: (prompt: string) => void;
}

export function FileViewerModal({
  isOpen,
  onClose,
  attachment,
  targetRowNumber,
  onAskMakkari,
}: FileViewerModalProps) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [copiedCell, setCopiedCell] = useState<string | null>(null);
  const [copiedRow, setCopiedRow] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [highlightedRow, setHighlightedRow] = useState<number | null>(null);

  // Synchronize target row and reset page
  useEffect(() => {
    if (targetRowNumber) {
      setHighlightedRow(targetRowNumber);
      const targetPage = Math.ceil(targetRowNumber / pageSize);
      setPage(targetPage || 1);
    } else {
      setHighlightedRow(null);
    }
  }, [targetRowNumber, pageSize]);

  useEffect(() => {
    setPage(1);
    setSearchQuery('');
    setSortColumn(null);
  }, [attachment?.id]);

  const intel: FileIntelligence | undefined = attachment?.intelligence;

  const isSpreadsheet = Boolean(
    attachment &&
    (attachment.kind === 'spreadsheet' ||
      attachment.name.toLowerCase().endsWith('.csv') ||
      attachment.name.toLowerCase().endsWith('.xlsx'))
  );

  const isPdf = Boolean(
    attachment &&
    (attachment.mimeType === 'application/pdf' ||
      attachment.name.toLowerCase().endsWith('.pdf'))
  );

  const isImage = Boolean(
    attachment &&
    (attachment.kind === 'image' ||
      attachment.mimeType?.startsWith('image/') ||
      /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(attachment.name))
  );

  // Resolve rows and columns unconditionally
  const { headers, allRows } = useMemo(() => {
    if (!attachment) return { headers: [], allRows: [] };

    if (intel?.allRows && intel.allRows.length > 0) {
      const hdrs =
        intel.schema?.columns.map((c) => c.name) ||
        Object.keys(intel.allRows[0]).filter((k) => !k.startsWith('_'));
      return { headers: hdrs, allRows: intel.allRows };
    }

    if (intel?.previewRows && intel.previewRows.length > 0) {
      const hdrs =
        intel.schema?.columns.map((c) => c.name) ||
        Object.keys(intel.previewRows[0]).filter((k) => !k.startsWith('_'));
      return { headers: hdrs, allRows: intel.previewRows };
    }

    if (attachment.content && (attachment.name.endsWith('.csv') || attachment.mimeType === 'text/csv')) {
      const parsed = parseCsv(attachment.content);
      return { headers: parsed.headers, allRows: parsed.rows };
    }

    return { headers: [], allRows: [] };
  }, [attachment, intel]);

  // Filtered and sorted rows unconditionally
  const processedRows = useMemo(() => {
    let rows = [...allRows];

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      rows = rows.filter((row) =>
        Object.entries(row).some(([key, val]) => {
          if (key.startsWith('_')) return false;
          return String(val ?? '').toLowerCase().includes(q);
        })
      );
    }

    if (sortColumn) {
      rows.sort((a, b) => {
        const valA = a[sortColumn];
        const valB = b[sortColumn];
        if (valA === null || valA === undefined || valA === '') return 1;
        if (valB === null || valB === undefined || valB === '') return -1;

        const numA = parseFloat(String(valA).replace('%', '').replace(/[$,]/g, ''));
        const numB = parseFloat(String(valB).replace('%', '').replace(/[$,]/g, ''));

        if (!isNaN(numA) && !isNaN(numB)) {
          return sortDirection === 'asc' ? numA - numB : numB - numA;
        }

        const strA = String(valA).toLowerCase();
        const strB = String(valB).toLowerCase();
        return sortDirection === 'asc' ? strA.localeCompare(strB) : strB.localeCompare(strA);
      });
    }

    return rows;
  }, [allRows, searchQuery, sortColumn, sortDirection]);

  // Pagination unconditionally
  const totalPages = Math.ceil(processedRows.length / pageSize) || 1;
  const paginatedRows = useMemo(() => {
    const start = (page - 1) * pageSize;
    return processedRows.slice(start, start + pageSize);
  }, [processedRows, page, pageSize]);

  // Return null ONLY after all hooks are evaluated
  if (!isOpen || !attachment) return null;

  const handleSort = (colName: string) => {
    if (sortColumn === colName) {
      if (sortDirection === 'asc') {
        setSortDirection('desc');
      } else {
        setSortColumn(null);
        setSortDirection('asc');
      }
    } else {
      setSortColumn(colName);
      setSortDirection('asc');
    }
  };

  const handleCopyCell = (val: any, cellKey: string) => {
    navigator.clipboard.writeText(String(val ?? ''));
    setCopiedCell(cellKey);
    setTimeout(() => setCopiedCell(null), 1800);
  };

  const handleCopyRow = (row: Record<string, any>, rowIdx: number) => {
    const cleanRow = { ...row };
    delete cleanRow._rowNumber;
    navigator.clipboard.writeText(JSON.stringify(cleanRow, null, 2));
    setCopiedRow(rowIdx);
    setTimeout(() => setCopiedRow(null), 1800);
  };

  const handleDownload = () => {
    if (attachment.url) {
      const a = document.createElement('a');
      a.href = attachment.url;
      a.download = attachment.name;
      a.target = '_blank';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return;
    }

    const content = attachment.content || '';
    const blob = new Blob([content], { type: attachment.mimeType || 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = attachment.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const totalRowCount = intel?.metadata.rowCount || allRows.length;
  const totalColCount = intel?.metadata.columnCount || headers.length;
  const fileUrl = attachment.url;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div
        className={`bg-white dark:bg-[#1C1C1C] border border-[#E8E5E0] dark:border-[#2E2E2E] rounded-2xl shadow-2xl flex flex-col overflow-hidden transition-all duration-200 ${
          isFullscreen
            ? 'w-full h-full rounded-none fixed inset-0'
            : 'w-full max-w-6xl max-h-[92vh] h-[85vh]'
        }`}
      >
        {/* Header Bar */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E8E5E0] dark:border-[#2E2E2E] bg-[#FAFAF8] dark:bg-[#202020] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#D97757]/10 flex items-center justify-center text-[#D97757] shrink-0">
              {isSpreadsheet ? (
                <FileSpreadsheet className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              ) : isPdf ? (
                <FileText className="w-5 h-5 text-red-600 dark:text-red-400" />
              ) : isImage ? (
                <ImageIcon className="w-5 h-5 text-blue-500" />
              ) : attachment.kind === 'code' ? (
                <FileCode className="w-5 h-5 text-purple-500" />
              ) : (
                <FileText className="w-5 h-5 text-[#D97757]" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="font-semibold text-sm text-[#1A1A1A] dark:text-[#F0F0F0] truncate flex items-center gap-2">
                {attachment.name}
                <span className="text-[11px] font-normal px-2 py-0.5 rounded-full bg-[#EFECE6] dark:bg-[#2A2A2A] text-[#6B6B6B] dark:text-[#A0A0A0]">
                  {(attachment.size / 1024).toFixed(1)} KB
                </span>
                {isPdf && (
                  <span className="text-[10px] font-semibold uppercase px-1.5 py-0.2 rounded bg-red-500/10 text-red-600 dark:text-red-400 font-mono">
                    PDF Document
                  </span>
                )}
              </h3>
              {isSpreadsheet ? (
                <div className="text-xs text-[#6B6B6B] dark:text-[#9E9E9E] font-mono flex items-center gap-2 mt-0.5">
                  <span>{totalRowCount} rows</span>
                  <span>·</span>
                  <span>{totalColCount} columns</span>
                  {intel?.schema?.primaryKeyCandidate && (
                    <>
                      <span>·</span>
                      <span className="text-[#D97757]">Key: {intel.schema.primaryKeyCandidate}</span>
                    </>
                  )}
                </div>
              ) : isPdf ? (
                <div className="text-xs text-[#6B6B6B] dark:text-[#9E9E9E] font-mono mt-0.5">
                  PDF document preview & reader
                </div>
              ) : null}
            </div>
          </div>

          {/* Action Toolbar */}
          <div className="flex items-center gap-2">
            {fileUrl && (
              <a
                href={fileUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Open in new tab"
                className="p-2 rounded-xl text-[#6B6B6B] hover:text-[#1A1A1A] dark:text-[#9E9E9E] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
              >
                <ExternalLink className="w-4 h-4" />
              </a>
            )}

            {onAskMakkari && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onAskMakkari(`Analyze ${attachment.name}: check completeness, summarize key sections, and verify details.`);
                }}
                className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[#D97757]/10 text-[#D97757] hover:bg-[#D97757]/20 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Ask Makkari
              </button>
            )}

            <button
              type="button"
              onClick={handleDownload}
              title="Download file"
              className="p-2 rounded-xl text-[#6B6B6B] hover:text-[#1A1A1A] dark:text-[#9E9E9E] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setIsFullscreen(!isFullscreen)}
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              className="p-2 rounded-xl text-[#6B6B6B] hover:text-[#1A1A1A] dark:text-[#9E9E9E] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onClose}
              title="Close"
              className="p-2 rounded-xl text-[#6B6B6B] hover:text-[#1A1A1A] dark:text-[#9E9E9E] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search & Filter Toolbar for Spreadsheets */}
        {isSpreadsheet && (
          <div className="px-5 py-2.5 border-b border-[#E8E5E0] dark:border-[#2E2E2E] bg-[#F7F6F3]/50 dark:bg-[#1A1A1A] flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 flex-1 max-w-md">
              <div className="relative w-full">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#9E9E9E]" />
                <input
                  type="text"
                  placeholder="Search across all cells..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-[#252525] border border-[#E8E5E0] dark:border-[#333] rounded-xl text-[#1A1A1A] dark:text-[#E5E5E5] placeholder-[#9E9E9E] focus:outline-none focus:border-[#D97757]"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9E9E9E] hover:text-black dark:hover:text-white text-xs"
                  >
                    ×
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3 text-xs text-[#6B6B6B] dark:text-[#9E9E9E]">
              {searchQuery && (
                <span className="font-mono text-[11px] text-[#D97757]">
                  {processedRows.length} matches
                </span>
              )}

              <div className="flex items-center gap-1.5">
                <span>Rows per page:</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="bg-white dark:bg-[#252525] border border-[#E8E5E0] dark:border-[#333] rounded-lg px-2 py-1 text-xs text-[#1A1A1A] dark:text-[#E5E5E5] focus:outline-none"
                >
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                  <option value={500}>500</option>
                </select>
              </div>

              {/* Pagination controls */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="p-1 rounded-lg border border-[#E8E5E0] dark:border-[#333] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono text-[11px] px-1.5">
                  {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="p-1 rounded-lg border border-[#E8E5E0] dark:border-[#333] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Content Viewer Body */}
        <div className="flex-1 overflow-auto bg-[#FFFFFF] dark:bg-[#181818] relative">
          {isSpreadsheet ? (
            <div className="min-w-full inline-block align-middle">
              <table className="min-w-full border-collapse text-left text-xs">
                {/* Sticky Header */}
                <thead className="sticky top-0 z-20 bg-[#F4F2ED] dark:bg-[#222222] border-b border-[#E0DDD7] dark:border-[#333333] shadow-xs">
                  <tr>
                    <th className="sticky left-0 z-30 bg-[#F4F2ED] dark:bg-[#222222] px-3 py-2.5 font-mono text-[11px] text-[#6B6B6B] dark:text-[#9E9E9E] border-r border-[#E0DDD7] dark:border-[#333333] text-center w-12 shrink-0">
                      #
                    </th>
                    {headers.map((header) => {
                      const isSorted = sortColumn === header;
                      const colSchema = intel?.schema?.columns.find((c) => c.name === header);
                      return (
                        <th
                          key={header}
                          onClick={() => handleSort(header)}
                          className="px-3 py-2.5 font-medium text-[#1A1A1A] dark:text-[#EAEAEA] border-r border-[#E0DDD7] dark:border-[#333333] select-none hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer transition-colors whitespace-nowrap min-w-[130px] max-w-[280px]"
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="truncate" title={header}>
                              {header}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              {colSchema?.type && (
                                <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-black/5 dark:bg-white/10 text-[#777] dark:text-[#AAA]">
                                  {colSchema.type}
                                </span>
                              )}
                              {isSorted ? (
                                sortDirection === 'asc' ? (
                                  <ArrowUp className="w-3 h-3 text-[#D97757]" />
                                ) : (
                                  <ArrowDown className="w-3 h-3 text-[#D97757]" />
                                )
                              ) : (
                                <ArrowUpDown className="w-2.5 h-2.5 text-[#9E9E9E] opacity-50 hover:opacity-100" />
                              )}
                            </div>
                          </div>
                        </th>
                      );
                    })}
                    <th className="px-3 py-2.5 text-center text-[#6B6B6B] dark:text-[#9E9E9E] w-14">
                      Action
                    </th>
                  </tr>
                </thead>

                {/* Table Body */}
                <tbody className="divide-y divide-[#EAE7E1] dark:divide-[#262626]">
                  {paginatedRows.length === 0 ? (
                    <tr>
                      <td colSpan={headers.length + 2} className="px-5 py-12 text-center text-[#6B6B6B] dark:text-[#9E9E9E]">
                        No records match the filter criteria.
                      </td>
                    </tr>
                  ) : (
                    paginatedRows.map((row, idx) => {
                      const rowNum = row._rowNumber || (page - 1) * pageSize + idx + 1;
                      const isHighlighted = highlightedRow === rowNum;

                      return (
                        <tr
                          key={idx}
                          id={`csv-row-${rowNum}`}
                          className={`group transition-colors ${
                            isHighlighted
                              ? 'bg-amber-100/70 dark:bg-amber-950/40 ring-2 ring-amber-400'
                              : 'hover:bg-[#F9F8F5] dark:hover:bg-[#202020]'
                          }`}
                        >
                          {/* Row Number */}
                          <td className="sticky left-0 z-10 bg-inherit px-3 py-2 font-mono text-[11px] text-[#888] dark:text-[#888] border-r border-[#EAE7E1] dark:divide-[#262626] text-center font-medium">
                            {rowNum}
                          </td>

                          {/* Columns */}
                          {headers.map((header) => {
                            const rawVal = row[header];
                            const cellStr = sanitizeCellForDisplay(rawVal);
                            const cellKey = `${rowNum}-${header}`;
                            const isCopied = copiedCell === cellKey;
                            const isConflict = String(rawVal).toUpperCase() === 'CONFLICT';
                            const isParked = String(rawVal).toUpperCase() === 'PARKED';
                            const isEmpty = rawVal === '' || rawVal === null || rawVal === undefined;

                            return (
                              <td
                                key={header}
                                onClick={() => handleCopyCell(rawVal, cellKey)}
                                title={`Click to copy: ${cellStr || '(empty)'}`}
                                className={`px-3 py-2 border-r border-[#EAE7E1] dark:border-[#262626] truncate max-w-[280px] font-normal cursor-pointer select-text relative ${
                                  isEmpty
                                    ? 'text-[#BBB] dark:text-[#555] italic'
                                    : isConflict
                                    ? 'text-red-600 dark:text-red-400 font-semibold bg-red-500/10'
                                    : isParked
                                    ? 'text-amber-600 dark:text-amber-400 font-medium bg-amber-500/10'
                                    : 'text-[#2D2D2D] dark:text-[#D5D5D5]'
                                }`}
                              >
                                {isCopied ? (
                                  <span className="flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-mono">
                                    <Check className="w-3 h-3" /> Copied
                                  </span>
                                ) : (
                                  cellStr || '—'
                                )}
                              </td>
                            );
                          })}

                          {/* Row Action */}
                          <td className="px-2 py-2 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleCopyRow(row, rowNum)}
                              title="Copy row JSON"
                              className="p-1 rounded text-[#9E9E9E] hover:text-[#1A1A1A] dark:hover:text-white transition-colors cursor-pointer"
                            >
                              {copiedRow === rowNum ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          ) : isPdf ? (
            <div className="w-full h-full flex flex-col bg-[#525659] relative">
              {fileUrl ? (
                <iframe
                  src={`${fileUrl}#toolbar=1&navpanes=0`}
                  title={attachment.name}
                  className="w-full h-full border-0"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center text-white space-y-4">
                  <div className="w-16 h-16 rounded-2xl bg-white/10 flex items-center justify-center">
                    <FileText className="w-8 h-8 text-red-400" />
                  </div>
                  <div>
                    <h4 className="font-medium text-base text-white">{attachment.name}</h4>
                    <p className="text-xs text-white/70 font-mono mt-1">{(attachment.size / 1024).toFixed(1)} KB</p>
                  </div>
                  <p className="text-xs text-white/80 max-w-sm">
                    {intel?.summary || 'PDF document attached and processed for AI analysis.'}
                  </p>
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-medium text-xs shadow-md transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    Download PDF
                  </button>
                </div>
              )}
            </div>
          ) : isImage && fileUrl ? (
            <div className="w-full h-full flex items-center justify-center p-6 bg-black/5 dark:bg-black/40">
              <img
                src={fileUrl}
                alt={attachment.name}
                className="max-w-full max-h-full object-contain rounded-xl shadow-lg"
              />
            </div>
          ) : (
            <div className="p-6">
              <pre className="font-mono text-xs text-[#2D2D2D] dark:text-[#E0E0E0] whitespace-pre-wrap leading-relaxed select-text">
                {attachment.content || intel?.extractedText || 'No text content available for preview.'}
              </pre>
            </div>
          )}
        </div>

        {/* Footer info bar */}
        <div className="px-5 py-2.5 border-t border-[#E8E5E0] dark:border-[#2E2E2E] bg-[#FAFAF8] dark:bg-[#202020] flex items-center justify-between text-xs text-[#6B6B6B] dark:text-[#9E9E9E] shrink-0 font-mono">
          <div className="flex items-center gap-2">
            <span>Makkari File Intelligence</span>
            {isSpreadsheet ? (
              <>
                <span>·</span>
                <span>Click any cell to copy value</span>
              </>
            ) : isPdf ? (
              <>
                <span>·</span>
                <span>PDF Document</span>
              </>
            ) : null}
          </div>
          {isSpreadsheet && (
            <div>
              Showing {paginatedRows.length} of {processedRows.length} records
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
