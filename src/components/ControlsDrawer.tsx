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
import type { ChartStats, HighlightToolMode, ReportMetadata } from '../types/report';
import { getOverallSimilarity } from '../utils/reportMath';
import { HIGHLIGHT_PALETTE } from '../utils/highlightEngine';

interface ControlsDrawerProps {
  open: boolean;
  onToggleOpen: () => void;
  metadata: ReportMetadata;
  charts: ChartStats;
  toolMode: HighlightToolMode;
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
  onUpdateCharts: (patch: Partial<ChartStats>) => void;
  onChangeToolMode: (mode: HighlightToolMode) => void;
  onChangeDefaultSourceIndex: (index: number) => void;
  onChangeTargetSourceCount: (count: number) => void;
  onScanRealPlagiarism: (targetCount?: number) => void;
  onClearHighlights: () => void;
  onDownloadPdf: () => void;
  onPrint: () => void;
}

export const ControlsDrawer: React.FC<ControlsDrawerProps> = ({
  open,
  onToggleOpen,
  metadata,
  charts,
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
  onUpdateCharts,
  onChangeToolMode,
  onChangeDefaultSourceIndex,
  onChangeTargetSourceCount,
  onScanRealPlagiarism,
  onClearHighlights,
  onDownloadPdf,
  onPrint,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const overall = getOverallSimilarity(charts.journalPercent, charts.internetPercent);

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
            className="border border-dashed border-slate-300 hover:border-[#c81e2b] rounded-lg px-3 py-2.5 text-center bg-slate-50/60 transition-colors"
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

        {/* 2. Auto-Generated Metadata Controls */}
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

        {/* 3. Interactive Chart Sliders */}
        <div className="pt-3 border-t border-slate-200 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-700">
              Similarity &amp; Chart Controls
            </span>
            <span className="text-[11px] font-bold text-slate-900 tabular-nums">
              Total: {overall}%
            </span>
          </div>

          {/* Journal/Publication % */}
          <div>
            <div className="flex justify-between text-[11px] mb-0.5">
              <label htmlFor="slider-journal" className="text-slate-700 font-medium">
                Journal/Publication
              </label>
              <span className="font-semibold tabular-nums text-slate-900">
                {charts.journalPercent}%
              </span>
            </div>
            <input
              id="slider-journal"
              type="range"
              step="0.05"
              min={0}
              max={Math.max(0, 100 - charts.internetPercent)}
              value={charts.journalPercent}
              onChange={(e) =>
                onUpdateCharts({ journalPercent: Math.round(Number(e.target.value) * 100) / 100 })
              }
              className="w-full h-1.5 accent-[#ff4d4d] cursor-pointer"
            />
          </div>

          {/* Internet % */}
          <div>
            <div className="flex justify-between text-[11px] mb-0.5">
              <label htmlFor="slider-internet" className="text-slate-700 font-medium">
                Internet
              </label>
              <span className="font-semibold tabular-nums text-slate-900">
                {charts.internetPercent}%
              </span>
            </div>
            <input
              id="slider-internet"
              type="range"
              step="0.05"
              min={0}
              max={Math.max(0, 100 - charts.journalPercent)}
              value={charts.internetPercent}
              onChange={(e) =>
                onUpdateCharts({ internetPercent: Math.round(Number(e.target.value) * 100) / 100 })
              }
              className="w-full h-1.5 accent-[#d67a7a] cursor-pointer"
            />
          </div>

          {/* Words < 14 % */}
          <div>
            <div className="flex justify-between text-[11px] mb-0.5">
              <label htmlFor="slider-words-lt14" className="text-slate-700 font-medium">
                Words &lt; 14
              </label>
              <span className="font-semibold tabular-nums text-slate-900">
                {charts.wordsLt14Percent}%
              </span>
            </div>
            <input
              id="slider-words-lt14"
              type="range"
              step="0.1"
              min={0}
              max={100}
              value={charts.wordsLt14Percent}
              onChange={(e) =>
                onUpdateCharts({ wordsLt14Percent: Math.round(Number(e.target.value) * 100) / 100 })
              }
              className="w-full h-1.5 accent-[#9b7bb8] cursor-pointer"
            />
          </div>

          {/* Ref/Bib % */}
          <div>
            <div className="flex justify-between text-[11px] mb-0.5">
              <label htmlFor="slider-ref-bib" className="text-slate-700 font-medium">
                Ref/Bib
              </label>
              <span className="font-semibold tabular-nums text-slate-900">
                {charts.refBibPercent}%
              </span>
            </div>
            <input
              id="slider-ref-bib"
              type="range"
              step="0.1"
              min={0}
              max={100}
              value={charts.refBibPercent}
              onChange={(e) =>
                onUpdateCharts({ refBibPercent: Math.round(Number(e.target.value) * 100) / 100 })
              }
              className="w-full h-1.5 accent-[#a89595] cursor-pointer"
            />
          </div>
        </div>

        {/* 4. Document Body Highlighting Tools */}
        <div className="pt-3 border-t border-slate-200 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-700">
              Document Highlight Tool
            </span>
            <label className="inline-flex items-center gap-1 text-[10.5px] text-slate-600">
              <span>Badge #</span>
              <input
                id="default-source-index"
                type="number"
                min={1}
                max={99}
                aria-label="Default source badge number"
                value={defaultSourceIndex}
                onChange={(e) =>
                  onChangeDefaultSourceIndex(Math.max(1, Math.round(Number(e.target.value) || 1)))
                }
                className="w-10 px-1 py-0.5 text-center text-[11px] font-mono tabular-nums border border-slate-300 rounded focus:outline-none focus:border-blue-500"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onChangeToolMode('select')}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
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
              className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                toolMode === 'eraser'
                  ? 'bg-red-600 text-white border-red-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Eraser className="w-3.5 h-3.5" />
              <span>Eraser</span>
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {HIGHLIGHT_PALETTE.map((c) => {
              const active = toolMode === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onChangeToolMode(c.id);
                    onChangeDefaultSourceIndex(c.defaultRank);
                  }}
                  aria-label={`${c.label} Brush (Source ${c.defaultRank})`}
                  style={{
                    backgroundColor: c.bgHex,
                    borderColor: active ? c.borderHex : '#cbd5e1',
                    boxShadow: active ? `0 0 0 1px ${c.borderHex}` : undefined,
                  }}
                  className="flex items-center justify-center gap-1 py-1.5 px-1 rounded-md border text-[11px] font-semibold text-slate-950 cursor-pointer transition-all hover:brightness-95"
                >
                  <Highlighter className="w-3 h-3 shrink-0" />
                  <span>{c.label}</span>
                </button>
              );
            })}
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
                    aria-label={`Scan ${cnt} web sources`}
                    className={`px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer transition-colors ${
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
              data-testid="drawer-scan-real-plagiarism-btn"
              className="w-full py-2 px-2.5 rounded-md border border-[#c81e2b] bg-[#c81e2b]/5 hover:bg-[#c81e2b]/10 disabled:opacity-60 text-[#a61823] text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              {plagiarismScanning ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#c81e2b]" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-[#c81e2b]" />
              )}
              <span>
                {plagiarismScanning
                  ? `Scanning ${targetSourceCount} Real Web Sources...`
                  : `Scan Real Plagiarism (${targetSourceCount} Sites)`}
              </span>
            </button>

            {plagiarismError && (
              <p
                role="alert"
                className="text-[10.5px] text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1"
              >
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
            className="flex-1 py-2.5 px-3 rounded-lg bg-[#c81e2b] hover:bg-[#a61823] disabled:opacity-70 text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-xs cursor-pointer transition-colors"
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
            aria-label="Print report"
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
