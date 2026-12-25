import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Download, Loader2 } from 'lucide-react';
import type {
  ChartStats,
  DatabaseSettings,
  DocPage,
  ExcludeSettings,
  HighlightColor,
  HighlightToolMode,
  MatchedSource,
  ReportMetadata,
} from '../types/report';
import type { AiHighlightToolMode, AiReportMetadata } from '../types/aiReport';
import {
  applySharedMetadataPatch,
  buildCombinedPdfFileNames,
  createInitialCombinedState,
  getSharedMetadata,
  refreshSharedSubmissionDate,
  regenerateSharedSubmissionId,
  type CombinedReportState,
} from '../utils/combinedReportSync';
import {
  formatTimestamp,
  generateSubmissionId,
  getOverallSimilarity,
  syncSourcesToChartPercentages,
} from '../utils/reportMath';
import {
  blocksToDocPages,
  clearHighlightsInHtml,
  countWordsAndPages,
  createBlankDocPage,
  makeDocPageId,
  splitHtmlAtMarker,
} from '../utils/docPageEditor';
import {
  applyRealPlagiarismHighlightsToPages,
  candidatesToMatchedSources,
  dedupeSourcesByDomain,
  extractEligibleParagraphsFromPages,
  type PlagiarismMatchPhrase,
  type RealPlagiarismAnalyzeResponse,
  type RealPlagiarismSourceCandidate,
} from '../utils/plagiarismMatcher';
import {
  autoDetectAiHighlightsOnPages,
  blocksToAiDocPages,
  clampAiPercent,
  clearAiHighlightsInHtml,
  computeAiPercentageFromPages,
  countAiPagesSentencesWords,
  createBlankAiDocPage,
} from '../utils/aiReportEngine';
import {
  scaleAiHighlightsToPercent,
  scalePlagiarismHighlightsToPercent,
} from '../utils/highlightScaler';
import { parseDocxArrayBuffer } from '../utils/docxParser';
import { parsePdfArrayBuffer } from '../utils/pdfParser';
import { repaginateDocPagesInBrowser } from '../utils/domPaginator';
import {
  buildPdfFileName,
  exportReportSheetsToPdf,
  haveDocPagesChanged,
} from '../utils/pdfExport';
import { sanitizeSubmissionId } from '../utils/qrReport';
import { uploadQrPdfToCache } from '../utils/qrUpload';
import { Page1Summary } from './Page1Summary';
import { Page2Sources } from './Page2Sources';
import {
  DocumentBodyPages,
  type DocumentBodyPagesHandle,
} from './DocumentBodyPages';
import { WordFormattingToolbar } from './WordFormattingToolbar';
import { AiPage1Summary } from './AiPage1Summary';
import {
  AiDocumentBodyPages,
  type AiDocumentBodyPagesHandle,
} from './AiDocumentBodyPages';
import { AiFormattingToolbar } from './AiFormattingToolbar';
import {
  CombinedControlsDrawer,
  type CombinedViewTab,
} from './CombinedControlsDrawer';

interface DrillBitCombinedStudioProps {
  onBackToLauncher: () => void;
}

