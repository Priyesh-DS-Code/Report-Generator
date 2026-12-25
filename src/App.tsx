import React, { useState, useCallback, useEffect, useRef } from 'react';
import { ArrowLeft, Download, Loader2, Printer } from 'lucide-react';
import type {
  ChartStats,
  DatabaseSettings,
  DocPage,
  ExcludeSettings,
  HighlightColor,
  HighlightToolMode,
  MatchedSource,
  ReportMetadata,
  ReportState,
} from './types/report';
import { createInitialReportState } from './data/sampleDocument';
import {
  formatTimestamp,
  generateSubmissionId,
  getOverallSimilarity,
  syncSourcesToChartPercentages,
} from './utils/reportMath';
import {
  blocksToDocPages,
  clearHighlightsInHtml,
  countWordsAndPages,
  createBlankDocPage,
  makeDocPageId,
  sanitizeDocHtml,
  splitHtmlAtMarker,
} from './utils/docPageEditor';
import {
  applyRealPlagiarismHighlightsToPages,
  candidatesToMatchedSources,
  dedupeSourcesByDomain,
  extractEligibleParagraphsFromPages,
  type PlagiarismMatchPhrase,
  type RealPlagiarismAnalyzeResponse,
  type RealPlagiarismSourceCandidate,
} from './utils/plagiarismMatcher';
import { scalePlagiarismHighlightsToPercent } from './utils/highlightScaler';
import { parseDocxArrayBuffer } from './utils/docxParser';
import { parsePdfArrayBuffer } from './utils/pdfParser';
import { repaginateDocPagesInBrowser } from './utils/domPaginator';
import {
  buildPdfFileName,
  exportReportSheetsToPdf,
  haveDocPagesChanged,
} from './utils/pdfExport';
import { parseQrRoute, sanitizeSubmissionId } from './utils/qrReport';
import { uploadQrPdfToCache } from './utils/qrUpload';
import { Page1Summary } from './components/Page1Summary';
import { Page2Sources } from './components/Page2Sources';
import {
  DocumentBodyPages,
  type DocumentBodyPagesHandle,
} from './components/DocumentBodyPages';
import { ControlsDrawer } from './components/ControlsDrawer';
import { WordFormattingToolbar } from './components/WordFormattingToolbar';
import {
  ReportSuiteLauncher,
  type ReportSuiteOptionId,
} from './components/ReportSuiteLauncher';
import { DrillBitAiStudio } from './components/DrillBitAiStudio';
import { DrillBitCombinedStudio } from './components/DrillBitCombinedStudio';
import { TurnitinPlagiarismStudio } from './components/TurnitinPlagiarismStudio';
import { TurnitinAiStudio } from './components/TurnitinAiStudio';

function getInitialActiveOption(): ReportSuiteOptionId | null {
  if (typeof window === 'undefined') return null;
  if (parseQrRoute(window.location.pathname, window.location.search)) {
    return 'drillbit-plagiarism';
  }
  const params = new URLSearchParams(window.location.search);
  if (params.get('tool') === 'turnitin-ai') {
    return 'turnitin-ai';
  }
  if (params.get('tool') === 'turnitin-plagiarism') {
    return 'turnitin-plagiarism';
  }
  if (params.get('tool') === 'drillbit-plagiarism-ai') {
    return 'drillbit-plagiarism-ai';
  }
  if (params.get('tool') === 'drillbit-ai') {
    return 'drillbit-ai';
  }
  if (params.get('autostart') === '1' || params.get('tool') === 'drillbit-plagiarism') {
    return 'drillbit-plagiarism';
  }
  return null;
}

