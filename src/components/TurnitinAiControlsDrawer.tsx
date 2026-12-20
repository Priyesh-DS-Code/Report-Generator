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
  ScanSearch,
  Sparkles,
  Upload,
} from 'lucide-react';
import type {
  TurnitinAiDetectionStats,
  TurnitinAiMetadata,
  TurnitinAiToolMode,
} from '../types/turnitinAi';
import {
  computeOverallTurnitinAiPercent,
  isTurnitinAiMaskedBelowTwenty,
} from '../utils/turnitinAiEngine';

interface TurnitinAiControlsDrawerProps {
  open: boolean;
  onToggleOpen: () => void;
  metadata: TurnitinAiMetadata;
  detection: TurnitinAiDetectionStats;
  toolMode: TurnitinAiToolMode;
  uploadLoading: boolean;
  uploadError: string | null;
  aiScanning: boolean;
  aiNotice: string | null;
  aiError: string | null;
  pdfExporting: boolean;
  pdfProgress: string | null;
  pdfError: string | null;
  onUploadFile: (file: File) => void;
  onRegenerateId: () => void;
  onRefreshTimestamp: () => void;
  onUpdateDetection: (patch: Partial<TurnitinAiDetectionStats>) => void;
  onChangeToolMode: (mode: TurnitinAiToolMode) => void;
  onScanRealAi: () => void;
  onAutoDetectHighlights: () => void;
  onClearHighlights: () => void;
  onDownloadPdf: () => void;
  onPrint: () => void;
}

