import React, { useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Eraser,
  FileText,
  Highlighter,
  Link2,
  Loader2,
  MousePointer2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { ChartStats, HighlightToolMode } from '../types/report';
import type { AiHighlightToolMode } from '../types/aiReport';
import type { SharedSubmissionMetadata } from '../utils/combinedReportSync';
import { getOverallSimilarity } from '../utils/reportMath';
import { HIGHLIGHT_PALETTE } from '../utils/highlightEngine';
import { clampAiPercent, formatAiPiePercent } from '../utils/aiReportEngine';

export type CombinedViewTab = 'plagiarism' | 'ai' | 'both';

interface CombinedControlsDrawerProps {
  open: boolean;
  onToggleOpen: () => void;
  activeTab: CombinedViewTab;
  sharedMetadata: SharedSubmissionMetadata;
  plagiarismPages: number;
  plagiarismWords: number;
  aiPages: number;
  aiSentences: number;
  aiWords: number;
  charts: ChartStats;
  aiPercent: number;
  plagiarismToolMode: HighlightToolMode;
  defaultSourceIndex: number;
  aiToolMode: AiHighlightToolMode;
  uploadLoading: boolean;
  uploadError: string | null;
  plagiarismScanning: boolean;
  targetSourceCount: number;
  plagiarismNotice: string | null;
  plagiarismError: string | null;
  aiNotice: string | null;
  pdfExporting: boolean;
  pdfProgress: string | null;
  pdfError: string | null;
  pdfSuccess: string | null;
  onUploadFile: (file: File) => void;
  onRegenerateSharedId: () => void;
  onRefreshSharedDate: () => void;
  onUpdateCharts: (patch: Partial<ChartStats>) => void;
  onChangePlagiarismToolMode: (mode: HighlightToolMode) => void;
  onChangeDefaultSourceIndex: (index: number) => void;
  onChangeTargetSourceCount: (count: number) => void;
  onScanRealPlagiarism: (targetCount?: number) => void;
  onClearPlagiarismHighlights: () => void;
  onChangeAiPercent: (value: number) => void;
  onSyncAiPercentFromHighlights: () => void;
  onChangeAiToolMode: (mode: AiHighlightToolMode) => void;
  onAutoDetectAiPassages: (matchCurrentSlider?: boolean) => void;
  onClearAiHighlights: () => void;
  onDownloadBothPdfs: () => void;
  onDownloadPlagiarismPdf: () => void;
  onDownloadAiPdf: () => void;
}

export const CombinedControlsDrawer: React.FC<CombinedControlsDrawerProps> = ({
  open,
  onToggleOpen,
  activeTab,
  sharedMetadata,
  plagiarismPages,
  plagiarismWords,
  aiPages,
  aiSentences,
  aiWords,
  charts,
  aiPercent,
  plagiarismToolMode,
  defaultSourceIndex,
  aiToolMode,
  uploadLoading,
  uploadError,
  plagiarismScanning,
  targetSourceCount,
  plagiarismNotice,
  plagiarismError,
  aiNotice,
  pdfExporting,
  pdfProgress,
  pdfError,
  pdfSuccess,
  onUploadFile,
  onRegenerateSharedId,
  onRefreshSharedDate,
  onUpdateCharts,
  onChangePlagiarismToolMode,
  onChangeDefaultSourceIndex,
  onChangeTargetSourceCount,
  onScanRealPlagiarism,
  onClearPlagiarismHighlights,
  onChangeAiPercent,
  onSyncAiPercentFromHighlights,
  onChangeAiToolMode,
  onAutoDetectAiPassages,
  onClearAiHighlights,
  onDownloadBothPdfs,
  onDownloadPlagiarismPdf,
  onDownloadAiPdf,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const overall = getOverallSimilarity(charts.journalPercent, charts.internetPercent);
  const safeAi = clampAiPercent(aiPercent);
  const safeHuman = clampAiPercent(100 - safeAi);

  const showAiBrushTools = activeTab === 'ai' || activeTab === 'both';
  const showPlagiarismControls = activeTab === 'plagiarism' || activeTab === 'both';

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
      aria-label="Combined Report Controls"
      data-testid="combined-controls-drawer"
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
        {/* 1. Single Manuscript Upload -> Updates BOTH Plagiarism & AI Reports */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-semibold text-slate-700">
              Source Manuscript (.docx / .pdf)
            </span>
            <span className="text-[10px] font-medium text-slate-500">Updates Both</span>
          </div>
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDrop}
            className="border border-dashed border-slate-300 hover:border-[#1967A3] rounded-lg px-3 py-2.5 text-center bg-slate-50/60 transition-colors"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={handleFileSelection}
              aria-label="Upload Word or PDF file for both reports"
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
              <span className="truncate" title={sharedMetadata.fileName}>
                {sharedMetadata.fileName}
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

        {/* 2. Synchronized Shared Submission ID & Date */}
        <div className="pt-3 border-t border-slate-200">
          <div className="flex items-center justify-between mb-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700">
              <Link2 className="w-3.5 h-3.5 text-[#1967A3]" />
              <span>Shared ID &amp; Date</span>
            </span>
            <span className="text-[10px] font-semibold text-emerald-700">Synced</span>
          </div>

          <div
            data-testid="combined-shared-meta-summary"
            className="mb-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 space-y-0.5 text-[10.5px] font-mono tabular-nums text-slate-700"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 font-sans">Submission ID</span>
              <span className="font-semibold text-slate-900" data-testid="combined-shared-id">
                {sharedMetadata.submissionId}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 font-sans">Date</span>
              <span className="font-semibold text-slate-900" data-testid="combined-shared-date">
                {sharedMetadata.submissionDate}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 pt-0.5 border-t border-slate-200/70 text-[10px] text-slate-500">
              <span>Plag: {plagiarismPages}p · {plagiarismWords}w</span>
              <span>AI: [{aiPages}, {aiSentences}, {aiWords}]</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onRegenerateSharedId}
              data-testid="combined-regenerate-id-btn"
              className="flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-800 cursor-pointer transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5 text-slate-600" />
              <span>Regenerate ID</span>
            </button>
            <button
              type="button"
              onClick={onRefreshSharedDate}
              data-testid="combined-set-date-btn"
              className="flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-800 cursor-pointer transition-colors whitespace-nowrap"
            >
              <Clock className="w-3.5 h-3.5 text-slate-600" />
              <span>Set Date Now</span>
            </button>
          </div>
        </div>

        {/* 3. AI Text Percentage & AI Report Controls (Always Visible on All Tabs) */}
        <div
          className="pt-3 border-t border-slate-200 space-y-2"
          data-testid="combined-ai-percent-controls"
        >
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="combined-input-ai-percent"
              className="text-[11px] font-semibold text-[#0086C9]"
            >
              AI Text Percentage
            </label>
            <div className="inline-flex items-center gap-1">
              <input
                id="combined-input-ai-percent"
                type="number"
                step="0.5"
                min={0}
                max={100}
                value={safeAi}
                onChange={(e) => {
                  const parsed = Number(e.target.value);
                  if (!Number.isNaN(parsed)) {
                    onChangeAiPercent(clampAiPercent(parsed));
                  }
                }}
                aria-label="AI Text Percentage"
                data-testid="combined-ai-percent-input"
                className="w-14 px-1.5 py-0.5 text-right text-[11px] font-bold font-mono tabular-nums text-[#C5221F] border border-slate-300 rounded bg-white focus:outline-none focus:border-[#009FE3]"
              />
              <span className="text-[11px] font-bold text-[#C5221F]">%</span>
            </div>
          </div>

          <div>
            <input
              id="combined-slider-ai"
              type="range"
              step="0.5"
              min={0}
              max={100}
              value={safeAi}
              aria-label="AI Text Percentage Slider"
              data-testid="combined-ai-percent-slider"
              onChange={(e) => onChangeAiPercent(clampAiPercent(Number(e.target.value)))}
              className="w-full h-1.5 accent-[#009FE3] cursor-pointer"
            />
            <div className="flex justify-between text-[10.5px] text-slate-600 mt-0.5 tabular-nums">
              <span>AI Text: {formatAiPiePercent(safeAi)}%</span>
              <span>Human Text: {formatAiPiePercent(safeHuman)}%</span>
            </div>
          </div>

          {showAiBrushTools && (
            <div>
              <div className="flex justify-between text-[11px] mb-0.5">
                <label htmlFor="combined-slider-human" className="text-slate-700 font-medium">
                  Human Text
                </label>
                <span className="font-semibold tabular-nums text-slate-900">
                  {formatAiPiePercent(safeHuman)}%
                </span>
              </div>
              <input
                id="combined-slider-human"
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
          )}

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onAutoDetectAiPassages(true)}
              data-testid="combined-auto-detect-ai-btn"
              className="py-1.5 px-2 rounded-md border border-[#009FE3] bg-[#009FE3]/10 hover:bg-[#009FE3]/15 text-[#0369a1] text-[10.5px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3 h-3 text-[#009FE3] shrink-0" />
              <span>Auto-Detect AI</span>
            </button>
            <button
              type="button"
              onClick={onSyncAiPercentFromHighlights}
              className="py-1.5 px-2 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-[10.5px] font-medium cursor-pointer whitespace-nowrap"
            >
              Sync from Text
            </button>
          </div>

          {showAiBrushTools && (
            <>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => onChangeAiToolMode('select')}
                  className={`flex items-center justify-center gap-1 py-1.5 px-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                    aiToolMode === 'select'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <MousePointer2 className="w-3 h-3" />
                  <span>Select</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeAiToolMode('ai')}
                  style={{
                    backgroundColor: '#ccf0fc',
                    borderColor: aiToolMode === 'ai' ? '#0284c7' : '#bae6fd',
                    boxShadow: aiToolMode === 'ai' ? '0 0 0 1px #0284c7' : undefined,
                  }}
                  className="flex items-center justify-center gap-1 py-1.5 px-1 rounded-md border text-[11px] font-semibold text-slate-950 cursor-pointer hover:brightness-95"
                >
                  <Highlighter className="w-3 h-3" />
                  <span>AI Cyan</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeAiToolMode('eraser')}
                  className={`flex items-center justify-center gap-1 py-1.5 px-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                    aiToolMode === 'eraser'
                      ? 'bg-red-600 text-white border-red-700'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Eraser className="w-3 h-3" />
                  <span>Eraser</span>
                </button>
              </div>

              <button
                type="button"
                onClick={onClearAiHighlights}
                className="w-full py-1 px-2 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 text-[10.5px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Clear AI Highlights</span>
              </button>
            </>
          )}

          {aiNotice && (
            <p className="text-[10.5px] text-sky-900 bg-sky-50 border border-sky-200 rounded px-2 py-1">
              {aiNotice}
            </p>
          )}
        </div>

        {/* 4. Plagiarism Chart & Highlight Controls */}
        {showPlagiarismControls && (
          <div className="pt-3 border-t border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#c81e2b]">
                Plagiarism Report Controls
              </span>
              <span className="text-[11px] font-bold text-slate-900 tabular-nums">
                Sim: {overall}%
              </span>
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-0.5">
                <label htmlFor="combined-slider-journal" className="text-slate-700 font-medium">
                  Journal/Publication
                </label>
                <span className="font-semibold tabular-nums text-slate-900">
                  {charts.journalPercent}%
                </span>
              </div>
              <input
                id="combined-slider-journal"
                type="range"
                step="0.05"
                min={0}
                max={Math.max(0, 100 - charts.internetPercent)}
                value={charts.journalPercent}
                onChange={(e) =>
                  onUpdateCharts({
                    journalPercent: Math.round(Number(e.target.value) * 100) / 100,
                  })
                }
                className="w-full h-1.5 accent-[#ff4d4d] cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-0.5">
                <label htmlFor="combined-slider-internet" className="text-slate-700 font-medium">
                  Internet
                </label>
                <span className="font-semibold tabular-nums text-slate-900">
                  {charts.internetPercent}%
                </span>
              </div>
              <input
                id="combined-slider-internet"
                type="range"
                step="0.05"
                min={0}
                max={Math.max(0, 100 - charts.journalPercent)}
                value={charts.internetPercent}
                onChange={(e) =>
                  onUpdateCharts({
                    internetPercent: Math.round(Number(e.target.value) * 100) / 100,
                  })
                }
                className="w-full h-1.5 accent-[#d67a7a] cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-0.5">
              <div>
                <div className="flex justify-between text-[10.5px] mb-0.5">
                  <label htmlFor="combined-slider-words" className="text-slate-600">
                    Words &lt; 14
                  </label>
                  <span className="font-semibold tabular-nums">{charts.wordsLt14Percent}%</span>
                </div>
                <input
                  id="combined-slider-words"
                  type="range"
                  step="0.1"
                  min={0}
                  max={100}
                  value={charts.wordsLt14Percent}
                  onChange={(e) =>
                    onUpdateCharts({
                      wordsLt14Percent: Math.round(Number(e.target.value) * 100) / 100,
                    })
                  }
                  className="w-full h-1.5 accent-[#9b7bb8] cursor-pointer"
                />
              </div>
              <div>
                <div className="flex justify-between text-[10.5px] mb-0.5">
                  <label htmlFor="combined-slider-ref" className="text-slate-600">
                    Ref/Bib
                  </label>
                  <span className="font-semibold tabular-nums">{charts.refBibPercent}%</span>
                </div>
                <input
                  id="combined-slider-ref"
                  type="range"
                  step="0.1"
                  min={0}
                  max={100}
                  value={charts.refBibPercent}
                  onChange={(e) =>
                    onUpdateCharts({
                      refBibPercent: Math.round(Number(e.target.value) * 100) / 100,
                    })
                  }
                  className="w-full h-1.5 accent-[#a89595] cursor-pointer"
                />
              </div>
            </div>

            {/* Plagiarism Brushes + Real Web Scan */}
            <div className="flex items-center justify-between pt-1">
              <span className="text-[10.5px] font-semibold text-slate-600">Plagiarism Brush</span>
              <label className="inline-flex items-center gap-1 text-[10.5px] text-slate-600">
                <span>Badge #</span>
                <input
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
                onClick={() => onChangePlagiarismToolMode('select')}
                className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                  plagiarismToolMode === 'select'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <MousePointer2 className="w-3.5 h-3.5" />
                <span>Select</span>
              </button>
              <button
                type="button"
                onClick={() => onChangePlagiarismToolMode('eraser')}
                className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                  plagiarismToolMode === 'eraser'
                    ? 'bg-red-600 text-white border-red-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Eraser className="w-3.5 h-3.5" />
                <span>Eraser</span>
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1">
              {HIGHLIGHT_PALETTE.map((c) => {
                const active = plagiarismToolMode === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      onChangePlagiarismToolMode(c.id);
                      onChangeDefaultSourceIndex(c.defaultRank);
                    }}
                    style={{
                      backgroundColor: c.bgHex,
                      borderColor: active ? c.borderHex : '#cbd5e1',
                      boxShadow: active ? `0 0 0 1px ${c.borderHex}` : undefined,
                    }}
                    className="flex items-center justify-center gap-0.5 py-1 px-1 rounded border text-[10.5px] font-semibold text-slate-950 cursor-pointer hover:brightness-95"
                  >
                    <Highlighter className="w-2.5 h-2.5 shrink-0" />
                    <span>{c.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 text-[10.5px] text-slate-600 pt-0.5">
              <span className="font-semibold text-slate-700">Web Sources</span>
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
              className="w-full py-1.5 px-2.5 rounded-md border border-[#c81e2b] bg-[#c81e2b]/5 hover:bg-[#c81e2b]/10 disabled:opacity-60 text-[#a61823] text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {plagiarismScanning ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#c81e2b]" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-[#c81e2b]" />
              )}
              <span>
                {plagiarismScanning
                  ? `Scanning ${targetSourceCount} Sites...`
                  : `Scan Plagiarism (${targetSourceCount} Sites)`}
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
              onClick={onClearPlagiarismHighlights}
              className="w-full py-1 px-2 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 text-[10.5px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Clear Plagiarism Highlights</span>
            </button>
          </div>
        )}
      </div>

      {/* Footer: Download Both PDFs (2) + Individual Plagiarism / AI PDF buttons */}
      <div className="p-3.5 border-t border-slate-200 bg-slate-50/80 space-y-2">
        {pdfError && (
          <p
            role="alert"
            className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-md px-2.5 py-1.5"
          >
            {pdfError}
          </p>
        )}
        {!pdfError && pdfSuccess && (
          <p
            data-testid="combined-pdf-success"
            className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-2.5 py-1.5"
          >
            {pdfSuccess}
          </p>
        )}

        <button
          type="button"
          onClick={onDownloadBothPdfs}
          disabled={pdfExporting}
          data-testid="drawer-download-both-pdfs-btn"
          className="w-full py-2.5 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-70 text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-xs cursor-pointer transition-colors"
        >
          {pdfExporting ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Download className="w-4 h-4" />
          )}
          <span>
            {pdfExporting
              ? pdfProgress ?? 'Generating PDFs...'
              : 'Download Both PDFs (2)'}
          </span>
        </button>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onDownloadPlagiarismPdf}
            disabled={pdfExporting}
            className="py-1.5 px-2 rounded-md border border-[#c81e2b]/35 bg-[#c81e2b]/5 hover:bg-[#c81e2b]/10 disabled:opacity-60 text-[#a61823] text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Download className="w-3 h-3" />
            <span>Plagiarism PDF</span>
          </button>
          <button
            type="button"
            onClick={onDownloadAiPdf}
            disabled={pdfExporting}
            className="py-1.5 px-2 rounded-md border border-[#0086C9]/35 bg-[#0086C9]/8 hover:bg-[#0086C9]/15 disabled:opacity-60 text-[#0369a1] text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Download className="w-3 h-3" />
            <span>AI PDF</span>
          </button>
        </div>
      </div>
    </aside>
  );
};
