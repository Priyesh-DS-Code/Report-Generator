import React, { useCallback, useRef, useState } from 'react';
import { ArrowLeft, Download, Loader2, Printer } from 'lucide-react';
import type { DocPage } from '../types/report';
import type {
  AiHighlightToolMode,
  AiReportMetadata,
  AiReportState,
} from '../types/aiReport';
import { createInitialAiReportState } from '../data/sampleAiDocument';
import { formatTimestamp, generateSubmissionId } from '../utils/reportMath';
import { makeDocPageId, splitHtmlAtMarker } from '../utils/docPageEditor';
import {
  autoDetectAiHighlightsOnPages,
  blocksToAiDocPages,
  buildAiPdfFileName,
  clampAiPercent,
  clearAiHighlightsInHtml,
  computeAiPercentageFromPages,
  countAiPagesSentencesWords,
  createBlankAiDocPage,
} from '../utils/aiReportEngine';
import { scaleAiHighlightsToPercent } from '../utils/highlightScaler';
import { parseDocxArrayBuffer } from '../utils/docxParser';
import { parsePdfArrayBuffer } from '../utils/pdfParser';
import { exportReportSheetsToPdf, haveDocPagesChanged } from '../utils/pdfExport';
import { AiPage1Summary } from './AiPage1Summary';
import {
  AiDocumentBodyPages,
  type AiDocumentBodyPagesHandle,
} from './AiDocumentBodyPages';
import { AiControlsDrawer } from './AiControlsDrawer';
import { AiFormattingToolbar } from './AiFormattingToolbar';

interface DrillBitAiStudioProps {
  onBackToLauncher: () => void;
}