export const TurnitinAiControlsDrawer: React.FC<TurnitinAiControlsDrawerProps> = ({
  open,
  onToggleOpen,
  metadata,
  detection,
  toolMode,
  uploadLoading,
  uploadError,
  aiScanning,
  aiNotice,
  aiError,
  pdfExporting,
  pdfProgress,
  pdfError,
  onUploadFile,
  onRegenerateId,
  onRefreshTimestamp,
  onUpdateDetection,
  onChangeToolMode,
  onScanRealAi,
  onAutoDetectHighlights,
  onClearHighlights,
  onDownloadPdf,
  onPrint,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const overallAi = computeOverallTurnitinAiPercent(
    detection.aiOnlyPercent,
    detection.aiParaphrasedPercent
  );
  const isMasked = isTurnitinAiMaskedBelowTwenty(detection);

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
      aria-label="Turnitin AI Report Controls"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
        <h2 className="text-[13.5px] font-bold text-slate-900">Turnitin AI Controls</h2>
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

        {/* 2. Submission Metadata */}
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
              data-testid="turnitin-ai-regenerate-id-btn"
              className="flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-800 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5 text-slate-600" />
              <span>Regenerate ID</span>
            </button>
            <button
              type="button"
              onClick={onRefreshTimestamp}
              data-testid="turnitin-ai-refresh-date-btn"
              className="flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-800 cursor-pointer whitespace-nowrap"
            >
              <Clock className="w-3.5 h-3.5 text-slate-600" />
              <span>Set Date Now</span>
            </button>
          </div>
        </div>

        {/* 3. AI Detection Breakdown */}
        <div className="pt-3 border-t border-slate-200 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-700">Overall Detected AI</span>
            <span
              className="text-[12px] font-bold text-slate-900 tabular-nums"
              data-testid="turnitin-ai-drawer-overall"
            >
              {isMasked ? `*% (${overallAi}%)` : `${overallAi}%`}
            </span>
          </div>

          {/* Cyan AI-generated only */}
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="trn-ai-only-input" className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700">
                <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#5fd1e0] border border-[#0891b2]" />
                <span>AI-generated only %</span>
              </label>
              <input
                id="trn-ai-only-input"
                data-testid="turnitin-ai-only-input"
                type="number"
                min={0}
                max={100}
                value={detection.aiOnlyPercent}
                onChange={(e) => {
                  const next = Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0)));
                  onUpdateDetection({
                    aiOnlyPercent: next,
                    aiParaphrasedPercent: Math.min(detection.aiParaphrasedPercent, 100 - next),
                  });
                }}
                className="w-14 px-1.5 py-0.5 text-right font-bold tabular-nums border border-slate-300 rounded text-slate-900 focus:outline-none focus:border-[#0891b2]"
              />
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={detection.aiOnlyPercent}
              onChange={(e) => {
                const next = Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0)));
                onUpdateDetection({
                  aiOnlyPercent: next,
                  aiParaphrasedPercent: Math.min(detection.aiParaphrasedPercent, 100 - next),
                });
              }}
              aria-label="AI-generated only percentage slider"
              data-testid="turnitin-ai-only-slider"
              className="w-full h-1.5 accent-[#0891b2] cursor-pointer"
            />
          </div>

          {/* Purple AI-paraphrased */}
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="trn-ai-para-input" className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700">
                <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#c7a2f6] border border-[#7c3aed]" />
                <span>AI-paraphrased %</span>
              </label>
              <input
                id="trn-ai-para-input"
                data-testid="turnitin-ai-para-input"
                type="number"
                min={0}
                max={100}
                value={detection.aiParaphrasedPercent}
                onChange={(e) => {
                  const next = Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0)));
                  onUpdateDetection({
                    aiOnlyPercent: Math.min(detection.aiOnlyPercent, 100 - next),
                    aiParaphrasedPercent: next,
                  });
                }}
                className="w-14 px-1.5 py-0.5 text-right font-bold tabular-nums border border-slate-300 rounded text-slate-900 focus:outline-none focus:border-[#7c3aed]"
              />
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={detection.aiParaphrasedPercent}
              onChange={(e) => {
                const next = Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0)));
                onUpdateDetection({
                  aiOnlyPercent: Math.min(detection.aiOnlyPercent, 100 - next),
                  aiParaphrasedPercent: next,
                });
              }}
              aria-label="AI-paraphrased percentage slider"
              data-testid="turnitin-ai-para-slider"
              className="w-full h-1.5 accent-[#7c3aed] cursor-pointer"
            />
          </div>

          <label className="flex items-center justify-between gap-2 pt-1 cursor-pointer text-[11px] text-slate-700">
            <span>Mask scores 1–19% as *%</span>
            <input
              type="checkbox"
              data-testid="turnitin-ai-mask-toggle"
              checked={detection.maskBelowTwenty}
              onChange={(e) => onUpdateDetection({ maskBelowTwenty: e.target.checked })}
              className="rounded border-slate-300 text-[#1371D4]"
            />
          </label>
        </div>

        {/* 4. Body Highlight Brush */}
        <div className="pt-3 border-t border-slate-200 space-y-2">
          <span className="text-[11px] font-semibold text-slate-700 block">
            Document Highlight Tool
          </span>

          <div className="grid grid-cols-2 gap-1.5">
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

            <button
              type="button"
              onClick={() => onChangeToolMode('ai-only')}
              className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-md border text-[11px] font-semibold cursor-pointer ${
                toolMode === 'ai-only'
                  ? 'bg-[#0891b2] text-white border-[#0e7490]'
                  : 'bg-[#e6fafd] text-slate-900 border-[#67e8f9] hover:brightness-95'
              }`}
            >
              <Highlighter className="w-3.5 h-3.5" />
              <span>Cyan AI</span>
            </button>

            <button
              type="button"
              onClick={() => onChangeToolMode('ai-paraphrased')}
              className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-md border text-[11px] font-semibold cursor-pointer ${
                toolMode === 'ai-paraphrased'
                  ? 'bg-[#7c3aed] text-white border-[#6d28d9]'
                  : 'bg-[#f3ebfe] text-slate-900 border-[#c4b5fd] hover:brightness-95'
              }`}
            >
              <Highlighter className="w-3.5 h-3.5" />
              <span>Purple Para</span>
            </button>
          </div>

          <div className="flex flex-col gap-1.5 pt-1">
            <button
              type="button"
              onClick={onScanRealAi}
              disabled={aiScanning || uploadLoading}
              data-testid="turnitin-ai-scan-real-btn"
              className="w-full py-2 px-2.5 rounded-md bg-[#0891b2] hover:bg-[#0e7490] disabled:opacity-65 text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition-colors"
            >
              {aiScanning ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ScanSearch className="w-3.5 h-3.5" />
              )}
              <span>{aiScanning ? 'Scanning Real AI...' : 'Scan Real AI'}</span>
            </button>

            {aiNotice && (
              <p
                role="status"
                data-testid="turnitin-ai-scan-notice"
                className="text-[10.5px] leading-snug text-[#0e7490] bg-[#ecfeff] border border-[#a5f3fc] rounded-md px-2.5 py-1.5"
              >
                {aiNotice}
              </p>
            )}

            {aiError && (
              <p
                role="alert"
                data-testid="turnitin-ai-scan-error"
                className="text-[10.5px] leading-snug text-red-700 bg-red-50 border border-red-200 rounded-md px-2.5 py-1.5"
              >
                {aiError}
              </p>
            )}

            <button
              type="button"
              onClick={onAutoDetectHighlights}
              disabled={aiScanning}
              className="w-full py-1.5 px-2.5 rounded-md border border-[#1371D4] bg-[#1371D4]/8 hover:bg-[#1371D4]/15 disabled:opacity-60 text-[#0E5AA8] text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Re-Apply Rule Highlights</span>
            </button>

            <button
              type="button"
              onClick={onClearHighlights}
              disabled={aiScanning}
              className="w-full py-1 px-2.5 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 disabled:opacity-60 text-[10.5px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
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
            data-testid="turnitin-ai-drawer-download-pdf"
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
