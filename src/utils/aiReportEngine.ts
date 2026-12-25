import type { DocBlock, DocPage } from '../types/report';
import {
  countWordsFromHtml,
  escapeHtml,
  makeDocPageId,
} from './docPageEditor';
import {
  isNonHighlightableParagraph,
  isReferenceSectionBoundaryText,
  isStandaloneReferenceEntryText,
} from './highlightEngine';
import {
  groupItemsIntoPageSectionBuckets,
  isSectionHeadingBlock,
  selectWholeSentencesEvenly,
} from './highlightDistribution';

export function clampAiPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const clamped = Math.max(0, Math.min(100, value));
  return Math.round(clamped * 10) / 10;
}

export function formatAiPiePercent(value: number): string {
  return clampAiPercent(value).toFixed(1);
}

export function formatAiHeaderPercent(value: number): string {
  const clamped = clampAiPercent(value);
  return Number.isInteger(clamped) ? String(clamped) : clamped.toFixed(1);
}

export interface AiPieGeometry {
  aiPercent: number;
  humanPercent: number;
  aiAngleDeg: number;
  humanAngleDeg: number;
}

export function computeAiPieGeometry(aiPercent: number): AiPieGeometry {
  const ai = clampAiPercent(aiPercent);
  const human = clampAiPercent(100 - ai);
  return {
    aiPercent: ai,
    humanPercent: human,
    aiAngleDeg: (ai / 100) * 360,
    humanAngleDeg: (human / 100) * 360,
  };
}

/**
 * Builds the official DrillBit AI PDF filename from Author Name:
 * e.g. "Muskan Shrestha" -> "db_ai_report_Muskan_Shrestha.pdf"
 */
export function buildAiPdfFileName(authorName: string): string {
  const cleaned = (authorName || 'Author')
    .trim()
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `db_ai_report_${cleaned || 'Author'}.pdf`;
}

function stripTagsToPlainText(html: string): string {
  return html
    .replace(/<(br|\/p|\/div|\/h[1-6]|\/li|\/td|\/th|\/tr)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#39;/gi, "'")
    .replace(/&quot;/gi, '"');
}

/**
 * Checks if a line/block starts a Reference / Bibliography section,
 * including inline DrillBit AI lines like "Reference: Abebe, T., & Bekele, G."
 */
export function isAiReferenceBoundaryLine(text: string): boolean {
  return isReferenceSectionBoundaryText(text);
}

/**
 * Checks whether an editable DrillBit AI HTML page contains a Reference / Bibliography boundary.
 */
export function aiHtmlContainsReferenceBoundary(html: string): boolean {
  const blockRegex = /<(h[1-6]|p|div|li)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(html)) !== null) {
    const plain = stripTagsToPlainText(match[2]).replace(/\s+/g, ' ').trim();
    if (isAiReferenceBoundaryLine(plain)) {
      return true;
    }
  }
  return false;
}

/**
 * Counts sentences inside an editable DrillBit AI HTML page.
 */
export function countSentencesFromHtml(html: string): number {
  const plain = stripTagsToPlainText(html);
  const lines = plain
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length >= 2);

  let count = 0;
  for (const line of lines) {
    // Count terminal sentence punctuation chunks inside each line; a line with prose counts as at least 1
    const parts = splitIntoAiSentences(line);
    count += Math.max(1, parts.length);
  }
  return count;
}

/**
 * Computes official DrillBit AI `[Pages, Sentences, Words]` tuple:
 * - `totalPages` = Page 1 Summary + all Document Body pages (no Matched Sources page).
 */
export function countAiPagesSentencesWords(pages: DocPage[]): {
  totalPages: number;
  totalSentences: number;
  totalWords: number;
} {
  const totalWords = pages.reduce((sum, p) => sum + countWordsFromHtml(p.html), 0);
  const totalSentences = pages.reduce((sum, p) => sum + countSentencesFromHtml(p.html), 0);
  const totalPages = Math.max(1, pages.length + 1);
  return { totalPages, totalSentences, totalWords };
}

