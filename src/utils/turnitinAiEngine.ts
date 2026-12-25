import type { DocBlock, DocPage } from '../types/report';
import type { TurnitinAiDetectionStats, TurnitinAiHighlightKind } from '../types/turnitinAi';
import { countWordsFromHtml, escapeHtml, makeDocPageId } from './docPageEditor';
import {
  HTML_LEAF_BLOCK_REGEX,
  htmlFragmentContainsReferenceBoundary,
  isNonHighlightableParagraph,
  isReferenceSectionBoundaryText,
  isStandaloneReferenceEntryText,
} from './highlightEngine';
import { scoreSentenceAiLikelihood, splitIntoAiSentences } from './aiReportEngine';
import {
  groupItemsIntoPageSectionBuckets,
  isSectionHeadingBlock,
  selectWholeSentencesEvenly,
} from './highlightDistribution';

export function clampTurnitinAiPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function computeOverallTurnitinAiPercent(
  aiOnlyPercent: number,
  aiParaphrasedPercent: number
): number {
  return clampTurnitinAiPercent(
    clampTurnitinAiPercent(aiOnlyPercent) + clampTurnitinAiPercent(aiParaphrasedPercent)
  );
}

/**
 * Returns whether the Turnitin <20% false-positive threshold mask (*%) applies.
 */
export function isTurnitinAiMaskedBelowTwenty(stats: TurnitinAiDetectionStats): boolean {
  const overall = computeOverallTurnitinAiPercent(
    stats.aiOnlyPercent,
    stats.aiParaphrasedPercent
  );
  return Boolean(stats.maskBelowTwenty && overall > 0 && overall < 20);
}

