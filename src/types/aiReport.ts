import type { DocPage } from './report';

export interface AiReportMetadata {
  authorName: string;
  title: string;
  submissionId: string;
  submittedBy: string;
  submissionDate: string;
  totalPages: number;
  totalSentences: number;
  totalWords: number;
  documentType: string;
  language: string;
  fileName: string;
}

export type AiHighlightToolMode = 'select' | 'ai' | 'eraser';

export interface AiReportState {
  metadata: AiReportMetadata;
  aiPercent: number;
  docPages: DocPage[];
}
