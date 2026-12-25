import React, { useCallback, useRef, useState } from 'react';
import { ArrowLeft, Download, Loader2, Printer } from 'lucide-react';
import type { DocPage } from '../types/report';
import type {
  TurnitinAiDetectionStats,
  TurnitinAiHighlightKind,
  TurnitinAiMetadata,
  TurnitinAiReportState,
  TurnitinAiToolMode,
} from '../types/turnitinAi';
import { createInitialTurnitinAiState } from '../data/sampleTurnitinAiDocument';
import {
  applyRealAiClassificationToTurnitinPages,
  blocksToTurnitinAiPages,
  buildTurnitinAiPdfFileName,
  clearTurnitinAiHighlightsInHtml,
  countTurnitinAiDocumentMetrics,
  extractTurnitinAiEligibleSentences,
  scaleTurnitinAiHighlightsToPercent,
  stripTurnitinAiHighlightsInReferencesAndBelow,
  type EligibleAiSentence,
  type RealAiSentenceResult,
} from '../utils/turnitinAiEngine';
import {
  formatFileSizeLabel,
  formatTurnitinTimestamp,
  generateTurnitinSubmissionId,
} from '../utils/turnitinEngine';
import { createBlankDocPage, makeDocPageId, splitHtmlAtMarker } from '../utils/docPageEditor';
import { parseDocxArrayBuffer } from '../utils/docxParser';
import { parsePdfArrayBuffer } from '../utils/pdfParser';
import { repaginateDocPagesInBrowser } from '../utils/domPaginator';
import { exportReportSheetsToPdf, haveDocPagesChanged } from '../utils/pdfExport';
import { TurnitinLogoMark } from './TurnitinHeaderFooter';
import { TurnitinPage1Cover } from './TurnitinPage1Cover';
import { TurnitinAiPage2Overview } from './TurnitinAiPage2Overview';
import {
  TurnitinAiBodyPages,
  type TurnitinAiBodyPagesHandle,
} from './TurnitinAiBodyPages';
import { TurnitinAiFormattingToolbar } from './TurnitinAiFormattingToolbar';
import { TurnitinAiControlsDrawer } from './TurnitinAiControlsDrawer';

interface TurnitinAiStudioProps {
  onBackToLauncher: () => void;
}