export function buildTurnitinAiPdfFileName(fileName: string, submissionId: string): string {
  const base = String(fileName || '')
    .replace(/\.(docx|pdf)$/i, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  const safeId = String(submissionId || '').replace(/[^a-zA-Z0-9]/g, '').slice(-8);
  if (base) return `turnitin_ai_report_${base}.pdf`;
  return `turnitin_ai_report_${safeId || 'submission'}.pdf`;
}

function stripTurnitinAiHtmlToPlain(html: string): string {
  return html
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
 * Removes all Turnitin AI cyan & purple highlight spans while leaving prose and formatting intact.
 */
export function clearTurnitinAiHighlightsInHtml(html: string): string {
  let next = html;
  for (let pass = 0; pass < 6; pass++) {
    const prev = next;
    next = next.replace(/<span[^>]*data-trn-ai-hl="[^"]+"[^>]*>([\s\S]*?)<\/span>/gi, '$1');
    if (next === prev) break;
  }
  return next;
}

/**
 * Strips all Turnitin AI cyan/purple highlight spans starting from the first
 * References / Bibliography heading (or inline boundary) through the end of the document.
 */
export function stripTurnitinAiHighlightsInReferencesAndBelow(pages: DocPage[]): {
  pages: DocPage[];
  stripped: boolean;
} {
  let inReferencesSection = false;
  let stripped = false;
  const leafRegex = new RegExp(HTML_LEAF_BLOCK_REGEX.source, 'gi');

  const nextPages = pages.map((page) => {
    if (inReferencesSection) {
      const cleaned = clearTurnitinAiHighlightsInHtml(page.html);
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
          const cleaned = clearTurnitinAiHighlightsInHtml(fullMatch);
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
 * Counts pages, words, and characters across Turnitin AI submission pages
 * plus Cover Page + AI Writing Overview Page (2 front pages by default).
 */
export function countTurnitinAiDocumentMetrics(
  pages: DocPage[],
  overviewPageCount = 2
): {
  totalPages: number;
  totalWords: number;
  totalCharacters: number;
} {
  let totalWords = 0;
  let totalCharacters = 0;

  for (const page of pages) {
    const cleaned = clearTurnitinAiHighlightsInHtml(page.html);
    totalWords += countWordsFromHtml(cleaned);
    const plain = stripTurnitinAiHtmlToPlain(cleaned);
    totalCharacters += plain.length;
  }

  return {
    totalPages: Math.max(1, pages.length) + Math.max(0, overviewPageCount),
    totalWords,
    totalCharacters,
  };
}

/**
 * Counts highlighted words on Turnitin AI submission pages broken down by cyan (`ai-only`)
 * and purple (`ai-paraphrased`).
 */
export function countTurnitinAiHighlightedWords(pages: DocPage[]): {
  aiOnlyWords: number;
  aiParaphrasedWords: number;
  totalHighlightedWords: number;
} {
  let aiOnlyWords = 0;
  let aiParaphrasedWords = 0;

  for (const page of pages) {
    const regex = /<span[^>]*data-trn-ai-hl="(ai-only|ai-paraphrased)"[^>]*>([\s\S]*?)<\/span>/gi;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(page.html)) !== null) {
      const kind = match[1].toLowerCase() as TurnitinAiHighlightKind;
      const wc = countWordsFromHtml(match[2]);
      if (kind === 'ai-paraphrased') {
        aiParaphrasedWords += wc;
      } else {
        aiOnlyWords += wc;
      }
    }
  }

  return {
    aiOnlyWords,
    aiParaphrasedWords,
    totalHighlightedWords: aiOnlyWords + aiParaphrasedWords,
  };
}

export function buildTurnitinAiHighlightMarkup(
  text: string,
  kind: TurnitinAiHighlightKind
): string {
  const cls = kind === 'ai-paraphrased' ? 'turnitin-ai-purple' : 'turnitin-ai-cyan';
  return `<span class="turnitin-ai-hl ${cls}" data-trn-ai-hl="${kind}">${escapeHtml(text)}</span>`;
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

function isInnerHtmlAllItalic(innerHtml: string): boolean {
  const withoutItalic = innerHtml
    .replace(/<(em|i)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .trim();
  const hasItalicTag = /<(em|i)\b/i.test(innerHtml);
  return hasItalicTag && withoutItalic.length === 0;
}

function isCenteredBlock(openTag: string): boolean {
  return /text-align\s*:\s*center/i.test(openTag);
}

const PARAPHRASE_CUE_PATTERN =
  /\b(rephrased|consequently|subsequently|utilizing|facilitates|encompasses|underscores|pivotal|nuanced|synergistic|paradigm|holistic|multifaceted|robust|seamless|leveraging|mitigates|augments|elucidates|corroborates|predominantly|conversely|nonetheless|nevertheless|furthermore|moreover|additionally|thereby|thus|hence|notably|substantiates)\b/gi;

function scoreSentenceParaphraseSignal(sentence: string): number {
  const matches = sentence.match(PARAPHRASE_CUE_PATTERN);
  return matches ? matches.length * 10 : 0;
}

function isBlockEligibleForTurnitinAi(
  openTag: string,
  lowerTag: string,
  innerHtml: string,
  plainText: string,
  inReferencesSection: boolean
): boolean {
  if (inReferencesSection) return false;
  if (lowerTag !== 'p') return false;
  if (/\bdoc-h[1-6]\b/i.test(openTag)) return false;
  if (/<(table|figure|img)\b/i.test(innerHtml)) return false;
  if (plainText.length < 24) return false;
  if (
    isNonHighlightableParagraph(plainText, {
      isAllBold: isInnerHtmlAllBold(innerHtml),
      isCentered: isCenteredBlock(openTag),
      isAllItalic: isInnerHtmlAllItalic(innerHtml),
    })
  ) {
    return false;
  }
  if (isStandaloneReferenceEntryText(plainText)) return false;
  return true;
}

interface SentenceUnit {
  start: number;
  end: number;
  wordCount: number;
}

function splitParagraphIntoSentenceOffsets(plainText: string): SentenceUnit[] {
  const sentences = splitIntoAiSentences(plainText);
  const units: SentenceUnit[] = [];
  let cursor = 0;

  for (const s of sentences) {
    const clean = s.trim();
    if (!clean) continue;
    const foundAt = plainText.indexOf(clean, cursor);
    if (foundAt !== -1) {
      const start = foundAt;
      const end = foundAt + clean.length;
      const wordCount = clean.split(/\s+/).filter(Boolean).length;
      units.push({ start, end, wordCount });
      cursor = end;
    }
  }

  if (units.length === 0 && plainText.trim().length > 0) {
    units.push({
      start: 0,
      end: plainText.length,
      wordCount: plainText.trim().split(/\s+/).filter(Boolean).length,
    });
  }

  return units;
}

interface AiHighlightRange {
  start: number;
  end: number;
  kind: TurnitinAiHighlightKind;
}

function renderTurnitinAiParagraphHtml(
  plainText: string,
  ranges: AiHighlightRange[]
): string {
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  const merged: AiHighlightRange[] = [];
  for (const r of sorted) {
    const prev = merged[merged.length - 1];
    if (prev && r.start < prev.end) continue;
    // Merge adjacent same-kind sentences if separated only by whitespace so Turnitin blocks look continuous
    if (prev && prev.kind === r.kind && /^[\s]+$/.test(plainText.slice(prev.end, r.start))) {
      prev.end = r.end;
    } else {
      merged.push({ ...r });
    }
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
    out += buildTurnitinAiHighlightMarkup(plainText.slice(start, end), range.kind);
    cursor = end;
  }

  if (cursor < plainText.length) {
    out += escapeHtml(plainText.slice(cursor));
  }

  return out;
}

/**
 * Proportionally scales Turnitin AI highlights across Pages 3+ to match exact
 * `aiOnlyPercent` (cyan) and `aiParaphrasedPercent` (purple) while strictly excluding
 * headings, centered titles, tables/figures, and References/Bibliography.
 *
 * When `maskBelowTwenty` is true and combined AI is 1%..19%, Turnitin surfaces `*%`
 * and omits body highlights per official Turnitin FAQ specification.
 */
export function scaleTurnitinAiHighlightsToPercent(
  pages: DocPage[],
  aiOnlyPercent: number,
  aiParaphrasedPercent: number,
  maskBelowTwenty = false
): {
  pages: DocPage[];
  aiOnlyWords: number;
  aiParaphrasedWords: number;
  totalEligibleWords: number;
  aiOnlyGroupCount: number;
  aiParaphrasedGroupCount: number;
} {
  const safeAiOnly = clampTurnitinAiPercent(aiOnlyPercent);
  const safeParaphrased = clampTurnitinAiPercent(
    Math.min(100 - safeAiOnly, aiParaphrasedPercent)
  );
  const combined = safeAiOnly + safeParaphrased;

  const cleanedPages = pages.map((page) => ({
    ...page,
    html: clearTurnitinAiHighlightsInHtml(page.html),
  }));

  interface ParsedPara {
    pageIndex: number;
    sectionIndex: number;
    blockIndex: number;
    plainText: string;
    totalWords: number;
    units: SentenceUnit[];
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
      const plainText = stripTurnitinAiHtmlToPlain(innerHtml);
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

      const eligible = isBlockEligibleForTurnitinAi(
        openTag,
        lowerTag,
        innerHtml,
        plainText,
        inReferencesSection
      );

      if (!eligible) continue;

      const units = splitParagraphIntoSentenceOffsets(plainText);
      const wc = units.reduce((acc, u) => acc + u.wordCount, 0);
      if (wc < 5) continue;

      totalEligibleWords += wc;
      eligibleParas.push({
        pageIndex,
        sectionIndex: currentSectionIndex,
        blockIndex: currentBlockIdx,
        plainText,
        totalWords: wc,
        units,
      });
    }
  });

  if (
    totalEligibleWords === 0 ||
    eligibleParas.length === 0 ||
    combined <= 0 ||
    (maskBelowTwenty && combined > 0 && combined < 20)
  ) {
    return {
      pages: cleanedPages,
      aiOnlyWords: 0,
      aiParaphrasedWords: 0,
      totalEligibleWords,
      aiOnlyGroupCount: 0,
      aiParaphrasedGroupCount: 0,
    };
  }

  const targetOnlyWords =
    safeAiOnly > 0 ? Math.max(1, Math.round((safeAiOnly / 100) * totalEligibleWords)) : 0;
  const targetParaWords =
    safeParaphrased > 0
      ? Math.max(1, Math.round((safeParaphrased / 100) * totalEligibleWords))
      : 0;

  interface SentenceCandidate {
    pageIndex: number;
    sectionIndex: number;
    blockIndex: number;
    paraOrder: number;
    sentOrder: number;
    unit: SentenceUnit;
    wordCount: number;
    text: string;
    baseScore: number;
    clusterScore: number;
    paraphraseSignal: number;
  }

  // Score every sentence using DrillBit AI's exact stylometric likelihood engine
  const scoredByPara: SentenceCandidate[][] = eligibleParas.map((p, pIdx) =>
    p.units.map((u, sIdx) => {
      const text = p.plainText.slice(u.start, u.end).trim();
      const baseScore = scoreSentenceAiLikelihood(text);
      return {
        pageIndex: p.pageIndex,
        sectionIndex: p.sectionIndex,
        blockIndex: p.blockIndex,
        paraOrder: pIdx,
        sentOrder: sIdx,
        unit: u,
        wordCount: u.wordCount,
        text,
        baseScore,
        clusterScore: baseScore,
        paraphraseSignal: scoreSentenceParaphraseSignal(text),
      };
    })
  );

  // Apply DrillBit AI's contiguous sentence neighborhood cluster boost (0.22 * prev + 0.22 * next)
  const allSentences: SentenceCandidate[] = [];
  for (const paraList of scoredByPara) {
    for (let sIdx = 0; sIdx < paraList.length; sIdx++) {
      const prevScore = paraList[sIdx - 1]?.baseScore ?? 0;
      const nextScore = paraList[sIdx + 1]?.baseScore ?? 0;
      const item = paraList[sIdx];
      item.clusterScore = item.baseScore + prevScore * 0.22 + nextScore * 0.22;
      allSentences.push(item);
    }
  }

  const compareOrder = (a: SentenceCandidate, b: SentenceCandidate) => {
    if (a.pageIndex !== b.pageIndex) return a.pageIndex - b.pageIndex;
    if (a.blockIndex !== b.blockIndex) return a.blockIndex - b.blockIndex;
    return a.sentOrder - b.sentOrder;
  };

  // Group sentences into (pageIndex, sectionIndex) buckets so BOTH cyan (AI-generated)
  // and purple (AI-paraphrased) distribute evenly by word count across the entire document.
  const buckets = groupItemsIntoPageSectionBuckets(allSentences, 50);
  const rangesByBlockKey = new Map<string, AiHighlightRange[]>();
  const usedSentences = new Set<string>();

  const pushSelectionRanges = (items: SentenceCandidate[], kind: TurnitinAiHighlightKind) => {
    for (const item of items) {
      const blockKey = `${item.pageIndex}:${item.blockIndex}`;
      const list = rangesByBlockKey.get(blockKey) ?? [];
      list.push({
        start: item.unit.start,
        end: item.unit.end,
        kind,
      });
      rangesByBlockKey.set(blockKey, list);
    }
  };

  const aiOnlySelection = selectWholeSentencesEvenly({
    buckets,
    targetTotalWords: targetOnlyWords,
    usedIds: usedSentences,
    getId: (item) => `${item.paraOrder}:${item.sentOrder}`,
    scoreOf: (item) => item.clusterScore,
    preferOrderTieBreak: compareOrder,
  });
  pushSelectionRanges(aiOnlySelection.selected, 'ai-only');
  const aiOnlyWords = aiOnlySelection.assignedWords;

  // Purple AI-paraphrased spreads evenly across all remaining unused sentences per section/page
  const paraphrasedSelection = selectWholeSentencesEvenly({
    buckets,
    targetTotalWords: targetParaWords,
    usedIds: usedSentences,
    getId: (item) => `${item.paraOrder}:${item.sentOrder}`,
    scoreOf: (item) => item.clusterScore + item.paraphraseSignal,
    preferOrderTieBreak: compareOrder,
  });
  pushSelectionRanges(paraphrasedSelection.selected, 'ai-paraphrased');
  const aiParaphrasedWords = paraphrasedSelection.assignedWords;

  let aiOnlyGroupCount = 0;
  let aiParaphrasedGroupCount = 0;

  let renderInReferences = false;
  const updatedPages: DocPage[] = cleanedPages.map((page, pageIndex) => {
    let blockIndex = 0;
    const updatedHtml = page.html.replace(
      new RegExp(HTML_LEAF_BLOCK_REGEX.source, 'gi'),
      (fullMatch, openTag: string, _tag: string, innerHtml: string, closeTag: string) => {
        const currentBlockIdx = blockIndex;
        blockIndex += 1;
        if (htmlFragmentContainsReferenceBoundary(innerHtml)) {
          renderInReferences = true;
          return fullMatch;
        }
        if (renderInReferences) return fullMatch;
        const ranges = rangesByBlockKey.get(`${pageIndex}:${currentBlockIdx}`);
        if (!ranges || ranges.length === 0) return fullMatch;

        const plainText = stripTurnitinAiHtmlToPlain(innerHtml);
        const rendered = renderTurnitinAiParagraphHtml(plainText, ranges);

        const cyanMatches = rendered.match(/data-trn-ai-hl="ai-only"/g);
        const purpleMatches = rendered.match(/data-trn-ai-hl="ai-paraphrased"/g);
        aiOnlyGroupCount += cyanMatches ? cyanMatches.length : 0;
        aiParaphrasedGroupCount += purpleMatches ? purpleMatches.length : 0;

        return `${openTag}${rendered}${closeTag}`;
      }
    );
    return { ...page, html: updatedHtml };
  });

  return {
    pages: updatedPages,
    aiOnlyWords,
    aiParaphrasedWords,
    totalEligibleWords,
    aiOnlyGroupCount,
    aiParaphrasedGroupCount,
  };
}

export interface EligibleAiSentence {
  id: string;
  pageIndex: number;
  blockIndex: number;
  start: number;
  end: number;
  wordCount: number;
  text: string;
}

export type RealAiSentenceLabel = 'human' | 'ai-only' | 'ai-paraphrased';

export interface RealAiSentenceResult {
  id: string;
  label: RealAiSentenceLabel;
  aiConfidence: number;
}

/**
 * Extracts every eligible long-form sentence from Turnitin AI body pages using the exact
 * DrillBit AI exclusion rules (headings, author blocks, placeholders, proposal notices,
 * tables/figures, and References/Bibliography are strictly skipped).
 */
export function extractTurnitinAiEligibleSentences(pages: DocPage[]): {
  sentences: EligibleAiSentence[];
  totalEligibleWords: number;
} {
  const sentences: EligibleAiSentence[] = [];
  let totalEligibleWords = 0;
  let inReferencesSection = false;

  pages.forEach((page, pageIndex) => {
    const cleanHtml = clearTurnitinAiHighlightsInHtml(page.html);
    const blockRegex = new RegExp(HTML_LEAF_BLOCK_REGEX.source, 'gi');
    let match: RegExpExecArray | null;
    let blockIndex = 0;

    while ((match = blockRegex.exec(cleanHtml)) !== null) {
      const openTag = match[1];
      const lowerTag = match[2].toLowerCase();
      const innerHtml = match[3];
      const plainText = stripTurnitinAiHtmlToPlain(innerHtml);
      const currentBlockIdx = blockIndex;
      blockIndex += 1;

      if (htmlFragmentContainsReferenceBoundary(innerHtml) || isReferenceSectionBoundaryText(plainText)) {
        inReferencesSection = true;
        continue;
      }

      if (!isBlockEligibleForTurnitinAi(openTag, lowerTag, innerHtml, plainText, inReferencesSection)) {
        continue;
      }

      const units = splitParagraphIntoSentenceOffsets(plainText);
      const wc = units.reduce((acc, u) => acc + u.wordCount, 0);
      if (wc < 5) continue;

      totalEligibleWords += wc;
      units.forEach((u, sIdx) => {
        const text = plainText.slice(u.start, u.end).trim();
        if (text.length < 18 || u.wordCount < 4) return;
        sentences.push({
          id: `p${pageIndex}-b${currentBlockIdx}-s${sIdx}`,
          pageIndex,
          blockIndex: currentBlockIdx,
          start: u.start,
          end: u.end,
          wordCount: u.wordCount,
          text,
        });
      });
    }
  });

  return { sentences, totalEligibleWords };
}

/**
 * Applies real AI sentence-level classifications from `/api/ai/detect` onto Turnitin AI
 * body pages, respecting all DrillBit AI exclusions and the Turnitin <20% mask rule.
 */
export function applyRealAiClassificationToTurnitinPages(
  pages: DocPage[],
  eligibleSentences: EligibleAiSentence[],
  results: RealAiSentenceResult[],
  totalEligibleWords: number,
  maskBelowTwenty = true
): {
  pages: DocPage[];
  aiOnlyPercent: number;
  aiParaphrasedPercent: number;
  overallAiPercent: number;
  aiOnlyWords: number;
  aiParaphrasedWords: number;
  aiOnlyGroupCount: number;
  aiParaphrasedGroupCount: number;
} {
  const cleanedPages = pages.map((page) => ({
    ...page,
    html: clearTurnitinAiHighlightsInHtml(page.html),
  }));

  const byId = new Map<string, RealAiSentenceResult>();
  for (const r of results) {
    if (r && typeof r.id === 'string') {
      byId.set(r.id, r);
    }
  }

  let aiOnlyWords = 0;
  let aiParaphrasedWords = 0;
  const rangesByBlockKey = new Map<string, AiHighlightRange[]>();

  for (const s of eligibleSentences) {
    const cls = byId.get(s.id);
    if (!cls || cls.label === 'human') continue;
    const kind: TurnitinAiHighlightKind =
      cls.label === 'ai-paraphrased' ? 'ai-paraphrased' : 'ai-only';
    if (kind === 'ai-paraphrased') {
      aiParaphrasedWords += s.wordCount;
    } else {
      aiOnlyWords += s.wordCount;
    }
    const blockKey = `${s.pageIndex}:${s.blockIndex}`;
    const list = rangesByBlockKey.get(blockKey) ?? [];
    list.push({ start: s.start, end: s.end, kind });
    rangesByBlockKey.set(blockKey, list);
  }

  const denom = Math.max(1, totalEligibleWords);
  const aiOnlyPercent = clampTurnitinAiPercent((aiOnlyWords / denom) * 100);
  const aiParaphrasedPercent = clampTurnitinAiPercent(
    Math.min(100 - aiOnlyPercent, (aiParaphrasedWords / denom) * 100)
  );
  const overallAiPercent = computeOverallTurnitinAiPercent(aiOnlyPercent, aiParaphrasedPercent);

  if (maskBelowTwenty && overallAiPercent > 0 && overallAiPercent < 20) {
    return {
      pages: cleanedPages,
      aiOnlyPercent,
      aiParaphrasedPercent,
      overallAiPercent,
      aiOnlyWords,
      aiParaphrasedWords,
      aiOnlyGroupCount: 0,
      aiParaphrasedGroupCount: 0,
    };
  }

  let aiOnlyGroupCount = 0;
  let aiParaphrasedGroupCount = 0;

  let renderInReferences = false;
  let actualAiOnlyWords = 0;
  let actualAiParaphrasedWords = 0;

  const updatedPages: DocPage[] = cleanedPages.map((page, pageIndex) => {
    let blockIndex = 0;
    const updatedHtml = page.html.replace(
      new RegExp(HTML_LEAF_BLOCK_REGEX.source, 'gi'),
      (fullMatch, openTag: string, _tag: string, innerHtml: string, closeTag: string) => {
        const currentBlockIdx = blockIndex;
        blockIndex += 1;
        if (htmlFragmentContainsReferenceBoundary(innerHtml)) {
          renderInReferences = true;
          return fullMatch;
        }
        if (renderInReferences) return fullMatch;
        const ranges = rangesByBlockKey.get(`${pageIndex}:${currentBlockIdx}`);
        if (!ranges || ranges.length === 0) return fullMatch;

        const plainText = stripTurnitinAiHtmlToPlain(innerHtml);
        const rendered = renderTurnitinAiParagraphHtml(plainText, ranges);

        const cyanMatches = rendered.match(/data-trn-ai-hl="ai-only"/g);
        const purpleMatches = rendered.match(/data-trn-ai-hl="ai-paraphrased"/g);
        aiOnlyGroupCount += cyanMatches ? cyanMatches.length : 0;
        aiParaphrasedGroupCount += purpleMatches ? purpleMatches.length : 0;

        for (const r of ranges) {
          const wc = plainText.slice(r.start, r.end).trim().split(/\s+/).filter(Boolean).length;
          if (r.kind === 'ai-paraphrased') actualAiParaphrasedWords += wc;
          else actualAiOnlyWords += wc;
        }

        return `${openTag}${rendered}${closeTag}`;
      }
    );
    return { ...page, html: updatedHtml };
  });

  const finalAiOnlyPercent = clampTurnitinAiPercent((actualAiOnlyWords / denom) * 100);
  const finalAiParaphrasedPercent = clampTurnitinAiPercent(
    Math.min(100 - finalAiOnlyPercent, (actualAiParaphrasedWords / denom) * 100)
  );
  const finalOverallPercent = computeOverallTurnitinAiPercent(
    finalAiOnlyPercent,
    finalAiParaphrasedPercent
  );

  return {
    pages: updatedPages,
    aiOnlyPercent: finalAiOnlyPercent,
    aiParaphrasedPercent: finalAiParaphrasedPercent,
    overallAiPercent: finalOverallPercent,
    aiOnlyWords: actualAiOnlyWords,
    aiParaphrasedWords: actualAiParaphrasedWords,
    aiOnlyGroupCount,
    aiParaphrasedGroupCount,
  };
}

/**
 * Converts uploaded DOCX/PDF DocBlocks into clean Turnitin AI academic submission pages
 * formatted with `doc-h1`/`doc-h2`/`doc-p` and indented body paragraphs.
 */
export function blocksToTurnitinAiPages(blocks: DocBlock[], maxLinesPerPage = 27): DocPage[] {
  const renderedBlocks: Array<{ html: string; estLines: number }> = [];

  for (const block of blocks) {
    if (block.type === 'heading') {
      const text = block.segments
        .map((s) => s.text)
        .join('')
        .replace(/\s+/g, ' ')
        .trim();
      if (!text) continue;
      if (block.level === 1) {
        renderedBlocks.push({
          html: `<h2 class="doc-h1" style="text-align: center;">${escapeHtml(text)}</h2>`,
          estLines: 3,
        });
      } else {
        renderedBlocks.push({
          html: `<h3 class="doc-h2">${escapeHtml(text)}</h3>`,
          estLines: 2,
        });
      }
    } else if (block.type === 'paragraph') {
      const text = block.segments
        .map((s) => s.text)
        .join('')
        .replace(/\s+/g, ' ')
        .trim();
      if (!text) continue;
      const align = block.align === 'center' ? ' style="text-align: center;"' : '';
      renderedBlocks.push({
        html: `<p class="doc-p"${align}>${escapeHtml(text)}</p>`,
        estLines: Math.max(2, Math.ceil(text.length / 78) + 1),
      });
    } else if (block.type === 'table') {
      const rowsHtml = block.rows
        .map((row, rIdx) => {
          const cells = row.map((c) => `<td class="doc-td">${escapeHtml(c)}</td>`).join('');
          return `<tr${rIdx === 0 ? ' class="doc-tr-head"' : ''}>${cells}</tr>`;
        })
        .join('');
      renderedBlocks.push({
        html: `<figure class="doc-figure-table"><table class="doc-table"><tbody>${rowsHtml}</tbody></table></figure>`,
        estLines: Math.max(4, block.rows.length * 2),
      });
    } else if (block.type === 'image') {
      const safeSrc = block.src.startsWith('javascript:') ? '' : escapeHtml(block.src);
      const caption = block.caption
        ? `<figcaption class="doc-caption">${escapeHtml(block.caption)}</figcaption>`
        : '';
      renderedBlocks.push({
        html: `<figure class="doc-figure-img"><img src="${safeSrc}" alt="${escapeHtml(
          block.alt || 'Figure'
        )}" referrerpolicy="no-referrer" style="width: ${block.widthPercent ?? 80}%;" class="doc-img" />${caption}</figure>`,
        estLines: 10,
      });
    }
  }

  if (renderedBlocks.length === 0) {
    return [{ id: makeDocPageId('trn-ai-blank'), html: '<p class="doc-p"><br /></p>' }];
  }

  const pages: DocPage[] = [];
  let bucket: string[] = [];
  let lineTotal = 0;

  for (const item of renderedBlocks) {
    if (bucket.length > 0 && lineTotal + item.estLines > maxLinesPerPage) {
      pages.push({
        id: makeDocPageId(`trn-ai-${pages.length + 3}`),
        html: bucket.join('\n'),
      });
      bucket = [item.html];
      lineTotal = item.estLines;
    } else {
      bucket.push(item.html);
      lineTotal += item.estLines;
    }
  }

  if (bucket.length > 0) {
    pages.push({
      id: makeDocPageId(`trn-ai-${pages.length + 3}`),
      html: bucket.join('\n'),
    });
  }

  return pages;
}