export const DrillBitAiStudio: React.FC<DrillBitAiStudioProps> = ({
  onBackToLauncher,
}) => {
  const [report, setReport] = useState<AiReportState>(() =>
    createInitialAiReportState()
  );
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [toolMode, setToolMode] = useState<AiHighlightToolMode>('select');
  const [docSyncVersion, setDocSyncVersion] = useState(0);
  const [activeBodyPageIndex, setActiveBodyPageIndex] = useState(0);
  const [recalcNotice, setRecalcNotice] = useState<string | null>(null);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [pdfExporting, setPdfExporting] = useState(false);
  const [pdfProgress, setPdfProgress] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const reportContainerRef = useRef<HTMLDivElement | null>(null);
  const docBodyRef = useRef<AiDocumentBodyPagesHandle | null>(null);
  const recalcTimerRef = useRef<number | null>(null);
  const reportRef = useRef<AiReportState>(report);
  reportRef.current = report;

  const getFlushedPages = useCallback(
    (fallbackPages: DocPage[]): DocPage[] => {
      return docBodyRef.current?.flushAllPagesToState() ?? fallbackPages;
    },
    []
  );

  const updateMetadata = useCallback((patch: Partial<AiReportMetadata>) => {
    setReport((prev) => ({
      ...prev,
      metadata: { ...prev.metadata, ...patch },
    }));
  }, []);

  const handleChangeAiPercent = useCallback(
    (value: number) => {
      const nextPct = clampAiPercent(value);
      const flushed = getFlushedPages(reportRef.current.docPages);
      const { pages: scaledPages } = scaleAiHighlightsToPercent(flushed, nextPct);

      setReport((prev) => ({
        ...prev,
        aiPercent: nextPct,
        docPages: scaledPages,
      }));
      setDocSyncVersion((v) => v + 1);
    },
    [getFlushedPages]
  );

  const handleCommitPageHtml = useCallback((pageId: string, html: string) => {
    setReport((prev) => ({
      ...prev,
      docPages: prev.docPages.map((p) => (p.id === pageId ? { ...p, html } : p)),
    }));
  }, []);

  const handleRegenerateId = useCallback(() => {
    updateMetadata({ submissionId: generateSubmissionId() });
  }, [updateMetadata]);

  const handleRefreshTimestamp = useCallback(() => {
    updateMetadata({ submissionDate: formatTimestamp(new Date()) });
  }, [updateMetadata]);

  const handleAutoDetectAiPassages = useCallback(
    (matchCurrentSlider = true) => {
      const flushed = getFlushedPages(report.docPages);
      const target = matchCurrentSlider ? report.aiPercent : undefined;
      const { pages: highlighted, detectedAiPercent, highlightedSentences } =
        autoDetectAiHighlightsOnPages(flushed, target);

      setReport((prev) => ({
        ...prev,
        docPages: highlighted,
        aiPercent: matchCurrentSlider ? prev.aiPercent : detectedAiPercent,
      }));
      setDocSyncVersion((v) => v + 1);
      setAiNotice(
        `Highlighted ${highlightedSentences} AI-detected sentence${
          highlightedSentences === 1 ? '' : 's'
        } (References excluded).`
      );
    },
    [getFlushedPages, report.aiPercent, report.docPages]
  );

  const handleSyncAiPercentFromHighlights = useCallback(() => {
    const flushed = getFlushedPages(report.docPages);
    const pct = computeAiPercentageFromPages(flushed);
    setReport((prev) => ({
      ...prev,
      docPages: flushed,
      aiPercent: pct,
    }));
    setAiNotice(`Synced chart to ${pct.toFixed(1)}% from highlighted body text.`);
  }, [getFlushedPages, report.docPages]);

  const handleClearHighlights = useCallback(() => {
    const flushed = getFlushedPages(report.docPages);
    setReport((prev) => ({
      ...prev,
      docPages: flushed.map((p) => ({
        ...p,
        html: clearAiHighlightsInHtml(p.html),
      })),
    }));
    setDocSyncVersion((v) => v + 1);
    setAiNotice('Cleared all cyan AI highlights from document body.');
  }, [getFlushedPages, report.docPages]);

  const handleFormatCommand = useCallback(
    (
      command:
        | 'bold'
        | 'italic'
        | 'underline'
        | 'justifyLeft'
        | 'justifyCenter'
        | 'justifyFull'
    ) => {
      docBodyRef.current?.applyFormatCommand(command);
    },
    []
  );

  const handleApplyAiHighlight = useCallback(() => {
    docBodyRef.current?.applyAiHighlightToSelection();
  }, []);

  const handleClearSelectionHighlight = useCallback(() => {
    docBodyRef.current?.clearAiHighlightFromSelection();
  }, []);

  const handleInsertPageBreak = useCallback(() => {
    const breakInfo = docBodyRef.current?.insertPageBreakAtSelection() ?? null;
    const flushed = getFlushedPages(report.docPages);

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
        { id: makeDocPageId('ai-split'), html: afterHtml }
      );
      setReport((prev) => ({
        ...prev,
        docPages: nextPages,
      }));
      setActiveBodyPageIndex(breakInfo.pageIndex + 1);
      setDocSyncVersion((v) => v + 1);
      return;
    }

    const insertAt = Math.min(flushed.length, activeBodyPageIndex + 1);
    const nextPages = [...flushed];
    nextPages.splice(insertAt, 0, createBlankAiDocPage());
    setReport((prev) => ({
      ...prev,
      docPages: nextPages,
    }));
    setActiveBodyPageIndex(insertAt);
    setDocSyncVersion((v) => v + 1);
  }, [activeBodyPageIndex, getFlushedPages, report.docPages]);

  const handleAddBlankPage = useCallback(() => {
    const flushed = getFlushedPages(report.docPages);
    const insertAt = Math.min(flushed.length, activeBodyPageIndex + 1);
    const nextPages = [...flushed];
    nextPages.splice(insertAt, 0, createBlankAiDocPage());
    setReport((prev) => ({
      ...prev,
      docPages: nextPages,
    }));
    setActiveBodyPageIndex(insertAt);
    setDocSyncVersion((v) => v + 1);
  }, [activeBodyPageIndex, getFlushedPages, report.docPages]);

  const handleDeleteCurrentPage = useCallback(() => {
    const flushed = getFlushedPages(report.docPages);
    if (flushed.length <= 1) return;
    const clampedIdx = Math.max(0, Math.min(flushed.length - 1, activeBodyPageIndex));
    const nextPages = flushed.filter((_, idx) => idx !== clampedIdx);
    setReport((prev) => ({
      ...prev,
      docPages: nextPages,
    }));
    setActiveBodyPageIndex(Math.max(0, Math.min(nextPages.length - 1, clampedIdx)));
    setDocSyncVersion((v) => v + 1);
  }, [activeBodyPageIndex, getFlushedPages, report.docPages]);

  const handleRecalculateCounts = useCallback(() => {
    const flushed = getFlushedPages(report.docPages);
    const { totalPages, totalSentences, totalWords } =
      countAiPagesSentencesWords(flushed);
    setReport((prev) => ({
      ...prev,
      docPages: flushed,
      metadata: {
        ...prev.metadata,
        totalPages,
        totalSentences,
        totalWords,
      },
    }));
    if (recalcTimerRef.current) {
      window.clearTimeout(recalcTimerRef.current);
    }
    setRecalcNotice(`Updated: [${totalPages}, ${totalSentences}, ${totalWords}]`);
    recalcTimerRef.current = window.setTimeout(() => {
      setRecalcNotice(null);
    }, 2800);
  }, [getFlushedPages, report.docPages]);

  const handleUploadFile = useCallback(async (file: File) => {
    setUploadError(null);
    const lowerName = file.name.toLowerCase();
    const isDocx =
      lowerName.endsWith('.docx') ||
      file.type ===
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const isPdf = lowerName.endsWith('.pdf') || file.type === 'application/pdf';

    if (!isDocx && !isPdf) {
      setUploadError(
        'Please upload a valid Microsoft Word (.docx) or PDF (.pdf) file.'
      );
      return;
    }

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
            : 'No readable text was found inside this .docx file.'
        );
        setUploadLoading(false);
        return;
      }

      const freshId = generateSubmissionId();
      const exactNow = formatTimestamp(new Date());
      const rawPages = blocksToAiDocPages(parsed.blocks).map((p) => ({
        ...p,
        ...(parsed.pageOrientation === 'landscape' ? { pageOrientation: 'landscape' as const } : {}),
      }));
      const { pages: highlightedPages, detectedAiPercent, highlightedSentences } =
        autoDetectAiHighlightsOnPages(rawPages);
      const counts = countAiPagesSentencesWords(highlightedPages);
      const computedTotalPages = Math.max(counts.totalPages, parsed.pageCount);

      setReport((prev) => ({
        ...prev,
        aiPercent: detectedAiPercent,
        metadata: {
          ...prev.metadata,
          title: parsed.title,
          authorName: parsed.authorName,
          submissionId: freshId,
          submissionDate: exactNow,
          totalPages: computedTotalPages,
          totalSentences: counts.totalSentences,
          totalWords: parsed.wordCount || counts.totalWords,
          fileName: file.name,
        },
        docPages: highlightedPages,
      }));
      setActiveBodyPageIndex(0);
      setDocSyncVersion((v) => v + 1);
      setAiNotice(
        `Parsed ${file.name} and highlighted ${highlightedSentences} AI-likely sentence${
          highlightedSentences === 1 ? '' : 's'
        } (${detectedAiPercent.toFixed(1)}% AI).`
      );
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : `Unable to parse the selected ${isPdf ? '.pdf' : '.docx'} document.`;
      setUploadError(message);
    } finally {
      setUploadLoading(false);
    }
  }, []);

  const handleDownloadPdf = useCallback(async () => {
    if (pdfExporting || !reportContainerRef.current) return;
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const flushed = getFlushedPages(report.docPages);
    if (haveDocPagesChanged(report.docPages, flushed)) {
      setReport((prev) => ({ ...prev, docPages: flushed }));
    }

    setPdfError(null);
    setPdfExporting(true);
    setPdfProgress('Preparing...');
    try {
      const fileName = buildAiPdfFileName(report.metadata.authorName);
      await exportReportSheetsToPdf({
        container: reportContainerRef.current,
        fileName,
        onProgress: (current, total) => setPdfProgress(`Page ${current}/${total}`),
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to generate PDF. Please try Print instead.';
      setPdfError(message);
    } finally {
      setPdfExporting(false);
      setPdfProgress(null);
    }
  }, [getFlushedPages, pdfExporting, report.docPages, report.metadata.authorName]);

  const handlePrint = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    window.print();
  }, []);

  const handleWindowDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!dragActive) setDragActive(true);
  };

  const handleWindowDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (e.currentTarget === e.target) {
      setDragActive(false);
    }
  };

  const handleWindowDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleUploadFile(file);
    }
  };

  return (
    <div
      className="min-h-screen bg-slate-200/75 text-slate-900"
      data-testid="drillbit-ai-studio"
      onDragOver={handleWindowDragOver}
      onDragLeave={handleWindowDragLeave}
      onDrop={handleWindowDrop}
    >
      {/* Clean 3-Zone Top Bar (Hidden in Print) */}
      <header className="no-print sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-8">
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onBackToLauncher}
            aria-label="Back to all report options"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>All Tools</span>
          </button>
          <a
            href="#ai-page-1"
            className="text-[16px] font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            <span style={{ color: '#0086C9' }}>DrillBit</span> AI
          </a>
        </div>

        <nav
          aria-label="AI report sections"
          className="hidden md:flex items-center gap-6 text-[13px] font-medium text-slate-600"
        >
          <a
            href="#ai-page-1"
            className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
          >
            Summary
          </a>
          <a
            href="#ai-document-body"
            className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
          >
            Document Body
          </a>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={pdfExporting}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0086C9] hover:bg-[#006FA8] disabled:opacity-70 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {pdfExporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>
              {pdfExporting
                ? `Generating PDF (${pdfProgress ?? '...'})`
                : 'Download PDF'}
            </span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            aria-label="Open print dialog"
            title="Open browser print dialog"
            className="inline-flex items-center justify-center p-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Floating Word-Like Formatting & Cyan AI Highlight Toolbar */}
      <AiFormattingToolbar
        drawerOpen={drawerOpen}
        activeBodyPageIndex={activeBodyPageIndex}
        bodyPageCount={report.docPages.length}
        recalcNotice={recalcNotice}
        onFormatCommand={handleFormatCommand}
        onApplyAiHighlight={handleApplyAiHighlight}
        onClearSelectionHighlight={handleClearSelectionHighlight}
        onInsertPageBreak={handleInsertPageBreak}
        onAddBlankPage={handleAddBlankPage}
        onDeleteCurrentPage={handleDeleteCurrentPage}
        onRecalculateCounts={handleRecalculateCounts}
      />

      {/* Collapsible Floating Controls Sidebar */}
      <AiControlsDrawer
        open={drawerOpen}
        onToggleOpen={() => setDrawerOpen((o) => !o)}
        metadata={report.metadata}
        aiPercent={report.aiPercent}
        toolMode={toolMode}
        uploadLoading={uploadLoading}
        uploadError={uploadError}
        aiNotice={aiNotice}
        pdfExporting={pdfExporting}
        pdfProgress={pdfProgress}
        pdfError={pdfError}
        onUploadFile={handleUploadFile}
        onRegenerateId={handleRegenerateId}
        onRefreshTimestamp={handleRefreshTimestamp}
        onChangeAiPercent={handleChangeAiPercent}
        onSyncAiPercentFromHighlights={handleSyncAiPercentFromHighlights}
        onChangeToolMode={setToolMode}
        onAutoDetectAiPassages={handleAutoDetectAiPassages}
        onClearHighlights={handleClearHighlights}
        onDownloadPdf={handleDownloadPdf}
        onPrint={handlePrint}
      />

      {/* Full-Window Drag-and-Drop Overlay */}
      {dragActive && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-6 pointer-events-none">
          <div className="bg-white border-2 border-dashed border-[#009FE3] rounded-xl px-10 py-8 text-center shadow-2xl">
            <p className="text-lg font-bold text-slate-900">
              Drop your .docx or .pdf manuscript here
            </p>
            <p className="text-sm text-slate-600 mt-1">
              Text will be formatted into your official DrillBit AI detection report.
            </p>
          </div>
        </div>
      )}

      {/* Main Print-Ready A4 Pages Viewport */}
      <main
        className={`print-container pt-4 pb-10 px-4 transition-all duration-200 ${
          drawerOpen ? 'lg:pl-[344px]' : 'lg:pl-4'
        }`}
      >
        <div
          ref={reportContainerRef}
          className="flex flex-col items-center gap-8 print:gap-0 overflow-x-auto"
        >
          <div id="ai-page-1" className="scroll-mt-32">
            <AiPage1Summary
              metadata={report.metadata}
              aiPercent={report.aiPercent}
              onUpdateMetadata={updateMetadata}
              onChangeAiPercent={handleChangeAiPercent}
            />
          </div>

          <div
            id="ai-document-body"
            className="scroll-mt-32 flex flex-col items-center gap-8 print:gap-0"
          >
            <AiDocumentBodyPages
              ref={docBodyRef}
              pages={report.docPages}
              syncVersion={docSyncVersion}
              activePageIndex={activeBodyPageIndex}
              toolMode={toolMode}
              onSelectActivePage={setActiveBodyPageIndex}
              onCommitPageHtml={handleCommitPageHtml}
            />
          </div>
        </div>
      </main>
    </div>
  );
};
