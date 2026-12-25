import type { DocPage } from '../types/report';
import type {
  TurnitinMatchedSource,
  TurnitinSourceBreakdown,
  TurnitinSourceCategory,
} from '../types/turnitin';
import { countWordsFromHtml, escapeHtml } from './docPageEditor';
import {
  HTML_LEAF_BLOCK_REGEX,
  htmlFragmentContainsReferenceBoundary,
  isNonHighlightableParagraph,
  isReferenceSectionBoundaryText,
} from './highlightEngine';
import { findPhraseOffsetInText, type PlagiarismMatchPhrase } from './plagiarismMatcher';
import {
  allocateWordQuotasByBucket,
  groupItemsIntoPageSectionBuckets,
  isSectionHeadingBlock,
} from './highlightDistribution';

export interface TurnitinColorMeta {
  slot: number; // 1..10
  highlightClass: string;
  pillClass: string;
  pillHex: string;
  tagBgHex: string;
  tagTextHex: string;
  highlightBgHex: string;
  label: string;
}

export const TURNITIN_SOURCE_PALETTE: TurnitinColorMeta[] = [
  {
    slot: 1,
    highlightClass: 'turnitin-hl-c1',
    pillClass: 'turnitin-pill-c1',
    pillHex: '#cb1476',
    tagBgHex: '#fedce7',
    tagTextHex: '#191919',
    highlightBgHex: '#f6a7bb',
    label: 'Crimson',
  },
  {
    slot: 2,
    highlightClass: 'turnitin-hl-c2',
    pillClass: 'turnitin-pill-c2',
    pillHex: '#225ec6',
    tagBgHex: '#d6e5fb',
    tagTextHex: '#191919',
    highlightBgHex: '#bfd6f6',
    label: 'Royal Blue',
  },
  {
    slot: 3,
    highlightClass: 'turnitin-hl-c3',
    pillClass: 'turnitin-pill-c3',
    pillHex: '#007546',
    tagBgHex: '#c1ecdf',
    tagTextHex: '#191919',
    highlightBgHex: '#b3e6d6',
    label: 'Forest Green',
  },
  {
    slot: 4,
    highlightClass: 'turnitin-hl-c4',
    pillClass: 'turnitin-pill-c4',
    pillHex: '#7533e7',
    tagBgHex: '#ecdffe',
    tagTextHex: '#191919',
    highlightBgHex: '#dcc6fc',
    label: 'Purple',
  },
];

export function getTurnitinColorMeta(sourceRankOneBased: number): TurnitinColorMeta {
  const zeroIdx = Math.max(0, Math.round(sourceRankOneBased) - 1);
  return TURNITIN_SOURCE_PALETTE[zeroIdx % TURNITIN_SOURCE_PALETTE.length];
}

export const TURNITIN_BODY_HIGHLIGHT_PALETTE: TurnitinColorMeta[] = [
  {
    slot: 1,
    highlightClass: 'turnitin-hl-c1',
    pillClass: 'turnitin-pill-c1',
    pillHex: '#c93135',
    tagBgHex: '#f0d4d6',
    tagTextHex: '#191919',
    highlightBgHex: '#f0d4d6',
    label: 'Red',
  },
  {
    slot: 2,
    highlightClass: 'turnitin-hl-c2',
    pillClass: 'turnitin-pill-c2',
    pillHex: '#2974b5',
    tagBgHex: '#cfe1f2',
    tagTextHex: '#191919',
    highlightBgHex: '#cfe1f2',
    label: 'Blue',
  },
  {
    slot: 3,
    highlightClass: 'turnitin-hl-c3',
    pillClass: 'turnitin-pill-c3',
    pillHex: '#2c8a43',
    tagBgHex: '#cfe6d2',
    tagTextHex: '#191919',
    highlightBgHex: '#cfe6d2',
    label: 'Green',
  },
  {
    slot: 4,
    highlightClass: 'turnitin-hl-c4',
    pillClass: 'turnitin-pill-c4',
    pillHex: '#96349e',
    tagBgHex: '#ebd7ef',
    tagTextHex: '#191919',
    highlightBgHex: '#ebd7ef',
    label: 'Purple',
  },
];

export function getTurnitinBodyHighlightMeta(sourceRankOneBased: number): TurnitinColorMeta {
  const zeroIdx = Math.max(0, Math.round(sourceRankOneBased) - 1);
  return TURNITIN_BODY_HIGHLIGHT_PALETTE[zeroIdx % TURNITIN_BODY_HIGHLIGHT_PALETTE.length];
}

/**
 * Generates an authentic Turnitin submission ID in the format `trn:oid:::XXXXX:XXXXXXXX`.
 */
export function generateTurnitinSubmissionId(rng: () => number = Math.random): string {
  const orgNum = Math.floor(10000 + rng() * 90000);
  const docNum = Math.floor(10000000 + rng() * 90000000);
  return `trn:oid:::${orgNum}:${docNum}`;
}

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

/**
 * Formats a Date in exact Turnitin style: `Apr 28, 2025, 10:30 AM GMT+5:30`
 */
