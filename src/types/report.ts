export type HighlightColor = 'pink' | 'gray' | 'rose' | 'blue';

export type HighlightToolMode = 'select' | 'pink' | 'gray' | 'rose' | 'blue' | 'eraser';

export interface ReportMetadata {
  authorName: string;
  title: string;
  submissionId: string;
  submittedBy: string;
  submissionDate: string;
  totalPages: number;
  totalWords: number;
  documentType: string;
  fileName: string;
}

export interface ChartStats {
  journalPercent: number;
  internetPercent: number;
  wordsLt14Percent: number;
  refBibPercent: number;
}

export type ExcludeToggle = 'Excluded' | 'Not Excluded';
export type YesNoToggle = 'Yes' | 'No';

export interface ExcludeSettings {
  quotes: ExcludeToggle;
  referencesBibliography: ExcludeToggle;
  sourceExcludedLt14Words: ExcludeToggle;
  excludedSourcePercent: number;
  excludedPhrases: ExcludeToggle;
}

export interface DatabaseSettings {
  language: string;
  studentPapers: YesNoToggle;
  journalsAndPublishers: YesNoToggle;
  internetOrWeb: YesNoToggle;
  institutionRepository: YesNoToggle;
}

export type MatchedSourceType = string;

export interface MatchedSource {
  id: string;
  similarityPercent: number;
  matchedDomain: string;
  location: string;
  sourceType: MatchedSourceType;
  sourceUrl?: string;
  sourceTitle?: string;
  matchedExcerpt?: string;
}

export interface TextSegment {
  id: string;
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  highlightColor?: HighlightColor | null;
  sourceIndex?: number | null;
}

export interface ParagraphBlock {
  id: string;
  type: 'paragraph';
  segments: TextSegment[];
  align?: 'left' | 'center' | 'right' | 'justify';
}

export interface HeadingBlock {
  id: string;
  type: 'heading';
  level: 1 | 2 | 3;
  segments: TextSegment[];
  align?: 'left' | 'center';
}

export interface TableBlock {
  id: string;
  type: 'table';
  rows: string[][];
  caption?: string;
}

export interface ImageBlock {
  id: string;
  type: 'image';
  src: string;
  alt: string;
  caption?: string;
  widthPercent?: number;
}

export type DocBlock = ParagraphBlock | HeadingBlock | TableBlock | ImageBlock;

export interface DocPage {
  id: string;
  html: string;
  pageOrientation?: 'portrait' | 'landscape';
}

export interface GradeInfo {
  grade: 'A' | 'B' | 'C' | 'D';
  label: string;
  range: string;
  colorHex: string;
  bgHex: string;
  borderHex: string;
}

export interface ReportState {
  metadata: ReportMetadata;
  charts: ChartStats;
  excludeSettings: ExcludeSettings;
  databaseSettings: DatabaseSettings;
  matchedSources: MatchedSource[];
  syncSourcesToOverall: boolean;
  blocks: DocBlock[];
  docPages: DocPage[];
}