/**
 * Removes all cyan AI highlight spans while preserving every edited character and formatting tag.
 */
export function clearAiHighlightsInHtml(html: string): string {
  let result = html;
  const aiSpanRegex =
    /<span[^>]*data-ai-highlight="true"[^>]*>([\s\S]*?)<\/span>/i;
  let guard = 0;
  while (aiSpanRegex.test(result) && guard < 400) {
    result = result.replace(aiSpanRegex, '$1');
    guard += 1;
  }
  return result;
}

/**
 * Computes the current AI Text percentage directly from cyan-highlighted words
 * divided by total non-reference body words across all DrillBit AI document pages.
 */
export function computeAiPercentageFromPages(pages: DocPage[]): number {
  let totalEligibleWords = 0;
  let highlightedWords = 0;
  let inReferences = false;

  for (const page of pages) {
    const blockRegex = /<(h[1-6]|p|div|li)\b[^>]*>([\s\S]*?)<\/\1>/gi;
    let match: RegExpExecArray | null;
    while ((match = blockRegex.exec(page.html)) !== null) {
      const inner = match[2];
      const plain = stripTagsToPlainText(inner).replace(/\s+/g, ' ').trim();
      if (!plain) continue;

      if (isAiReferenceBoundaryLine(plain)) {
        inReferences = true;
      }
      if (inReferences) continue;

      const blockWords = countWordsFromHtml(inner);
      totalEligibleWords += blockWords;

      const aiSpanRegex =
        /<span[^>]*data-ai-highlight="true"[^>]*>([\s\S]*?)<\/span>/gi;
      let spanMatch: RegExpExecArray | null;
      while ((spanMatch = aiSpanRegex.exec(inner)) !== null) {
        highlightedWords += countWordsFromHtml(spanMatch[1]);
      }
    }
  }

  if (totalEligibleWords <= 0) return 0;
  return clampAiPercent((highlightedWords / totalEligibleWords) * 100);
}

/**
 * Splits a paragraph cleanly into individual DrillBit AI sentence lines
 * without splitting common academic abbreviations, decimals, or DOIs/URLs.
 */