export const DrillBitCombinedStudio: React.FC<DrillBitCombinedStudioProps> = ({
  onBackToLauncher,
}) => {
  const [combined, setCombined] = useState<CombinedReportState>(() =>
    createInitialCombinedState()
  );
  const [activeTab, setActiveTab] = useState<CombinedViewTab>('plagiarism');
  const [activeEditorKind, setActiveEditorKind] = useState<'plagiarism' | 'ai'>('plagiarism');
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [forceMountBoth, setForceMountBoth] = useState(false);

  // Plagiarism studio interactive state
  const [plagiarismToolMode, setPlagiarismToolMode] = useState<HighlightToolMode>('select');
  const [defaultSourceIndex, setDefaultSourceIndex] = useState(1);
  const [plagSyncVersion, setPlagSyncVersion] = useState(0);
  const [activePlagPageIndex, setActivePlagPageIndex] = useState(0);
  const [plagRecalcNotice, setPlagRecalcNotice] = useState<string | null>(null);
  const [targetSourceCount, setTargetSourceCount] = useState<number>(8);
  const [plagiarismScanning, setPlagiarismScanning] = useState(false);
  const [addingSources, setAddingSources] = useState(false);
  const [plagiarismNotice, setPlagiarismNotice] = useState<string | null>(null);
  const [plagiarismError, setPlagiarismError] = useState<string | null>(null);

  // AI studio interactive state
  const [aiToolMode, setAiToolMode] = useState<AiHighlightToolMode>('select');
  const [aiSyncVersion, setAiSyncVersion] = useState(0);
  const [activeAiPageIndex, setActiveAiPageIndex] = useState(0);
  const [aiRecalcNotice, setAiRecalcNotice] = useState<string | null>(null);
  const [aiNotice, setAiNotice] = useState<string | null>(null);

  // Shared upload & 2-PDF export state
  const [uploadLoading, setUploadLoading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [pdfExporting, setPdfExporting] = useState(false);
  const [pdfProgress, setPdfProgress] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [pdfSuccess, setPdfSuccess] = useState<string | null>(null);

  const plagiarismContainerRef = useRef<HTMLDivElement | null>(null);
  const aiContainerRef = useRef<HTMLDivElement | null>(null);
  const plagBodyRef = useRef<DocumentBodyPagesHandle | null>(null);
  const aiBodyRef = useRef<AiDocumentBodyPagesHandle | null>(null);
  const plagRecalcTimerRef = useRef<number | null>(null);
  const aiRecalcTimerRef = useRef<number | null>(null);
  const suggestedSourceQueueRef = useRef<{
    reportKey: string;
    candidates: RealPlagiarismSourceCandidate[];
  }>({ reportKey: '', candidates: [] });

  const combinedRef = useRef<CombinedReportState>(combined);
  combinedRef.current = combined;

  const { plagiarism, ai } = combined;
  const sharedMetadata = getSharedMetadata(combined);
  const overallSimilarity = getOverallSimilarity(
    plagiarism.charts.journalPercent,
    plagiarism.charts.internetPercent
  );

  // Sync live Plagiarism report to backend QR endpoint so Page 1 QR code stays accurate
  useEffect(() => {
    const safeId = sanitizeSubmissionId(plagiarism.metadata.submissionId);
    const fileName = buildPdfFileName(plagiarism.metadata.authorName);

    const timer = window.setTimeout(() => {
      fetch(`/api/qr-reports/${encodeURIComponent(safeId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: plagiarism, fileName }),
      }).catch(() => {
        // Non-blocking background QR sync
      });
    }, 350);

    return () => window.clearTimeout(timer);
  }, [plagiarism]);

  const handleSelectTab = (tab: CombinedViewTab) => {
    // Flush any live DOM edits from the currently mounted editors before switching tabs
    const flushedPlag = plagBodyRef.current?.flushAllPagesToState();
    const flushedAi = aiBodyRef.current?.flushAllPagesToState();
    if (flushedPlag || flushedAi) {
      setCombined((prev) => ({
        plagiarism: flushedPlag ? { ...prev.plagiarism, docPages: flushedPlag } : prev.plagiarism,
        ai: flushedAi ? { ...prev.ai, docPages: flushedAi } : prev.ai,
      }));
    }
    setActiveTab(tab);
    setActiveEditorKind(tab === 'ai' ? 'ai' : 'plagiarism');
  };

  // Shared metadata updates from Plagiarism Page 1
  const updatePlagiarismMetadata = useCallback((patch: Partial<ReportMetadata>) => {
    setCombined((prev) => {
      const synced = applySharedMetadataPatch(prev, {
        authorName: patch.authorName,
        title: patch.title,
        submissionId: patch.submissionId,
        submittedBy: patch.submittedBy,
        submissionDate: patch.submissionDate,
        documentType: patch.documentType,
        fileName: patch.fileName,
      });
      return {
        ...synced,
        plagiarism: {
          ...synced.plagiarism,
          metadata: {
            ...synced.plagiarism.metadata,
            ...(patch.totalPages !== undefined ? { totalPages: patch.totalPages } : {}),
            ...(patch.totalWords !== undefined ? { totalWords: patch.totalWords } : {}),
          },
        },
      };
    });
  }, []);

  // Shared metadata updates from AI Page 1
  const updateAiMetadata = useCallback((patch: Partial<AiReportMetadata>) => {
    setCombined((prev) => {
      const synced = applySharedMetadataPatch(prev, {
        authorName: patch.authorName,
        title: patch.title,
        submissionId: patch.submissionId,
        submittedBy: patch.submittedBy,
        submissionDate: patch.submissionDate,
        documentType: patch.documentType,
        language: patch.language,
        fileName: patch.fileName,
      });
      return {
        ...synced,
        ai: {
          ...synced.ai,
          metadata: {
            ...synced.ai.metadata,
            ...(patch.totalPages !== undefined ? { totalPages: patch.totalPages } : {}),
            ...(patch.totalSentences !== undefined
              ? { totalSentences: patch.totalSentences }
              : {}),
            ...(patch.totalWords !== undefined ? { totalWords: patch.totalWords } : {}),
          },
        },
      };
    });
  }, []);

  const updatePlagiarismDatabase = useCallback((patch: Partial<DatabaseSettings>) => {
    setCombined((prev) => {
      const withLang =
        patch.language !== undefined
          ? applySharedMetadataPatch(prev, { language: patch.language })
          : prev;
      return {
        ...withLang,
        plagiarism: {
          ...withLang.plagiarism,
          databaseSettings: {
            ...withLang.plagiarism.databaseSettings,
            ...patch,
          },
        },
      };
    });
  }, []);

  const getFlushedPlagPages = useCallback(
    (fallbackPages: DocPage[]): DocPage[] =>
      plagBodyRef.current?.flushAllPagesToState() ?? fallbackPages,
    []
  );

  const getFlushedAiPages = useCallback(
    (fallbackPages: DocPage[]): DocPage[] =>
      aiBodyRef.current?.flushAllPagesToState() ?? fallbackPages,
    []
  );

  const updatePlagiarismCharts = useCallback(
    (patch: Partial<ChartStats>) => {
      const similarityChanged =
        patch.journalPercent !== undefined || patch.internetPercent !== undefined;

      if (!similarityChanged) {
        setCombined((prev) => ({
          ...prev,
          plagiarism: {
            ...prev.plagiarism,
            charts: { ...prev.plagiarism.charts, ...patch },
          },
        }));
        return;
      }

      const currentPlag = combinedRef.current.plagiarism;
      const nextJournal = patch.journalPercent ?? currentPlag.charts.journalPercent;
      const nextInternet = patch.internetPercent ?? currentPlag.charts.internetPercent;
      const nextSimilarity = nextJournal + nextInternet;
      const flushedPages = getFlushedPlagPages(currentPlag.docPages);
      const { pages: scaledPages } = scalePlagiarismHighlightsToPercent(
        flushedPages,
        nextSimilarity,
        currentPlag.matchedSources
      );

      setCombined((prev) => ({
        ...prev,
        plagiarism: {
          ...prev.plagiarism,
          charts: { ...prev.plagiarism.charts, ...patch },
          docPages: scaledPages,
        },
      }));
      setPlagSyncVersion((v) => v + 1);
    },
    [getFlushedPlagPages]
  );

  const updatePlagiarismExclude = useCallback((patch: Partial<ExcludeSettings>) => {
    setCombined((prev) => ({
      ...prev,
      plagiarism: {
        ...prev.plagiarism,
        excludeSettings: { ...prev.plagiarism.excludeSettings, ...patch },
      },
    }));
  }, []);

  const handleRegenerateSharedId = useCallback(() => {
    setCombined((prev) => regenerateSharedSubmissionId(prev));
  }, []);

  const handleRefreshSharedDate = useCallback(() => {
    setCombined((prev) => refreshSharedSubmissionDate(prev));
  }, []);

  const applySyncedSources = (
    sources: MatchedSource[],
    shouldSync: boolean,
    prevPlag: CombinedReportState['plagiarism']
  ) => {
    if (!shouldSync) {
      return { ...prevPlag, matchedSources: sources };
    }
    const { journalPercent, internetPercent } = syncSourcesToChartPercentages(sources);
    return {
      ...prevPlag,
      matchedSources: sources,
      charts: { ...prevPlag.charts, journalPercent, internetPercent },
    };
  };

  const applySyncedSourcesAndHighlights = useCallback(
    (sources: MatchedSource[], shouldSync: boolean) => {
      const currentPlag = combinedRef.current.plagiarism;
      if (!shouldSync) {
        setCombined((prev) => ({
          ...prev,
          plagiarism: {
            ...prev.plagiarism,
            syncSourcesToOverall: shouldSync,
            matchedSources: sources,
          },
        }));
        return;
      }

      const { journalPercent, internetPercent } = syncSourcesToChartPercentages(sources);
      const nextSimilarity = journalPercent + internetPercent;
      const flushedPages = getFlushedPlagPages(currentPlag.docPages);
      const { pages: scaledPages } = scalePlagiarismHighlightsToPercent(
        flushedPages,
        nextSimilarity,
        sources
      );

      setCombined((prev) => ({
        ...prev,
        plagiarism: {
          ...prev.plagiarism,
          syncSourcesToOverall: shouldSync,
          matchedSources: sources,
          charts: { ...prev.plagiarism.charts, journalPercent, internetPercent },
          docPages: scaledPages,
        },
      }));
      setPlagSyncVersion((v) => v + 1);
    },
    [getFlushedPlagPages]
  );

  const handleToggleSyncSources = useCallback(
    (sync: boolean) => {
      applySyncedSourcesAndHighlights(combinedRef.current.plagiarism.matchedSources, sync);
    },
    [applySyncedSourcesAndHighlights]
  );

  const handleUpdateSource = useCallback(
    (id: string, patch: Partial<MatchedSource>) => {
      const currentPlag = combinedRef.current.plagiarism;
      const sources = currentPlag.matchedSources.map((s) =>
        s.id === id ? { ...s, ...patch } : s
      );
      if (
        currentPlag.syncSourcesToOverall &&
        (patch.similarityPercent !== undefined || patch.sourceType !== undefined)
      ) {
        applySyncedSourcesAndHighlights(sources, true);
        return;
      }
      setCombined((prev) => {
        const nextSources = prev.plagiarism.matchedSources.map((s) =>
          s.id === id ? { ...s, ...patch } : s
        );
        return {
          ...prev,
          plagiarism: applySyncedSources(
            nextSources,
            prev.plagiarism.syncSourcesToOverall,
            prev.plagiarism
          ),
        };
      });
    },
    [applySyncedSourcesAndHighlights]
  );

  const handleRemoveSource = useCallback(
    (id: string) => {
      const currentPlag = combinedRef.current.plagiarism;
      const sources = currentPlag.matchedSources.filter((s) => s.id !== id);
      if (currentPlag.syncSourcesToOverall) {
        applySyncedSourcesAndHighlights(sources, true);
        return;
      }
      setCombined((prev) => ({
        ...prev,
        plagiarism: {
          ...prev.plagiarism,
          matchedSources: prev.plagiarism.matchedSources.filter((s) => s.id !== id),
        },
      }));
    },
    [applySyncedSourcesAndHighlights]
  );

  const handleCommitPlagPageHtml = useCallback((pageId: string, html: string) => {
    setCombined((prev) => ({
      ...prev,
      plagiarism: {
        ...prev.plagiarism,
        docPages: prev.plagiarism.docPages.map((p) =>
          p.id === pageId ? { ...p, html } : p
        ),
      },
    }));
  }, []);

  const handleCommitAiPageHtml = useCallback((pageId: string, html: string) => {
    setCombined((prev) => ({
      ...prev,
      ai: {
        ...prev.ai,
        docPages: prev.ai.docPages.map((p) => (p.id === pageId ? { ...p, html } : p)),
      },
    }));
  }, []);

  // Real web plagiarism scan for Plagiarism Report
  const handleRunRealPlagiarismScan = useCallback(
    async (
      desiredCount?: number,
      overrideDoc?: { title: string; docPages: DocPage[]; totalPages: number }
    ) => {
      const count = Math.max(1, Math.min(12, Math.round(desiredCount ?? targetSourceCount)));
      const current = combinedRef.current.plagiarism;
      const flushedPages = overrideDoc?.docPages ?? getFlushedPlagPages(current.docPages);
      const docTitle = overrideDoc?.title ?? current.metadata.title;
      const totalPages = overrideDoc?.totalPages ?? current.metadata.totalPages;
      const reportKey = `${docTitle.trim().toLowerCase()}::${flushedPages.length}`;
      const eligibleParagraphs = extractEligibleParagraphsFromPages(flushedPages).map(
        (p) => p.text
      );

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
        suggestedSourceQueueRef.current = {
          reportKey,
          candidates: uniquePool.slice(count),
        };

        const matchPhrases: PlagiarismMatchPhrase[] = [];
        primaryCandidates.forEach((cand, idx) => {
          cand.matchedPhrases.forEach((phrase) => {
            matchPhrases.push({ phrase, sourceRank: idx + 1 });
          });
        });

        const { pages: highlightedPages, appliedCount, matchedLocationsBySource } =
          applyRealPlagiarismHighlightsToPages(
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

        setCombined((prev) => ({
          ...prev,
          plagiarism: {
            ...prev.plagiarism,
            matchedSources: nextSources,
            docPages: highlightedPages,
            charts: { ...prev.plagiarism.charts, journalPercent, internetPercent },
          },
        }));
        setPlagSyncVersion((v) => v + 1);
        setPlagiarismNotice(
          `Matched ${nextSources.length} unique websites and highlighted ${appliedCount} passages.`
        );
      } catch (err) {
        setPlagiarismError(
          err instanceof Error ? err.message : 'Unable to complete plagiarism scan.'
        );
      } finally {
        setPlagiarismScanning(false);
      }
    },
    [getFlushedPlagPages, targetSourceCount]
  );

  const handleAddSources = useCallback(
    async (countToAdd: number) => {
      const safeAddCount = Math.max(1, Math.min(10, Math.round(countToAdd || 1)));
      const current = combinedRef.current.plagiarism;
      const flushedPages = getFlushedPlagPages(current.docPages);
      const docTitle = current.metadata.title;
      const reportKey = `${docTitle.trim().toLowerCase()}::${flushedPages.length}`;
      const existingDomains = current.matchedSources.map((s) => s.matchedDomain);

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
          const freshUnique = dedupeSourcesByDomain(
            payload.sources,
            allExcluded,
            stillNeeded + 5
          );
          chosen = [...chosen, ...freshUnique.slice(0, stillNeeded)];
          suggestedSourceQueueRef.current = {
            reportKey,
            candidates: [
              ...suggestedSourceQueueRef.current.candidates,
              ...freshUnique.slice(stillNeeded),
            ],
          };
        }

        if (chosen.length === 0) {
          throw new Error('No additional unique websites were found for this report.');
        }

        const latest = combinedRef.current.plagiarism;
        const startRank = latest.matchedSources.length + 1;
        const newTotalSources = latest.matchedSources.length + chosen.length;
        const newMatchPhrases: PlagiarismMatchPhrase[] = [];
        chosen.forEach((cand, idx) => {
          cand.matchedPhrases.forEach((phrase) => {
            newMatchPhrases.push({ phrase, sourceRank: startRank + idx });
          });
        });

        const { pages: updatedPages, appliedCount, matchedLocationsBySource } =
          applyRealPlagiarismHighlightsToPages(
            flushedPages,
            newMatchPhrases,
            newTotalSources,
            true
          );

        const appendedSources = candidatesToMatchedSources(
          chosen,
          startRank,
          latest.metadata.totalPages,
          matchedLocationsBySource
        );

        setCombined((prev) => {
          const merged = [...prev.plagiarism.matchedSources, ...appendedSources];
          const withSync = applySyncedSources(
            merged,
            prev.plagiarism.syncSourcesToOverall,
            prev.plagiarism
          );
          return {
            ...prev,
            plagiarism: {
              ...withSync,
              docPages: appliedCount > 0 ? updatedPages : prev.plagiarism.docPages,
            },
          };
        });
        if (appliedCount > 0) setPlagSyncVersion((v) => v + 1);
        setPlagiarismNotice(
          `Added ${appendedSources.length} unique website${appendedSources.length === 1 ? '' : 's'}.`
        );
      } catch (err) {
        setPlagiarismError(
          err instanceof Error ? err.message : 'Unable to add another website.'
        );
      } finally {
        setAddingSources(false);
      }
    },
    [getFlushedPlagPages]
  );

  const handleFillSourcesTo = useCallback(
    (targetTotal: number) => {
      const needed = targetTotal - combinedRef.current.plagiarism.matchedSources.length;
      if (needed > 0) void handleAddSources(needed);
    },
    [handleAddSources]
  );

  // Plagiarism toolbar actions
  const handleClearPlagiarismHighlights = useCallback(() => {
    const flushed = getFlushedPlagPages(combinedRef.current.plagiarism.docPages);
    setCombined((prev) => ({
      ...prev,
      plagiarism: {
        ...prev.plagiarism,
        docPages: flushed.map((p) => ({ ...p, html: clearHighlightsInHtml(p.html) })),
      },
    }));
    setPlagSyncVersion((v) => v + 1);
  }, [getFlushedPlagPages]);

  const handlePlagFormatCommand = useCallback(
    (
      command:
        | 'bold'
        | 'italic'
        | 'underline'
        | 'justifyLeft'
        | 'justifyCenter'
        | 'justifyFull'
    ) => {
      plagBodyRef.current?.applyFormatCommand(command);
    },
    []
  );

  const handlePlagApplyHighlight = useCallback(
    (color: HighlightColor) => {
      plagBodyRef.current?.applyHighlightToSelection(color, defaultSourceIndex);
    },
    [defaultSourceIndex]
  );

  const handlePlagApplyBadge = useCallback((num: number) => {
    plagBodyRef.current?.updateSourceBadgeOnSelection(num);
  }, []);

  const handlePlagClearSelection = useCallback(() => {
    plagBodyRef.current?.clearHighlightFromSelection();
  }, []);

  const handlePlagPageBreak = useCallback(() => {
    const breakInfo = plagBodyRef.current?.insertPageBreakAtSelection() ?? null;
    const flushed = getFlushedPlagPages(combinedRef.current.plagiarism.docPages);
    if (breakInfo && breakInfo.pageIndex >= 0 && breakInfo.pageIndex < flushed.length) {
      const { beforeHtml, afterHtml } = splitHtmlAtMarker(
        breakInfo.htmlWithMarker,
        breakInfo.markerId
      );
      const nextPages = [...flushed];
      nextPages.splice(
        breakInfo.pageIndex,
        1,
        { ...flushed[breakInfo.pageIndex], html: beforeHtml },
        { id: makeDocPageId('split'), html: afterHtml }
      );
      setCombined((prev) => ({
        ...prev,
        plagiarism: { ...prev.plagiarism, docPages: nextPages },
      }));
      setActivePlagPageIndex(breakInfo.pageIndex + 1);
      setPlagSyncVersion((v) => v + 1);
      return;
    }
    const insertAt = Math.min(flushed.length, activePlagPageIndex + 1);
    const nextPages = [...flushed];
    nextPages.splice(insertAt, 0, createBlankDocPage());
    setCombined((prev) => ({
      ...prev,
      plagiarism: { ...prev.plagiarism, docPages: nextPages },
    }));
    setActivePlagPageIndex(insertAt);
    setPlagSyncVersion((v) => v + 1);
  }, [activePlagPageIndex, getFlushedPlagPages]);

  const handlePlagAddPage = useCallback(() => {
    const flushed = getFlushedPlagPages(combinedRef.current.plagiarism.docPages);
    const insertAt = Math.min(flushed.length, activePlagPageIndex + 1);
    const nextPages = [...flushed];
    nextPages.splice(insertAt, 0, createBlankDocPage());
    setCombined((prev) => ({
      ...prev,
      plagiarism: { ...prev.plagiarism, docPages: nextPages },
    }));
    setActivePlagPageIndex(insertAt);
    setPlagSyncVersion((v) => v + 1);
  }, [activePlagPageIndex, getFlushedPlagPages]);

  const handlePlagDeletePage = useCallback(() => {
    const flushed = getFlushedPlagPages(combinedRef.current.plagiarism.docPages);
    if (flushed.length <= 1) return;
    const clampedIdx = Math.max(0, Math.min(flushed.length - 1, activePlagPageIndex));
    const nextPages = flushed.filter((_, idx) => idx !== clampedIdx);
    setCombined((prev) => ({
      ...prev,
      plagiarism: { ...prev.plagiarism, docPages: nextPages },
    }));
    setActivePlagPageIndex(Math.max(0, Math.min(nextPages.length - 1, clampedIdx)));
    setPlagSyncVersion((v) => v + 1);
  }, [activePlagPageIndex, getFlushedPlagPages]);

  const handlePlagRecalculate = useCallback(() => {
    const flushed = getFlushedPlagPages(combinedRef.current.plagiarism.docPages);
    const { totalPages, totalWords } = countWordsAndPages(flushed);
    setCombined((prev) => ({
      ...prev,
      plagiarism: {
        ...prev.plagiarism,
        docPages: flushed,
        metadata: { ...prev.plagiarism.metadata, totalPages, totalWords },
      },
    }));
    if (plagRecalcTimerRef.current) window.clearTimeout(plagRecalcTimerRef.current);
    setPlagRecalcNotice(`Updated: ${totalPages}p, ${totalWords}w`);
    plagRecalcTimerRef.current = window.setTimeout(() => setPlagRecalcNotice(null), 2600);
  }, [getFlushedPlagPages]);

  // AI controls & toolbar actions
  const handleChangeAiPercent = useCallback(
    (value: number) => {
      const nextPct = clampAiPercent(value);
      const flushedAi = getFlushedAiPages(combinedRef.current.ai.docPages);
      const { pages: scaledAiPages } = scaleAiHighlightsToPercent(flushedAi, nextPct);

      setCombined((prev) => ({
        ...prev,
        ai: {
          ...prev.ai,
          aiPercent: nextPct,
          docPages: scaledAiPages,
        },
      }));
      setAiSyncVersion((v) => v + 1);
    },
    [getFlushedAiPages]
  );

  const handleAutoDetectAiPassages = useCallback(
    (matchCurrentSlider = true) => {
      const flushed = getFlushedAiPages(combinedRef.current.ai.docPages);
      const target = matchCurrentSlider ? combinedRef.current.ai.aiPercent : undefined;
      const { pages: highlighted, detectedAiPercent, highlightedSentences } =
        autoDetectAiHighlightsOnPages(flushed, target);
      setCombined((prev) => ({
        ...prev,
        ai: {
          ...prev.ai,
          docPages: highlighted,
          aiPercent: matchCurrentSlider ? prev.ai.aiPercent : detectedAiPercent,
        },
      }));
      setAiSyncVersion((v) => v + 1);
      setAiNotice(
        `Highlighted ${highlightedSentences} AI sentence${
          highlightedSentences === 1 ? '' : 's'
        } (References excluded).`
      );
    },
    [getFlushedAiPages]
  );

  const handleSyncAiPercentFromHighlights = useCallback(() => {
    const flushed = getFlushedAiPages(combinedRef.current.ai.docPages);
    const pct = computeAiPercentageFromPages(flushed);
    setCombined((prev) => ({
      ...prev,
      ai: { ...prev.ai, docPages: flushed, aiPercent: pct },
    }));
    setAiNotice(`Synced AI chart to ${pct.toFixed(1)}% from highlights.`);
  }, [getFlushedAiPages]);

  const handleClearAiHighlights = useCallback(() => {
    const flushed = getFlushedAiPages(combinedRef.current.ai.docPages);
    setCombined((prev) => ({
      ...prev,
      ai: {
        ...prev.ai,
        docPages: flushed.map((p) => ({ ...p, html: clearAiHighlightsInHtml(p.html) })),
      },
    }));
    setAiSyncVersion((v) => v + 1);
    setAiNotice('Cleared all cyan AI highlights.');
  }, [getFlushedAiPages]);

  const handleAiFormatCommand = useCallback(
    (
      command:
        | 'bold'
        | 'italic'
        | 'underline'
        | 'justifyLeft'
        | 'justifyCenter'
        | 'justifyFull'
    ) => {
      aiBodyRef.current?.applyFormatCommand(command);
    },
    []
  );

  const handleAiApplyHighlight = useCallback(() => {
    aiBodyRef.current?.applyAiHighlightToSelection();
  }, []);

  const handleAiClearSelection = useCallback(() => {
    aiBodyRef.current?.clearAiHighlightFromSelection();
  }, []);

  const handleAiPageBreak = useCallback(() => {
    const breakInfo = aiBodyRef.current?.insertPageBreakAtSelection() ?? null;
    const flushed = getFlushedAiPages(combinedRef.current.ai.docPages);
    if (breakInfo && breakInfo.pageIndex >= 0 && breakInfo.pageIndex < flushed.length) {
      const { beforeHtml, afterHtml } = splitHtmlAtMarker(
        breakInfo.htmlWithMarker,
        breakInfo.markerId
      );
      const nextPages = [...flushed];
      nextPages.splice(
        breakInfo.pageIndex,
        1,
        { ...flushed[breakInfo.pageIndex], html: beforeHtml },
        { id: makeDocPageId('ai-split'), html: afterHtml }
      );
      setCombined((prev) => ({
        ...prev,
        ai: { ...prev.ai, docPages: nextPages },
      }));
      setActiveAiPageIndex(breakInfo.pageIndex + 1);
      setAiSyncVersion((v) => v + 1);
      return;
    }
    const insertAt = Math.min(flushed.length, activeAiPageIndex + 1);
    const nextPages = [...flushed];
    nextPages.splice(insertAt, 0, createBlankAiDocPage());
    setCombined((prev) => ({
      ...prev,
      ai: { ...prev.ai, docPages: nextPages },
    }));
    setActiveAiPageIndex(insertAt);
    setAiSyncVersion((v) => v + 1);
  }, [activeAiPageIndex, getFlushedAiPages]);

  const handleAiAddPage = useCallback(() => {
    const flushed = getFlushedAiPages(combinedRef.current.ai.docPages);
    const insertAt = Math.min(flushed.length, activeAiPageIndex + 1);
    const nextPages = [...flushed];
    nextPages.splice(insertAt, 0, createBlankAiDocPage());
    setCombined((prev) => ({
      ...prev,
      ai: { ...prev.ai, docPages: nextPages },
    }));
    setActiveAiPageIndex(insertAt);
    setAiSyncVersion((v) => v + 1);
  }, [activeAiPageIndex, getFlushedAiPages]);

  const handleAiDeletePage = useCallback(() => {
    const flushed = getFlushedAiPages(combinedRef.current.ai.docPages);
    if (flushed.length <= 1) return;
    const clampedIdx = Math.max(0, Math.min(flushed.length - 1, activeAiPageIndex));
    const nextPages = flushed.filter((_, idx) => idx !== clampedIdx);
    setCombined((prev) => ({
      ...prev,
      ai: { ...prev.ai, docPages: nextPages },
    }));
    setActiveAiPageIndex(Math.max(0, Math.min(nextPages.length - 1, clampedIdx)));
    setAiSyncVersion((v) => v + 1);
  }, [activeAiPageIndex, getFlushedAiPages]);

  const handleAiRecalculate = useCallback(() => {
    const flushed = getFlushedAiPages(combinedRef.current.ai.docPages);
    const { totalPages, totalSentences, totalWords } = countAiPagesSentencesWords(flushed);
    setCombined((prev) => ({
      ...prev,
      ai: {
        ...prev.ai,
        docPages: flushed,
        metadata: {
          ...prev.ai.metadata,
          totalPages,
          totalSentences,
          totalWords,
        },
      },
    }));
    if (aiRecalcTimerRef.current) window.clearTimeout(aiRecalcTimerRef.current);
    setAiRecalcNotice(`Updated: [${totalPages}, ${totalSentences}, ${totalWords}]`);
    aiRecalcTimerRef.current = window.setTimeout(() => setAiRecalcNotice(null), 2600);
  }, [getFlushedAiPages]);

  // Single Upload -> Populates BOTH Plagiarism & AI Reports with identical ID & Date
  const handleUploadFile = useCallback(
    async (file: File) => {
      setUploadError(null);
      const lowerName = file.name.toLowerCase();
      const isDocx =
        lowerName.endsWith('.docx') ||
        file.type ===
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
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
              : 'No readable text was found inside this .docx file.'
          );
          setUploadLoading(false);
          return;
        }

        // Generate ONE shared Submission ID and ONE shared Date for BOTH reports
        const sharedId = generateSubmissionId();
        const sharedDate = formatTimestamp(new Date());

        const orientation =
          parsed.pageOrientation === 'landscape' ? 'landscape' : 'portrait';
        const initialPlagPages = blocksToDocPages(parsed.blocks).map((p) => ({
          ...p,
          ...(orientation === 'landscape' ? { pageOrientation: 'landscape' as const } : {}),
        }));
        const plagPages = await repaginateDocPagesInBrowser(
          initialPlagPages,
          'drillbit',
          orientation
        );
        const plagCounts = countWordsAndPages(plagPages);
        const plagTotalPages = plagCounts.totalPages;

        const rawAiPages = blocksToAiDocPages(parsed.blocks).map((p) => ({
          ...p,
          ...(parsed.pageOrientation === 'landscape' ? { pageOrientation: 'landscape' as const } : {}),
        }));
        const {
          pages: highlightedAiPages,
          detectedAiPercent,
          highlightedSentences,
        } = autoDetectAiHighlightsOnPages(rawAiPages);
        const aiCounts = countAiPagesSentencesWords(highlightedAiPages);
        const aiTotalPages = Math.max(aiCounts.totalPages, parsed.pageCount);

        suggestedSourceQueueRef.current = { reportKey: '', candidates: [] };
        setPlagiarismError(null);
        setPlagiarismNotice(null);

        setCombined((prev) => ({
          plagiarism: {
            ...prev.plagiarism,
            metadata: {
              ...prev.plagiarism.metadata,
              title: parsed.title,
              authorName: parsed.authorName,
              submissionId: sharedId,
              submissionDate: sharedDate,
              totalWords: parsed.wordCount || plagCounts.totalWords,
              totalPages: plagTotalPages,
              fileName: file.name,
            },
            blocks: parsed.blocks,
            docPages: plagPages,
          },
          ai: {
            ...prev.ai,
            aiPercent: detectedAiPercent,
            metadata: {
              ...prev.ai.metadata,
              title: parsed.title,
              authorName: parsed.authorName,
              submissionId: sharedId,
              submissionDate: sharedDate,
              totalPages: aiTotalPages,
              totalSentences: aiCounts.totalSentences,
              totalWords: parsed.wordCount || aiCounts.totalWords,
              fileName: file.name,
            },
            docPages: highlightedAiPages,
          },
        }));

        setActivePlagPageIndex(0);
        setActiveAiPageIndex(0);
        setPlagSyncVersion((v) => v + 1);
        setAiSyncVersion((v) => v + 1);
        setAiNotice(
          `Synced ${file.name} (ID ${sharedId}) · ${highlightedSentences} AI sentences (${detectedAiPercent.toFixed(1)}%).`
        );

        void handleRunRealPlagiarismScan(targetSourceCount, {
          title: parsed.title,
          docPages: plagPages,
          totalPages: plagTotalPages,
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

  const waitForMountAndPaint = async () => {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => window.setTimeout(resolve, 20)))
    );
  };

  // Export Helper supporting 'both' (downloads 2 PDFs sequentially), 'plagiarism', or 'ai'
  const runPdfExport = useCallback(
    async (mode: 'both' | 'plagiarism' | 'ai') => {
      if (pdfExporting) return;
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }

      const flushedPlag = plagBodyRef.current?.flushAllPagesToState();
      const flushedAi = aiBodyRef.current?.flushAllPagesToState();
      const plagChanged =
        Boolean(flushedPlag) &&
        haveDocPagesChanged(combinedRef.current.plagiarism.docPages, flushedPlag!);
      const aiChanged =
        Boolean(flushedAi) &&
        haveDocPagesChanged(combinedRef.current.ai.docPages, flushedAi!);

      if (plagChanged || aiChanged) {
        setCombined((prev) => ({
          plagiarism:
            plagChanged && flushedPlag
              ? { ...prev.plagiarism, docPages: flushedPlag }
              : prev.plagiarism,
          ai: aiChanged && flushedAi ? { ...prev.ai, docPages: flushedAi } : prev.ai,
        }));
      }

      const { plagiarismFileName, aiFileName } = buildCombinedPdfFileNames(
        combinedRef.current.plagiarism.metadata.authorName
      );
      const sharedId = combinedRef.current.plagiarism.metadata.submissionId;

      setPdfError(null);
      setPdfSuccess(null);
      setPdfExporting(true);
      setPdfProgress(mode === 'both' ? 'Preparing 2 PDFs...' : 'Preparing PDF...');

      const needsMountBoth =
        mode === 'both' ||
        (mode === 'plagiarism' && activeTab === 'ai') ||
        (mode === 'ai' && activeTab === 'plagiarism');

      if (needsMountBoth) {
        setForceMountBoth(true);
        await waitForMountAndPaint();
      }

      try {
        if (mode === 'both' || mode === 'plagiarism') {
          if (!plagiarismContainerRef.current) {
            throw new Error('Plagiarism report pages are not ready to export.');
          }
          const plagResult = await exportReportSheetsToPdf({
            container: plagiarismContainerRef.current,
            fileName: plagiarismFileName,
            onProgress: (current, total) =>
              setPdfProgress(
                mode === 'both'
                  ? `PDF 1/2 (Plag) · Pg ${current}/${total}`
                  : `Plag · Pg ${current}/${total}`
              ),
          });
          await uploadPdfToQrCache(sharedId, plagiarismFileName, plagResult.pdfBlob);
        }

        if (mode === 'both') {
          // Brief pause so the browser triggers the 2nd separate PDF download cleanly
          await new Promise<void>((resolve) => window.setTimeout(resolve, 60));
        }

        if (mode === 'both' || mode === 'ai') {
          if (!aiContainerRef.current) {
            throw new Error('AI report pages are not ready to export.');
          }
          await exportReportSheetsToPdf({
            container: aiContainerRef.current,
            fileName: aiFileName,
            onProgress: (current, total) =>
              setPdfProgress(
                mode === 'both'
                  ? `PDF 2/2 (AI) · Pg ${current}/${total}`
                  : `AI · Pg ${current}/${total}`
              ),
          });
        }

        setPdfSuccess(
          mode === 'both'
            ? `Downloaded 2 PDFs: ${plagiarismFileName} & ${aiFileName}`
            : mode === 'plagiarism'
              ? `Downloaded ${plagiarismFileName}`
              : `Downloaded ${aiFileName}`
        );
      } catch (err) {
        setPdfError(
          err instanceof Error
            ? err.message
            : 'Unable to export PDFs. Please try again.'
        );
      } finally {
        if (needsMountBoth) {
          setForceMountBoth(false);
        }
        setPdfExporting(false);
        setPdfProgress(null);
      }
    },
    [activeTab, pdfExporting, uploadPdfToQrCache]
  );

  const handleWindowDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!dragActive) setDragActive(true);
  };

  const handleWindowDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (e.currentTarget === e.target) setDragActive(false);
  };

  const handleWindowDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleUploadFile(file);
  };

  const showPlagiarismVisible = activeTab === 'plagiarism' || activeTab === 'both';
  const showAiVisible = activeTab === 'ai' || activeTab === 'both';
  const mountPlagiarism = showPlagiarismVisible || forceMountBoth;
  const mountAi = showAiVisible || forceMountBoth;

  const toolbarKind: 'plagiarism' | 'ai' =
    activeTab === 'plagiarism'
      ? 'plagiarism'
      : activeTab === 'ai'
        ? 'ai'
        : activeEditorKind;

  return (
    <div
      className="min-h-screen bg-slate-200/75 text-slate-900"
      data-testid="drillbit-combined-studio"
      onDragOver={handleWindowDragOver}
      onDragLeave={handleWindowDragLeave}
      onDrop={handleWindowDrop}
    >
      {/* Clean 3-Zone Top Bar */}
      <header className="no-print sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-6">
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
          <span className="text-[15.5px] font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            <span style={{ color: '#c81e2b' }}>DrillBit</span> Plagiarism &amp;{' '}
            <span style={{ color: '#0086C9' }}>AI</span>
          </span>
        </div>

        {/* Report Switcher Tabs */}
        <div
          role="tablist"
          aria-label="Combined report view switcher"
          className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100/80 p-0.5 text-xs font-semibold"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'plagiarism'}
            data-testid="combined-tab-plagiarism"
            onClick={() => handleSelectTab('plagiarism')}
            className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'plagiarism'
                ? 'bg-white text-[#c81e2b] shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Plagiarism Report
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'ai'}
            data-testid="combined-tab-ai"
            onClick={() => handleSelectTab('ai')}
            className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'ai'
                ? 'bg-white text-[#0086C9] shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            AI Report
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'both'}
            data-testid="combined-tab-both"
            onClick={() => handleSelectTab('both')}
            className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'both'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Both Reports
          </button>
        </div>

        {/* Primary Dual PDF Download Action */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void runPdfExport('both')}
            disabled={pdfExporting}
            data-testid="header-download-both-pdfs-btn"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-70 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {pdfExporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>
              {pdfExporting
                ? pdfProgress ?? 'Exporting...'
                : 'Download Both PDFs (2)'}
            </span>
          </button>
        </div>
      </header>

      {/* Contextual Formatting Toolbar for Active Report */}
      {toolbarKind === 'plagiarism' ? (
        <WordFormattingToolbar
          drawerOpen={drawerOpen}
          activeBodyPageIndex={activePlagPageIndex}
          bodyPageCount={plagiarism.docPages.length}
          sourceBadgeNumber={defaultSourceIndex}
          maxSourceIndex={Math.max(10, plagiarism.matchedSources.length)}
          recalcNotice={plagRecalcNotice}
          onFormatCommand={handlePlagFormatCommand}
          onApplyHighlight={handlePlagApplyHighlight}
          onChangeSourceBadgeNumber={setDefaultSourceIndex}
          onApplySourceBadgeNumber={handlePlagApplyBadge}
          onClearSelectionHighlight={handlePlagClearSelection}
          onInsertPageBreak={handlePlagPageBreak}
          onAddBlankPage={handlePlagAddPage}
          onDeleteCurrentPage={handlePlagDeletePage}
          onRecalculateCounts={handlePlagRecalculate}
        />
      ) : (
        <AiFormattingToolbar
          drawerOpen={drawerOpen}
          activeBodyPageIndex={activeAiPageIndex}
          bodyPageCount={ai.docPages.length}
          recalcNotice={aiRecalcNotice}
          onFormatCommand={handleAiFormatCommand}
          onApplyAiHighlight={handleAiApplyHighlight}
          onClearSelectionHighlight={handleAiClearSelection}
          onInsertPageBreak={handleAiPageBreak}
          onAddBlankPage={handleAiAddPage}
          onDeleteCurrentPage={handleAiDeletePage}
          onRecalculateCounts={handleAiRecalculate}
        />
      )}

      {/* Unified Collapsible Report Controls Sidebar */}
      <CombinedControlsDrawer
        open={drawerOpen}
        onToggleOpen={() => setDrawerOpen((o) => !o)}
        activeTab={activeTab}
        sharedMetadata={sharedMetadata}
        plagiarismPages={plagiarism.metadata.totalPages}
        plagiarismWords={plagiarism.metadata.totalWords}
        aiPages={ai.metadata.totalPages}
        aiSentences={ai.metadata.totalSentences}
        aiWords={ai.metadata.totalWords}
        charts={plagiarism.charts}
        aiPercent={ai.aiPercent}
        plagiarismToolMode={plagiarismToolMode}
        defaultSourceIndex={defaultSourceIndex}
        aiToolMode={aiToolMode}
        uploadLoading={uploadLoading}
        uploadError={uploadError}
        plagiarismScanning={plagiarismScanning}
        targetSourceCount={targetSourceCount}
        plagiarismNotice={plagiarismNotice}
        plagiarismError={plagiarismError}
        aiNotice={aiNotice}
        pdfExporting={pdfExporting}
        pdfProgress={pdfProgress}
        pdfError={pdfError}
        pdfSuccess={pdfSuccess}
        onUploadFile={handleUploadFile}
        onRegenerateSharedId={handleRegenerateSharedId}
        onRefreshSharedDate={handleRefreshSharedDate}
        onUpdateCharts={updatePlagiarismCharts}
        onChangePlagiarismToolMode={setPlagiarismToolMode}
        onChangeDefaultSourceIndex={setDefaultSourceIndex}
        onChangeTargetSourceCount={setTargetSourceCount}
        onScanRealPlagiarism={handleRunRealPlagiarismScan}
        onClearPlagiarismHighlights={handleClearPlagiarismHighlights}
        onChangeAiPercent={handleChangeAiPercent}
        onSyncAiPercentFromHighlights={handleSyncAiPercentFromHighlights}
        onChangeAiToolMode={setAiToolMode}
        onAutoDetectAiPassages={handleAutoDetectAiPassages}
        onClearAiHighlights={handleClearAiHighlights}
        onDownloadBothPdfs={() => void runPdfExport('both')}
        onDownloadPlagiarismPdf={() => void runPdfExport('plagiarism')}
        onDownloadAiPdf={() => void runPdfExport('ai')}
      />

      {/* Full-Window Drag-and-Drop Overlay */}
      {dragActive && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-6 pointer-events-none">
          <div className="bg-white border-2 border-dashed border-[#1967A3] rounded-xl px-10 py-8 text-center shadow-2xl">
            <p className="text-lg font-bold text-slate-900">
              Drop your .docx or .pdf manuscript here
            </p>
            <p className="text-sm text-slate-600 mt-1">
              Both DrillBit Plagiarism and DrillBit AI reports will be generated with the same Submission ID and Date.
            </p>
          </div>
        </div>
      )}

      {/* Main A4 Reports Viewport */}
      <main
        className={`print-container pt-4 pb-12 px-4 transition-all duration-200 ${
          drawerOpen ? 'lg:pl-[344px]' : 'lg:pl-4'
        }`}
      >
        <div className="flex flex-col items-center gap-10 print:gap-0 overflow-x-auto">
          {/* REPORT 1: Official DrillBit Plagiarism Report */}
          {mountPlagiarism && (
            <div
              className={
                showPlagiarismVisible
                  ? 'w-full flex flex-col items-center'
                  : 'fixed left-0 top-0 -z-50 pointer-events-none'
              }
              aria-hidden={!showPlagiarismVisible}
              onMouseDown={() => setActiveEditorKind('plagiarism')}
            >
              {activeTab === 'both' && (
                <div className="no-print w-[210mm] mb-3 flex items-center justify-between px-3 py-2 rounded-lg bg-white border border-slate-300/90 text-xs">
                  <span className="font-bold text-[#c81e2b]">
                    PDF 1 · DrillBit Plagiarism Report
                  </span>
                  <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                    ID {sharedMetadata.submissionId} · {sharedMetadata.submissionDate}
                  </span>
                </div>
              )}

              <div
                ref={plagiarismContainerRef}
                data-testid="combined-plagiarism-container"
                className="flex flex-col items-center gap-8 print:gap-0"
              >
                <Page1Summary
                  metadata={plagiarism.metadata}
                  charts={plagiarism.charts}
                  excludeSettings={plagiarism.excludeSettings}
                  databaseSettings={plagiarism.databaseSettings}
                  onUpdateMetadata={updatePlagiarismMetadata}
                  onUpdateCharts={updatePlagiarismCharts}
                  onUpdateExclude={updatePlagiarismExclude}
                  onUpdateDatabase={updatePlagiarismDatabase}
                />

                <Page2Sources
                  metadata={plagiarism.metadata}
                  overallSimilarity={overallSimilarity}
                  sources={plagiarism.matchedSources}
                  syncSourcesToOverall={plagiarism.syncSourcesToOverall}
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

                <DocumentBodyPages
                  ref={plagBodyRef}
                  pages={plagiarism.docPages}
                  syncVersion={plagSyncVersion}
                  activePageIndex={activePlagPageIndex}
                  toolMode={plagiarismToolMode}
                  defaultSourceIndex={defaultSourceIndex}
                  maxSourceIndex={Math.max(10, plagiarism.matchedSources.length)}
                  onSelectActivePage={(idx) => {
                    setActivePlagPageIndex(idx);
                    setActiveEditorKind('plagiarism');
                  }}
                  onCommitPageHtml={handleCommitPlagPageHtml}
                />
              </div>
            </div>
          )}

          {/* REPORT 2: Official DrillBit AI Content Detection Report */}
          {mountAi && (
            <div
              className={
                showAiVisible
                  ? 'w-full flex flex-col items-center'
                  : 'fixed left-0 top-0 -z-50 pointer-events-none'
              }
              aria-hidden={!showAiVisible}
              onMouseDown={() => setActiveEditorKind('ai')}
            >
              {activeTab === 'both' && (
                <div className="no-print w-[210mm] mb-3 flex items-center justify-between px-3 py-2 rounded-lg bg-white border border-slate-300/90 text-xs">
                  <span className="font-bold text-[#0086C9]">
                    PDF 2 · DrillBit AI Content Detection Report
                  </span>
                  <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                    ID {sharedMetadata.submissionId} · {sharedMetadata.submissionDate}
                  </span>
                </div>
              )}

              <div
                ref={aiContainerRef}
                data-testid="combined-ai-container"
                className="flex flex-col items-center gap-8 print:gap-0"
              >
                <AiPage1Summary
                  metadata={ai.metadata}
                  aiPercent={ai.aiPercent}
                  onUpdateMetadata={updateAiMetadata}
                  onChangeAiPercent={handleChangeAiPercent}
                />

                <AiDocumentBodyPages
                  ref={aiBodyRef}
                  pages={ai.docPages}
                  syncVersion={aiSyncVersion}
                  activePageIndex={activeAiPageIndex}
                  toolMode={aiToolMode}
                  onSelectActivePage={(idx) => {
                    setActiveAiPageIndex(idx);
                    setActiveEditorKind('ai');
                  }}
                  onCommitPageHtml={handleCommitAiPageHtml}
                />
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
