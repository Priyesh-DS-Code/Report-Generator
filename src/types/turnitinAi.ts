import type { DocBlock, DocPage } from './report';

export type TurnitinAiHighlightKind = 'ai-only' | 'ai-paraphrased';

export type TurnitinAiToolMode = 'select' | 'ai-only' | 'ai-paraphrased' | 'eraser';

export interface TurnitinAiMetadata {
  coverKicker: string;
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

export interface TurnitinAiDetectionStats {
  aiOnlyPercent: number;
  aiOnlyGroupCount: number;
  aiParaphrasedPercent: number;
  aiParaphrasedGroupCount: number;
  maskBelowTwenty: boolean;
}

export interface TurnitinAiReportState {
  metadata: TurnitinAiMetadata;
  detection: TurnitinAiDetectionStats;
  disclaimerText: string;
  blocks: DocBlock[];
  docPages: DocPage[];
}
