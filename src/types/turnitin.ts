import type { DocBlock, DocPage } from './report';

export type TurnitinSourceCategory = 'Internet' | 'Publication' | 'Submitted works';

export type TurnitinToolMode = 'select' | 'highlight' | 'eraser';

export interface TurnitinMetadata {
  documentTitle: string;
  folderName: string;
  assignmentName: string;
  institutionName: string;
  submissionId: string;
  submissionDate: string;
  downloadDate: string;
  fileName: string;
  fileSize: string;
  totalPages: number;
  totalWords: number;
  totalCharacters: number;
}

export interface TurnitinFilters {
  excludeBibliography: boolean;
  excludeQuotedText: boolean;
  excludeCitedText: boolean;
  excludeSmallMatches: boolean;
  smallMatchesWords: number;
}

export interface TurnitinMatchGroups {
  notCitedOrQuotedCount: number;
  notCitedOrQuotedPercent: number;
  missingQuotationsCount: number;
  missingQuotationsPercent: number;
  missingCitationCount: number;
  missingCitationPercent: number;
  citedAndQuotedCount: number;
  citedAndQuotedPercent: number;
}

export interface TurnitinSourceBreakdown {
  overallSimilarityPercent: number;
  internetPercent: number;
  publicationsPercent: number;
  submittedWorksPercent: number;
}

export interface TurnitinIntegrityFlags {
  flagCount: number;
  summaryText: string;
}

export interface TurnitinMatchedSource {
  id: string;
  rank: number;
  category: TurnitinSourceCategory;
  name: string;
  similarityPercent: number; // 0..100, e.g. 0.5 renders as "<1%"
  sourceUrl?: string;
  sourceTitle?: string;
  matchedExcerpt?: string;
}

export interface TurnitinReportState {
  metadata: TurnitinMetadata;
  filters: TurnitinFilters;
  matchGroups: TurnitinMatchGroups;
  breakdown: TurnitinSourceBreakdown;
  integrityFlags: TurnitinIntegrityFlags;
  sources: TurnitinMatchedSource[];
  syncSourcesToOverall: boolean;
  blocks: DocBlock[];
  docPages: DocPage[];
}
