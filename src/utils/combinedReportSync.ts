import type { ReportMetadata, ReportState } from '../types/report';
import type { AiReportMetadata, AiReportState } from '../types/aiReport';
import { createInitialReportState } from '../data/sampleDocument';
import { formatTimestamp, generateSubmissionId } from './reportMath';
import {
  autoDetectAiHighlightsOnPages,
  blocksToAiDocPages,
  buildAiPdfFileName,
  countAiPagesSentencesWords,
} from './aiReportEngine';
import { buildPdfFileName } from './pdfExport';

export interface SharedSubmissionMetadata {
  authorName: string;
  title: string;
  submissionId: string;
  submittedBy: string;
  submissionDate: string;
  documentType: string;
  language: string;
  fileName: string;
}

export interface CombinedReportState {
  plagiarism: ReportState;
  ai: AiReportState;
}

/**
 * Extracts the canonical shared fields from the Plagiarism & AI pair.
 */
export function getSharedMetadata(state: CombinedReportState): SharedSubmissionMetadata {
  return {
    authorName: state.plagiarism.metadata.authorName,
    title: state.plagiarism.metadata.title,
    submissionId: state.plagiarism.metadata.submissionId,
    submittedBy: state.plagiarism.metadata.submittedBy,
    submissionDate: state.plagiarism.metadata.submissionDate,
    documentType: state.plagiarism.metadata.documentType,
    language: state.ai.metadata.language || state.plagiarism.databaseSettings.language || 'English',
    fileName: state.plagiarism.metadata.fileName,
  };
}

/**
 * Initializes both DrillBit Plagiarism and DrillBit AI from the same manuscript
 * with a guaranteed identical Submission ID, Submission Date, Author Name, Title,
 * Submitted By, Document type, and Language.
 */
export function createInitialCombinedState(
  rng: () => number = Math.random,
  now: Date = new Date()
): CombinedReportState {
  const sharedId = generateSubmissionId(rng);
  const sharedDate = formatTimestamp(now);

  const basePlagiarism = createInitialReportState();
  const plagiarism: ReportState = {
    ...basePlagiarism,
    metadata: {
      ...basePlagiarism.metadata,
      submissionId: sharedId,
      submissionDate: sharedDate,
    },
  };

  const rawAiPages = blocksToAiDocPages(plagiarism.blocks);
  const { pages: highlightedAiPages } = autoDetectAiHighlightsOnPages(rawAiPages, 18);
  const aiCounts = countAiPagesSentencesWords(highlightedAiPages);

  const ai: AiReportState = {
    metadata: {
      authorName: plagiarism.metadata.authorName,
      title: plagiarism.metadata.title,
      submissionId: sharedId,
      submittedBy: plagiarism.metadata.submittedBy,
      submissionDate: sharedDate,
      totalPages: plagiarism.metadata.totalPages || aiCounts.totalPages,
      totalSentences: aiCounts.totalSentences,
      totalWords: plagiarism.metadata.totalWords || aiCounts.totalWords,
      documentType: plagiarism.metadata.documentType,
      language: plagiarism.databaseSettings.language || 'English',
      fileName: plagiarism.metadata.fileName,
    },
    aiPercent: 18,
    docPages: highlightedAiPages,
  };

  return { plagiarism, ai };
}

/**
 * Synchronizes any shared metadata fields edited on EITHER report across BOTH reports
 * so Submission ID, Submission Date, Author, Title, Submitted By, Document type, and Language
 * always remain 100% identical.
 */
export function applySharedMetadataPatch(
  state: CombinedReportState,
  patch: Partial<SharedSubmissionMetadata>
): CombinedReportState {
  const nextPlagiarismMeta: ReportMetadata = {
    ...state.plagiarism.metadata,
    ...(patch.authorName !== undefined ? { authorName: patch.authorName } : {}),
    ...(patch.title !== undefined ? { title: patch.title } : {}),
    ...(patch.submissionId !== undefined ? { submissionId: patch.submissionId } : {}),
    ...(patch.submittedBy !== undefined ? { submittedBy: patch.submittedBy } : {}),
    ...(patch.submissionDate !== undefined ? { submissionDate: patch.submissionDate } : {}),
    ...(patch.documentType !== undefined ? { documentType: patch.documentType } : {}),
    ...(patch.fileName !== undefined ? { fileName: patch.fileName } : {}),
  };

  const nextAiMeta: AiReportMetadata = {
    ...state.ai.metadata,
    ...(patch.authorName !== undefined ? { authorName: patch.authorName } : {}),
    ...(patch.title !== undefined ? { title: patch.title } : {}),
    ...(patch.submissionId !== undefined ? { submissionId: patch.submissionId } : {}),
    ...(patch.submittedBy !== undefined ? { submittedBy: patch.submittedBy } : {}),
    ...(patch.submissionDate !== undefined ? { submissionDate: patch.submissionDate } : {}),
    ...(patch.documentType !== undefined ? { documentType: patch.documentType } : {}),
    ...(patch.language !== undefined ? { language: patch.language } : {}),
    ...(patch.fileName !== undefined ? { fileName: patch.fileName } : {}),
  };

  return {
    plagiarism: {
      ...state.plagiarism,
      metadata: nextPlagiarismMeta,
      databaseSettings:
        patch.language !== undefined
          ? { ...state.plagiarism.databaseSettings, language: patch.language }
          : state.plagiarism.databaseSettings,
    },
    ai: {
      ...state.ai,
      metadata: nextAiMeta,
    },
  };
}

/**
 * Regenerates one shared 7-digit Submission ID and applies it identically to both reports.
 */
export function regenerateSharedSubmissionId(
  state: CombinedReportState,
  rng: () => number = Math.random
): CombinedReportState {
  return applySharedMetadataPatch(state, {
    submissionId: generateSubmissionId(rng),
  });
}

/**
 * Stamps one exact current Submission Date (`YYYY-MM-DD HH:MM:SS`) identically onto both reports.
 */
export function refreshSharedSubmissionDate(
  state: CombinedReportState,
  now: Date = new Date()
): CombinedReportState {
  return applySharedMetadataPatch(state, {
    submissionDate: formatTimestamp(now),
  });
}

/**
 * Returns the pair of official PDF filenames downloaded for the combined studio.
 */
export function buildCombinedPdfFileNames(authorName: string): {
  plagiarismFileName: string;
  aiFileName: string;
} {
  return {
    plagiarismFileName: buildPdfFileName(authorName),
    aiFileName: buildAiPdfFileName(authorName),
  };
}