export default function App() {
  const [activeOption, setActiveOption] = useState<ReportSuiteOptionId | null>(() =>
    getInitialActiveOption()
  );
  const [report, setReport] = useState<ReportState>(() => createInitialReportState());
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [toolMode, setToolMode] = useState<HighlightToolMode>('select');
  const [defaultSourceIndex, setDefaultSourceIndex] = useState(1);
  const [docSyncVersion, setDocSyncVersion] = useState(0);
  const [activeBodyPageIndex, setActiveBodyPageIndex] = useState(0);
  const [recalcNotice, setRecalcNotice] = useState<string | null>(null);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [pdfExporting, setPdfExporting] = useState(false);
  const [pdfProgress, setPdfProgress] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [targetSourceCount, setTargetSourceCount] = useState<number>(8);
  const [plagiarismScanning, setPlagiarismScanning] = useState(false);
  const [addingSources, setAddingSources] = useState(false);
  const [plagiarismNotice, setPlagiarismNotice] = useState<string | null>(null);
  const [plagiarismError, setPlagiarismError] = useState<string | null>(null);
  const [qrScanNotice, setQrScanNotice] = useState<{
    status: 'loading' | 'generating' | 'done' | 'error';
    fileName: string;
    message: string;
  } | null>(null);
  const reportContainerRef = useRef<HTMLDivElement | null>(null);
  const docBodyRef = useRef<DocumentBodyPagesHandle | null>(null);
  const recalcTimerRef = useRef<number | null>(null);
  const isHydratingQrRef = useRef(false);
  const qrAutoExportPendingRef = useRef<{ submissionId: string; fileName: string } | null>(null);
  const suggestedSourceQueueRef = useRef<{
    reportKey: string;
    candidates: RealPlagiarismSourceCandidate[];
  }>({ reportKey: '', candidates: [] });
  const reportRef = useRef<ReportState>(report);
  reportRef.current = report;

  const overallSimilarity = getOverallSimilarity(
    report.charts.journalPercent,
    report.charts.internetPercent
  );

  const updateMetadata = useCallback((patch: Partial<ReportMetadata>) => {
    setReport((prev) => ({
      ...prev,
      metadata: { ...prev.metadata, ...patch },
    }));
  }, []);

  const getFlushedPages = useCallback(
    (fallbackPages: DocPage[]): DocPage[] => {
      return docBodyRef.current?.flushAllPagesToState() ?? fallbackPages;
    },
    []
  );

  const updateCharts = useCallback(
    (patch: Partial<ChartStats>) => {
      const similarityChanged =
        patch.journalPercent !== undefined || patch.internetPercent !== undefined;

      if (!similarityChanged) {
        setReport((prev) => ({
          ...prev,
          charts: { ...prev.charts, ...patch },
        }));
        return;
      }

      const current = reportRef.current;
      const nextJournal = patch.journalPercent ?? current.charts.journalPercent;
      const nextInternet = patch.internetPercent ?? current.charts.internetPercent;
      const nextSimilarity = nextJournal + nextInternet;
      const flushedPages = getFlushedPages(current.docPages);
      const { pages: scaledPages } = scalePlagiarismHighlightsToPercent(
        flushedPages,
        nextSimilarity,
        current.matchedSources
      );

      setReport((prev) => ({
        ...prev,
        charts: { ...prev.charts, ...patch },
        docPages: scaledPages,
      }));
      setDocSyncVersion((v) => v + 1);
    },
    [getFlushedPages]
  );

  const updateExclude = useCallback((patch: Partial<ExcludeSettings>) => {
    setReport((prev) => ({
      ...prev,
      excludeSettings: { ...prev.excludeSettings, ...patch },
    }));
  }, []);

  const updateDatabase = useCallback((patch: Partial<DatabaseSettings>) => {
    setReport((prev) => ({
      ...prev,
      databaseSettings: { ...prev.databaseSettings, ...patch },
    }));
  }, []);

  const applySyncedSources = (sources: MatchedSource[], shouldSync: boolean, prev: ReportState) => {
    if (!shouldSync) {
      return { ...prev, matchedSources: sources };
    }
    const { journalPercent, internetPercent } = syncSourcesToChartPercentages(sources);
    return {
      ...prev,
      matchedSources: sources,
      charts: {
        ...prev.charts,
        journalPercent,
        internetPercent,
      },
    };
  };

  const applySyncedSourcesAndHighlights = useCallback(
    (sources: MatchedSource[], shouldSync: boolean) => {
      const current = reportRef.current;
      if (!shouldSync) {
        setReport((prev) => ({
          ...prev,
          syncSourcesToOverall: shouldSync,
          matchedSources: sources,
        }));
        return;
      }

      const { journalPercent, internetPercent } = syncSourcesToChartPercentages(sources);
      const nextSimilarity = journalPercent + internetPercent;
      const flushedPages = getFlushedPages(current.docPages);
      const { pages: scaledPages } = scalePlagiarismHighlightsToPercent(
        flushedPages,
        nextSimilarity,
        sources
      );

      setReport((prev) => ({
        ...prev,
        syncSourcesToOverall: shouldSync,
        matchedSources: sources,
        charts: {
          ...prev.charts,
          journalPercent,
          internetPercent,
        },
        docPages: scaledPages,
      }));
      setDocSyncVersion((v) => v + 1);
    },
    [getFlushedPages]
  );

  const handleToggleSyncSources = useCallback(
    (sync: boolean) => {
      applySyncedSourcesAndHighlights(reportRef.current.matchedSources, sync);
    },
    [applySyncedSourcesAndHighlights]
  );

  const handleUpdateSource = useCallback(
    (id: string, patch: Partial<MatchedSource>) => {
      const current = reportRef.current;
      const sources = current.matchedSources.map((s) => (s.id === id ? { ...s, ...patch } : s));
      if (current.syncSourcesToOverall && (patch.similarityPercent !== undefined || patch.sourceType !== undefined)) {
        applySyncedSourcesAndHighlights(sources, true);
        return;
      }
      setReport((prev) => {
        const nextSources = prev.matchedSources.map((s) => (s.id === id ? { ...s, ...patch } : s));
        return applySyncedSources(nextSources, prev.syncSourcesToOverall, prev);
      });
    },
    [applySyncedSourcesAndHighlights]
  );

  // Quiet commit from contentEditable onBlur — intentionally does NOT bump docSyncVersion
  // so typing cursor position never resets
  const handleCommitPageHtml = useCallback((pageId: string, html: string) => {
    setReport((prev) => ({
      ...prev,
      docPages: prev.docPages.map((p) => (p.id === pageId ? { ...p, html } : p)),
    }));
  }, []);

  const handleRemoveSource = useCallback(
    (id: string) => {
      const current = reportRef.current;
      const sources = current.matchedSources.filter((s) => s.id !== id);
      if (current.syncSourcesToOverall) {
        applySyncedSourcesAndHighlights(sources, true);
        return;
      }
      setReport((prev) => ({
        ...prev,
        matchedSources: prev.matchedSources.filter((s) => s.id !== id),
      }));
    },
    [applySyncedSourcesAndHighlights]
  );

  const handleRegenerateId = useCallback(() => {
    updateMetadata({ submissionId: generateSubmissionId() });
  }, [updateMetadata]);

  const handleRefreshTimestamp = useCallback(() => {
    updateMetadata({ submissionDate: formatTimestamp(new Date()) });
  }, [updateMetadata]);

  const handleRunRealPlagiarismScan = useCallback(
    async (
      desiredCount?: number,
      overrideDoc?: { title: string; docPages: DocPage[]; totalPages: number }
    ) => {
      const count = Math.max(1, Math.min(12, Math.round(desiredCount ?? targetSourceCount)));
      const currentReport = reportRef.current;
      const flushedPages = overrideDoc?.docPages ?? getFlushedPages(currentReport.docPages);
      const docTitle = overrideDoc?.title ?? currentReport.metadata.title;
      const totalPages = overrideDoc?.totalPages ?? currentReport.metadata.totalPages;
      const reportKey = `${docTitle.trim().toLowerCase()}::${flushedPages.length}`;

      const eligibleParagraphs = extractEligibleParagraphsFromPages(flushedPages).map((p) => p.text);

      setPlagiarismError(null);
      setPlagiarismNotice(null);
      setPlagiarismScanning(true);

      try {
        const resp = await fetch('/api/plagiarism/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: docTitle,
            paragraphs: eligibleParagraphs,
            targetSourceCount: count,
            excludeDomains: [],
          }),
        });

        const payload = (await resp.json().catch(() => ({}))) as Partial<
          RealPlagiarismAnalyzeResponse & { error?: string }
        >;
        if (!resp.ok || !Array.isArray(payload.sources)) {
          throw new Error(
            payload.error ||
              `Plagiarism scan API error (HTTP ${resp.status}). Make sure /api functions are deployed and try again.`
          );
        }

        const uniquePool = dedupeSourcesByDomain(payload.sources, [], count + 6);
        const primaryCandidates = uniquePool.slice(0, count);
        const queuedExtras = uniquePool.slice(count);

        suggestedSourceQueueRef.current = {
          reportKey,
          candidates: queuedExtras,
        };

        const matchPhrases: PlagiarismMatchPhrase[] = [];
        primaryCandidates.forEach((cand, idx) => {
          const rank = idx + 1;
          cand.matchedPhrases.forEach((phrase) => {
            matchPhrases.push({ phrase, sourceRank: rank });
          });
        });

        const {
          pages: highlightedPages,
          appliedCount,
          matchedLocationsBySource,
        } = applyRealPlagiarismHighlightsToPages(
          flushedPages,
          matchPhrases,
          primaryCandidates.length,
          false
        );

        const nextSources = candidatesToMatchedSources(
          primaryCandidates,
          1,
          totalPages,
          matchedLocationsBySource
        );
        const { journalPercent, internetPercent } = syncSourcesToChartPercentages(nextSources);

        setReport((prev) => ({
          ...prev,
          matchedSources: nextSources,
          docPages: highlightedPages,
          charts: {
            ...prev.charts,
            journalPercent,
            internetPercent,
          },
        }));
        setDocSyncVersion((v) => v + 1);
        setPlagiarismNotice(
          `Matched ${nextSources.length} unique report-related websites and highlighted ${appliedCount} real web passage${appliedCount === 1 ? '' : 's'}.`
        );
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to complete real web plagiarism scan.';
        setPlagiarismError(message);
      } finally {
        setPlagiarismScanning(false);
      }
    },
    [getFlushedPages, targetSourceCount]
  );

  const handleAddSources = useCallback(
    async (countToAdd: number) => {
      const safeAddCount = Math.max(1, Math.min(10, Math.round(countToAdd || 1)));
      const currentReport = reportRef.current;
      const flushedPages = getFlushedPages(currentReport.docPages);
      const docTitle = currentReport.metadata.title;
      const reportKey = `${docTitle.trim().toLowerCase()}::${flushedPages.length}`;
      const existingDomains = currentReport.matchedSources.map((s) => s.matchedDomain);

      setPlagiarismError(null);
      setAddingSources(true);

      try {
        // First pull any unused unique report-related sites already queued for this exact report
        let chosen: RealPlagiarismSourceCandidate[] = [];
        if (suggestedSourceQueueRef.current.reportKey === reportKey) {
          const usableFromQueue = dedupeSourcesByDomain(
            suggestedSourceQueueRef.current.candidates,
            existingDomains,
            safeAddCount
          );
          chosen = usableFromQueue;
          const chosenKeys = new Set(chosen.map((c) => c.matchedDomain.toLowerCase()));
          suggestedSourceQueueRef.current.candidates =
            suggestedSourceQueueRef.current.candidates.filter(
              (c) => !chosenKeys.has(c.matchedDomain.toLowerCase())
            );
        } else {
          suggestedSourceQueueRef.current = { reportKey, candidates: [] };
        }

        const stillNeeded = safeAddCount - chosen.length;
        if (stillNeeded > 0) {
          const allExcluded = [
            ...existingDomains,
            ...chosen.map((c) => c.matchedDomain),
          ];
          const eligibleParagraphs = extractEligibleParagraphsFromPages(flushedPages).map(
            (p) => p.text
          );

          const resp = await fetch('/api/plagiarism/suggest-source', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              title: docTitle,
              paragraphs: eligibleParagraphs,
              existingDomains: allExcluded,
              count: stillNeeded,
            }),
          });

          const payload = (await resp.json().catch(() => ({}))) as Partial<
            RealPlagiarismAnalyzeResponse & { error?: string }
          >;
          if (!resp.ok || !Array.isArray(payload.sources)) {
            throw new Error(
              payload.error || 'Unable to find another related website for this report.'
            );
          }

          const freshUnique = dedupeSourcesByDomain(
            payload.sources,
            allExcluded,
            stillNeeded + 5
          );
          const taken = freshUnique.slice(0, stillNeeded);
          const extras = freshUnique.slice(stillNeeded);
          chosen = [...chosen, ...taken];
          suggestedSourceQueueRef.current = {
            reportKey,
            candidates: [...suggestedSourceQueueRef.current.candidates, ...extras],
          };
        }

        if (chosen.length === 0) {
          throw new Error('No additional unique websites were found for this report.');
        }

        const latestReport = reportRef.current;
        const startRank = latestReport.matchedSources.length + 1;
        const newTotalSources = latestReport.matchedSources.length + chosen.length;

        const newMatchPhrases: PlagiarismMatchPhrase[] = [];
        chosen.forEach((cand, idx) => {
          const rank = startRank + idx;
          cand.matchedPhrases.forEach((phrase) => {
            newMatchPhrases.push({ phrase, sourceRank: rank });
          });
        });

        const {
          pages: updatedPages,
          appliedCount,
          matchedLocationsBySource,
        } = applyRealPlagiarismHighlightsToPages(
          flushedPages,
          newMatchPhrases,
          newTotalSources,
          true
        );

        const appendedSources = candidatesToMatchedSources(
          chosen,
          startRank,
          latestReport.metadata.totalPages,
          matchedLocationsBySource
        );

        setReport((prev) => {
          const mergedSources = [...prev.matchedSources, ...appendedSources];
          const withSync = applySyncedSources(mergedSources, prev.syncSourcesToOverall, prev);
          return {
            ...withSync,
            docPages: appliedCount > 0 ? updatedPages : prev.docPages,
          };
        });

        if (appliedCount > 0) {
          setDocSyncVersion((v) => v + 1);
        }

        const addedLabel =
          appendedSources.length === 1
            ? `Added ${appendedSources[0].matchedDomain}`
            : `Added ${appendedSources.length} unique report-related websites`;
        setPlagiarismNotice(
          appliedCount > 0
            ? `${addedLabel} and highlighted ${appliedCount} real matching passage${appliedCount === 1 ? '' : 's'}.`
            : `${addedLabel} to Matched Sources.`
        );
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to add another report-related website.';
        setPlagiarismError(message);
      } finally {
        setAddingSources(false);
      }
    },
    [getFlushedPages]
  );

  const handleFillSourcesTo = useCallback(
    (targetTotal: number) => {
      const currentLen = reportRef.current.matchedSources.length;
      const needed = targetTotal - currentLen;
      if (needed <= 0) return;
      void handleAddSources(needed);
    },
    [handleAddSources]
  );

  const handleClearHighlights = useCallback(() => {
    const flushed = getFlushedPages(report.docPages);
    setReport((prev) => ({
      ...prev,
      docPages: flushed.map((p) => ({ ...p, html: clearHighlightsInHtml(p.html) })),
    }));
    setDocSyncVersion((v) => v + 1);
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

  const handleApplyHighlight = useCallback(
    (color: HighlightColor) => {
      docBodyRef.current?.applyHighlightToSelection(color, defaultSourceIndex);
    },
    [defaultSourceIndex]
  );

  const handleApplySourceBadgeNumber = useCallback((num: number) => {
    docBodyRef.current?.updateSourceBadgeOnSelection(num);
  }, []);

  const handleClearSelectionHighlight = useCallback(() => {
    docBodyRef.current?.clearHighlightFromSelection();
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
        { id: makeDocPageId('split'), html: afterHtml }
      );
      setReport((prev) => ({
        ...prev,
        docPages: nextPages,
      }));
      setActiveBodyPageIndex(breakInfo.pageIndex + 1);
      setDocSyncVersion((v) => v + 1);
      return;
    }

    // Fallback: insert a new blank page right after the active body page
    const insertAt = Math.min(flushed.length, activeBodyPageIndex + 1);
    const nextPages = [...flushed];
    nextPages.splice(insertAt, 0, createBlankDocPage());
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
    nextPages.splice(insertAt, 0, createBlankDocPage());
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
    const { totalPages, totalWords } = countWordsAndPages(flushed);
    setReport((prev) => ({
      ...prev,
      docPages: flushed,
      metadata: {
        ...prev.metadata,
        totalPages,
        totalWords,
      },
    }));
    if (recalcTimerRef.current) {
      window.clearTimeout(recalcTimerRef.current);
    }
    setRecalcNotice(`Updated: ${totalPages}p, ${totalWords}w`);
    recalcTimerRef.current = window.setTimeout(() => {
      setRecalcNotice(null);
    }, 2600);
  }, [getFlushedPages, report.docPages]);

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

      const freshId = generateSubmissionId();
      const exactNow = formatTimestamp(new Date());
      const orientation =
        parsed.pageOrientation === 'landscape' ? 'landscape' : 'portrait';
      const initialPages = blocksToDocPages(parsed.blocks).map((p) => ({
        ...p,
        ...(orientation === 'landscape' ? { pageOrientation: 'landscape' as const } : {}),
      }));
      const docPages = await repaginateDocPagesInBrowser(
        initialPages,
        'drillbit',
        orientation
      );
      const computed = countWordsAndPages(docPages);
      const computedTotalPages = computed.totalPages;

      suggestedSourceQueueRef.current = { reportKey: '', candidates: [] };
      setPlagiarismError(null);
      setPlagiarismNotice(null);

      setReport((prev) => ({
        ...prev,
        metadata: {
          ...prev.metadata,
          title: parsed.title,
          authorName: parsed.authorName,
          submissionId: freshId,
          submissionDate: exactNow,
          totalWords: parsed.wordCount || computed.totalWords,
          totalPages: computedTotalPages,
          fileName: file.name,
        },
        blocks: parsed.blocks,
        docPages,
      }));
      setActiveBodyPageIndex(0);
      setDocSyncVersion((v) => v + 1);

      // Immediately scan real web plagiarism & report-related websites for the uploaded manuscript
      void handleRunRealPlagiarismScan(targetSourceCount, {
        title: parsed.title,
        docPages,
        totalPages: computedTotalPages,
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : `Unable to parse the selected ${isPdf ? '.pdf' : '.docx'} document.`;
      setUploadError(message);
    } finally {
      setUploadLoading(false);
    }
  }, [handleRunRealPlagiarismScan, targetSourceCount]);

  const uploadPdfToQrCache = useCallback(
    async (submissionId: string, fileName: string, pdfBlob: Blob) => {
      try {
        await uploadQrPdfToCache(submissionId, fileName, pdfBlob);
      } catch {
        // Non-blocking background QR cache upload
      }
    },
    []
  );

  // Quietly sync live report state to backend so scanning the QR code always has the latest edits
  useEffect(() => {
    if (activeOption !== 'drillbit-plagiarism' || isHydratingQrRef.current) return;
    const safeId = sanitizeSubmissionId(report.metadata.submissionId);
    const fileName = buildPdfFileName(report.metadata.authorName);

    const timer = window.setTimeout(() => {
      fetch(`/api/qr-reports/${encodeURIComponent(safeId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: report, fileName }),
      }).catch(() => {
        // Ignore offline/network hiccups during background sync
      });
    }, 350);

    return () => window.clearTimeout(timer);
  }, [activeOption, report]);

  // Detect QR scan landing route (`/qr/:id/db_report_<Author_Name>.pdf`) and hydrate + auto-generate report
  useEffect(() => {
    const qrMatch = parseQrRoute(window.location.pathname, window.location.search);
    if (!qrMatch) return;

    let cancelled = false;
    isHydratingQrRef.current = true;
    setDrawerOpen(false);
    setQrScanNotice({
      status: 'loading',
      fileName: qrMatch.fileName,
      message: `Loading report for ${qrMatch.fileName}...`,
    });

    (async () => {
      let hydratedFileName = qrMatch.fileName;
      let hydratedId = qrMatch.submissionId;

      try {
        const resp = await fetch(`/api/qr-reports/${encodeURIComponent(qrMatch.submissionId)}`);
        if (resp.ok && !cancelled) {
          const data = (await resp.json()) as {
            state?: ReportState;
            fileName?: string;
          };
          if (data?.state?.metadata) {
            const sanitizedPages = Array.isArray(data.state.docPages)
              ? data.state.docPages.map((p) => ({
                  ...p,
                  html: sanitizeDocHtml(String(p.html || '')),
                }))
              : [];
            const nextState: ReportState = {
              ...data.state,
              docPages: sanitizedPages.length > 0 ? sanitizedPages : data.state.docPages,
            };
            hydratedFileName = buildPdfFileName(nextState.metadata.authorName);
            hydratedId = nextState.metadata.submissionId;
            setReport(nextState);
            setDocSyncVersion((v) => v + 1);
          }
        } else if (!cancelled) {
          setReport((prev) => ({
            ...prev,
            metadata: {
              ...prev.metadata,
              submissionId: qrMatch.submissionId,
              authorName: qrMatch.authorFromQuery || prev.metadata.authorName,
              title: qrMatch.titleFromQuery || prev.metadata.title,
            },
          }));
          if (qrMatch.authorFromQuery) {
            hydratedFileName = buildPdfFileName(qrMatch.authorFromQuery);
          }
        }
      } catch {
        if (!cancelled && qrMatch.authorFromQuery) {
          setReport((prev) => ({
            ...prev,
            metadata: {
              ...prev.metadata,
              submissionId: qrMatch.submissionId,
              authorName: qrMatch.authorFromQuery || prev.metadata.authorName,
              title: qrMatch.titleFromQuery || prev.metadata.title,
            },
          }));
          hydratedFileName = buildPdfFileName(qrMatch.authorFromQuery);
        }
      }

      if (cancelled) return;
      isHydratingQrRef.current = false;
      qrAutoExportPendingRef.current = {
        submissionId: hydratedId,
        fileName: hydratedFileName,
      };
      setQrScanNotice({
        status: 'generating',
        fileName: hydratedFileName,
        message: `Generating ${hydratedFileName}...`,
      });
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Trigger automatic PDF generation & download once QR-hydrated report finishes painting
  useEffect(() => {
    const pending = qrAutoExportPendingRef.current;
    if (!pending || qrScanNotice?.status !== 'generating') return;
    if (!reportContainerRef.current) return;

    qrAutoExportPendingRef.current = null;
    let cancelled = false;

    const timer = window.setTimeout(async () => {
      if (cancelled || !reportContainerRef.current) return;
      try {
        const result = await exportReportSheetsToPdf({
          container: reportContainerRef.current,
          fileName: pending.fileName,
          onProgress: (current, total) => {
            if (!cancelled) {
              setQrScanNotice({
                status: 'generating',
                fileName: pending.fileName,
                message: `Generating ${pending.fileName} (Page ${current}/${total})...`,
              });
            }
          },
        });
        await uploadPdfToQrCache(pending.submissionId, pending.fileName, result.pdfBlob);
        if (!cancelled) {
          setQrScanNotice({
            status: 'done',
            fileName: pending.fileName,
            message: `Generated ${pending.fileName}`,
          });
        }
      } catch {
        if (!cancelled) {
          setQrScanNotice({
            status: 'error',
            fileName: pending.fileName,
            message: `Ready to download ${pending.fileName}`,
          });
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [qrScanNotice?.status, uploadPdfToQrCache]);

  const handleDownloadPdf = useCallback(async () => {
    if (pdfExporting || !reportContainerRef.current) return;
    // Blur active editable element so carets & focus backgrounds disappear before capture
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
      const fileName = buildPdfFileName(report.metadata.authorName);
      const result = await exportReportSheetsToPdf({
        container: reportContainerRef.current,
        fileName,
        onProgress: (current, total) => setPdfProgress(`Page ${current}/${total}`),
      });
      setPdfProgress('Syncing QR...');
      await uploadPdfToQrCache(report.metadata.submissionId, fileName, result.pdfBlob);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to generate PDF. Please try Print instead.';
      setPdfError(message);
    } finally {
      setPdfExporting(false);
      setPdfProgress(null);
    }
  }, [
    getFlushedPages,
    pdfExporting,
    report.docPages,
    report.metadata.authorName,
    report.metadata.submissionId,
    uploadPdfToQrCache,
  ]);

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
      handleUploadFile(file);
    }
  };

  if (activeOption === 'turnitin-ai') {
    return <TurnitinAiStudio onBackToLauncher={() => setActiveOption(null)} />;
  }

  if (activeOption === 'turnitin-plagiarism') {
    return <TurnitinPlagiarismStudio onBackToLauncher={() => setActiveOption(null)} />;
  }

  if (activeOption === 'drillbit-plagiarism-ai') {
    return <DrillBitCombinedStudio onBackToLauncher={() => setActiveOption(null)} />;
  }

  if (activeOption === 'drillbit-ai') {
    return <DrillBitAiStudio onBackToLauncher={() => setActiveOption(null)} />;
  }

  if (activeOption !== 'drillbit-plagiarism') {
    return (
      <ReportSuiteLauncher
        onSelectOption={(optionId) => {
          if (
            optionId === 'drillbit-plagiarism' ||
            optionId === 'drillbit-ai' ||
            optionId === 'drillbit-plagiarism-ai' ||
            optionId === 'turnitin-plagiarism' ||
            optionId === 'turnitin-ai'
          ) {
            setActiveOption(optionId);
            window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
          }
        }}
      />
    );
  }

  return (
    <div
      className="min-h-screen bg-slate-200/75 text-slate-900"
      onDragOver={handleWindowDragOver}
      onDragLeave={handleWindowDragLeave}
      onDrop={handleWindowDrop}
    >
      {/* Clean 3-Zone Top Bar (Hidden in Print) */}
      <header className="no-print sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-8">
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setActiveOption(null)}
            aria-label="Back to all report options"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>All Tools</span>
          </button>
          <a
            href="#page-1"
            className="text-[16px] font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            <span style={{ color: '#c81e2b' }}>DrillBit</span> Plagiarism
          </a>
        </div>

        <nav
          aria-label="Report sections"
          className="hidden md:flex items-center gap-6 text-[13px] font-medium text-slate-600"
        >
          <a
            href="#page-1"
            className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
          >
            Summary
          </a>
          <a
            href="#page-2"
            className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
          >
            Matched Sources
          </a>
          <a
            href="#document-body"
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
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#c81e2b] hover:bg-[#a61823] disabled:opacity-70 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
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
            title="Open browser print dialog"
            className="inline-flex items-center justify-center p-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Floating Word-Like Formatting & Highlight Toolbar (Hidden in Print & PDF) */}
      <WordFormattingToolbar
        drawerOpen={drawerOpen}
        activeBodyPageIndex={activeBodyPageIndex}
        bodyPageCount={report.docPages.length}
        sourceBadgeNumber={defaultSourceIndex}
        maxSourceIndex={Math.max(10, report.matchedSources.length)}
        recalcNotice={recalcNotice}
        onFormatCommand={handleFormatCommand}
        onApplyHighlight={handleApplyHighlight}
        onChangeSourceBadgeNumber={setDefaultSourceIndex}
        onApplySourceBadgeNumber={handleApplySourceBadgeNumber}
        onClearSelectionHighlight={handleClearSelectionHighlight}
        onInsertPageBreak={handleInsertPageBreak}
        onAddBlankPage={handleAddBlankPage}
        onDeleteCurrentPage={handleDeleteCurrentPage}
        onRecalculateCounts={handleRecalculateCounts}
      />

      {/* Collapsible Floating Controls Sidebar */}
      <ControlsDrawer
        open={drawerOpen}
        onToggleOpen={() => setDrawerOpen((o) => !o)}
        metadata={report.metadata}
        charts={report.charts}
        toolMode={toolMode}
        defaultSourceIndex={defaultSourceIndex}
        uploadLoading={uploadLoading}
        uploadError={uploadError}
        plagiarismScanning={plagiarismScanning}
        targetSourceCount={targetSourceCount}
        plagiarismNotice={plagiarismNotice}
        plagiarismError={plagiarismError}
        pdfExporting={pdfExporting}
        pdfProgress={pdfProgress}
        pdfError={pdfError}
        onUploadFile={handleUploadFile}
        onRegenerateId={handleRegenerateId}
        onRefreshTimestamp={handleRefreshTimestamp}
        onUpdateCharts={updateCharts}
        onChangeToolMode={setToolMode}
        onChangeDefaultSourceIndex={setDefaultSourceIndex}
        onChangeTargetSourceCount={setTargetSourceCount}
        onScanRealPlagiarism={handleRunRealPlagiarismScan}
        onClearHighlights={handleClearHighlights}
        onDownloadPdf={handleDownloadPdf}
        onPrint={handlePrint}
      />

      {/* QR Scan Auto-Download Banner (Only visible when opened by scanning QR code, hidden in Print/PDF) */}
      {qrScanNotice && (
        <div
          data-testid="qr-download-banner"
          className={`no-print px-4 pt-3 transition-all duration-200 ${
            drawerOpen ? 'lg:pl-[344px]' : 'lg:pl-4'
          }`}
        >
          <div className="mx-auto max-w-[794px] bg-white border border-slate-300 rounded-lg px-4 py-2.5 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs text-slate-800">
            <div className="flex items-center gap-2 font-medium">
              {(qrScanNotice.status === 'loading' || qrScanNotice.status === 'generating') && (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#c81e2b]" />
              )}
              <span>{qrScanNotice.message}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="px-3 py-1 rounded bg-[#c81e2b] hover:bg-[#a61823] text-white font-semibold cursor-pointer"
              >
                Download {qrScanNotice.fileName}
              </button>
              <button
                type="button"
                onClick={() => setQrScanNotice(null)}
                className="px-2 py-1 rounded border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-Window Drag-and-Drop Overlay */}
      {dragActive && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-6 pointer-events-none">
          <div className="bg-white border-2 border-dashed border-[#c81e2b] rounded-xl px-10 py-8 text-center shadow-2xl">
            <p className="text-lg font-bold text-slate-900">Drop your .docx or .pdf manuscript here</p>
            <p className="text-sm text-slate-600 mt-1">
              Text, tables, and embedded images will be parsed into your DrillBit report.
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
          <div id="page-1" className="scroll-mt-32">
            <Page1Summary
              metadata={report.metadata}
              charts={report.charts}
              excludeSettings={report.excludeSettings}
              databaseSettings={report.databaseSettings}
              onUpdateMetadata={updateMetadata}
              onUpdateCharts={updateCharts}
              onUpdateExclude={updateExclude}
              onUpdateDatabase={updateDatabase}
            />
          </div>

          <div id="page-2" className="scroll-mt-32">
            <Page2Sources
              metadata={report.metadata}
              overallSimilarity={overallSimilarity}
              sources={report.matchedSources}
              syncSourcesToOverall={report.syncSourcesToOverall}
              plagiarismScanning={plagiarismScanning}
              addingSources={addingSources}
              plagiarismNotice={plagiarismNotice}
              plagiarismError={plagiarismError}
              onToggleSyncSources={handleToggleSyncSources}
              onUpdateSource={handleUpdateSource}
              onAddSources={handleAddSources}
              onFillSourcesTo={handleFillSourcesTo}
              onScanRealPlagiarism={handleRunRealPlagiarismScan}
              onRemoveSource={handleRemoveSource}
            />
          </div>

          <div
            id="document-body"
            className="scroll-mt-32 flex flex-col items-center gap-8 print:gap-0"
          >
            <DocumentBodyPages
              ref={docBodyRef}
              pages={report.docPages}
              syncVersion={docSyncVersion}
              activePageIndex={activeBodyPageIndex}
              toolMode={toolMode}
              defaultSourceIndex={defaultSourceIndex}
              maxSourceIndex={Math.max(10, report.matchedSources.length)}
              onSelectActivePage={setActiveBodyPageIndex}
              onCommitPageHtml={handleCommitPageHtml}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
