'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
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
  Share2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ExternalLink,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from 'lucide-react';
import { ChatAttachment } from '@/lib/ai/types';
import { FileIntelligence } from '@/lib/files/file-intelligence';
import { parseCsv, sanitizeCellForDisplay } from '@/lib/files/parsers/csv-parser';
import { useFileViewerStore } from '@/lib/store/use-file-viewer-store';
import { formatFileSize } from '@/lib/files/file-type';

const ZOOM_PRESETS = [50, 75, 83, 100, 125, 150];

export function DocumentViewerPanel() {
  const {
    isOpen,
    isFullscreen,
    activeAttachment,
    targetPage,
    targetRowNumber,
    zoom,
    allFiles,
    closeViewer,
    toggleFullscreen,
    setZoom,
    setPage,
    switchFile,
  } = useFileViewerStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [copiedCell, setCopiedCell] = useState<string | null>(null);
  const [copiedRow, setCopiedRow] = useState<number | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);
  const [pageSize, setPageSize] = useState(50);
  const [csvPage, setCsvPage] = useState(1);
  const [showFileDropdown, setShowFileDropdown] = useState(false);
  const [showZoomDropdown, setShowZoomDropdown] = useState(false);

  const pagesContainerRef = useRef<HTMLDivElement>(null);
  const fileDropdownRef = useRef<HTMLDivElement>(null);
  const zoomDropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdowns on click outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (fileDropdownRef.current && !fileDropdownRef.current.contains(e.target as Node)) {
        setShowFileDropdown(false);
      }
      if (zoomDropdownRef.current && !zoomDropdownRef.current.contains(e.target as Node)) {
        setShowZoomDropdown(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Auto-scroll to target page in PDF view
  useEffect(() => {
    if (targetPage && pagesContainerRef.current) {
      const pageEl = document.getElementById(`doc-page-${targetPage}`);
      if (pageEl) {
        pageEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, [targetPage, activeAttachment?.id]);

  // Reset spreadsheet state on file switch
  useEffect(() => {
    setCsvPage(1);
    setSearchQuery('');
    setSortColumn(null);
  }, [activeAttachment?.id]);

  if (!isOpen || !activeAttachment) return null;

  const intel: FileIntelligence | undefined = activeAttachment.intelligence;
  const isPdf =
    activeAttachment.mimeType === 'application/pdf' ||
    activeAttachment.name.toLowerCase().endsWith('.pdf');

  const isSpreadsheet =
    activeAttachment.kind === 'spreadsheet' ||
    activeAttachment.name.toLowerCase().endsWith('.csv') ||
    activeAttachment.name.toLowerCase().endsWith('.xlsx') ||
    activeAttachment.name.toLowerCase().endsWith('.xls');

  const isImage =
    activeAttachment.kind === 'image' ||
    activeAttachment.mimeType?.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(activeAttachment.name);

  const isCode =
    activeAttachment.kind === 'code' ||
    /\.(js|ts|jsx|tsx|py|json|html|css|sql|sh|rs|go|cpp|c|java)$/i.test(activeAttachment.name);

  // PDF page count & pages resolution
  const pdfPages = intel?.pdfStructure?.pages || [];
  const totalPdfPages = intel?.metadata?.pages || intel?.pdfStructure?.pageCount || (pdfPages.length > 0 ? pdfPages.length : 1);

  // CSV parsing & resolution
  const { headers, allRows } = (() => {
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
    if (activeAttachment.content && (activeAttachment.name.endsWith('.csv') || activeAttachment.mimeType === 'text/csv')) {
      const parsed = parseCsv(activeAttachment.content);
      return { headers: parsed.headers, allRows: parsed.rows };
    }
    return { headers: [], allRows: [] };
  })();

  // Filter & sort for CSV
  let filteredRows = [...allRows];
  if (searchQuery.trim()) {
    const q = searchQuery.toLowerCase().trim();
    filteredRows = filteredRows.filter((row) =>
      Object.entries(row).some(([k, val]) => !k.startsWith('_') && String(val ?? '').toLowerCase().includes(q))
    );
  }

  if (sortColumn) {
    filteredRows.sort((a, b) => {
      const valA = a[sortColumn];
      const valB = b[sortColumn];
      if (valA === null || valA === undefined || valA === '') return 1;
      if (valB === null || valB === undefined || valB === '') return -1;
      const numA = parseFloat(String(valA).replace(/[%$,]/g, ''));
      const numB = parseFloat(String(valB).replace(/[%$,]/g, ''));
      if (!isNaN(numA) && !isNaN(numB)) {
        return sortDirection === 'asc' ? numA - numB : numB - numA;
      }
      return sortDirection === 'asc'
        ? String(valA).localeCompare(String(valB))
        : String(valB).localeCompare(String(valA));
    });
  }

  const totalCsvPages = Math.ceil(filteredRows.length / pageSize) || 1;
  const paginatedRows = filteredRows.slice((csvPage - 1) * pageSize, csvPage * pageSize);

  // File download handler
  const handleDownload = () => {
    if (activeAttachment.url) {
      const a = document.createElement('a');
      a.href = activeAttachment.url;
      a.download = activeAttachment.name;
      a.target = '_blank';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return;
    }
    const content = activeAttachment.content || '';
    const blob = new Blob([content], { type: activeAttachment.mimeType || 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeAttachment.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Share handler
  const handleShare = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(activeAttachment.url || window.location.href);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
    }
  };

  return (
    <div
      className={`flex flex-col bg-white dark:bg-[#1E1E1E] border-l border-[#E8E5E0] dark:border-[#2E2E2E] shadow-2xl transition-all duration-200 z-40 select-text ${
        isFullscreen
          ? 'fixed inset-0 w-full h-full z-50'
          : 'fixed inset-0 top-14 z-40 w-full h-[calc(100dvh-3.5rem)] lg:static lg:top-auto lg:z-30 lg:w-[420px] xl:w-[480px] 2xl:w-[560px] lg:max-w-[46vw] shrink-0 lg:h-full'
      }`}
    >
      {/* ============================================================
          TOP TOOLBAR (Inspired by ChatGPT Document Viewer Reference)
          ============================================================ */}
      <div className="h-12 px-3.5 border-b border-[#E8E5E0] dark:border-[#2E2E2E] bg-[#FAFAF8] dark:bg-[#202020] flex items-center justify-between shrink-0 gap-2">
        {/* Left: Document Selector Dropdown & Page Navigation */}
        <div className="flex items-center gap-2 min-w-0">
          {/* File Switcher Dropdown */}
          <div className="relative" ref={fileDropdownRef}>
            <button
              type="button"
              onClick={() => setShowFileDropdown(!showFileDropdown)}
              className="flex items-center gap-1.5 px-2 py-1 rounded-xl text-xs font-medium text-[#1A1A1A] dark:text-[#F0F0F0] hover:bg-black/5 dark:hover:bg-white/5 transition-colors max-w-[200px] sm:max-w-[240px] truncate cursor-pointer"
              title={activeAttachment.name}
            >
              {isPdf ? (
                <FileText className="w-3.5 h-3.5 text-red-500 shrink-0" />
              ) : isSpreadsheet ? (
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              ) : isImage ? (
                <ImageIcon className="w-3.5 h-3.5 text-blue-500 shrink-0" />
              ) : (
                <FileCode className="w-3.5 h-3.5 text-[#D97757] shrink-0" />
              )}
              <span className="truncate">{activeAttachment.name}</span>
              <ChevronDown className="w-3 h-3 text-[#9E9E9E] shrink-0" />
            </button>

            {/* Dropdown Menu */}
            {showFileDropdown && (
              <div className="absolute left-0 top-full mt-1 w-64 bg-white dark:bg-[#252525] border border-[#E8E5E0] dark:border-[#333] rounded-2xl shadow-xl py-1.5 z-50 animate-in fade-in zoom-in-95 duration-100">
                <div className="px-3 py-1 text-[10px] font-mono text-[#9E9E9E] uppercase tracking-wider">
                  Conversation Files ({allFiles.length})
                </div>
                {allFiles.map((file) => (
                  <button
                    key={file.id}
                    type="button"
                    onClick={() => {
                      switchFile(file);
                      setShowFileDropdown(false);
                    }}
                    className={`w-full px-3 py-1.5 flex items-center gap-2 text-xs text-left hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer ${
                      file.id === activeAttachment.id
                        ? 'font-semibold text-[#D97757]'
                        : 'text-[#1A1A1A] dark:text-[#E0E0E0]'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0 opacity-70" />
                    <span className="truncate flex-1">{file.name}</span>
                    <span className="text-[10px] font-mono opacity-60">
                      {formatFileSize(file.size)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* PDF Page Indicator & Navigator */}
          {isPdf && totalPdfPages > 1 && (
            <div className="hidden sm:flex items-center gap-1 pl-2 border-l border-[#E8E5E0] dark:border-[#333] text-xs font-mono text-[#6B6B6B] dark:text-[#A0A0A0]">
              <button
                type="button"
                onClick={() => setPage(Math.max(1, targetPage - 1))}
                disabled={targetPage <= 1}
                className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-30 cursor-pointer"
                title="Previous page"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="px-1 text-[11px]">
                {targetPage} / {totalPdfPages}
              </span>
              <button
                type="button"
                onClick={() => setPage(Math.min(totalPdfPages, targetPage + 1))}
                disabled={targetPage >= totalPdfPages}
                className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-30 cursor-pointer"
                title="Next page"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Right Action Tools: Zoom, Download, Share, Fullscreen, Close */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {/* Zoom Selector Dropdown */}
          <div className="relative" ref={zoomDropdownRef}>
            <button
              type="button"
              onClick={() => setShowZoomDropdown(!showZoomDropdown)}
              className="flex items-center gap-1 px-2 py-1 rounded-xl text-xs font-mono text-[#6B6B6B] dark:text-[#A0A0A0] hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
              title="Zoom Level"
            >
              <span>{zoom}%</span>
              <ChevronDown className="w-3 h-3 text-[#9E9E9E]" />
            </button>

            {showZoomDropdown && (
              <div className="absolute right-0 top-full mt-1 w-28 bg-white dark:bg-[#252525] border border-[#E8E5E0] dark:border-[#333] rounded-xl shadow-xl py-1 z-50 text-xs">
                {ZOOM_PRESETS.map((z) => (
                  <button
                    key={z}
                    type="button"
                    onClick={() => {
                      setZoom(z);
                      setShowZoomDropdown(false);
                    }}
                    className={`w-full px-3 py-1 text-left hover:bg-black/5 dark:hover:bg-white/5 font-mono cursor-pointer ${
                      zoom === z ? 'text-[#D97757] font-semibold' : 'text-[#333] dark:text-[#DDD]'
                    }`}
                  >
                    {z}%
                  </button>
                ))}
                <div className="border-t border-[#E8E5E0] dark:border-[#333] my-1" />
                <button
                  type="button"
                  onClick={() => {
                    setZoom(100);
                    setShowZoomDropdown(false);
                  }}
                  className="w-full px-3 py-1 text-left hover:bg-black/5 dark:hover:bg-white/5 text-[#666] dark:text-[#999] cursor-pointer"
                >
                  Reset (100%)
                </button>
              </div>
            )}
          </div>

          {/* Download Button */}
          <button
            type="button"
            onClick={handleDownload}
            className="p-1.5 rounded-xl text-[#6B6B6B] dark:text-[#A0A0A0] hover:text-[#1A1A1A] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
            title="Download file"
          >
            <Download className="w-4 h-4" />
          </button>

          {/* Share Button */}
          <button
            type="button"
            onClick={handleShare}
            className="hidden sm:flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-medium text-[#6B6B6B] dark:text-[#A0A0A0] hover:text-[#1A1A1A] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
            title="Share file link"
          >
            {copiedShare ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-500" />
                <span className="text-emerald-500">Copied</span>
              </>
            ) : (
              <>
                <Share2 className="w-3.5 h-3.5" />
                <span>Share</span>
              </>
            )}
          </button>

          {/* Fullscreen Button */}
          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-1.5 rounded-xl text-[#6B6B6B] dark:text-[#A0A0A0] hover:text-[#1A1A1A] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
            title={isFullscreen ? 'Exit full screen' : 'Expand full screen'}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          {/* Close Button */}
          <button
            type="button"
            onClick={closeViewer}
            className="p-1.5 rounded-xl text-[#6B6B6B] dark:text-[#A0A0A0] hover:text-red-500 hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
            title="Close viewer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* ============================================================
          VIEWER BODY CONTENT
          ============================================================ */}
      <div className="flex-1 overflow-auto bg-[#F0EDE6] dark:bg-[#121212] relative">
        {/* 1. PDF DOCUMENT VIEWER (Vertical Multi-Page Scroll) */}
        {isPdf ? (
          <div
            ref={pagesContainerRef}
            className="w-full h-full overflow-y-auto p-4 sm:p-8 flex flex-col items-center space-y-6"
          >
            {activeAttachment.url ? (
              <div
                style={{
                  width: `${Math.round(zoom)}%`,
                  maxWidth: '100%',
                  minWidth: '320px',
                  transition: 'width 150ms ease-out',
                }}
                className="w-full h-full min-h-[80vh] flex flex-col"
              >
                <iframe
                  src={`${activeAttachment.url}#page=${targetPage}&zoom=${zoom}&toolbar=1`}
                  title={activeAttachment.name}
                  className="w-full flex-1 rounded-2xl shadow-xl border border-black/10 dark:border-white/10 bg-white"
                />
              </div>
            ) : pdfPages.length > 0 ? (
              // Structured extracted PDF multi-page presentation
              pdfPages.map((p) => (
                <div
                  key={p.pageNumber}
                  id={`doc-page-${p.pageNumber}`}
                  style={{
                    width: `${Math.round(zoom)}%`,
                    maxWidth: '850px',
                    minWidth: '320px',
                    transition: 'width 150ms ease-out',
                  }}
                  className={`bg-white dark:bg-[#1E1E1E] text-[#1A1A1A] dark:text-[#E0E0E0] rounded-2xl shadow-lg border border-black/5 dark:border-white/10 p-6 sm:p-10 space-y-4 ${
                    targetPage === p.pageNumber
                      ? 'ring-2 ring-[#D97757] shadow-xl'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between pb-3 border-b border-[#E8E5E0] dark:border-[#2C2C2C] text-xs font-mono text-[#888]">
                    <span>Page {p.pageNumber}</span>
                    <span>{p.wordCount} words</span>
                  </div>
                  <div className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap font-sans select-text">
                    {p.text}
                  </div>
                </div>
              ))
            ) : (
              // Fallback preview
              <div className="w-full max-w-xl bg-white dark:bg-[#1E1E1E] rounded-2xl p-8 shadow-md border border-[#E8E5E0] dark:border-[#2E2E2E] space-y-4 text-center">
                <div className="w-12 h-12 rounded-2xl bg-red-500/10 text-red-500 mx-auto flex items-center justify-center">
                  <FileText className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="font-semibold text-sm text-[#1A1A1A] dark:text-[#F0F0F0]">
                    {activeAttachment.name}
                  </h4>
                  <p className="text-xs text-[#777] font-mono mt-0.5">
                    {formatFileSize(activeAttachment.size)} · PDF Document
                  </p>
                </div>
                <p className="text-xs text-[#555] dark:text-[#AAA] leading-relaxed">
                  {intel?.summary || 'Document ready and indexed for Makkari AI queries.'}
                </p>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D97757] text-white text-xs font-medium hover:bg-[#C66345] transition-colors cursor-pointer shadow-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Document</span>
                </button>
              </div>
            )}
          </div>
        ) : isSpreadsheet ? (
          /* 2. SPREADSHEET / CSV VIEWER */
          <div className="flex flex-col h-full bg-white dark:bg-[#181818]">
            {/* Search & Pagination Toolbar */}
            <div className="p-3 border-b border-[#E8E5E0] dark:border-[#2E2E2E] bg-[#F7F6F3]/50 dark:bg-[#1A1A1A] flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="relative w-full max-w-xs">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#9E9E9E]" />
                <input
                  type="text"
                  placeholder="Filter across cells..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCsvPage(1);
                  }}
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-[#252525] border border-[#E8E5E0] dark:border-[#333] rounded-xl text-[#1A1A1A] dark:text-[#E5E5E5] placeholder-[#9E9E9E] focus:outline-none focus:border-[#D97757]"
                />
              </div>

              <div className="flex items-center gap-3 text-xs text-[#6B6B6B] dark:text-[#9E9E9E]">
                <span>
                  {filteredRows.length} rows · {headers.length} cols
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={csvPage <= 1}
                    onClick={() => setCsvPage((p) => Math.max(1, p - 1))}
                    className="p-1 rounded-lg border border-[#E8E5E0] dark:border-[#333] disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="w-3 h-3" />
                  </button>
                  <span className="font-mono text-[11px] px-1">
                    {csvPage} / {totalCsvPages}
                  </span>
                  <button
                    type="button"
                    disabled={csvPage >= totalCsvPages}
                    onClick={() => setCsvPage((p) => Math.min(totalCsvPages, p + 1))}
                    className="p-1 rounded-lg border border-[#E8E5E0] dark:border-[#333] disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>

            {/* Table */}
            <div className="flex-1 overflow-auto">
              <table className="min-w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 z-20 bg-[#F4F2ED] dark:bg-[#222222] border-b border-[#E0DDD7] dark:border-[#333] shadow-xs">
                  <tr>
                    <th className="px-3 py-2 font-mono text-[11px] text-[#888] border-r border-[#E0DDD7] dark:border-[#333] text-center w-12">
                      #
                    </th>
                    {headers.map((header) => (
                      <th
                        key={header}
                        onClick={() => {
                          if (sortColumn === header) {
                            setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
                          } else {
                            setSortColumn(header);
                            setSortDirection('asc');
                          }
                        }}
                        className="px-3 py-2 font-medium text-[#1A1A1A] dark:text-[#EAEAEA] border-r border-[#E0DDD7] dark:border-[#333] hover:bg-black/5 cursor-pointer whitespace-nowrap"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate">{header}</span>
                          <ArrowUpDown className="w-2.5 h-2.5 opacity-40 shrink-0" />
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE7E1] dark:divide-[#262626]">
                  {paginatedRows.map((row, idx) => {
                    const rowNum = (csvPage - 1) * pageSize + idx + 1;
                    const isTarget = targetRowNumber === rowNum;
                    return (
                      <tr
                        key={idx}
                        className={`hover:bg-[#F9F8F5] dark:hover:bg-[#222] ${
                          isTarget ? 'bg-amber-100/70 dark:bg-amber-950/40 ring-1 ring-amber-400' : ''
                        }`}
                      >
                        <td className="px-3 py-1.5 font-mono text-[11px] text-[#888] border-r border-[#EAE7E1] dark:border-[#262626] text-center">
                          {rowNum}
                        </td>
                        {headers.map((h) => {
                          const val = sanitizeCellForDisplay(row[h]);
                          const cellKey = `${rowNum}-${h}`;
                          return (
                            <td
                              key={h}
                              onClick={() => {
                                navigator.clipboard.writeText(val);
                                setCopiedCell(cellKey);
                                setTimeout(() => setCopiedCell(null), 1500);
                              }}
                              className="px-3 py-1.5 border-r border-[#EAE7E1] dark:border-[#262626] truncate max-w-[240px] cursor-pointer"
                              title="Click to copy"
                            >
                              {copiedCell === cellKey ? (
                                <span className="text-emerald-500 font-mono text-[10px]">Copied</span>
                              ) : (
                                val || '—'
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : isImage ? (
          /* 3. IMAGE VIEWER */
          <div className="w-full h-full flex items-center justify-center p-6 bg-black/5 dark:bg-black/40">
            <img
              src={activeAttachment.url}
              alt={activeAttachment.name}
              style={{
                transform: `scale(${zoom / 100})`,
                transition: 'transform 150ms ease-out',
              }}
              className="max-w-full max-h-full object-contain rounded-2xl shadow-xl"
            />
          </div>
        ) : (
          /* 4. CODE / TEXT VIEWER */
          <div className="p-6 font-mono text-xs text-[#2D2D2D] dark:text-[#E0E0E0] whitespace-pre-wrap leading-relaxed">
            {activeAttachment.content || intel?.extractedText || 'No text content available.'}
          </div>
        )}
      </div>
    </div>
  );
}
