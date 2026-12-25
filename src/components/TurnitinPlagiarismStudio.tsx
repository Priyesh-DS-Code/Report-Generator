import React, { useCallback, useRef, useState } from 'react';
import { ArrowLeft, Download, Loader2, Printer } from 'lucide-react';
import type { DocPage } from '../types/report';
import type {
  TurnitinFilters,
  TurnitinIntegrityFlags,
  TurnitinMatchGroups,
  TurnitinMatchedSource,
  TurnitinMetadata,
  TurnitinReportState,
  TurnitinSourceBreakdown,
  TurnitinToolMode,
} from '../types/turnitin';
import { createInitialTurnitinState } from '../data/sampleTurnitinDocument';
import {
  applyTurnitinHighlightsToPages,
  buildTurnitinPdfFileName,
  clearTurnitinHighlightsInHtml,
  countTurnitinDocumentMetrics,
  formatFileSizeLabel,
  formatTurnitinTimestamp,
  generateTurnitinSubmissionId,
  mapSourceTypeToTurnitinCategory,
  mergeAdjacentSameSourceTurnitinSpansInHtml,
  scaleTurnitinHighlightsToPercent,
  stripTurnitinHighlightsInReferencesAndBelow,
  syncTurnitinSourcesToBreakdown,
} from '../utils/turnitinEngine';
import {
  blocksToDocPages,
  createBlankDocPage,
  makeDocPageId,
  splitHtmlAtMarker,
} from '../utils/docPageEditor';
import {
  dedupeSourcesByDomain,
  extractEligibleParagraphsFromPages,
  type PlagiarismMatchPhrase,
  type RealPlagiarismAnalyzeResponse,
  type RealPlagiarismSourceCandidate,
} from '../utils/plagiarismMatcher';
import { parseDocxArrayBuffer } from '../utils/docxParser';
import { parsePdfArrayBuffer } from '../utils/pdfParser';
import { repaginateDocPagesInBrowser } from '../utils/domPaginator';
import { exportReportSheetsToPdf, haveDocPagesChanged } from '../utils/pdfExport';
import { TurnitinPage1Cover } from './TurnitinPage1Cover';
import { TurnitinPage2Overview } from './TurnitinPage2Overview';
import { TurnitinPage3Sources } from './TurnitinPage3Sources';
import {
  TurnitinBodyPages,
  type TurnitinBodyPagesHandle,
} from './TurnitinBodyPages';
import { TurnitinControlsDrawer } from './TurnitinControlsDrawer';
import { TurnitinFormattingToolbar } from './TurnitinFormattingToolbar';
import { TurnitinLogoMark } from './TurnitinHeaderFooter';

interface TurnitinPlagiarismStudioProps {
  onBackToLauncher: () => void;
}

