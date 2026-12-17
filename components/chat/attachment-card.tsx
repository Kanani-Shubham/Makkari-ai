'use client';

import React, { useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  FileCode,
  Image as ImageIcon,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  X,
  ExternalLink,
  Eye,
} from 'lucide-react';
import { ChatAttachment } from '@/lib/ai/types';
import { formatFileSize } from '@/lib/files/file-type';
import { useFileViewerStore } from '@/lib/store/use-file-viewer-store';

interface AttachmentCardProps {
  attachment: ChatAttachment;
  onRemove?: () => void;
  onPreview?: () => void;
  onAskMakkari?: (prompt: string) => void;
  variant?: 'composer' | 'message';
}

export function AttachmentCard({
  attachment,
  onRemove,
  onPreview,
  onAskMakkari,
  variant = 'composer',
}: AttachmentCardProps) {
  const [imageError, setImageError] = useState(false);
  const openViewer = useFileViewerStore((s) => s.openFile);

  const intel = attachment.intelligence;
  const isPdf =
    attachment.mimeType === 'application/pdf' ||
    attachment.name.toLowerCase().endsWith('.pdf');

  const isSpreadsheet =
    attachment.kind === 'spreadsheet' ||
    attachment.name.toLowerCase().endsWith('.csv') ||
    attachment.name.toLowerCase().endsWith('.xlsx') ||
    attachment.name.toLowerCase().endsWith('.xls');

  const isImage =
    attachment.kind === 'image' ||
    attachment.mimeType?.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(attachment.name);

  const isCode =
    attachment.kind === 'code' ||
    /\.(js|ts|jsx|tsx|py|json|html|css|sql|sh|rs|go|cpp|c|java)$/i.test(attachment.name);

  const status = attachment.status === 'uploading' ? 'uploading' : intel?.status || 'ready';
  const pageCount = intel?.metadata?.pages || intel?.pdfStructure?.pageCount;
  const rowCount = intel?.metadata?.rowCount || intel?.allRows?.length || intel?.previewRows?.length;

  const handleCardClick = (e: React.MouseEvent) => {
    // If user clicked the remove button, do not open viewer
    if ((e.target as HTMLElement).closest('button[data-remove-btn]')) {
      return;
    }
    if (onPreview) {
      onPreview();
    } else {
      openViewer(attachment);
    }
  };

  // Render miniature document preview (inspired by ChatGPT reference)
  const renderThumbnailPreview = () => {
    if (isImage && attachment.url && !imageError) {
      return (
        <div className="w-full h-full relative overflow-hidden bg-neutral-100 dark:bg-[#1A1A1A]">
          <img
            src={attachment.url}
            alt={attachment.name}
            onError={() => setImageError(true)}
            className="w-full h-full object-cover object-top transition-transform duration-200 group-hover:scale-105"
          />
        </div>
      );
    }

    if (isPdf) {
      // Stylized miniature document layout card (header bar, avatar/icon, realistic document layout lines)
      return (
        <div className="w-full h-full bg-[#FAFAFA] dark:bg-[#202020] p-2 flex flex-col justify-between select-none relative overflow-hidden">
          {/* Subtle page background grid pattern */}
          <div className="w-full space-y-1.5 opacity-80">
            {/* Header / Avatar miniature */}
            <div className="flex items-center gap-1.5">
              <div className="w-3.5 h-3.5 rounded-full bg-red-500/20 dark:bg-red-500/30 flex items-center justify-center shrink-0">
                <div className="w-1.5 h-1.5 rounded-full bg-red-500" />
              </div>
              <div className="h-1.5 w-16 bg-neutral-300 dark:bg-neutral-600 rounded-xs" />
            </div>

            {/* Document layout lines */}
            <div className="space-y-1 pt-0.5">
              <div className="h-1 w-full bg-neutral-200 dark:bg-neutral-700 rounded-xs" />
              <div className="h-1 w-4/5 bg-neutral-200 dark:bg-neutral-700 rounded-xs" />
              <div className="h-1 w-3/4 bg-neutral-200 dark:bg-neutral-700 rounded-xs" />
            </div>

            {/* Simulated columns / resume sections */}
            <div className="flex gap-1.5 pt-0.5">
              <div className="w-1/3 space-y-0.5">
                <div className="h-0.5 w-full bg-neutral-300 dark:bg-neutral-600 rounded-xs" />
                <div className="h-0.5 w-2/3 bg-neutral-200 dark:bg-neutral-700 rounded-xs" />
              </div>
              <div className="w-2/3 space-y-0.5">
                <div className="h-0.5 w-full bg-neutral-200 dark:bg-neutral-700 rounded-xs" />
                <div className="h-0.5 w-5/6 bg-neutral-200 dark:bg-neutral-700 rounded-xs" />
              </div>
            </div>
          </div>

          {/* Watermark / Page Indicator in bottom right of thumbnail */}
          <div className="flex items-center justify-end">
            <span className="text-[8px] font-mono font-medium text-neutral-400 dark:text-neutral-500 px-1 py-0.2 rounded bg-neutral-100 dark:bg-neutral-800">
              {pageCount ? `${pageCount}p` : 'PDF'}
            </span>
          </div>
        </div>
      );
    }

    if (isSpreadsheet) {
      // Miniature spreadsheet table preview
      return (
        <div className="w-full h-full bg-[#F5F8F6] dark:bg-[#1A221C] p-2 flex flex-col justify-between select-none relative overflow-hidden">
          <div className="w-full space-y-1">
            {/* Table header row */}
            <div className="grid grid-cols-3 gap-1 pb-1 border-b border-emerald-500/20">
              <div className="h-1.5 bg-emerald-600/30 rounded-xs" />
              <div className="h-1.5 bg-emerald-600/30 rounded-xs" />
              <div className="h-1.5 bg-emerald-600/30 rounded-xs" />
            </div>
            {/* Table data rows */}
            <div className="grid grid-cols-3 gap-1">
              <div className="h-1 bg-neutral-300/60 dark:bg-neutral-600/60 rounded-xs" />
              <div className="h-1 bg-neutral-300/60 dark:bg-neutral-600/60 rounded-xs" />
              <div className="h-1 bg-neutral-300/60 dark:bg-neutral-600/60 rounded-xs" />
            </div>
            <div className="grid grid-cols-3 gap-1">
              <div className="h-1 bg-neutral-300/60 dark:bg-neutral-600/60 rounded-xs" />
              <div className="h-1 bg-neutral-300/60 dark:bg-neutral-600/60 rounded-xs" />
              <div className="h-1 bg-neutral-300/60 dark:bg-neutral-600/60 rounded-xs" />
            </div>
          </div>
          <div className="flex items-center justify-between text-[8px] font-mono text-emerald-700 dark:text-emerald-400">
            <span>{rowCount ? `${rowCount} rows` : 'CSV'}</span>
            <FileSpreadsheet className="w-2.5 h-2.5 opacity-60" />
          </div>
        </div>
      );
    }

    // Default document or code miniature
    return (
      <div className="w-full h-full bg-[#FAF9F6] dark:bg-[#202020] p-2 flex flex-col justify-between select-none">
        <div className="space-y-1 opacity-70">
          <div className="h-1.5 w-12 bg-neutral-300 dark:bg-neutral-600 rounded-xs" />
          <div className="h-1 w-full bg-neutral-200 dark:bg-neutral-700 rounded-xs" />
          <div className="h-1 w-4/5 bg-neutral-200 dark:bg-neutral-700 rounded-xs" />
          <div className="h-1 w-3/5 bg-neutral-200 dark:bg-neutral-700 rounded-xs" />
        </div>
        <div className="flex items-center justify-end">
          <span className="text-[8px] font-mono text-neutral-400">
            {isCode ? 'CODE' : 'DOC'}
          </span>
        </div>
      </div>
    );
  };

  // Badge icon for the lower row
  const getBadgeIcon = () => {
    if (isPdf) {
      return (
        <span className="px-1 py-0.2 rounded text-[9px] font-bold tracking-wider bg-red-500/10 text-red-600 dark:text-red-400 uppercase font-mono">
          PDF
        </span>
      );
    }
    if (isSpreadsheet) {
      return (
        <span className="px-1 py-0.2 rounded text-[9px] font-bold tracking-wider bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 uppercase font-mono">
          CSV
        </span>
      );
    }
    if (isImage) {
      return (
        <span className="px-1 py-0.2 rounded text-[9px] font-bold tracking-wider bg-blue-500/10 text-blue-600 dark:text-blue-400 uppercase font-mono">
          IMG
        </span>
      );
    }
    if (isCode) {
      return (
        <span className="px-1 py-0.2 rounded text-[9px] font-bold tracking-wider bg-purple-500/10 text-purple-600 dark:text-purple-400 uppercase font-mono">
          CODE
        </span>
      );
    }
    return (
      <span className="px-1 py-0.2 rounded text-[9px] font-bold tracking-wider bg-[#D97757]/10 text-[#D97757] uppercase font-mono">
        FILE
      </span>
    );
  };

  return (
    <div
      onClick={handleCardClick}
      className={`group relative rounded-2xl border transition-all duration-200 cursor-pointer overflow-hidden select-none shrink-0 ${
        status === 'error'
          ? 'bg-red-50/50 dark:bg-red-950/20 border-red-200 dark:border-red-900/40 text-red-900 dark:text-red-300'
          : 'bg-white dark:bg-[#1E1E1E] border-[#E8E5E0] dark:border-[#2E2E2E] hover:border-[#D97757]/60 dark:hover:border-[#D97757]/60 shadow-xs hover:shadow-md'
      } ${
        variant === 'composer'
          ? 'w-[160px] sm:w-[175px]'
          : 'w-[170px] sm:w-[190px]'
      }`}
    >
      {/* 1. UPPER PREVIEW THUMBNAIL AREA */}
      <div className="w-full h-16 relative border-b border-[#E8E5E0]/70 dark:border-[#2E2E2E]/70 overflow-hidden">
        {renderThumbnailPreview()}

        {/* Hover overlay hint */}
        <div className="absolute inset-0 bg-black/20 dark:bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none">
          <div className="px-2 py-0.5 rounded-full bg-white/90 dark:bg-black/80 text-[10px] font-medium text-[#1A1A1A] dark:text-white shadow-xs flex items-center gap-1">
            <Eye className="w-2.5 h-2.5 text-[#D97757]" />
            <span>Open</span>
          </div>
        </div>

        {/* Remove button (Top Right, clear & accessible) */}
        {onRemove && (
          <button
            type="button"
            data-remove-btn="true"
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
            className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center opacity-80 hover:opacity-100 transition-all cursor-pointer z-10"
            title="Remove attachment"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* 2. LOWER INFO STRIP */}
      <div className="p-2 space-y-0.5">
        <div className="flex items-center gap-1.5 min-w-0">
          {getBadgeIcon()}
          <span
            title={attachment.name}
            className="text-xs font-medium text-[#1A1A1A] dark:text-[#EDEDED] truncate flex-1 group-hover:text-[#D97757] transition-colors"
          >
            {attachment.name}
          </span>
        </div>

        {/* Subtitle / File details */}
        <div className="text-[10px] text-[#7A7A7A] dark:text-[#9A9A9A] font-mono truncate flex items-center gap-1">
          {pageCount ? (
            <span>{pageCount} {pageCount === 1 ? 'page' : 'pages'} · </span>
          ) : rowCount ? (
            <span>{rowCount} rows · </span>
          ) : null}
          <span>{formatFileSize(attachment.size)}</span>
        </div>

        {/* Subtle Status states */}
        {status === 'uploading' && (
          <div className="flex items-center gap-1 text-[10px] text-blue-600 dark:text-blue-400 font-medium pt-0.5">
            <Loader2 className="w-2.5 h-2.5 animate-spin" />
            <span>Uploading...</span>
          </div>
        )}

        {status === 'processing' && (
          <div className="flex items-center gap-1 text-[10px] text-amber-600 dark:text-amber-400 font-medium pt-0.5">
            <Loader2 className="w-2.5 h-2.5 animate-spin" />
            <span>Analyzing...</span>
          </div>
        )}

        {status === 'error' && (
          <div className="flex items-center gap-1 text-[10px] text-red-600 dark:text-red-400 font-medium pt-0.5">
            <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
            <span className="truncate">{intel?.error || 'Failed'}</span>
          </div>
        )}
      </div>
    </div>
  );
}