export const TurnitinAiStudio: React.FC<TurnitinAiStudioProps> = ({ onBackToLauncher }) => {
  const [report, setReport] = useState<TurnitinAiReportState>(() =>
    createInitialTurnitinAiState()
  );
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [toolMode, setToolMode] = useState<TurnitinAiToolMode>('select');
  const [docSyncVersion, setDocSyncVersion] = useState(0);
  const [activeBodyPageIndex, setActiveBodyPageIndex] = useState(0);
  const [recalcNotice, setRecalcNotice] = useState<string | null>(null);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [aiScanning, setAiScanning] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [pdfExporting, setPdfExporting] = useState(false);
  const [pdfProgress, setPdfProgress] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const reportContainerRef = useRef<HTMLDivElement | null>(null);
  const docBodyRef = useRef<TurnitinAiBodyPagesHandle | null>(null);
  const recalcTimerRef = useRef<number | null>(null);
  const lastRealAiRef = useRef<{
    eligibleSentences: EligibleAiSentence[];
    results: RealAiSentenceResult[];
    totalEligibleWords: number;
  } | null>(null);
  const reportRef = useRef<TurnitinAiReportState>(report);
  reportRef.current = report;

  const totalReportPages = 2 + report.docPages.length;

  const getFlushedPages = useCallback((fallbackPages: DocPage[]): DocPage[] => {
    return docBodyRef.current?.flushAllPagesToState() ?? fallbackPages;
  }, []);

  const updateMetadata = useCallback((patch: Partial<TurnitinAiMetadata>) => {
    setReport((prev) => ({
      ...prev,
      metadata: { ...prev.metadata, ...patch },
    }));
  }, []);

  const handleUpdateDetection = useCallback(
    (patch: Partial<TurnitinAiDetectionStats>) => {
      const current = reportRef.current;
      const nextDetection: TurnitinAiDetectionStats = {
        ...current.detection,
        ...patch,
      };

      const percentOrMaskChanged =
        patch.aiOnlyPercent !== undefined ||
        patch.aiParaphrasedPercent !== undefined ||
        patch.maskBelowTwenty !== undefined;

      if (!percentOrMaskChanged) {
        setReport((prev) => ({
          ...prev,
          detection: nextDetection,
        }));
        return;
      }

      const onlyMaskToggled =
        patch.maskBelowTwenty !== undefined &&
        patch.aiOnlyPercent === undefined &&
        patch.aiParaphrasedPercent === undefined;

      const flushedPages = getFlushedPages(current.docPages);

      if (onlyMaskToggled && lastRealAiRef.current) {
        const applied = applyRealAiClassificationToTurnitinPages(
          flushedPages,
          lastRealAiRef.current.eligibleSentences,
          lastRealAiRef.current.results,
          lastRealAiRef.current.totalEligibleWords,
          nextDetection.maskBelowTwenty
        );
        setReport((prev) => ({
          ...prev,
          detection: {
            ...nextDetection,
            aiOnlyPercent: applied.aiOnlyPercent,
            aiParaphrasedPercent: applied.aiParaphrasedPercent,
            aiOnlyGroupCount: applied.aiOnlyGroupCount,
            aiParaphrasedGroupCount: applied.aiParaphrasedGroupCount,
          },
          docPages: applied.pages,
        }));
        setDocSyncVersion((v) => v + 1);
        return;
      }

      if (patch.aiOnlyPercent !== undefined || patch.aiParaphrasedPercent !== undefined) {
        lastRealAiRef.current = null;
        setAiNotice(null);
      }

      const scaled = scaleTurnitinAiHighlightsToPercent(
        flushedPages,
        nextDetection.aiOnlyPercent,
        nextDetection.aiParaphrasedPercent,
        nextDetection.maskBelowTwenty
      );

      const shouldKeepCustomOnlyCount =
        patch.aiOnlyGroupCount !== undefined ||
        (nextDetection.aiOnlyPercent === 89 &&
          patch.aiOnlyPercent === undefined &&
          current.detection.aiOnlyGroupCount === 39);

      setReport((prev) => ({
        ...prev,
        detection: {
          ...nextDetection,
          aiOnlyGroupCount: shouldKeepCustomOnlyCount
            ? nextDetection.aiOnlyGroupCount
            : nextDetection.aiOnlyPercent === 0
              ? 0
              : Math.max(1, scaled.aiOnlyGroupCount),
          aiParaphrasedGroupCount:
            patch.aiParaphrasedGroupCount !== undefined
              ? patch.aiParaphrasedGroupCount
              : nextDetection.aiParaphrasedPercent === 0
                ? 0
                : Math.max(1, scaled.aiParaphrasedGroupCount),
        },
        docPages: scaled.pages,
      }));
      setDocSyncVersion((v) => v + 1);
    },
    [getFlushedPages]
  );

  const handleCommitPageHtml = useCallback((pageId: string, html: string) => {
    const nextPages = reportRef.current.docPages.map((p) => (p.id === pageId ? { ...p, html } : p));
    const sanitized = stripTurnitinAiHighlightsInReferencesAndBelow(nextPages);
    setReport((prev) => ({
      ...prev,
      docPages: sanitized.pages,
    }));
    if (sanitized.stripped) {
      setDocSyncVersion((v) => v + 1);
    }
  }, []);

  const handleRegenerateId = useCallback(() => {
    updateMetadata({ submissionId: generateTurnitinSubmissionId() });
  }, [updateMetadata]);

  const handleRefreshTimestamp = useCallback(() => {
    const now = new Date();
    updateMetadata({
      submissionDate: formatTurnitinTimestamp(now),
      downloadDate: formatTurnitinTimestamp(new Date(now.getTime() + 120000)),
    });
  }, [updateMetadata]);

  const handleScanRealAi = useCallback(async () => {
    if (aiScanning) return;
    setAiError(null);
    setAiNotice(null);

    const current = reportRef.current;
    const flushed = getFlushedPages(current.docPages);
    const { sentences, totalEligibleWords } = extractTurnitinAiEligibleSentences(flushed);

    if (sentences.length === 0) {
      setAiError('No eligible long-form body sentences found to scan.');
      return;
    }

    setAiScanning(true);
    try {
      const response = await fetch('/api/ai/detect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: current.metadata.documentTitle || current.metadata.fileName,
          sentences: sentences.map((s) => ({
            id: s.id,
            text: s.text,
            wordCount: s.wordCount,
          })),
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        results?: RealAiSentenceResult[];
        analyzedCount?: number;
        error?: string;
      };

      if (!response.ok || !Array.isArray(data.results)) {
        throw new Error(data.error || `AI detection failed (HTTP ${response.status}).`);
      }

      const applied = applyRealAiClassificationToTurnitinPages(
        flushed,
        sentences,
        data.results,
        totalEligibleWords,
        current.detection.maskBelowTwenty
      );

      lastRealAiRef.current = {
        eligibleSentences: sentences,
        results: data.results,
        totalEligibleWords,
      };

      setReport((prev) => ({
        ...prev,
        detection: {
          ...prev.detection,
          aiOnlyPercent: applied.aiOnlyPercent,
          aiParaphrasedPercent: applied.aiParaphrasedPercent,
          aiOnlyGroupCount: applied.aiOnlyGroupCount,
          aiParaphrasedGroupCount: applied.aiParaphrasedGroupCount,
        },
        docPages: applied.pages,
      }));
      setDocSyncVersion((v) => v + 1);

      const analyzed = data.analyzedCount ?? sentences.length;
      if (
        current.detection.maskBelowTwenty &&
        applied.overallAiPercent > 0 &&
        applied.overallAiPercent < 20
      ) {
        setAiNotice(
          `Scanned ${analyzed} sentences: ${applied.overallAiPercent}% AI detected (masked as *% because score is under 20%).`
        );
      } else {
        setAiNotice(
          `Scanned ${analyzed} sentences: ${applied.aiOnlyPercent}% AI-generated, ${applied.aiParaphrasedPercent}% AI-paraphrased.`
        );
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to run real AI detection.');
    } finally {
      setAiScanning(false);
    }
  }, [aiScanning, getFlushedPages]);

  const handleAutoDetectHighlights = useCallback(() => {
    lastRealAiRef.current = null;
    setAiNotice(null);
    setAiError(null);
    const current = reportRef.current;
    const flushed = getFlushedPages(current.docPages);
    const scaled = scaleTurnitinAiHighlightsToPercent(
      flushed,
      current.detection.aiOnlyPercent,
      current.detection.aiParaphrasedPercent,
      current.detection.maskBelowTwenty
    );
    setReport((prev) => ({
      ...prev,
      detection: {
        ...prev.detection,
        aiOnlyGroupCount:
          prev.detection.aiOnlyPercent === 0 ? 0 : Math.max(1, scaled.aiOnlyGroupCount),
        aiParaphrasedGroupCount:
          prev.detection.aiParaphrasedPercent === 0
            ? 0
            : Math.max(1, scaled.aiParaphrasedGroupCount),
      },
      docPages: scaled.pages,
    }));
    setDocSyncVersion((v) => v + 1);
  }, [getFlushedPages]);

  const handleClearHighlights = useCallback(() => {
    lastRealAiRef.current = null;
    setAiNotice(null);
    setAiError(null);
    const flushed = getFlushedPages(reportRef.current.docPages);
    setReport((prev) => ({
      ...prev,
      docPages: flushed.map((p) => ({
        ...p,
        html: clearTurnitinAiHighlightsInHtml(p.html),
      })),
    }));
    setDocSyncVersion((v) => v + 1);
  }, [getFlushedPages]);

  const handleFormatCommand = useCallback(
    (
      command: 'bold' | 'italic' | 'underline' | 'justifyLeft' | 'justifyCenter' | 'justifyFull'
    ) => {
      docBodyRef.current?.applyFormatCommand(command);
    },
    []
  );

  const handleApplyHighlight = useCallback((kind: TurnitinAiHighlightKind) => {
    docBodyRef.current?.applyHighlightToSelection(kind);
  }, []);

  const handleClearSelectionHighlight = useCallback(() => {
    docBodyRef.current?.clearHighlightFromSelection();
  }, []);

  const handleInsertPageBreak = useCallback(() => {
    const breakInfo = docBodyRef.current?.insertPageBreakAtSelection() ?? null;
    const flushed = getFlushedPages(reportRef.current.docPages);

    if (breakInfo && breakInfo.pageIndex >= 0 && breakInfo.pageIndex < flushed.length) {
      const { beforeHtml, afterHtml } = splitHtmlAtMarker(
        breakInfo.htmlWithMarker,
        breakInfo.markerId
      );
      const target = flushed[breakInfo.pageIndex];
      const nextPages = [...flushed];
      nextPages.splice(
        breakInfo.pageIndex,
        1,
        { ...target, html: beforeHtml },
        { id: makeDocPageId('trn-ai-split'), html: afterHtml }
      );
      setReport((prev) => ({ ...prev, docPages: nextPages }));
      setActiveBodyPageIndex(breakInfo.pageIndex + 1);
      setDocSyncVersion((v) => v + 1);
      return;
    }

    const insertAt = Math.min(flushed.length, activeBodyPageIndex + 1);
    const nextPages = [...flushed];
    nextPages.splice(insertAt, 0, createBlankDocPage());
    setReport((prev) => ({ ...prev, docPages: nextPages }));
    setActiveBodyPageIndex(insertAt);
    setDocSyncVersion((v) => v + 1);
  }, [activeBodyPageIndex, getFlushedPages]);

  const handleAddBlankPage = useCallback(() => {
    const flushed = getFlushedPages(reportRef.current.docPages);
    const insertAt = Math.min(flushed.length, activeBodyPageIndex + 1);
    const nextPages = [...flushed];
    nextPages.splice(insertAt, 0, createBlankDocPage());
    setReport((prev) => ({ ...prev, docPages: nextPages }));
    setActiveBodyPageIndex(insertAt);
    setDocSyncVersion((v) => v + 1);
  }, [activeBodyPageIndex, getFlushedPages]);

  const handleDeleteCurrentPage = useCallback(() => {
    const flushed = getFlushedPages(reportRef.current.docPages);
    if (flushed.length <= 1) return;
    const clampedIdx = Math.max(0, Math.min(flushed.length - 1, activeBodyPageIndex));
    const nextPages = flushed.filter((_, idx) => idx !== clampedIdx);
    setReport((prev) => ({ ...prev, docPages: nextPages }));
    setActiveBodyPageIndex(Math.max(0, Math.min(nextPages.length - 1, clampedIdx)));
    setDocSyncVersion((v) => v + 1);
  }, [activeBodyPageIndex, getFlushedPages]);

  const handleRecalculateCounts = useCallback(() => {
    const flushed = getFlushedPages(reportRef.current.docPages);
    const metrics = countTurnitinAiDocumentMetrics(flushed, 2);
    setReport((prev) => ({
      ...prev,
      docPages: flushed,
      metadata: {
        ...prev.metadata,
        totalPages: metrics.totalPages,
        totalWords: metrics.totalWords,
        totalCharacters: metrics.totalCharacters,
      },
    }));
    if (recalcTimerRef.current) window.clearTimeout(recalcTimerRef.current);
    setRecalcNotice(`Updated: ${metrics.totalPages}p, ${metrics.totalWords}w`);
    recalcTimerRef.current = window.setTimeout(() => setRecalcNotice(null), 2600);
  }, [getFlushedPages]);

  const handleUploadFile = useCallback(async (file: File) => {
    setUploadError(null);
    const lowerName = file.name.toLowerCase();
    const isDocx =
      lowerName.endsWith('.docx') ||
      file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const isPdf = lowerName.endsWith('.pdf') || file.type === 'application/pdf';

    if (!isDocx && !isPdf) {
      setUploadError('Please upload a valid Microsoft Word (.docx) or PDF (.pdf) file.');
      return;
    }

    lastRealAiRef.current = null;
    setAiNotice(null);
    setAiError(null);
    setUploadLoading(true);
    try {
      const buffer = await file.arrayBuffer();
      const parsed = isPdf
        ? await parsePdfArrayBuffer(buffer, file.name)
        : await parseDocxArrayBuffer(buffer, file.name);

      if (parsed.blocks.length === 0) {
        setUploadError(
          isPdf
            ? 'No readable text was found inside this .pdf file.'
            : 'No readable text, tables, or images were found inside this .docx file.'
        );
        setUploadLoading(false);
        return;
      }

      const freshId = generateTurnitinSubmissionId();
      const now = new Date();
      const orientation =
        parsed.pageOrientation === 'landscape' ? 'landscape' : 'portrait';
      const initialPages = blocksToTurnitinAiPages(parsed.blocks, 34).map((p) => ({
        ...p,
        ...(orientation === 'landscape' ? { pageOrientation: 'landscape' as const } : {}),
      }));
      const rawPages = await repaginateDocPagesInBrowser(
        initialPages,
        'turnitin-ai',
        orientation
      );
      const currentDet = reportRef.current.detection;
      const scaled = scaleTurnitinAiHighlightsToPercent(
        rawPages,
        currentDet.aiOnlyPercent,
        currentDet.aiParaphrasedPercent,
        currentDet.maskBelowTwenty
      );
      const metrics = countTurnitinAiDocumentMetrics(scaled.pages, 2);

      setReport((prev) => ({
        ...prev,
        metadata: {
          ...prev.metadata,
          documentTitle: file.name,
          fileName: file.name,
          fileSize: formatFileSizeLabel(file.size),
          submissionId: freshId,
          submissionDate: formatTurnitinTimestamp(now),
          downloadDate: formatTurnitinTimestamp(new Date(now.getTime() + 120000)),
          totalPages: metrics.totalPages,
          totalWords: parsed.wordCount || metrics.totalWords,
          totalCharacters: metrics.totalCharacters,
        },
        detection: {
          ...prev.detection,
          aiOnlyGroupCount:
            prev.detection.aiOnlyPercent === 0 ? 0 : Math.max(1, scaled.aiOnlyGroupCount),
          aiParaphrasedGroupCount:
            prev.detection.aiParaphrasedPercent === 0
              ? 0
              : Math.max(1, scaled.aiParaphrasedGroupCount),
        },
        blocks: parsed.blocks,
        docPages: scaled.pages,
      }));
      setActiveBodyPageIndex(0);
      setDocSyncVersion((v) => v + 1);
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : `Unable to parse the selected ${isPdf ? '.pdf' : '.docx'} document.`
      );
    } finally {
      setUploadLoading(false);
    }
  }, []);

  const handleDownloadPdf = useCallback(async () => {
    if (pdfExporting || !reportContainerRef.current) return;
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const flushed = getFlushedPages(reportRef.current.docPages);
    if (haveDocPagesChanged(reportRef.current.docPages, flushed)) {
      setReport((prev) => ({ ...prev, docPages: flushed }));
    }

    setPdfError(null);
    setPdfExporting(true);
    setPdfProgress('Preparing...');
    try {
      const fileName = buildTurnitinAiPdfFileName(
        reportRef.current.metadata.fileName,
        reportRef.current.metadata.submissionId
      );
      await exportReportSheetsToPdf({
        container: reportContainerRef.current,
        fileName,
        onProgress: (current, total) => setPdfProgress(`Page ${current}/${total}`),
      });
    } catch (err) {
      setPdfError(
        err instanceof Error ? err.message : 'Unable to generate PDF. Please try Print instead.'
      );
    } finally {
      setPdfExporting(false);
      setPdfProgress(null);
    }
  }, [getFlushedPages, pdfExporting]);

  const handlePrint = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    window.print();
  }, []);

  return (
    <div
      className="min-h-screen bg-slate-200/75 text-slate-900"
      data-testid="turnitin-ai-studio"
      onDragOver={(e) => {
        e.preventDefault();
        if (!dragActive) setDragActive(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragActive(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        const file = e.dataTransfer.files?.[0];
        if (file) handleUploadFile(file);
      }}
    >
      {/* Clean 3-Zone Top Bar */}
      <header className="no-print sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-8">
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onBackToLauncher}
            aria-label="Back to all report options"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>All Tools</span>
          </button>
          <a
            href="#trn-ai-page-1"
            className="inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <TurnitinLogoMark compact />
            <span className="text-[14px] font-bold text-[#0891b2]">AI Writing</span>
          </a>
        </div>

        <nav
          aria-label="Turnitin AI report sections"
          className="hidden md:flex items-center gap-6 text-[13px] font-medium text-slate-600"
        >
          <a href="#trn-ai-page-1" className="hover:text-slate-950 whitespace-nowrap">
            Cover Page
          </a>
          <a href="#trn-ai-page-2" className="hover:text-slate-950 whitespace-nowrap">
            AI Writing Overview
          </a>
          <a href="#trn-ai-document-body" className="hover:text-slate-950 whitespace-nowrap">
            AI Writing Submission
          </a>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={pdfExporting}
            data-testid="turnitin-ai-header-download-pdf"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1371D4] hover:bg-[#0E5AA8] disabled:opacity-70 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            {pdfExporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>{pdfExporting ? `Generating PDF (${pdfProgress ?? '...'})` : 'Download PDF'}</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            aria-label="Open print dialog"
            className="inline-flex items-center justify-center p-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Word Formatting & AI Highlight Toolbar */}
      <TurnitinAiFormattingToolbar
        drawerOpen={drawerOpen}
        activeBodyPageIndex={activeBodyPageIndex}
        bodyPageCount={report.docPages.length}
        recalcNotice={recalcNotice}
        onFormatCommand={handleFormatCommand}
        onApplyHighlight={handleApplyHighlight}
        onClearSelectionHighlight={handleClearSelectionHighlight}
        onInsertPageBreak={handleInsertPageBreak}
        onAddBlankPage={handleAddBlankPage}
        onDeleteCurrentPage={handleDeleteCurrentPage}
        onRecalculateCounts={handleRecalculateCounts}
      />

      {/* Collapsible Turnitin AI Controls Sidebar */}
      <TurnitinAiControlsDrawer
        open={drawerOpen}
        onToggleOpen={() => setDrawerOpen((o) => !o)}
        metadata={report.metadata}
        detection={report.detection}
        toolMode={toolMode}
        uploadLoading={uploadLoading}
        uploadError={uploadError}
        aiScanning={aiScanning}
        aiNotice={aiNotice}
        aiError={aiError}
        pdfExporting={pdfExporting}
        pdfProgress={pdfProgress}
        pdfError={pdfError}
        onUploadFile={handleUploadFile}
        onRegenerateId={handleRegenerateId}
        onRefreshTimestamp={handleRefreshTimestamp}
        onUpdateDetection={handleUpdateDetection}
        onChangeToolMode={setToolMode}
        onScanRealAi={handleScanRealAi}
        onAutoDetectHighlights={handleAutoDetectHighlights}
        onClearHighlights={handleClearHighlights}
        onDownloadPdf={handleDownloadPdf}
        onPrint={handlePrint}
      />

      {/* Drag-and-Drop Overlay */}
      {dragActive && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-6 pointer-events-none">
          <div className="bg-white border-2 border-dashed border-[#0891b2] rounded-xl px-10 py-8 text-center shadow-2xl">
            <p className="text-lg font-bold text-slate-900">Drop your .docx or .pdf manuscript here</p>
            <p className="text-sm text-slate-600 mt-1">
              Text, headings, and paragraphs will load into your Turnitin AI report.
            </p>
          </div>
        </div>
      )}

      {/* Print-Ready US Letter Pages */}
      <main
        className={`print-container pt-6 pb-10 px-4 transition-all duration-200 ${
          drawerOpen ? 'lg:pl-[344px]' : 'lg:pl-4'
        }`}
      >
        <div
          ref={reportContainerRef}
          className="flex flex-col items-center gap-8 print:gap-0 overflow-x-auto"
        >
          <div id="trn-ai-page-1" className="scroll-mt-32">
            <TurnitinPage1Cover
              metadata={report.metadata}
              totalReportPages={totalReportPages}
              onUpdateMetadata={updateMetadata}
            />
          </div>

          <div id="trn-ai-page-2" className="scroll-mt-32">
            <TurnitinAiPage2Overview
              metadata={report.metadata}
              totalReportPages={totalReportPages}
              detection={report.detection}
              disclaimerText={report.disclaimerText}
              onUpdateMetadata={updateMetadata}
              onUpdateDetection={handleUpdateDetection}
              onUpdateDisclaimer={(next) =>
                setReport((prev) => ({ ...prev, disclaimerText: next }))
              }
            />
          </div>

          <div
            id="trn-ai-document-body"
            className="scroll-mt-32 flex flex-col items-center gap-8 print:gap-0"
          >
            <TurnitinAiBodyPages
              ref={docBodyRef}
              pages={report.docPages}
              totalReportPages={totalReportPages}
              submissionId={report.metadata.submissionId}
              syncVersion={docSyncVersion}
              activePageIndex={activeBodyPageIndex}
              toolMode={toolMode}
              onSelectActivePage={setActiveBodyPageIndex}
              onCommitPageHtml={handleCommitPageHtml}
              onChangeSubmissionId={(nextId) => updateMetadata({ submissionId: nextId })}
            />
          </div>
        </div>
      </main>
    </div>
  );
};
