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
import type { AiHighlightToolMode, AiReportMetadata } from '../types/aiReport';
import { clampAiPercent, formatAiPiePercent } from '../utils/aiReportEngine';

interface AiControlsDrawerProps {
  open: boolean;
  onToggleOpen: () => void;
  metadata: AiReportMetadata;
  aiPercent: number;
  toolMode: AiHighlightToolMode;
  uploadLoading: boolean;
  uploadError: string | null;
  aiNotice: string | null;
  pdfExporting: boolean;
  pdfProgress: string | null;
  pdfError: string | null;
  onUploadFile: (file: File) => void;
  onRegenerateId: () => void;
  onRefreshTimestamp: () => void;
  onChangeAiPercent: (value: number) => void;
  onSyncAiPercentFromHighlights: () => void;
  onChangeToolMode: (mode: AiHighlightToolMode) => void;
  onAutoDetectAiPassages: (matchCurrentSlider?: boolean) => void;
  onClearHighlights: () => void;
  onDownloadPdf: () => void;
  onPrint: () => void;
}

export const AiControlsDrawer: React.FC<AiControlsDrawerProps> = ({
  open,
  onToggleOpen,
  metadata,
  aiPercent,
  toolMode,
  uploadLoading,
  uploadError,
  aiNotice,
  pdfExporting,
  pdfProgress,
  pdfError,
  onUploadFile,
  onRegenerateId,
  onRefreshTimestamp,
  onChangeAiPercent,
  onSyncAiPercentFromHighlights,
  onChangeToolMode,
  onAutoDetectAiPassages,
  onClearHighlights,
  onDownloadPdf,
  onPrint,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const safeAi = clampAiPercent(aiPercent);
  const safeHuman = clampAiPercent(100 - safeAi);

  const handleFileSelection = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onUploadFile(file);
    }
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
      aria-label="Report Controls"
      data-testid="ai-controls-drawer"
    >
      {/* Drawer Header */}
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
        <h2 className="text-[13.5px] font-bold text-slate-900">Report Controls</h2>
        <button
          type="button"
          onClick={onToggleOpen}
          aria-label="Collapse Report Controls"
          title="Collapse sidebar"
          className="p-1.5 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Control Groups */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3.5 text-xs">
        {/* 1. Word (.docx) & PDF (.pdf) Upload Dropzone */}
        <div>
          <div className="text-[11px] font-semibold text-slate-700 mb-1.5">
            Source Manuscript (.docx / .pdf)
          </div>
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDrop}
            className="border border-dashed border-slate-300 hover:border-[#009FE3] rounded-lg px-3 py-2.5 text-center bg-slate-50/60 transition-colors"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={handleFileSelection}
              aria-label="Upload Word or PDF file for AI report"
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

        {/* 2. Auto-Generated Metadata Controls */}
        <div className="pt-3 border-t border-slate-200">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-semibold text-slate-700">Submission Metadata</span>
            <span className="text-[10.5px] text-slate-500 font-mono tabular-nums">
              [{metadata.totalPages}, {metadata.totalSentences}, {metadata.totalWords}]
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onRegenerateId}
              className="flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-800 cursor-pointer transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5 text-slate-600" />
              <span>Regenerate ID</span>
            </button>
            <button
              type="button"
              onClick={onRefreshTimestamp}
              className="flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-800 cursor-pointer transition-colors whitespace-nowrap"
            >
              <Clock className="w-3.5 h-3.5 text-slate-600" />
              <span>Set Date Now</span>
            </button>
          </div>
        </div>

        {/* 3. Interactive AI Detection & Pie Chart Controls */}
        <div className="pt-3 border-t border-slate-200 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-700">
              AI Score &amp; Chart Controls
            </span>
            <span className="text-[11px] font-bold text-[#C5221F] tabular-nums">
              AI: {formatAiPiePercent(safeAi)}%
            </span>
          </div>

          {/* AI Text % Input & Slider */}
          <div>
            <div className="flex items-center justify-between text-[11px] mb-1">
              <label htmlFor="input-ai-text" className="text-slate-700 font-medium">
                AI Text
              </label>
              <div className="inline-flex items-center gap-1">
                <input
                  id="input-ai-text"
                  type="number"
                  step="0.5"
                  min={0}
                  max={100}
                  value={safeAi}
                  aria-label="AI Text Percentage"
                  data-testid="ai-drawer-percent-input"
                  onChange={(e) => {
                    const parsed = Number(e.target.value);
                    if (!Number.isNaN(parsed)) {
                      onChangeAiPercent(clampAiPercent(parsed));
                    }
                  }}
                  className="w-14 px-1.5 py-0.5 text-right text-[11px] font-bold font-mono tabular-nums text-[#C5221F] border border-slate-300 rounded bg-white focus:outline-none focus:border-[#009FE3]"
                />
                <span className="font-bold text-[#C5221F]">%</span>
              </div>
            </div>
            <input
              id="slider-ai-text"
              type="range"
              step="0.5"
              min={0}
              max={100}
              value={safeAi}
              aria-label="AI Text Percentage Slider"
              onChange={(e) => onChangeAiPercent(clampAiPercent(Number(e.target.value)))}
              className="w-full h-1.5 accent-[#009FE3] cursor-pointer"
            />
          </div>

          {/* Human Text % Slider (synchronized reciprocal) */}
          <div>
            <div className="flex justify-between text-[11px] mb-0.5">
              <label htmlFor="slider-human-text" className="text-slate-700 font-medium">
                Human Text
              </label>
              <span className="font-semibold tabular-nums text-slate-900">
                {formatAiPiePercent(safeHuman)}%
              </span>
            </div>
            <input
              id="slider-human-text"
              type="range"
              step="0.5"
              min={0}
              max={100}
              value={safeHuman}
              onChange={(e) =>
                onChangeAiPercent(clampAiPercent(100 - Number(e.target.value)))
              }
              className="w-full h-1.5 accent-slate-500 cursor-pointer"
            />
          </div>

          <button
            type="button"
            onClick={onSyncAiPercentFromHighlights}
            className="w-full py-1.5 px-2.5 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-[11px] font-medium cursor-pointer transition-colors"
          >
            Sync Chart % from Highlighted Text
          </button>
        </div>

        {/* 4. AI Document Highlighting Tools */}
        <div className="pt-3 border-t border-slate-200 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-700">
              AI Highlight Tool
            </span>
            <span className="text-[10.5px] text-slate-500">Cyan · No Refs</span>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => onChangeToolMode('select')}
              className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                toolMode === 'select'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <MousePointer2 className="w-3.5 h-3.5 shrink-0" />
              <span>Select</span>
            </button>

            <button
              type="button"
              onClick={() => onChangeToolMode('ai')}
              aria-label="AI Cyan Highlight Brush"
              style={{
                backgroundColor: '#ccf0fc',
                borderColor: toolMode === 'ai' ? '#0284c7' : '#bae6fd',
                boxShadow: toolMode === 'ai' ? '0 0 0 1px #0284c7' : undefined,
              }}
              className="flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-md border text-[11px] font-semibold text-slate-950 cursor-pointer transition-all hover:brightness-95"
            >
              <Highlighter className="w-3 h-3 shrink-0" />
              <span>AI Cyan</span>
            </button>

            <button
              type="button"
              onClick={() => onChangeToolMode('eraser')}
              className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                toolMode === 'eraser'
                  ? 'bg-red-600 text-white border-red-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Eraser className="w-3.5 h-3.5 shrink-0" />
              <span>Eraser</span>
            </button>
          </div>

          <div className="flex flex-col gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => onAutoDetectAiPassages(true)}
              data-testid="drawer-auto-detect-ai-btn"
              className="w-full py-2 px-2.5 rounded-md border border-[#009FE3] bg-[#009FE3]/10 hover:bg-[#009FE3]/15 text-[#0369a1] text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#009FE3]" />
              <span>Auto-Detect AI Passages ({formatAiPiePercent(safeAi)}%)</span>
            </button>

            {aiNotice && (
              <p className="text-[10.5px] text-sky-900 bg-sky-50 border border-sky-200 rounded px-2 py-1">
                {aiNotice}
              </p>
            )}

            <button
              type="button"
              onClick={onClearHighlights}
              className="w-full py-1 px-2.5 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 text-[10.5px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Clear All Highlights</span>
            </button>
          </div>
        </div>
      </div>

      {/* Footer Download PDF & Print CTAs */}
      <div className="p-3.5 border-t border-slate-200 bg-slate-50/80 space-y-2">
        {pdfError && (
          <p
            role="alert"
            className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-md px-2.5 py-1.5"
          >
            {pdfError}
          </p>
        )}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onDownloadPdf}
            disabled={pdfExporting}
            className="flex-1 py-2.5 px-3 rounded-lg bg-[#0086C9] hover:bg-[#006FA8] disabled:opacity-70 text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-xs cursor-pointer transition-colors"
          >
            {pdfExporting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            <span>
              {pdfExporting ? `Generating (${pdfProgress ?? '...'})` : 'Download PDF'}
            </span>
          </button>
          <button
            type="button"
            onClick={onPrint}
            aria-label="Print AI report"
            title="Open browser print dialog"
            className="py-2.5 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center justify-center cursor-pointer transition-colors"
          >
            <Printer className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );
};