export function formatTurnitinTimestamp(date: Date = new Date()): string {
  const month = SHORT_MONTHS[date.getMonth()] ?? 'Jan';
  const day = date.getDate();
  const year = date.getFullYear();

  const hours24 = date.getHours();
  const ampm = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 || 12;
  const mins = String(date.getMinutes()).padStart(2, '0');

  const offsetMinsTotal = -date.getTimezoneOffset();
  const sign = offsetMinsTotal >= 0 ? '+' : '-';
  const absMins = Math.abs(offsetMinsTotal);
  const offH = Math.floor(absMins / 60);
  const offM = String(absMins % 60).padStart(2, '0');
  const gmtStr = absMins === 0 ? 'GMT' : `GMT${sign}${offH}:${offM}`;

  return `${month} ${day}, ${year}, ${hours12}:${mins} ${ampm} ${gmtStr}`;
}

export function formatFileSizeLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '114.1 KB';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function formatTurnitinSourcePercent(percent: number): string {
  const safe = Math.max(0, Math.min(100, Number(percent) || 0));
  if (safe === 0) return '0%';
  if (safe < 1) return '<1%';
  return `${Math.round(safe)}%`;
}

export function parseTurnitinSourcePercentInput(raw: string): number {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return 0;
  if (trimmed.includes('<')) return 0.5;
  const numeric = Number(trimmed.replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(numeric)) return 0;
  if (numeric > 0 && numeric < 1) return 0.5;
  return Math.max(0, Math.min(100, Math.round(numeric)));
}

export function mapSourceTypeToTurnitinCategory(rawType: string): TurnitinSourceCategory {
  const lower = String(rawType || '').toLowerCase();
  if (lower.includes('pub') || lower.includes('journal')) return 'Publication';
  if (lower.includes('submit') || lower.includes('student') || lower.includes('paper')) {
    return 'Submitted works';
  }
  return 'Internet';
}

/**
 * Computes Overall Similarity and per-category percentages from Turnitin Top Sources.
 */
export function syncTurnitinSourcesToBreakdown(
  sources: TurnitinMatchedSource[]
): TurnitinSourceBreakdown {
  let internetSum = 0;
  let pubSum = 0;
  let submittedSum = 0;

  for (const s of sources) {
    const val = Math.max(0, Number(s.similarityPercent) || 0);
    const contrib = val > 0 && val < 1 ? 0.5 : val;
    if (s.category === 'Internet') internetSum += contrib;
    else if (s.category === 'Publication') pubSum += contrib;
    else submittedSum += contrib;
  }

  const clampInt = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
  const internetPercent = clampInt(internetSum);
  const publicationsPercent = clampInt(pubSum);
  const submittedWorksPercent = clampInt(submittedSum);
  const totalRaw = internetSum + pubSum + submittedSum;
  const overallSimilarityPercent =
    totalRaw > 0 ? Math.max(1, Math.min(100, Math.round(totalRaw))) : 0;

  return {
    overallSimilarityPercent,
    internetPercent,
    publicationsPercent,
    submittedWorksPercent,
  };
}