export const TurnitinPlagiarismStudio: React.FC<TurnitinPlagiarismStudioProps> = ({
  onBackToLauncher,
}) => {
  const [report, setReport] = useState<TurnitinReportState>(() => createInitialTurnitinState());
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [toolMode, setToolMode] = useState<TurnitinToolMode>('select');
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

  const reportContainerRef = useRef<HTMLDivElement | null>(null);
  const docBodyRef = useRef<TurnitinBodyPagesHandle | null>(null);
  const recalcTimerRef = useRef<number | null>(null);
  const suggestedSourceQueueRef = useRef<{
    reportKey: string;
    candidates: RealPlagiarismSourceCandidate[];
  }>({ reportKey: '', candidates: [] });
  const reportRef = useRef<TurnitinReportState>(report);
  reportRef.current = report;

  const totalReportPages =
    report.docPages.length === 3 && report.metadata.totalPages === 9
      ? 12
      : 3 + report.docPages.length;

  const getFlushedPages = useCallback((fallbackPages: DocPage[]): DocPage[] => {
    return docBodyRef.current?.flushAllPagesToState() ?? fallbackPages;
  }, []);

  const updateMetadata = useCallback((patch: Partial<TurnitinMetadata>) => {
    setReport((prev) => ({
      ...prev,
      metadata: { ...prev.metadata, ...patch },
    }));
  }, []);

  const updateFilters = useCallback((patch: Partial<TurnitinFilters>) => {
    setReport((prev) => ({
      ...prev,
      filters: { ...prev.filters, ...patch },
    }));
  }, []);

  const updateMatchGroups = useCallback((patch: Partial<TurnitinMatchGroups>) => {
    setReport((prev) => ({
      ...prev,
      matchGroups: { ...prev.matchGroups, ...patch },
    }));
  }, []);

  const updateIntegrityFlags = useCallback((patch: Partial<TurnitinIntegrityFlags>) => {
    setReport((prev) => ({
      ...prev,
      integrityFlags: { ...prev.integrityFlags, ...patch },
    }));
  }, []);

  /**
   * Updates Overall Similarity % and immediately scales highlighted words across
   * all editable Turnitin document body pages proportionally.
   */
  const handleUpdateOverallSimilarity = useCallback(
    (nextOverall: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(nextOverall)));
      const current = reportRef.current;
      const flushedPages = getFlushedPages(current.docPages);
      const scaled = scaleTurnitinHighlightsToPercent(flushedPages, clamped, current.sources);

      // Keep Not Cited or Quoted % & Top Sources breakdown aligned proportionally
      const prevTotal = Math.max(
        1,
        current.breakdown.internetPercent +
          current.breakdown.publicationsPercent +
          current.breakdown.submittedWorksPercent
      );
      const nextInternet =
        clamped === 0
          ? 0
          : Math.round((current.breakdown.internetPercent / prevTotal) * clamped);
      const nextPub =
        clamped === 0
          ? 0
          : Math.round((current.breakdown.publicationsPercent / prevTotal) * clamped);
      const nextSub =
        clamped === 0
          ? 0
          : Math.max(0, clamped - nextInternet - nextPub);

      setReport((prev) => ({
        ...prev,
        breakdown: {
          overallSimilarityPercent: clamped,
          internetPercent: nextInternet,
          publicationsPercent: nextPub,
          submittedWorksPercent: nextSub,
        },
        matchGroups: {
          ...prev.matchGroups,
          notCitedOrQuotedPercent: clamped,
          notCitedOrQuotedCount: clamped === 0 ? 0 : Math.max(1, scaled.matchGroupCount),
        },
        docPages: scaled.pages,
      }));
      setDocSyncVersion((v) => v + 1);
    },
    [getFlushedPages]
  );

  const handleUpdateBreakdown = useCallback(
    (patch: Partial<TurnitinSourceBreakdown>) => {
      if (patch.overallSimilarityPercent !== undefined) {
        handleUpdateOverallSimilarity(patch.overallSimilarityPercent);
        return;
      }

      const current = reportRef.current;
      const nextInternet = patch.internetPercent ?? current.breakdown.internetPercent;
      const nextPub = patch.publicationsPercent ?? current.breakdown.publicationsPercent;
      const nextSub = patch.submittedWorksPercent ?? current.breakdown.submittedWorksPercent;
      const sumCategories = Math.max(0, Math.min(100, Math.round(nextInternet + nextPub + nextSub)));

      const flushedPages = getFlushedPages(current.docPages);
      const scaled = scaleTurnitinHighlightsToPercent(flushedPages, sumCategories, current.sources);

      setReport((prev) => ({
        ...prev,
        breakdown: {
          overallSimilarityPercent: sumCategories,
          internetPercent: nextInternet,
          publicationsPercent: nextPub,
          submittedWorksPercent: nextSub,
        },
        matchGroups: {
          ...prev.matchGroups,
          notCitedOrQuotedPercent: sumCategories,
          notCitedOrQuotedCount: sumCategories === 0 ? 0 : Math.max(1, scaled.matchGroupCount),
        },
        docPages: scaled.pages,
      }));
      setDocSyncVersion((v) => v + 1);
    },
    [getFlushedPages, handleUpdateOverallSimilarity]
  );

  const applySyncedSourcesAndHighlights = useCallback(
    (sources: TurnitinMatchedSource[], shouldSync: boolean) => {
      const current = reportRef.current;
      if (!shouldSync) {
        setReport((prev) => ({
          ...prev,
          syncSourcesToOverall: shouldSync,
          sources,
        }));
        return;
      }

      const breakdown = syncTurnitinSourcesToBreakdown(sources);
      const flushedPages = getFlushedPages(current.docPages);
      const scaled = scaleTurnitinHighlightsToPercent(
        flushedPages,
        breakdown.overallSimilarityPercent,
        sources
      );

      setReport((prev) => ({
        ...prev,
        syncSourcesToOverall: shouldSync,
        sources,
        breakdown,
        matchGroups: {
          ...prev.matchGroups,
          notCitedOrQuotedPercent: breakdown.overallSimilarityPercent,
          notCitedOrQuotedCount:
            breakdown.overallSimilarityPercent === 0 ? 0 : Math.max(1, scaled.matchGroupCount),
        },
        docPages: scaled.pages,
      }));
      setDocSyncVersion((v) => v + 1);
    },
    [getFlushedPages]
  );

  const handleToggleSyncSources = useCallback(
    (sync: boolean) => {
      applySyncedSourcesAndHighlights(reportRef.current.sources, sync);
    },
    [applySyncedSourcesAndHighlights]
  );

  const handleUpdateSource = useCallback(
    (id: string, patch: Partial<TurnitinMatchedSource>) => {
      const current = reportRef.current;
      const nextSources = current.sources.map((s) => (s.id === id ? { ...s, ...patch } : s));
      if (
        current.syncSourcesToOverall &&
        (patch.similarityPercent !== undefined || patch.category !== undefined)
      ) {
        applySyncedSourcesAndHighlights(nextSources, true);
        return;
      }
      setReport((prev) => ({
        ...prev,
        sources: nextSources,
      }));
    },
    [applySyncedSourcesAndHighlights]
  );

  const handleRemoveSource = useCallback(
    (id: string) => {
      const current = reportRef.current;
      const nextSources = current.sources
        .filter((s) => s.id !== id)
        .map((s, idx) => ({ ...s, rank: idx + 1 }));
      if (current.syncSourcesToOverall) {
        applySyncedSourcesAndHighlights(nextSources, true);
        return;
      }
      setReport((prev) => ({
        ...prev,
        sources: nextSources,
      }));
    },
    [applySyncedSourcesAndHighlights]
  );

  const handleCommitPageHtml = useCallback((pageId: string, html: string) => {
    const mergedHtml = mergeAdjacentSameSourceTurnitinSpansInHtml(html);
    const didMerge = mergedHtml !== html;
    const nextPages = reportRef.current.docPages.map((p) =>
      p.id === pageId ? { ...p, html: mergedHtml } : p
    );
    const sanitized = stripTurnitinHighlightsInReferencesAndBelow(nextPages);
    setReport((prev) => ({
      ...prev,
      docPages: sanitized.pages,
    }));
    if (sanitized.stripped || didMerge) {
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

  const handleRunRealPlagiarismScan = useCallback(
    async (
      desiredCount?: number,
      overrideDoc?: { title: string; docPages: DocPage[] }
    ) => {
      const count = Math.max(1, Math.min(12, Math.round(desiredCount ?? targetSourceCount)));
      const currentReport = reportRef.current;
      const flushedPages = overrideDoc?.docPages ?? getFlushedPages(currentReport.docPages);
      const docTitle = overrideDoc?.title ?? currentReport.metadata.documentTitle;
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
        const primary = uniquePool.slice(0, count);
        suggestedSourceQueueRef.current = {
          reportKey,
          candidates: uniquePool.slice(count),
        };

        const matchPhrases: PlagiarismMatchPhrase[] = [];
        primary.forEach((cand, idx) => {
          const rank = idx + 1;
          cand.matchedPhrases.forEach((phrase) => matchPhrases.push({ phrase, sourceRank: rank }));
        });

        const { pages: highlightedPages, appliedCount } = applyTurnitinHighlightsToPages(
          flushedPages,
          matchPhrases,
          primary.length,
          false
        );

        const nextSources: TurnitinMatchedSource[] = primary.map((c, idx) => ({
          id: `trn-src-${Date.now().toString(36)}-${idx + 1}`,
          rank: idx + 1,
          category: mapSourceTypeToTurnitinCategory(c.sourceType),
          name: c.sourceTitle && idx % 3 === 2 ? `${c.matchedDomain} — ${c.sourceTitle.slice(0, 64)}` : c.matchedDomain,
          similarityPercent: idx === 0 ? Math.max(2, c.similarityPercent) : idx < 3 ? Math.max(1, c.similarityPercent) : 0.5,
          sourceUrl: c.sourceUrl,
          sourceTitle: c.sourceTitle,
          matchedExcerpt: c.matchedPhrases[0],
        }));

        const breakdown = syncTurnitinSourcesToBreakdown(nextSources);

        setReport((prev) => ({
          ...prev,
          sources: nextSources,
          breakdown,
          matchGroups: {
            ...prev.matchGroups,
            notCitedOrQuotedPercent: breakdown.overallSimilarityPercent,
            notCitedOrQuotedCount: Math.max(1, appliedCount),
          },
          docPages: highlightedPages,
        }));
        setDocSyncVersion((v) => v + 1);
        setPlagiarismNotice(
          `Matched ${nextSources.length} unique report-related sources and highlighted ${appliedCount} passage${appliedCount === 1 ? '' : 's'}.`
        );
      } catch (err) {
        setPlagiarismError(
          err instanceof Error ? err.message : 'Unable to complete plagiarism scan.'
        );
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
      const docTitle = currentReport.metadata.documentTitle;
      const reportKey = `${docTitle.trim().toLowerCase()}::${flushedPages.length}`;
      const existingDomains = currentReport.sources.map((s) => s.name);

      setPlagiarismError(null);
      setAddingSources(true);

      try {
        let chosen: RealPlagiarismSourceCandidate[] = [];
        if (suggestedSourceQueueRef.current.reportKey === reportKey) {
          chosen = dedupeSourcesByDomain(
            suggestedSourceQueueRef.current.candidates,
            existingDomains,
            safeAddCount
          );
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
          const allExcluded = [...existingDomains, ...chosen.map((c) => c.matchedDomain)];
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
            throw new Error(payload.error || 'Unable to find another related website.');
          }
          const freshUnique = dedupeSourcesByDomain(payload.sources, allExcluded, stillNeeded + 5);
          chosen = [...chosen, ...freshUnique.slice(0, stillNeeded)];
          suggestedSourceQueueRef.current = {
            reportKey,
            candidates: [...suggestedSourceQueueRef.current.candidates, ...freshUnique.slice(stillNeeded)],
          };
        }

        if (chosen.length === 0) {
          throw new Error('No additional unique websites were found.');
        }

        const latest = reportRef.current;
        const startRank = latest.sources.length + 1;
        const newTotalSources = latest.sources.length + chosen.length;

        const matchPhrases: PlagiarismMatchPhrase[] = [];
        chosen.forEach((cand, idx) => {
          cand.matchedPhrases.forEach((phrase) =>
            matchPhrases.push({ phrase, sourceRank: startRank + idx })
          );
        });

        const { pages: updatedPages, appliedCount } = applyTurnitinHighlightsToPages(
          flushedPages,
          matchPhrases,
          newTotalSources,
          true
        );

        const appendedSources: TurnitinMatchedSource[] = chosen.map((c, idx) => ({
          id: `trn-src-${Date.now().toString(36)}-${startRank + idx}`,
          rank: startRank + idx,
          category: mapSourceTypeToTurnitinCategory(c.sourceType),
          name: c.matchedDomain,
          similarityPercent: 0.5,
          sourceUrl: c.sourceUrl,
          sourceTitle: c.sourceTitle,
          matchedExcerpt: c.matchedPhrases[0],
        }));

        const mergedSources = [...latest.sources, ...appendedSources];
        const nextPages = appliedCount > 0 ? updatedPages : flushedPages;
        const breakdown = latest.syncSourcesToOverall
          ? syncTurnitinSourcesToBreakdown(mergedSources)
          : latest.breakdown;

        setReport((prev) => ({
          ...prev,
          sources: mergedSources,
          breakdown,
          docPages: nextPages,
        }));
        if (appliedCount > 0) setDocSyncVersion((v) => v + 1);
        setPlagiarismNotice(
          `Added ${appendedSources.length} unique related source${appendedSources.length === 1 ? '' : 's'}.`
        );
      } catch (err) {
        setPlagiarismError(
          err instanceof Error ? err.message : 'Unable to add another related website.'
        );
      } finally {
        setAddingSources(false);
      }
    },
    [getFlushedPages]
  );

  const handleFillSourcesTo = useCallback(
    (targetTotal: number) => {
      const needed = targetTotal - reportRef.current.sources.length;
      if (needed > 0) void handleAddSources(needed);
    },
    [handleAddSources]
  );

  const handleClearHighlights = useCallback(() => {
    const flushed = getFlushedPages(reportRef.current.docPages);
    setReport((prev) => ({
      ...prev,
      docPages: flushed.map((p) => ({ ...p, html: clearTurnitinHighlightsInHtml(p.html) })),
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

  const handleApplyHighlight = useCallback((sourceIdx: number) => {
    docBodyRef.current?.applyHighlightToSelection(sourceIdx);
  }, []);

  const handleApplySourceBadgeNumber = useCallback((num: number) => {
    docBodyRef.current?.updateSourceBadgeOnSelection(num);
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
        { id: makeDocPageId('trn-split'), html: afterHtml }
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
    const metrics = countTurnitinDocumentMetrics(flushed, 3);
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

  const handleUploadFile = useCallback(
    async (file: File) => {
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

        const freshId = generateTurnitinSubmissionId();
        const now = new Date();
        const orientation =
          parsed.pageOrientation === 'landscape' ? 'landscape' : 'portrait';
        const initialPages = blocksToDocPages(parsed.blocks).map((p) => ({
          ...p,
          html: clearTurnitinHighlightsInHtml(p.html),
          ...(orientation === 'landscape' ? { pageOrientation: 'landscape' as const } : {}),
        }));
        const rawPages = await repaginateDocPagesInBrowser(
          initialPages,
          'turnitin',
          orientation
        );
        const scaled = scaleTurnitinHighlightsToPercent(
          rawPages,
          reportRef.current.breakdown.overallSimilarityPercent,
          reportRef.current.sources
        );
        const metrics = countTurnitinDocumentMetrics(scaled.pages, 3);

        suggestedSourceQueueRef.current = { reportKey: '', candidates: [] };
        setPlagiarismError(null);
        setPlagiarismNotice(null);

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
          blocks: parsed.blocks,
          docPages: scaled.pages,
        }));
        setActiveBodyPageIndex(0);
        setDocSyncVersion((v) => v + 1);

        void handleRunRealPlagiarismScan(targetSourceCount, {
          title: parsed.title,
          docPages: scaled.pages,
        });
      } catch (err) {
        setUploadError(
          err instanceof Error
            ? err.message
            : `Unable to parse the selected ${isPdf ? '.pdf' : '.docx'} document.`
        );
      } finally {
        setUploadLoading(false);
      }
    },
    [handleRunRealPlagiarismScan, targetSourceCount]
  );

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
      const fileName = buildTurnitinPdfFileName(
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
      data-testid="turnitin-plagiarism-studio"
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
            href="#trn-page-1"
            className="inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <TurnitinLogoMark compact />
            <span className="text-[14px] font-bold text-[#1371D4]">Plagiarism</span>
          </a>
        </div>

        <nav
          aria-label="Turnitin report sections"
          className="hidden md:flex items-center gap-6 text-[13px] font-medium text-slate-600"
        >
          <a href="#trn-page-1" className="hover:text-slate-950 whitespace-nowrap">
            Cover Page
          </a>
          <a href="#trn-page-2" className="hover:text-slate-950 whitespace-nowrap">
            Integrity Overview
          </a>
          <a href="#trn-page-3" className="hover:text-slate-950 whitespace-nowrap">
            Top Sources
          </a>
          <a href="#trn-document-body" className="hover:text-slate-950 whitespace-nowrap">
            Integrity Submission
          </a>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={pdfExporting}
            data-testid="turnitin-header-download-pdf"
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

      {/* Word Formatting & Highlight Toolbar */}
      <TurnitinFormattingToolbar
        drawerOpen={drawerOpen}
        activeBodyPageIndex={activeBodyPageIndex}
        bodyPageCount={report.docPages.length}
        sourceBadgeNumber={defaultSourceIndex}
        maxSourceIndex={Math.max(10, report.sources.length)}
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

      {/* Collapsible Turnitin Controls Sidebar */}
      <TurnitinControlsDrawer
        open={drawerOpen}
        onToggleOpen={() => setDrawerOpen((o) => !o)}
        metadata={report.metadata}
        breakdown={report.breakdown}
        filters={report.filters}
        integrityFlags={report.integrityFlags}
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
        onUpdateOverallSimilarity={handleUpdateOverallSimilarity}
        onUpdateBreakdown={handleUpdateBreakdown}
        onUpdateFilters={updateFilters}
        onUpdateIntegrityFlags={updateIntegrityFlags}
        onChangeToolMode={setToolMode}
        onChangeDefaultSourceIndex={setDefaultSourceIndex}
        onChangeTargetSourceCount={setTargetSourceCount}
        onScanRealPlagiarism={handleRunRealPlagiarismScan}
        onClearHighlights={handleClearHighlights}
        onDownloadPdf={handleDownloadPdf}
        onPrint={handlePrint}
      />

      {/* Full-Window Drag-and-Drop Overlay */}
      {dragActive && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-6 pointer-events-none">
          <div className="bg-white border-2 border-dashed border-[#1371D4] rounded-xl px-10 py-8 text-center shadow-2xl">
            <p className="text-lg font-bold text-slate-900">Drop your .docx or .pdf manuscript here</p>
            <p className="text-sm text-slate-600 mt-1">
              Text, tables, and embedded images will load into your Turnitin Plagiarism report.
            </p>
          </div>
        </div>
      )}

      {/* Print-Ready A4 Pages */}
      <main
        className={`print-container pt-6 pb-10 px-4 transition-all duration-200 ${
          drawerOpen ? 'lg:pl-[344px]' : 'lg:pl-4'
        }`}
      >
        <div
          ref={reportContainerRef}
          className="flex flex-col items-center gap-8 print:gap-0 overflow-x-auto"
        >
          <div id="trn-page-1" className="scroll-mt-32">
            <TurnitinPage1Cover
              metadata={report.metadata}
              totalReportPages={totalReportPages}
              onUpdateMetadata={updateMetadata}
            />
          </div>

          <div id="trn-page-2" className="scroll-mt-32">
            <TurnitinPage2Overview
              metadata={report.metadata}
              totalReportPages={totalReportPages}
              filters={report.filters}
              matchGroups={report.matchGroups}
              breakdown={report.breakdown}
              integrityFlags={report.integrityFlags}
              onUpdateMetadata={updateMetadata}
              onUpdateFilters={updateFilters}
              onUpdateMatchGroups={updateMatchGroups}
              onUpdateBreakdown={handleUpdateBreakdown}
              onUpdateIntegrityFlags={updateIntegrityFlags}
            />
          </div>

          <div id="trn-page-3" className="scroll-mt-32">
            <TurnitinPage3Sources
              metadata={report.metadata}
              totalReportPages={totalReportPages}
              matchGroups={report.matchGroups}
              breakdown={report.breakdown}
              sources={report.sources}
              syncSourcesToOverall={report.syncSourcesToOverall}
              plagiarismScanning={plagiarismScanning}
              addingSources={addingSources}
              plagiarismNotice={plagiarismNotice}
              plagiarismError={plagiarismError}
              onUpdateMetadata={updateMetadata}
              onUpdateMatchGroups={updateMatchGroups}
              onUpdateBreakdown={handleUpdateBreakdown}
              onToggleSyncSources={handleToggleSyncSources}
              onUpdateSource={handleUpdateSource}
              onAddSources={handleAddSources}
              onFillSourcesTo={handleFillSourcesTo}
              onScanRealPlagiarism={handleRunRealPlagiarismScan}
              onRemoveSource={handleRemoveSource}
            />
          </div>

          <div
            id="trn-document-body"
            className="scroll-mt-32 flex flex-col items-center gap-8 print:gap-0"
          >
            <TurnitinBodyPages
              ref={docBodyRef}
              pages={report.docPages}
              totalReportPages={totalReportPages}
              submissionId={report.metadata.submissionId}
              syncVersion={docSyncVersion}
              activePageIndex={activeBodyPageIndex}
              toolMode={toolMode}
              defaultSourceIndex={defaultSourceIndex}
              maxSourceIndex={Math.max(10, report.sources.length)}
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