export function splitIntoAiSentences(text: string): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];

  // Keep reference/URL/DOI entries intact on clean lines
  if (/^https?:\/\//i.test(normalized)) {
    return [normalized];
  }

  const protectedText = normalized
    .replace(/\b(Dr|Mr|Mrs|Ms|Prof|Fig|Eq|Ref|No|Vol|Dept|Univ|St|vs|etc|al)\./gi, '$1__DOT__')
    .replace(/\b(i\.e|e\.g)\./gi, (m) => m.replace(/\./g, '__DOT__'))
    .replace(/(\d)\.(\d)/g, '$1__DOT__$2')
    .replace(/(https?:\/\/\S+)/gi, (url) => url.replace(/\./g, '__DOT__'));

  const rawParts = protectedText
    .split(/(?<=[.!?])\s+(?=[A-Z0-9("“•o])/)
    .map((part) => part.replace(/__DOT__/g, '.').trim())
    .filter(Boolean);

  return rawParts.length > 0 ? rawParts : [normalized];
}

/**
 * Converts parsed `.docx` or `.pdf` DocBlocks into DrillBit AI's official
 * dense sentence-per-line A4 document body pages (starting at Page 2).
 */
export function blocksToAiDocPages(blocks: DocBlock[], maxLinesPerPage = 39): DocPage[] {
  const htmlLines: Array<{ html: string; visualLines: number }> = [];

  for (const block of blocks) {
    if (block.type === 'heading' || block.type === 'paragraph') {
      const joined = block.segments
        .map((s) => s.text)
        .join('')
        .replace(/\s+/g, ' ')
        .trim();
      if (!joined) continue;

      const sentences = splitIntoAiSentences(joined);
      for (const sentence of sentences) {
        const estLines = Math.max(1, Math.ceil(sentence.length / 92));
        htmlLines.push({
          html: `<p class="ai-doc-line">${escapeHtml(sentence)}</p>`,
          visualLines: estLines,
        });
      }
    } else if (block.type === 'table') {
      const flatSummary = block.rows
        .map((row) => row.map((cell) => cell.trim()).filter(Boolean).join(' '))
        .filter(Boolean)
        .join(' ');
      if (flatSummary) {
        const captionSuffix = block.caption ? ` ${block.caption.trim()}` : '';
        const text = `${flatSummary}${captionSuffix}`.trim();
        const estLines = Math.max(1, Math.ceil(text.length / 92));
        htmlLines.push({
          html: `<p class="ai-doc-line">${escapeHtml(text)}</p>`,
          visualLines: estLines,
        });
      }
    } else if (block.type === 'image' && block.caption) {
      const cap = block.caption.trim();
      if (cap) {
        htmlLines.push({
          html: `<p class="ai-doc-line">${escapeHtml(cap)}</p>`,
          visualLines: Math.max(1, Math.ceil(cap.length / 92)),
        });
      }
    }
  }

  if (htmlLines.length === 0) {
    return [createBlankAiDocPage()];
  }

  const pages: DocPage[] = [];
  let currentHtml: string[] = [];
  let currentLineCount = 0;

  for (const item of htmlLines) {
    if (currentHtml.length > 0 && currentLineCount + item.visualLines > maxLinesPerPage) {
      pages.push({
        id: makeDocPageId(`ai-page-${pages.length + 2}`),
        html: currentHtml.join('\n'),
      });
      currentHtml = [item.html];
      currentLineCount = item.visualLines;
    } else {
      currentHtml.push(item.html);
      currentLineCount += item.visualLines;
    }
  }

  if (currentHtml.length > 0) {
    pages.push({
      id: makeDocPageId(`ai-page-${pages.length + 2}`),
      html: currentHtml.join('\n'),
    });
  }

  return pages;
}

export function createBlankAiDocPage(initialText = ''): DocPage {
  const body = initialText
    ? `<p class="ai-doc-line">${escapeHtml(initialText)}</p>`
    : '<p class="ai-doc-line"><br /></p>';
  return {
    id: makeDocPageId('ai-blank'),
    html: body,
  };
}

const AI_PHRASE_PATTERNS: RegExp[] = [
  /\b(furthermore|moreover|additionally|consequently|therefore|clearly|overall|notably|essential|vital|crucial|comprehensive|significant|demonstrate|indicates|exhibits|correlation|indicates that|utilized for|provides a good insight|foundation for|various factors|ecological balance|sustainable|sustainability|microbial activity|physico-chemical|numerous studies|appropriate land management)\b/gi,
  /\b(it is important to|in this study|the results of this study|this study exhibits|to understand the|to determine the|plays a vital role|can be observed|can be measured|will be further investigated)\b/gi,
];

/**
 * Deterministic stylometric AI-writing likelihood score (0..100) for a single body sentence.
 */
export function scoreSentenceAiLikelihood(sentence: string): number {
  const trimmed = sentence.trim();
  if (!trimmed) return 0;
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length < 5) return 0;

  // Skip metadata, emails, keywords, figure labels, and procedure bullet lines
  if (
    /@|https?:\/\/|^keywords\s*:|^fig\.?\s*\d|^table\s*\d|^[•o]\s/i.test(trimmed) ||
    trimmed === trimmed.toUpperCase()
  ) {
    return 0;
  }

  let score = 20;

  // Medium-uniform sentence lengths (9–30 words) are characteristic of LLM prose
  if (words.length >= 9 && words.length <= 30) {
    score += 18;
  } else if (words.length >= 6 && words.length <= 36) {
    score += 10;
  }

  // Academic AI marker phrases & transitions
  for (const pattern of AI_PHRASE_PATTERNS) {
    const matches = trimmed.match(pattern);
    if (matches) {
      score += Math.min(28, matches.length * 10);
    }
  }

  // Average word length / nominalization density
  const avgWordLen =
    words.reduce((acc, w) => acc + w.replace(/[^a-z]/gi, '').length, 0) / words.length;
  if (avgWordLen >= 5.0 && avgWordLen <= 7.2) {
    score += 14;
  }

  // Section opener prose (Introduction / Literature review / Conclusion)
  if (/^(introduction|literature review|conclusion)\s*:/i.test(trimmed)) {
    score += 16;
  }

  // Penalize raw numeric measurements / experimental lab values (usually human data)
  const numberHits = (trimmed.match(/\b\d+(?:\.\d+)?\b/g) || []).length;
  if (numberHits >= 2) {
    score -= Math.min(25, numberHits * 8);
  }

  return Math.max(0, Math.min(100, score));
}

interface CandidateLine {
  pageIndex: number;
  sectionIndex: number;
  lineIndex: number;
  wordCount: number;
  score: number;
}

/**
 * Runs deterministic AI-content passage detection across all editable DrillBit AI body pages:
 * - Strictly excludes everything from `Reference:` / `References` / `Bibliography` onward across all pages.
 * - Selects contiguous high-scoring body sentence clusters calibrated to `targetAiPercent` (if provided)
 *   or natural stylometric threshold.
 * - Wraps highlighted sentences in flat cyan `<span class="highlight-ai" data-ai-highlight="true">...</span>`
 *   with zero leading whitespace and no red source numbers.
 */
export function autoDetectAiHighlightsOnPages(
  pages: DocPage[],
  targetAiPercent?: number
): {
  pages: DocPage[];
  detectedAiPercent: number;
  highlightedSentences: number;
} {
  const cleanedPages = pages.map((p) => ({
    ...p,
    html: clearAiHighlightsInHtml(p.html),
  }));

  interface ParsedBlock {
    openTag: string;
    tagName: string;
    innerHtml: string;
    closeTag: string;
    plain: string;
    wordCount: number;
    eligible: boolean;
    score: number;
  }

  const parsedByPage: ParsedBlock[][] = [];
  let inReferences = false;
  let currentSectionIndex = 0;
  let totalEligibleWords = 0;
  const candidates: CandidateLine[] = [];

  for (let pIdx = 0; pIdx < cleanedPages.length; pIdx++) {
    const pageHtml = cleanedPages[pIdx].html;
    const blocks: ParsedBlock[] = [];
    const blockRegex = /(<(h[1-6]|p|div|li)\b[^>]*>)([\s\S]*?)(<\/\2>)/gi;
    let match: RegExpExecArray | null;

    while ((match = blockRegex.exec(pageHtml)) !== null) {
      const openTag = match[1];
      const tagName = match[2];
      const innerHtml = match[3];
      const closeTag = match[4];
      const plain = stripTagsToPlainText(innerHtml).replace(/\s+/g, ' ').trim();
      const wordCount = countWordsFromHtml(innerHtml);

      if (isAiReferenceBoundaryLine(plain)) {
        inReferences = true;
      }

      if (!inReferences && isSectionHeadingBlock(openTag, tagName.toLowerCase())) {
        currentSectionIndex += 1;
      }

      const isAllBold =
        /<(strong|b)\b/i.test(innerHtml) &&
        innerHtml
          .replace(/<(strong|b)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
          .replace(/<[^>]+>/g, '')
          .replace(/&nbsp;/gi, ' ')
          .trim().length === 0;
      const isAllItalic =
        /<(em|i)\b/i.test(innerHtml) &&
        innerHtml
          .replace(/<(em|i)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
          .replace(/<[^>]+>/g, '')
          .replace(/&nbsp;/gi, ' ')
          .trim().length === 0;
      const isCentered = /text-align\s*:\s*center/i.test(openTag);
      const isExcludedBlock =
        inReferences ||
        /^h[1-6]$/.test(tagName.toLowerCase()) ||
        /\bdoc-h[1-6]\b/i.test(openTag) ||
        isNonHighlightableParagraph(plain, { isAllBold, isCentered, isAllItalic }) ||
        /<(table|figure|img)\b/i.test(innerHtml);

      const eligible =
        !isExcludedBlock &&
        plain.length >= 24 &&
        wordCount >= 5 &&
        !isStandaloneReferenceEntryText(plain);

      if (!isExcludedBlock && wordCount > 0) {
        totalEligibleWords += wordCount;
      }

      const score = eligible ? scoreSentenceAiLikelihood(plain) : 0;
      const lineIndex = blocks.length;
      blocks.push({
        openTag,
        tagName,
        innerHtml,
        closeTag,
        plain,
        wordCount,
        eligible,
        score,
      });

      if (eligible && score > 0) {
        candidates.push({
          pageIndex: pIdx,
          sectionIndex: currentSectionIndex,
          lineIndex,
          wordCount,
          score,
        });
      }
    }

    parsedByPage.push(blocks);
  }

  if (totalEligibleWords === 0 || candidates.length === 0) {
    return {
      pages: cleanedPages,
      detectedAiPercent: 0,
      highlightedSentences: 0,
    };
  }

  const desiredPct =
    typeof targetAiPercent === 'number' && Number.isFinite(targetAiPercent)
      ? clampAiPercent(targetAiPercent)
      : null;

  const selectedKeys = new Set<string>();
  let highlightedWords = 0;

  if (desiredPct !== null && desiredPct <= 0) {
    // 0% AI -> keep everything clean
  } else {
    // Boost contiguous sentence neighborhoods so AI highlights appear in realistic DrillBit clusters,
    // then distribute evenly by word count across all (pageIndex, sectionIndex) buckets.
    const boosted = candidates.map((cand) => {
      const pageBlocks = parsedByPage[cand.pageIndex];
      const prevScore = pageBlocks[cand.lineIndex - 1]?.score ?? 0;
      const nextScore = pageBlocks[cand.lineIndex + 1]?.score ?? 0;
      const clusterScore = cand.score + prevScore * 0.22 + nextScore * 0.22;
      return { ...cand, clusterScore };
    });

    const targetWords =
      desiredPct !== null
        ? Math.max(1, Math.round((desiredPct / 100) * totalEligibleWords))
        : Math.max(1, Math.round(0.22 * totalEligibleWords));

    const eligiblePool =
      desiredPct === null
        ? boosted.filter((b) => b.score >= 42).length > 0
          ? boosted.filter((b) => b.score >= 42)
          : boosted
        : boosted;

    const buckets = groupItemsIntoPageSectionBuckets(eligiblePool, 50);
    const { selected, assignedWords } = selectWholeSentencesEvenly({
      buckets,
      targetTotalWords: targetWords,
      usedIds: selectedKeys,
      getId: (item) => `${item.pageIndex}:${item.lineIndex}`,
      scoreOf: (item) => item.clusterScore,
      preferOrderTieBreak: (a, b) =>
        a.pageIndex !== b.pageIndex ? a.pageIndex - b.pageIndex : a.lineIndex - b.lineIndex,
    });
    void selected;
    highlightedWords = assignedWords;
  }

  const nextPages: DocPage[] = cleanedPages.map((page, pIdx) => {
    const blocks = parsedByPage[pIdx];
    if (blocks.length === 0) return page;

    let cursor = 0;
    const updatedHtml = page.html.replace(
      /(<(h[1-6]|p|div|li)\b[^>]*>)([\s\S]*?)(<\/\2>)/gi,
      (fullMatch, openTag: string, _tag: string, innerHtml: string, closeTag: string) => {
        const idx = cursor;
        cursor += 1;
        if (!selectedKeys.has(`${pIdx}:${idx}`)) {
          return fullMatch;
        }
        const trimmedInner = innerHtml.replace(/^\s+/, '').replace(/\s+$/, '');
        if (!trimmedInner) return fullMatch;
        return `${openTag}<span class="highlight-ai" data-ai-highlight="true">${trimmedInner} </span>${closeTag}`;
      }
    );

    return { ...page, html: updatedHtml };
  });

  const detectedAiPercent =
    desiredPct !== null && selectedKeys.size > 0
      ? clampAiPercent((highlightedWords / totalEligibleWords) * 100)
      : clampAiPercent((highlightedWords / totalEligibleWords) * 100);

  return {
    pages: nextPages,
    detectedAiPercent,
    highlightedSentences: selectedKeys.size,
  };
}