export function buildTurnitinPdfFileName(fileName: string, submissionId: string): string {
  const base = String(fileName || '')
    .replace(/\.(docx|pdf)$/i, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  const safeId = String(submissionId || '').replace(/[^a-zA-Z0-9]/g, '').slice(-8);
  if (base) return `turnitin_report_${base}.pdf`;
  return `turnitin_report_${safeId || 'submission'}.pdf`;
}

function stripTurnitinHtmlToPlainSingleLine(html: string): string {
  return html
    .replace(/<span[^>]*class="[^"]*turnitin-gutter-anchor[^"]*"[^>]*>[\s\S]*?<\/span>/gi, '')
    .replace(/<sup[^>]*class="[^"]*source-sup[^"]*"[^>]*>[\s\S]*?<\/sup>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#39;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Removes all Turnitin highlight spans and left-margin gutter badge anchors from HTML
 * without altering the underlying prose.
 */
export function clearTurnitinHighlightsInHtml(html: string): string {
  let next = html
    .replace(
      /<span[^>]*class="[^"]*turnitin-gutter-anchor[^"]*"[^>]*>(?:<span[^>]*>[\s\S]*?<\/span>|[\s\S])*?<\/span>/gi,
      ''
    )
    .replace(/<sup[^>]*class="[^"]*source-sup[^"]*"[^>]*>[\s\S]*?<\/sup>/gi, '');

  // Unwrap turnitin-hl and turnitin-hl-head spans iteratively in case any nested spans exist
  for (let pass = 0; pass < 4; pass++) {
    const prev = next;
    next = next
      .replace(/<span[^>]*class="[^"]*turnitin-hl-head[^"]*"[^>]*>([\s\S]*?)<\/span>/gi, '$1')
      .replace(/<span[^>]*data-turnitin-hl="true"[^>]*>([\s\S]*?)<\/span>/gi, '$1')
      .replace(/<span[^>]*data-highlight-span="true"[^>]*>([\s\S]*?)<\/span>/gi, '$1');
    if (next === prev) break;
  }
  return next;
}

function findMatchingClosingSpanEnd(html: string, contentStart: number): { contentEnd: number; fullEnd: number } | null {
  const tagRe = /<\/?span\b[^>]*>/gi;
  tagRe.lastIndex = contentStart;
  let depth = 1;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(html)) !== null) {
    if (m[0].startsWith('</')) {
      depth -= 1;
      if (depth === 0) {
        return { contentEnd: m.index, fullEnd: m.index + m[0].length };
      }
    } else {
      depth += 1;
    }
  }
  return null;
}

function stripTurnitinLeadingBadgeFromInnerHtml(innerHtml: string): string {
  const withoutAnchor = innerHtml
    .replace(
      /<span[^>]*class="[^"]*turnitin-gutter-anchor[^"]*"[^>]*>(?:<span[^>]*>[\s\S]*?<\/span>|[\s\S])*?<\/span>/gi,
      ''
    )
    .replace(/<sup[^>]*class="[^"]*source-sup[^"]*"[^>]*>[\s\S]*?<\/sup>/gi, '');
  // Unwrap turnitin-hl-head so the merged trailing text flows seamlessly inline
  return withoutAnchor.replace(
    /<span[^>]*class="[^"]*turnitin-hl-head[^"]*"[^>]*>([\s\S]*?)<\/span>/gi,
    '$1'
  );
}

/**
 * Merges consecutive Turnitin highlight spans that share the exact same `data-source-index`
 * and are separated only by whitespace (e.g. a single space `" "` or `&nbsp;`), keeping a
 * single `[N]` gutter badge and continuous highlight background with no split seam.
 */
export function mergeAdjacentSameSourceTurnitinSpansInHtml(html: string): string {
  if (!html || !html.includes('data-turnitin-hl="true"')) return html;

  const openSpanRe = /<span\b[^>]*data-turnitin-hl="true"[^>]*>/gi;
  const leadingSpanAtRe = /^<span\b[^>]*data-turnitin-hl="true"[^>]*>/i;
  const sourceIndexAttrRe = /data-source-index="(\d+)"/i;
  const whitespaceOnlyGapRe = /^(?:\s|&nbsp;)*$/i;

  let cursor = 0;
  let out = '';
  let changed = false;

  while (cursor < html.length) {
    openSpanRe.lastIndex = cursor;
    const match = openSpanRe.exec(html);
    if (!match) {
      out += html.slice(cursor);
      break;
    }

    const firstStart = match.index;
    const firstOpenTag = match[0];
    const firstBounds = findMatchingClosingSpanEnd(html, firstStart + firstOpenTag.length);
    if (!firstBounds) {
      out += html.slice(cursor);
      break;
    }

    const firstRankMatch = firstOpenTag.match(sourceIndexAttrRe);
    const firstRank = firstRankMatch ? Number(firstRankMatch[1]) : NaN;
    let combinedInner = html.slice(firstStart + firstOpenTag.length, firstBounds.contentEnd);
    let scanPos = firstBounds.fullEnd;

    if (Number.isFinite(firstRank)) {
      while (scanPos < html.length) {
        const nextOpenRel = html.slice(scanPos).search(/<span\b[^>]*data-turnitin-hl="true"[^>]*>/i);
        if (nextOpenRel === -1) break;
        const gap = html.slice(scanPos, scanPos + nextOpenRel);
        if (!whitespaceOnlyGapRe.test(gap)) break;

        const nextStart = scanPos + nextOpenRel;
        const nextOpenMatch = html.slice(nextStart).match(leadingSpanAtRe);
        if (!nextOpenMatch) break;
        const nextOpenTag = nextOpenMatch[0];
        const nextRankMatch = nextOpenTag.match(sourceIndexAttrRe);
        const nextRank = nextRankMatch ? Number(nextRankMatch[1]) : NaN;
        if (nextRank !== firstRank) break;

        const nextBounds = findMatchingClosingSpanEnd(html, nextStart + nextOpenTag.length);
        if (!nextBounds) break;

        const nextInner = html.slice(nextStart + nextOpenTag.length, nextBounds.contentEnd);
        combinedInner += `${gap}${stripTurnitinLeadingBadgeFromInnerHtml(nextInner)}`;
        scanPos = nextBounds.fullEnd;
        changed = true;
      }
    }

    out += html.slice(cursor, firstStart);
    out += `${firstOpenTag}${combinedInner}</span>`;
    cursor = scanPos;
  }

  return changed ? out : html;
}

/**
 * Strips all Turnitin highlight spans and gutter badges starting from the first
 * References / Bibliography heading (or inline boundary) through the end of the document.
 */
export function stripTurnitinHighlightsInReferencesAndBelow(pages: DocPage[]): {
  pages: DocPage[];
  stripped: boolean;
} {
  let inReferencesSection = false;
  let stripped = false;
  const leafRegex = new RegExp(HTML_LEAF_BLOCK_REGEX.source, 'gi');

  const nextPages = pages.map((page) => {
    if (inReferencesSection) {
      const cleaned = clearTurnitinHighlightsInHtml(page.html);
      if (cleaned !== page.html) stripped = true;
      return cleaned === page.html ? page : { ...page, html: cleaned };
    }

    const updatedHtml = page.html.replace(
      leafRegex,
      (fullMatch, _openTag: string, _tagName: string, innerHtml: string) => {
        if (!inReferencesSection && htmlFragmentContainsReferenceBoundary(innerHtml)) {
          inReferencesSection = true;
        }
        if (inReferencesSection) {
          const cleaned = clearTurnitinHighlightsInHtml(fullMatch);
          if (cleaned !== fullMatch) stripped = true;
          return cleaned;
        }
        return fullMatch;
      }
    );

    return updatedHtml === page.html ? page : { ...page, html: updatedHtml };
  });

  return { pages: nextPages, stripped };
}

/**
 * Counts words and characters across Turnitin document body pages (excluding gutter badges)
 * and includes front overview pages (Cover + Overview + Top Sources).
 */
export function countTurnitinDocumentMetrics(
  pages: DocPage[],
  overviewPageCount = 3
): {
  totalPages: number;
  totalWords: number;
  totalCharacters: number;
} {
  let totalWords = 0;
  let totalCharacters = 0;

  for (const page of pages) {
    const cleaned = clearTurnitinHighlightsInHtml(page.html);
    totalWords += countWordsFromHtml(cleaned);
    const plain = stripTurnitinHtmlToPlainSingleLine(cleaned);
    totalCharacters += plain.length;
  }

  return {
    totalPages: Math.max(1, pages.length) + Math.max(0, overviewPageCount),
    totalWords,
    totalCharacters,
  };
}

/**
 * Counts currently highlighted words inside Turnitin body pages.
 * Handles nested `<span class="turnitin-hl-head">` and `<span class="turnitin-gutter-anchor">` tags.
 */
export function countTurnitinHighlightedWords(pages: DocPage[]): number {
  let count = 0;
  const openRe = /<span[^>]*data-turnitin-hl="true"[^>]*>/gi;
  const tagRe = /<\/?span\b[^>]*>/gi;

  for (const page of pages) {
    const html = page.html;
    openRe.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = openRe.exec(html)) !== null) {
      const contentStart = match.index + match[0].length;
      let depth = 1;
      let contentEnd = html.length;
      tagRe.lastIndex = contentStart;
      let tagMatch: RegExpExecArray | null;
      while ((tagMatch = tagRe.exec(html)) !== null) {
        if (tagMatch[0].startsWith('</')) {
          depth -= 1;
          if (depth === 0) {
            contentEnd = tagMatch.index;
            openRe.lastIndex = tagMatch.index + tagMatch[0].length;
            break;
          }
        } else {
          depth += 1;
        }
      }
      const rawInner = html.slice(contentStart, contentEnd);
      const innerWithoutGutter = rawInner.replace(
        /<span[^>]*class="[^"]*turnitin-gutter-anchor[^"]*"[^>]*>(?:<span[^>]*>[\s\S]*?<\/span>|[\s\S])*?<\/span>/gi,
        ''
      );
      count += countWordsFromHtml(innerWithoutGutter);
    }
  }
  return count;
}

