import React, { useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Eraser,
  FileText,
  Highlighter,
  Loader2,
  MousePointer2,
  Printer,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';
import type {
  TurnitinFilters,
  TurnitinIntegrityFlags,
  TurnitinMetadata,
  TurnitinSourceBreakdown,
  TurnitinToolMode,
} from '../types/turnitin';
import { getTurnitinBodyHighlightMeta } from '../utils/turnitinEngine';

interface TurnitinControlsDrawerProps {
  open: boolean;
  onToggleOpen: () => void;
  metadata: TurnitinMetadata;
  breakdown: TurnitinSourceBreakdown;
  filters: TurnitinFilters;
  integrityFlags: TurnitinIntegrityFlags;
  toolMode: TurnitinToolMode;
  defaultSourceIndex: number;
  uploadLoading: boolean;
  uploadError: string | null;
  plagiarismScanning: boolean;
  targetSourceCount: number;
  plagiarismNotice: string | null;
  plagiarismError: string | null;
  pdfExporting: boolean;
  pdfProgress: string | null;
  pdfError: string | null;
  onUploadFile: (file: File) => void;
  onRegenerateId: () => void;
  onRefreshTimestamp: () => void;
  onUpdateOverallSimilarity: (nextPercent: number) => void;
  onUpdateBreakdown: (patch: Partial<TurnitinSourceBreakdown>) => void;
  onUpdateFilters: (patch: Partial<TurnitinFilters>) => void;
  onUpdateIntegrityFlags: (patch: Partial<TurnitinIntegrityFlags>) => void;
  onChangeToolMode: (mode: TurnitinToolMode) => void;
  onChangeDefaultSourceIndex: (index: number) => void;
  onChangeTargetSourceCount: (count: number) => void;
  onScanRealPlagiarism: (targetCount?: number) => void;
  onClearHighlights: () => void;
  onDownloadPdf: () => void;
  onPrint: () => void;
}

export const TurnitinControlsDrawer: React.FC<TurnitinControlsDrawerProps> = ({
  open,
  onToggleOpen,
  metadata,
  breakdown,
  filters,
  integrityFlags,
  toolMode,
  defaultSourceIndex,
  uploadLoading,
  uploadError,
  plagiarismScanning,
  targetSourceCount,
  plagiarismNotice,
  plagiarismError,
  pdfExporting,
  pdfProgress,
  pdfError,
  onUploadFile,
  onRegenerateId,
  onRefreshTimestamp,
  onUpdateOverallSimilarity,
  onUpdateBreakdown,
  onUpdateFilters,
  onUpdateIntegrityFlags,
  onChangeToolMode,
  onChangeDefaultSourceIndex,
  onChangeTargetSourceCount,
  onScanRealPlagiarism,
  onClearHighlights,
  onDownloadPdf,
  onPrint,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileSelection = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onUploadFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const file = e.dataTransfer.files?.[0];
    if (file) onUploadFile(file);
  };

  if (!open) {
    return (
      <div className="no-print fixed left-4 top-20 z-40">
        <button
          type="button"
          onClick={onToggleOpen}
          aria-label="Open Report Controls"
          className="flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 shadow-md text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
        >
          <ChevronRight className="w-4 h-4 text-slate-600" />
          <span>Report Controls</span>
        </button>
      </div>
    );
  }

  return (
    <aside
      className="no-print fixed left-4 top-[72px] bottom-4 w-[312px] z-40 bg-white border border-slate-200/90 rounded-xl shadow-lg flex flex-col overflow-hidden"
      aria-label="Turnitin Report Controls"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
        <h2 className="text-[13.5px] font-bold text-slate-900">Turnitin Controls</h2>
        <button
          type="button"
          onClick={onToggleOpen}
          aria-label="Collapse Report Controls"
          className="p-1.5 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3.5 text-xs">
        {/* 1. Upload Manuscript */}
        <div>
          <div className="text-[11px] font-semibold text-slate-700 mb-1.5">
            Source Manuscript (.docx / .pdf)
          </div>
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDrop}
            className="border border-dashed border-slate-300 hover:border-[#1371D4] rounded-lg px-3 py-2.5 text-center bg-slate-50/60 transition-colors"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={handleFileSelection}
              aria-label="Upload Word or PDF file"
              className="hidden"
            />
            <div className="flex items-center justify-center gap-2">
              <Upload className="w-4 h-4 text-slate-500 shrink-0" />
              <span className="text-[11px] font-medium text-slate-700">
                {uploadLoading ? 'Parsing file...' : 'Drop .docx / .pdf'}
              </span>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadLoading}
                className="px-2.5 py-1 rounded-md bg-slate-900 text-white text-[11px] font-semibold hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                Choose File
              </button>
            </div>
            <div className="mt-1.5 flex items-center justify-center gap-1 text-[10.5px] text-slate-500 truncate">
              <FileText className="w-3 h-3 shrink-0" />
              <span className="truncate" title={metadata.fileName}>
                {metadata.fileName}
              </span>
            </div>
          </div>

          {uploadError && (
            <p
              role="alert"
              className="mt-1.5 text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-md px-2.5 py-1.5"
            >
              {uploadError}
            </p>
          )}
        </div>

        {/* 2. Submission ID & Timestamp */}
        <div className="pt-3 border-t border-slate-200">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-semibold text-slate-700">Submission Metadata</span>
            <span className="text-[10.5px] text-slate-500 font-mono tabular-nums">
              {metadata.totalPages}p · {metadata.totalWords}w
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onRegenerateId}
              data-testid="turnitin-regenerate-id-btn"
              className="flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-800 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5 text-slate-600" />
              <span>Regenerate ID</span>
            </button>
            <button
              type="button"
              onClick={onRefreshTimestamp}
              data-testid="turnitin-refresh-date-btn"
              className="flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-800 cursor-pointer whitespace-nowrap"
            >
              <Clock className="w-3.5 h-3.5 text-slate-600" />
              <span>Set Date Now</span>
            </button>
          </div>
        </div>

        {/* 3. Overall Similarity & Top Sources Breakdown */}
        <div className="pt-3 border-t border-slate-200 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="turnitin-overall-input" className="text-[11px] font-semibold text-slate-700">
              Overall Similarity %
            </label>
            <div className="inline-flex items-center gap-1">
              <input
                id="turnitin-overall-input"
                data-testid="turnitin-overall-percent-input"
                type="number"
                min={0}
                max={100}
                value={breakdown.overallSimilarityPercent}
                onChange={(e) =>
                  onUpdateOverallSimilarity(
                    Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0)))
                  )
                }
                className="w-14 px-1.5 py-0.5 text-right font-bold tabular-nums border border-slate-300 rounded text-slate-900 focus:outline-none focus:border-[#1371D4]"
              />
              <span className="font-bold text-slate-700">%</span>
            </div>
          </div>
          <input
            id="turnitin-overall-slider"
            data-testid="turnitin-overall-percent-slider"
            type="range"
            min={0}
            max={100}
            step={1}
            value={breakdown.overallSimilarityPercent}
            onChange={(e) =>
              onUpdateOverallSimilarity(
                Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0)))
              )
            }
            aria-label="Overall Similarity Percentage Slider"
            className="w-full h-1.5 accent-[#1371D4] cursor-pointer"
          />

          <div className="grid grid-cols-3 gap-1.5 pt-1 text-[10.5px]">
            <label className="block">
              <span className="text-slate-600 font-medium block mb-0.5">Internet %</span>
              <input
                type="number"
                min={0}
                max={100}
                value={breakdown.internetPercent}
                onChange={(e) =>
                  onUpdateBreakdown({
                    internetPercent: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                  })
                }
                className="w-full px-1.5 py-1 border border-slate-300 rounded text-slate-900 font-semibold tabular-nums"
              />
            </label>
            <label className="block">
              <span className="text-slate-600 font-medium block mb-0.5">Pubs %</span>
              <input
                type="number"
                min={0}
                max={100}
                value={breakdown.publicationsPercent}
                onChange={(e) =>
                  onUpdateBreakdown({
                    publicationsPercent: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                  })
                }
                className="w-full px-1.5 py-1 border border-slate-300 rounded text-slate-900 font-semibold tabular-nums"
              />
            </label>
            <label className="block">
              <span className="text-slate-600 font-medium block mb-0.5">Student %</span>
              <input
                type="number"
                min={0}
                max={100}
                value={breakdown.submittedWorksPercent}
                onChange={(e) =>
                  onUpdateBreakdown({
                    submittedWorksPercent: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                  })
                }
                className="w-full px-1.5 py-1 border border-slate-300 rounded text-slate-900 font-semibold tabular-nums"
              />
            </label>
          </div>
        </div>

        {/* 4. Report Filters & Integrity Flags */}
        <div className="pt-3 border-t border-slate-200 space-y-2">
          <span className="text-[11px] font-semibold text-slate-700 block">
            Filtered from Report &amp; Flags
          </span>
          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700">
              <input
                type="checkbox"
                checked={filters.excludeBibliography}
                onChange={(e) => onUpdateFilters({ excludeBibliography: e.target.checked })}
                className="rounded border-slate-300 text-[#1371D4]"
              />
              <span>Bibliography</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700">
              <input
                type="checkbox"
                checked={filters.excludeQuotedText}
                onChange={(e) => onUpdateFilters({ excludeQuotedText: e.target.checked })}
                className="rounded border-slate-300 text-[#1371D4]"
              />
              <span>Quoted Text</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700">
              <input
                type="checkbox"
                checked={filters.excludeCitedText}
                onChange={(e) => onUpdateFilters({ excludeCitedText: e.target.checked })}
                className="rounded border-slate-300 text-[#1371D4]"
              />
              <span>Cited Text</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700">
              <span>Flags:</span>
              <input
                type="number"
                min={0}
                max={99}
                value={integrityFlags.flagCount}
                onChange={(e) => {
                  const cnt = Math.max(0, Math.min(99, Number(e.target.value) || 0));
                  onUpdateIntegrityFlags({
                    flagCount: cnt,
                    summaryText:
                      cnt === 0
                        ? 'No suspicious text manipulations found.'
                        : `${cnt} formatting or hidden-character anomal${cnt === 1 ? 'y' : 'ies'} detected for review.`,
                  });
                }}
                className="w-11 px-1 py-0.5 border border-slate-300 rounded text-center font-semibold tabular-nums"
              />
            </label>
          </div>
        </div>

        {/* 5. Highlight Tool & Web Plagiarism Scan */}
        <div className="pt-3 border-t border-slate-200 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-700">Document Highlight Tool</span>
            <label className="inline-flex items-center gap-1 text-[10.5px] text-slate-600">
              <span>Source #</span>
              <input
                type="number"
                min={1}
                max={99}
                aria-label="Default Turnitin source badge number"
                value={defaultSourceIndex}
                onChange={(e) =>
                  onChangeDefaultSourceIndex(Math.max(1, Math.round(Number(e.target.value) || 1)))
                }
                className="w-10 px-1 py-0.5 text-center text-[11px] font-mono tabular-nums border border-slate-300 rounded"
              />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => onChangeToolMode('select')}
              className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-md border text-[11px] font-medium cursor-pointer ${
                toolMode === 'select'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <MousePointer2 className="w-3.5 h-3.5" />
              <span>Select</span>
            </button>

            <button
              type="button"
              onClick={() => onChangeToolMode('highlight')}
              style={{
                backgroundColor:
                  toolMode === 'highlight'
                    ? getTurnitinBodyHighlightMeta(defaultSourceIndex).pillHex
                    : '#ffffff',
                borderColor:
                  toolMode === 'highlight'
                    ? getTurnitinBodyHighlightMeta(defaultSourceIndex).pillHex
                    : '#e2e8f0',
                color: toolMode === 'highlight' ? '#ffffff' : '#334155',
              }}
              className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-md border text-[11px] font-semibold cursor-pointer"
            >
              <Highlighter className="w-3.5 h-3.5" />
              <span>Mark #{defaultSourceIndex}</span>
            </button>

            <button
              type="button"
              onClick={() => onChangeToolMode('eraser')}
              className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-md border text-[11px] font-medium cursor-pointer ${
                toolMode === 'eraser'
                  ? 'bg-red-600 text-white border-red-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Eraser className="w-3.5 h-3.5" />
              <span>Eraser</span>
            </button>
          </div>

          <div className="flex flex-col gap-1.5 pt-1">
            <div className="flex items-center justify-between gap-2 text-[10.5px] text-slate-600">
              <span className="font-semibold text-slate-700">Web Sources Count</span>
              <div className="inline-flex rounded border border-slate-200 overflow-hidden bg-white">
                {[6, 8, 10].map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => onChangeTargetSourceCount(cnt)}
                    className={`px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                      targetSourceCount === cnt
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {cnt}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onScanRealPlagiarism(targetSourceCount)}
              disabled={plagiarismScanning}
              data-testid="turnitin-drawer-scan-btn"
              className="w-full py-2 px-2.5 rounded-md border border-[#1371D4] bg-[#1371D4]/8 hover:bg-[#1371D4]/15 disabled:opacity-60 text-[#0E5AA8] text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {plagiarismScanning ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>
                {plagiarismScanning
                  ? `Scanning ${targetSourceCount} Real Web Sources...`
                  : `Scan Real Plagiarism (${targetSourceCount} Sites)`}
              </span>
            </button>

            {plagiarismError && (
              <p role="alert" className="text-[10.5px] text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1">
                {plagiarismError}
              </p>
            )}
            {!plagiarismError && plagiarismNotice && (
              <p className="text-[10.5px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-2 py-1">
                {plagiarismNotice}
              </p>
            )}

            <button
              type="button"
              onClick={onClearHighlights}
              className="w-full py-1 px-2.5 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 text-[10.5px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Clear All Highlights</span>
            </button>
          </div>
        </div>
      </div>

      {/* Footer Download PDF & Print */}
      <div className="p-3.5 border-t border-slate-200 bg-slate-50/80 space-y-2">
        {pdfError && (
          <p role="alert" className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-md px-2.5 py-1.5">
            {pdfError}
          </p>
        )}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onDownloadPdf}
            disabled={pdfExporting}
            data-testid="turnitin-drawer-download-pdf"
            className="flex-1 py-2.5 px-3 rounded-lg bg-[#1371D4] hover:bg-[#0E5AA8] disabled:opacity-70 text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-xs cursor-pointer transition-colors"
          >
            {pdfExporting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            <span>{pdfExporting ? `Generating (${pdfProgress ?? '...'})` : 'Download PDF'}</span>
          </button>
          <button
            type="button"
            onClick={onPrint}
            aria-label="Print report"
            className="py-2.5 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center justify-center cursor-pointer"
          >
            <Printer className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );
};