export function buildTurnitinHighlightMarkup(
  text: string,
  sourceRank: number
): string {
  const safeRank = Math.max(1, Math.min(99, Math.round(sourceRank) || 1));
  const meta = getTurnitinBodyHighlightMeta(safeRank);
  const anchorHtml = `<span class="turnitin-gutter-anchor" contenteditable="false" data-source-index="${safeRank}"><span class="turnitin-gutter-pill ${meta.pillClass}" data-source-index="${safeRank}"></span></span>`;

  // Glue the gutter badge to the first word so the badge can never orphan at the end of a wrapped line
  const firstWordMatch = text.match(/^(\S{1,24})([\s\S]*)$/);
  const innerHtml = firstWordMatch
    ? `<span class="turnitin-hl-head">${anchorHtml}${escapeHtml(firstWordMatch[1])}</span>${escapeHtml(firstWordMatch[2])}`
    : `${anchorHtml}${escapeHtml(text)}`;

  return `<span class="turnitin-hl ${meta.highlightClass}" data-turnitin-hl="true" data-source-index="${safeRank}" data-highlight-slot="${meta.slot}">${innerHtml}</span>`;
}

function isInnerHtmlAllBold(innerHtml: string): boolean {
  const withoutStrong = innerHtml
    .replace(/<(strong|b)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .trim();
  const hasBoldTag = /<(strong|b)\b/i.test(innerHtml);
  return hasBoldTag && withoutStrong.length === 0;
}

function isAuthorBylineOrCenteredParagraph(openTag: string, innerHtml: string): boolean {
  if (/text-align\s*:\s*center/i.test(openTag)) return true;
  const withoutItalic = innerHtml
    .replace(/<(em|i)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .trim();
  const hasItalicTag = /<(em|i)\b/i.test(innerHtml);
  return hasItalicTag && withoutItalic.length === 0;
}

interface WordTokenOffset {
  start: number;
  end: number;
}

function tokenizeNonWhitespaceWords(text: string): WordTokenOffset[] {
  const tokens: WordTokenOffset[] = [];
  const regex = /\S+/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    tokens.push({
      start: match.index,
      end: match.index + match[0].length,
    });
  }
  return tokens;
}

interface HighlightCharRange {
  start: number;
  end: number;
  sourceRank: number;
}

function renderTurnitinParagraphHtml(
  plainText: string,
  ranges: HighlightCharRange[]
): string {
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  const merged: HighlightCharRange[] = [];
  for (const r of sorted) {
    const prev = merged[merged.length - 1];
    if (prev) {
      if (r.start <= prev.end) {
        // Overlapping or immediately touching
        if (r.sourceRank === prev.sourceRank) {
          prev.end = Math.max(prev.end, r.end);
        }
        continue;
      }
      // Same source separated only by whitespace (e.g. a single space " ") → merge into one authentic highlight
      if (r.sourceRank === prev.sourceRank && /^\s*$/.test(plainText.slice(prev.end, r.start))) {
        prev.end = Math.max(prev.end, r.end);
        continue;
      }
    }
    merged.push({ ...r });
  }

  let cursor = 0;
  let out = '';

  for (const range of merged) {
    let start = Math.max(cursor, range.start);
    let end = Math.min(plainText.length, range.end);

    while (start < end && /\s/.test(plainText[start])) start += 1;
    while (end > start && /\s/.test(plainText[end - 1])) end -= 1;
    if (end <= start) continue;

    out += escapeHtml(plainText.slice(cursor, start));

    const highlighted = plainText.slice(start, end);
    out += buildTurnitinHighlightMarkup(highlighted, range.sourceRank);
    cursor = end;
  }

  if (cursor < plainText.length) {
    out += escapeHtml(plainText.slice(cursor));
  }

  return out;
}

/**
 * Applies real plagiarism matches onto Turnitin body pages with left-gutter source badges.
 * Strictly skips all headings and everything in or after References / Bibliography.
 */
export function applyTurnitinHighlightsToPages(
  pages: DocPage[],
  matches: PlagiarismMatchPhrase[],
  totalSources: number,
  preserveExisting = false
): {
  pages: DocPage[];
  appliedCount: number;
  matchedLocationsBySource: Map<number, string>;
} {
  const safeTotalSources = Math.max(1, totalSources);
  const matchedLocationsBySource = new Map<number, string>();
  const usedMatchKeys = new Set<string>();
  let appliedCount = 0;
  let inReferencesSection = false;

  const updatedPages = pages.map((page, pageIndex) => {
    const workingHtml = preserveExisting ? page.html : clearTurnitinHighlightsInHtml(page.html);
    const reportPageNumber = pageIndex + 4;

    const updatedHtml = workingHtml.replace(
      new RegExp(HTML_LEAF_BLOCK_REGEX.source, 'gi'),
      (fullMatch, openTag: string, tagName: string, innerHtml: string, closeTag: string) => {
        const lowerTag = tagName.toLowerCase();
        const plainText = stripTurnitinHtmlToPlainSingleLine(innerHtml);

        if (htmlFragmentContainsReferenceBoundary(innerHtml) || isReferenceSectionBoundaryText(plainText)) {
          inReferencesSection = true;
          return clearTurnitinHighlightsInHtml(fullMatch);
        }
        if (inReferencesSection) return clearTurnitinHighlightsInHtml(fullMatch);
        if (/^h[1-6]$/.test(lowerTag) || /\bdoc-h[1-6]\b/i.test(openTag)) {
          return fullMatch;
        }
        if (lowerTag !== 'p') return fullMatch;
        if (
          isNonHighlightableParagraph(plainText, {
            isAllBold: isInnerHtmlAllBold(innerHtml),
            isCentered: /text-align\s*:\s*center/i.test(openTag),
            isAllItalic: isAuthorBylineOrCenteredParagraph('', innerHtml),
          })
        ) {
          return fullMatch;
        }
        if (/<(table|figure|img)\b/i.test(innerHtml)) return fullMatch;
        if (preserveExisting && /data-turnitin-hl="true"/i.test(innerHtml)) {
          return mergeAdjacentSameSourceTurnitinSpansInHtml(fullMatch);
        }

        const ranges: HighlightCharRange[] = [];
        for (const item of matches) {
          const rank = Math.max(1, Math.min(safeTotalSources, Math.round(item.sourceRank)));
          const matchKey = `${rank}::${item.phrase.toLowerCase().slice(0, 60)}`;
          if (usedMatchKeys.has(matchKey)) continue;

          const found = findPhraseOffsetInText(plainText, item.phrase);
          if (!found) continue;

          const overlaps = ranges.some((r) => found.start < r.end && found.end > r.start);
          if (overlaps) continue;

          ranges.push({ start: found.start, end: found.end, sourceRank: rank });
          usedMatchKeys.add(matchKey);
          appliedCount += 1;
          if (!matchedLocationsBySource.has(rank)) {
            matchedLocationsBySource.set(rank, `Page ${reportPageNumber}`);
          }
          if (ranges.length >= 2) break;
        }

        if (ranges.length === 0) return fullMatch;
        return `${openTag}${renderTurnitinParagraphHtml(plainText, ranges)}${closeTag}`;
      }
    );

    return { ...page, html: updatedHtml };
  });

  return {
    pages: updatedPages,
    appliedCount,
    matchedLocationsBySource,
  };
}

function buildWeightedTurnitinRanks(sources: TurnitinMatchedSource[]): number[] {
  if (sources.length === 0) return [1, 2, 3, 4];
  const weights = sources.map((s) =>
    Math.max(1, Math.min(8, Math.round((Number(s.similarityPercent) || 0.5) * 1.2)))
  );
  const maxWeight = Math.max(...weights);
  const schedule: number[] = [];

  for (let round = 0; round < maxWeight; round++) {
    for (let i = 0; i < sources.length; i++) {
      if (round < weights[i]) {
        schedule.push(i + 1);
      }
    }
  }
  return schedule.length > 0 ? schedule : [1];
}

interface TurnitinCandidateChunk {
  pageIndex: number;
  blockIndex: number;
  wordTokens: WordTokenOffset[];
  sourceRank: number | null;
}

/**
 * Counts open unclosed `[` brackets in `text` slice so highlight boundaries never split
 * bracketed expressions or citations mid-way.
 */
function hasUnclosedBracket(text: string): boolean {
  let sqDepth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '[') sqDepth += 1;
    else if (ch === ']') sqDepth = Math.max(0, sqDepth - 1);
  }
  return sqDepth > 0;
}

/**
 * Proportionally and deterministically scales Turnitin Plagiarism highlighted words
 * across editable document body pages to match `targetSimilarityPercent` (0..100).
 *
 * - 0% removes all highlights cleanly.
 * - Increasing percentage adds highlighted words monotonically; decreasing removes them.
 * - Headings, author bylines, tables/figures, and References/Bibliography are strictly excluded.
 */
export function scaleTurnitinHighlightsToPercent(
  pages: DocPage[],
  targetSimilarityPercent: number,
  sources: TurnitinMatchedSource[]
): {
  pages: DocPage[];
  highlightedWords: number;
  totalEligibleWords: number;
  matchGroupCount: number;
} {
  const safePct = Math.max(
    0,
    Math.min(100, Number.isFinite(targetSimilarityPercent) ? targetSimilarityPercent : 0)
  );
  const cleanedPages = pages.map((page) => ({
    ...page,
    html: clearTurnitinHighlightsInHtml(page.html),
  }));

  interface ParsedPara {
    pageIndex: number;
    sectionIndex: number;
    blockIndex: number;
    plainText: string;
    tokens: WordTokenOffset[];
    wordCount: number;
  }

  const eligibleParas: ParsedPara[] = [];
  let totalEligibleWords = 0;
  let inReferencesSection = false;
  let currentSectionIndex = 0;

  cleanedPages.forEach((page, pageIndex) => {
    const blockRegex = new RegExp(HTML_LEAF_BLOCK_REGEX.source, 'gi');
    let match: RegExpExecArray | null;
    let blockIndex = 0;

    while ((match = blockRegex.exec(page.html)) !== null) {
      const openTag = match[1];
      const lowerTag = match[2].toLowerCase();
      const innerHtml = match[3];
      const plainText = stripTurnitinHtmlToPlainSingleLine(innerHtml);
      const currentBlockIdx = blockIndex;
      blockIndex += 1;

      if (htmlFragmentContainsReferenceBoundary(innerHtml) || isReferenceSectionBoundaryText(plainText)) {
        inReferencesSection = true;
        continue;
      }

      if (
        !inReferencesSection &&
        (isSectionHeadingBlock(openTag, lowerTag) ||
          (lowerTag === 'p' && isInnerHtmlAllBold(innerHtml) && plainText.length >= 3 && plainText.length <= 120))
      ) {
        currentSectionIndex += 1;
        continue;
      }

      const eligible =
        !inReferencesSection &&
        lowerTag === 'p' &&
        !/\bdoc-h[1-6]\b/i.test(openTag) &&
        !isNonHighlightableParagraph(plainText, {
          isAllBold: isInnerHtmlAllBold(innerHtml),
          isCentered: /text-align\s*:\s*center/i.test(openTag),
          isAllItalic: isAuthorBylineOrCenteredParagraph('', innerHtml),
        }) &&
        !/<(table|figure|img)\b/i.test(innerHtml) &&
        plainText.length >= 25;

      if (!eligible) continue;

      const tokens = tokenizeNonWhitespaceWords(plainText);
      if (tokens.length < 4) continue;

      totalEligibleWords += tokens.length;
      eligibleParas.push({
        pageIndex,
        sectionIndex: currentSectionIndex,
        blockIndex: currentBlockIdx,
        plainText,
        tokens,
        wordCount: tokens.length,
      });
    }
  });

  if (safePct <= 0 || totalEligibleWords === 0 || eligibleParas.length === 0) {
    return {
      pages: cleanedPages,
      highlightedWords: 0,
      totalEligibleWords,
      matchGroupCount: 0,
    };
  }

  const targetWords = Math.min(
    totalEligibleWords,
    Math.max(1, Math.round((safePct / 100) * totalEligibleWords))
  );

  const claimedTokenIndices = eligibleParas.map(() => new Set<number>());
  const priority1ByParaIdx: TurnitinCandidateChunk[][] = eligibleParas.map(() => []);

  sources.forEach((src, sIdx) => {
    const excerpt = src.matchedExcerpt?.trim();
    if (!excerpt || excerpt.length < 16) return;
    const rank = sIdx + 1;

    for (let pIdx = 0; pIdx < eligibleParas.length; pIdx++) {
      const para = eligibleParas[pIdx];
      const found = findPhraseOffsetInText(para.plainText, excerpt);
      if (!found) continue;

      const matchedTokenIndices: number[] = [];
      for (let t = 0; t < para.tokens.length; t++) {
        const tok = para.tokens[t];
        if (tok.end > found.start && tok.start < found.end) {
          if (claimedTokenIndices[pIdx].has(t)) {
            matchedTokenIndices.length = 0;
            break;
          }
          matchedTokenIndices.push(t);
        }
      }

      if (matchedTokenIndices.length >= 3) {
        matchedTokenIndices.forEach((t) => claimedTokenIndices[pIdx].add(t));
        priority1ByParaIdx[pIdx].push({
          pageIndex: para.pageIndex,
          blockIndex: para.blockIndex,
          wordTokens: matchedTokenIndices.map((t) => para.tokens[t]),
          sourceRank: rank,
        });
        break;
      }
    }
  });

  const rankSchedule = buildWeightedTurnitinRanks(sources);
  let assignedScheduleCursor = 0;

  // Match DrillBit's natural phrase lengths (10–15 words), snapping to sentence ends ([.!?])
  // rather than commas/semicolons, and never splitting inside `[...]` brackets.
  const perParaChunks: TurnitinCandidateChunk[][] = eligibleParas.map((para, pIdx) => {
    const claimed = claimedTokenIndices[pIdx];
    const chunks: TurnitinCandidateChunk[] = [];

    const runs: number[][] = [];
    let currentRun: number[] = [];
    for (let t = 0; t < para.tokens.length; t++) {
      if (!claimed.has(t)) {
        currentRun.push(t);
      } else if (currentRun.length > 0) {
        runs.push(currentRun);
        currentRun = [];
      }
    }
    if (currentRun.length > 0) runs.push(currentRun);

    for (const run of runs) {
      let cursor = 0;
      while (cursor < run.length) {
        const remaining = run.length - cursor;
        if (remaining <= 15) {
          const sliceIndices = run.slice(cursor);
          chunks.push({
            pageIndex: para.pageIndex,
            blockIndex: para.blockIndex,
            wordTokens: sliceIndices.map((t) => para.tokens[t]),
            sourceRank: null,
          });
          break;
        }

        // Look for a clean sentence boundary between 8 and 16 words ahead (exact DrillBit rule)
        let chunkLen = 12;
        for (let probe = 8; probe <= Math.min(16, remaining - 4); probe++) {
          const tok = para.tokens[run[cursor + probe - 1]];
          const wordStr = para.plainText.slice(tok.start, tok.end);
          if (/[.!?]$/.test(wordStr)) {
            chunkLen = probe;
            break;
          }
        }

        // Avoid breaking mid-bracket (`[...]`) by extending to closing `]` when nearby
        let endTok = para.tokens[run[cursor + chunkLen - 1]];
        const startTok = para.tokens[run[cursor]];
        while (
          chunkLen < remaining &&
          chunkLen < 18 &&
          hasUnclosedBracket(para.plainText.slice(startTok.start, endTok.end))
        ) {
          chunkLen += 1;
          endTok = para.tokens[run[cursor + chunkLen - 1]];
        }

        const sliceIndices = run.slice(cursor, cursor + chunkLen);
        chunks.push({
          pageIndex: para.pageIndex,
          blockIndex: para.blockIndex,
          wordTokens: sliceIndices.map((t) => para.tokens[t]),
          sourceRank: null,
        });
        cursor += chunkLen;
      }
    }

    if (chunks.length > 2) {
      const midIdx = Math.min(chunks.length - 1, 1);
      const [promoted] = chunks.splice(midIdx, 1);
      chunks.unshift(promoted);
    }

    return chunks;
  });

  // Group paragraphs into (pageIndex, sectionIndex) buckets and apportion targetWords evenly by word count
  const indexedParas = eligibleParas.map((para, idx) => ({
    ...para,
    paraIdx: idx,
  }));
  const buckets = groupItemsIntoPageSectionBuckets(indexedParas, 60);
  const bucketQuotas = allocateWordQuotasByBucket(
    buckets.map((b) => b.totalWords),
    targetWords
  );

  // Build each bucket's ordered candidate queue: its own Priority 1 matches first, then round-robin Priority 2
  const bucketQueues: TurnitinCandidateChunk[][] = buckets.map((bucket) => {
    const queue: TurnitinCandidateChunk[] = [];
    for (const para of bucket.items) {
      queue.push(...priority1ByParaIdx[para.paraIdx]);
    }
    const maxDepth = bucket.items.reduce(
      (m, para) => Math.max(m, perParaChunks[para.paraIdx].length),
      0
    );
    for (let depth = 0; depth < maxDepth; depth++) {
      for (const para of bucket.items) {
        const chunk = perParaChunks[para.paraIdx][depth];
        if (chunk) queue.push(chunk);
      }
    }
    return queue;
  });

  const rangesByBlockKey = new Map<string, HighlightCharRange[]>();
  const bucketAssigned = new Array<number>(buckets.length).fill(0);
  const bucketCursors = new Array<number>(buckets.length).fill(0);
  const partiallyTakenChunk = new Map<string, { taken: number; assignedRank: number }>();
  const paraByKey = new Map<string, ParsedPara>();
  for (const para of eligibleParas) {
    paraByKey.set(`${para.pageIndex}:${para.blockIndex}`, para);
  }
  let highlightedWords = 0;
  let matchGroupCount = 0;
  const maxSourceRank = Math.max(1, sources.length);

  const takeFromBucketChunk = (bIdx: number, limitWords: number, allowTinyTail: boolean): number => {
    const queue = bucketQueues[bIdx];
    let used = 0;

    while (used < limitWords && bucketCursors[bIdx] < queue.length) {
      const cIdx = bucketCursors[bIdx];
      const chunk = queue[cIdx];
      const chunkKey = `${bIdx}:${cIdx}`;
      const priorState = partiallyTakenChunk.get(chunkKey);
      const alreadyTaken = priorState?.taken ?? 0;
      const availableTokens = chunk.wordTokens.length - alreadyTaken;
      if (availableTokens <= 0) {
        bucketCursors[bIdx] += 1;
        continue;
      }

      let takeCount = Math.min(availableTokens, limitWords - used);
      if (takeCount <= 0) break;

      // Avoid cutting off inside a bracketed token when trimming the boundary chunk
      const blockPara = paraByKey.get(`${chunk.pageIndex}:${chunk.blockIndex}`);
      const totalIfTaken = alreadyTaken + takeCount;
      if (blockPara && totalIfTaken < chunk.wordTokens.length) {
        const firstStart = chunk.wordTokens[0].start;
        while (
          takeCount > 1 &&
          hasUnclosedBracket(
            blockPara.plainText.slice(firstStart, chunk.wordTokens[alreadyTaken + takeCount - 1].end)
          )
        ) {
          takeCount -= 1;
        }
      }
      if (
        !allowTinyTail &&
        alreadyTaken === 0 &&
        takeCount < 3 &&
        highlightedWords > 0 &&
        limitWords - used < chunk.wordTokens.length
      ) {
        break;
      }

      const assignedRank = priorState
        ? priorState.assignedRank
        : chunk.sourceRank !== null
          ? Math.max(1, Math.min(maxSourceRank, chunk.sourceRank))
          : rankSchedule[assignedScheduleCursor++ % rankSchedule.length];

      const blockKey = `${chunk.pageIndex}:${chunk.blockIndex}`;
      const list = rangesByBlockKey.get(blockKey) ?? [];
      const firstTok = chunk.wordTokens[0];
      const lastTok = chunk.wordTokens[alreadyTaken + takeCount - 1];

      const existing = priorState
        ? list.find((r) => r.start === firstTok.start && r.sourceRank === assignedRank)
        : undefined;
      if (existing) {
        existing.end = lastTok.end;
      } else {
        list.push({
          start: firstTok.start,
          end: lastTok.end,
          sourceRank: assignedRank,
        });
        rangesByBlockKey.set(blockKey, list);
        matchGroupCount += 1;
      }

      used += takeCount;
      const newTaken = alreadyTaken + takeCount;
      if (newTaken >= chunk.wordTokens.length) {
        partiallyTakenChunk.delete(chunkKey);
        bucketCursors[bIdx] += 1;
      } else {
        partiallyTakenChunk.set(chunkKey, { taken: newTaken, assignedRank });
      }
    }

    return used;
  };

  // Pass 1: Fill every page/section bucket up to its proportional word quota
  for (let bIdx = 0; bIdx < buckets.length; bIdx++) {
    const quota = bucketQuotas[bIdx];
    if (quota <= 0) continue;
    const added = takeFromBucketChunk(bIdx, quota, false);
    bucketAssigned[bIdx] += added;
    highlightedWords += added;
  }

  // Pass 2: Top up any remaining shortfall globally across the most under-represented buckets
  while (highlightedWords < targetWords) {
    let bestBucketIdx = -1;
    let bestDeficitRatio = -Infinity;
    for (let bIdx = 0; bIdx < buckets.length; bIdx++) {
      if (bucketCursors[bIdx] >= bucketQueues[bIdx].length) continue;
      const cap = Math.max(1, buckets[bIdx].totalWords);
      const deficitRatio = (bucketQuotas[bIdx] - bucketAssigned[bIdx]) / cap;
      if (deficitRatio > bestDeficitRatio) {
        bestDeficitRatio = deficitRatio;
        bestBucketIdx = bIdx;
      }
    }
    if (bestBucketIdx === -1) break;
    const added = takeFromBucketChunk(bestBucketIdx, targetWords - highlightedWords, true);
    if (added <= 0) break;
    bucketAssigned[bestBucketIdx] += added;
    highlightedWords += added;
  }

  let renderInReferences = false;
  let mergedMatchGroupCount = 0;
  const updatedPages: DocPage[] = cleanedPages.map((page, pageIndex) => {
    let blockIndex = 0;
    const updatedHtml = page.html.replace(
      new RegExp(HTML_LEAF_BLOCK_REGEX.source, 'gi'),
      (fullMatch, openTag: string, _tagName: string, innerHtml: string, closeTag: string) => {
        const currentBlockIdx = blockIndex;
        blockIndex += 1;
        if (htmlFragmentContainsReferenceBoundary(innerHtml)) {
          renderInReferences = true;
          return fullMatch;
        }
        if (renderInReferences) return fullMatch;
        const ranges = rangesByBlockKey.get(`${pageIndex}:${currentBlockIdx}`);
        if (!ranges || ranges.length === 0) return fullMatch;
        const plainText = stripTurnitinHtmlToPlainSingleLine(innerHtml);
        const rendered = mergeAdjacentSameSourceTurnitinSpansInHtml(
          renderTurnitinParagraphHtml(plainText, ranges)
        );
        const spanMatches = rendered.match(/data-turnitin-hl="true"/g);
        mergedMatchGroupCount += spanMatches ? spanMatches.length : 0;
        return `${openTag}${rendered}${closeTag}`;
      }
    );
    return { ...page, html: updatedHtml };
  });

  return {
    pages: updatedPages,
    highlightedWords,
    totalEligibleWords,
    matchGroupCount: mergedMatchGroupCount || matchGroupCount,
  };
}
