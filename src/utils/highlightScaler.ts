import type { DocPage, HighlightColor, MatchedSource } from '../types/report';
import {
  clearHighlightsInHtml,
  countWordsFromHtml,
  escapeHtml,
} from './docPageEditor';
import {
  getSourceColorMeta,
  isNonHighlightableParagraph,
  isReferenceSectionBoundaryText,
  isStandaloneReferenceEntryText,
} from './highlightEngine';
import { findPhraseOffsetInText } from './plagiarismMatcher';
import {
  clampAiPercent,
  clearAiHighlightsInHtml,
  isAiReferenceBoundaryLine,
  scoreSentenceAiLikelihood,
} from './aiReportEngine';
import {
  allocateWordQuotasByBucket,
  groupItemsIntoPageSectionBuckets,
  isSectionHeadingBlock,
} from './highlightDistribution';

interface WordTokenOffset {
  start: number;
  end: number;
}

function stripTagsToPlainSingleLine(html: string): string {
  return html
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

/**
 * Counts currently highlighted words across all DrillBit Plagiarism document pages
 * (excluding superscript source badge digits).
 */
export function countPlagiarismHighlightedWords(pages: DocPage[]): number {
  let count = 0;
  for (const page of pages) {
    const regex = /<span[^>]*data-highlight-span="true"[^>]*>([\s\S]*?)<\/span>/gi;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(page.html)) !== null) {
      count += countWordsFromHtml(match[1]);
    }
  }
  return count;
}

/**
 * Counts currently cyan-highlighted words across all DrillBit AI document pages.
 */
export function countAiHighlightedWords(pages: DocPage[]): number {
  let count = 0;
  for (const page of pages) {
    const regex = /<span[^>]*data-ai-highlight="true"[^>]*>([\s\S]*?)<\/span>/gi;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(page.html)) !== null) {
      count += countWordsFromHtml(match[1]);
    }
  }
  return count;
}

interface HighlightCharRange {
  start: number;
  end: number;
  sourceRank: number;
}

function renderPlagiarismParagraphHtml(
  plainText: string,
  ranges: HighlightCharRange[]
): string {
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  const nonOverlapping: HighlightCharRange[] = [];
  for (const r of sorted) {
    const prev = nonOverlapping[nonOverlapping.length - 1];
    if (prev && r.start < prev.end) continue;
    nonOverlapping.push(r);
  }

  let cursor = 0;
  let out = '';

  for (const range of nonOverlapping) {
    let start = Math.max(cursor, range.start);
    let end = Math.min(plainText.length, range.end);

    while (start < end && /\s/.test(plainText[start])) start += 1;
    while (end > start && /\s/.test(plainText[end - 1])) end -= 1;
    if (end <= start) continue;

    out += escapeHtml(plainText.slice(cursor, start));

    let highlighted = plainText.slice(start, end);
    let nextCursor = end;
    if (end < plainText.length && /\s/.test(plainText[end])) {
      highlighted = `${highlighted} `;
      nextCursor = end + 1;
    } else {
      highlighted = `${highlighted} `;
    }

    const color: HighlightColor = getSourceColorMeta(range.sourceRank - 1).id;
    out += `<span class="highlight-${color}" data-highlight-span="true" data-highlight-color="${color}"><sup class="source-sup" contenteditable="false" data-source-index="${range.sourceRank}">${range.sourceRank}</sup>${escapeHtml(highlighted)}</span>`;
    cursor = nextCursor;
  }

  if (cursor < plainText.length) {
    out += escapeHtml(plainText.slice(cursor));
  }

  return out;
}

function buildWeightedSourceRanks(sources: MatchedSource[]): number[] {
  const safeCount = Math.max(1, sources.length);
  if (sources.length === 0) return [1, 2, 3, 4];

  const weights = sources.map((s) => Math.max(1, Math.min(8, Math.round(s.similarityPercent || 1))));
  const maxWeight = Math.max(...weights);
  const schedule: number[] = [];

  // Interleave ranks in rounds so every source appears early, with higher-% sources appearing more often
  for (let round = 0; round < maxWeight; round++) {
    for (let i = 0; i < safeCount; i++) {
      if (round < weights[i]) {
        schedule.push(i + 1);
      }
    }
  }
  return schedule.length > 0 ? schedule : [1];
}

interface PlagCandidateChunk {
  pageIndex: number;
  blockIndex: number;
  wordTokens: WordTokenOffset[];
  sourceRank: number;
}

/**
 * Proportionally and deterministically scales DrillBit Plagiarism highlighted words across
 * all editable document body pages to match `targetSimilarityPercent` (0..100).
 *
 * Guarantees:
 * - 0% removes all plagiarism highlights (0 words highlighted).
 * - Increasing similarity % monotonically adds highlighted words; decreasing removes them.
 * - Real matched excerpts from `sources` are prioritized first when present.
 * - Strictly excludes ALL headings, author bylines, tables/figures, and References/Bibliography.
 * - Preserves DrillBit's 4 colors, red superscript badges, and zero-leading/one-trailing space rule.
 */
export function scalePlagiarismHighlightsToPercent(
  pages: DocPage[],
  targetSimilarityPercent: number,
  sources: MatchedSource[]
): {
  pages: DocPage[];
  highlightedWords: number;
  totalEligibleWords: number;
} {
  const safePct = Math.max(
    0,
    Math.min(100, Number.isFinite(targetSimilarityPercent) ? targetSimilarityPercent : 0)
  );
  const cleanedPages = pages.map((page) => ({
    ...page,
    html: clearHighlightsInHtml(page.html),
  }));

  interface ParsedPara {
    pageIndex: number;
    sectionIndex: number;
    blockIndex: number;
    plainText: string;
    tokens: WordTokenOffset[];
    wordCount: number;
    eligible: boolean;
  }

  const eligibleParas: ParsedPara[] = [];
  let totalEligibleWords = 0;
  let inReferencesSection = false;
  let currentSectionIndex = 0;

  cleanedPages.forEach((page, pageIndex) => {
    const blockRegex = /(<(h[1-6]|p|div|li)\b[^>]*>)([\s\S]*?)(<\/\2>)/gi;
    let match: RegExpExecArray | null;
    let blockIndex = 0;

    while ((match = blockRegex.exec(page.html)) !== null) {
      const openTag = match[1];
      const lowerTag = match[2].toLowerCase();
      const innerHtml = match[3];
      const plainText = stripTagsToPlainSingleLine(innerHtml);
      const currentBlockIdx = blockIndex;
      blockIndex += 1;

      if (isReferenceSectionBoundaryText(plainText)) {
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
        eligible: true,
      });
    }
  });

  if (safePct <= 0 || totalEligibleWords === 0 || eligibleParas.length === 0) {
    return {
      pages: cleanedPages,
      highlightedWords: 0,
      totalEligibleWords,
    };
  }

  const targetWords = Math.min(
    totalEligibleWords,
    Math.max(1, Math.round((safePct / 100) * totalEligibleWords))
  );

  // Track claimed token indices per paragraph so chunks never overlap
  const claimedTokenIndices = eligibleParas.map(() => new Set<number>());

  // Track Priority 1 real matched excerpts per paragraph index so every page/section keeps its own matches first
  const priority1ByParaIdx: PlagCandidateChunk[][] = eligibleParas.map(() => []);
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

  // Partition all remaining unclaimed words in every eligible paragraph into clean chunks
  const rankSchedule = buildWeightedSourceRanks(sources);
  let scheduleCursor = priority1ByParaIdx.reduce((sum, list) => sum + list.length, 0);
  const perParaChunks: PlagCandidateChunk[][] = eligibleParas.map((para, pIdx) => {
    const claimed = claimedTokenIndices[pIdx];
    const chunks: PlagCandidateChunk[] = [];

    // Group contiguous unclaimed token runs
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
      // Pick realistic DrillBit phrase lengths (10–15 words), snapping near sentence punctuation
      while (cursor < run.length) {
        const remaining = run.length - cursor;
        if (remaining <= 15) {
          const sliceIndices = run.slice(cursor);
          chunks.push({
            pageIndex: para.pageIndex,
            blockIndex: para.blockIndex,
            wordTokens: sliceIndices.map((t) => para.tokens[t]),
            sourceRank: rankSchedule[scheduleCursor % rankSchedule.length],
          });
          scheduleCursor += 1;
          break;
        }

        // Look for a sentence end between 8 and 16 words ahead
        let chunkLen = 12;
        for (let probe = 8; probe <= Math.min(16, remaining - 4); probe++) {
          const tok = para.tokens[run[cursor + probe - 1]];
          const wordStr = para.plainText.slice(tok.start, tok.end);
          if (/[.!?]$/.test(wordStr)) {
            chunkLen = probe;
            break;
          }
        }

        const sliceIndices = run.slice(cursor, cursor + chunkLen);
        chunks.push({
          pageIndex: para.pageIndex,
          blockIndex: para.blockIndex,
          wordTokens: sliceIndices.map((t) => para.tokens[t]),
          sourceRank: rankSchedule[scheduleCursor % rankSchedule.length],
        });
        scheduleCursor += 1;
        cursor += chunkLen;
      }
    }

    // Slightly offset starting chunk inside each paragraph so highlights feel naturally varied
    // (still 100% deterministic for any given manuscript!)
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
  const bucketQueues: PlagCandidateChunk[][] = buckets.map((bucket) => {
    const queue: PlagCandidateChunk[] = [];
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
  const partiallyTakenChunk = new Map<string, number>();
  let highlightedWords = 0;

  const takeFromBucketChunk = (bIdx: number, limitWords: number): number => {
    const queue = bucketQueues[bIdx];
    let used = 0;
    while (used < limitWords && bucketCursors[bIdx] < queue.length) {
      const cIdx = bucketCursors[bIdx];
      const chunk = queue[cIdx];
      const chunkKey = `${bIdx}:${cIdx}`;
      const alreadyTaken = partiallyTakenChunk.get(chunkKey) ?? 0;
      const availableTokens = chunk.wordTokens.length - alreadyTaken;
      if (availableTokens <= 0) {
        bucketCursors[bIdx] += 1;
        continue;
      }

      const takeCount = Math.min(availableTokens, limitWords - used);
      if (takeCount <= 0) break;

      const blockKey = `${chunk.pageIndex}:${chunk.blockIndex}`;
      const list = rangesByBlockKey.get(blockKey) ?? [];
      const firstTok = chunk.wordTokens[0];
      const lastTok = chunk.wordTokens[alreadyTaken + takeCount - 1];

      // Extend existing range in place if we are topping up a previously trimmed chunk
      const existing = alreadyTaken > 0
        ? list.find((r) => r.start === firstTok.start && r.sourceRank === chunk.sourceRank)
        : undefined;
      if (existing) {
        existing.end = lastTok.end;
      } else {
        list.push({
          start: firstTok.start,
          end: lastTok.end,
          sourceRank: chunk.sourceRank,
        });
        rangesByBlockKey.set(blockKey, list);
      }

      used += takeCount;
      const newTaken = alreadyTaken + takeCount;
      if (newTaken >= chunk.wordTokens.length) {
        partiallyTakenChunk.delete(chunkKey);
        bucketCursors[bIdx] += 1;
      } else {
        partiallyTakenChunk.set(chunkKey, newTaken);
      }
    }
    return used;
  };

  // Pass 1: Fill every page/section bucket up to its exact proportional word quota
  for (let bIdx = 0; bIdx < buckets.length; bIdx++) {
    const quota = bucketQuotas[bIdx];
    if (quota <= 0) continue;
    const added = takeFromBucketChunk(bIdx, quota);
    bucketAssigned[bIdx] += added;
    highlightedWords += added;
  }

  // Pass 2: Top up any tiny shortfall globally across the most under-represented buckets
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
    const added = takeFromBucketChunk(bestBucketIdx, targetWords - highlightedWords);
    if (added <= 0) break;
    bucketAssigned[bestBucketIdx] += added;
    highlightedWords += added;
  }

  const updatedPages: DocPage[] = cleanedPages.map((page, pageIndex) => {
    let blockIndex = 0;
    const updatedHtml = page.html.replace(
      /(<(h[1-6]|p|div|li)\b[^>]*>)([\s\S]*?)(<\/\2>)/gi,
      (fullMatch, openTag: string, _tagName: string, innerHtml: string, closeTag: string) => {
        const currentBlockIdx = blockIndex;
        blockIndex += 1;
        const ranges = rangesByBlockKey.get(`${pageIndex}:${currentBlockIdx}`);
        if (!ranges || ranges.length === 0) {
          return fullMatch;
        }
        const plainText = stripTagsToPlainSingleLine(innerHtml);
        return `${openTag}${renderPlagiarismParagraphHtml(plainText, ranges)}${closeTag}`;
      }
    );
    return { ...page, html: updatedHtml };
  });

  return {
    pages: updatedPages,
    highlightedWords,
    totalEligibleWords,
  };
}

/**
 * Proportionally and deterministically scales DrillBit AI cyan-highlighted words across
 * all editable DrillBit AI body pages to match `targetAiPercent` (0..100).
 *
 * Guarantees:
 * - 0% removes all cyan AI highlights (0 words highlighted).
 * - Increasing AI % monotonically adds cyan highlighted words; decreasing removes them.
 * - Uses stylometric cluster scoring so realistic AI-like clusters are highlighted first,
 *   while allowing smooth exact word-level scaling all the way up to 100% of eligible body text.
 * - Strictly excludes ALL headings, tables/figures, standalone references, and everything
 *   from `Reference:` / `References` / `Bibliography` onward across all pages.
 */
export function scaleAiHighlightsToPercent(
  pages: DocPage[],
  targetAiPercent: number
): {
  pages: DocPage[];
  highlightedWords: number;
  totalEligibleWords: number;
  highlightedSentences: number;
} {
  const safePct = clampAiPercent(targetAiPercent);
  const cleanedPages = pages.map((page) => ({
    ...page,
    html: clearAiHighlightsInHtml(page.html),
  }));

  interface ParsedAiBlock {
    pageIndex: number;
    sectionIndex: number;
    lineIndex: number;
    plain: string;
    tokens: WordTokenOffset[];
    wordCount: number;
    eligible: boolean;
    score: number;
  }

  const parsedByPage: ParsedAiBlock[][] = [];
  const candidates: ParsedAiBlock[] = [];
  let inReferences = false;
  let currentSectionIndex = 0;
  let totalEligibleWords = 0;

  cleanedPages.forEach((page, pageIndex) => {
    const blocks: ParsedAiBlock[] = [];
    const blockRegex = /(<(h[1-6]|p|div|li)\b[^>]*>)([\s\S]*?)(<\/\2>)/gi;
    let match: RegExpExecArray | null;

    while ((match = blockRegex.exec(page.html)) !== null) {
      const openTag = match[1];
      const tagName = match[2].toLowerCase();
      const innerHtml = match[3];
      const plain = stripTagsToPlainSingleLine(innerHtml);
      const tokens = tokenizeNonWhitespaceWords(plain);

      if (isAiReferenceBoundaryLine(plain)) {
        inReferences = true;
      }

      if (!inReferences && isSectionHeadingBlock(openTag, tagName)) {
        currentSectionIndex += 1;
      }

      const eligible =
        !inReferences &&
        !/^h[1-6]$/.test(tagName) &&
        tokens.length >= 2 &&
        !isStandaloneReferenceEntryText(plain) &&
        !/<(table|figure|img)\b/i.test(innerHtml);

      if (eligible) {
        totalEligibleWords += tokens.length;
      }

      // Give every eligible body prose line at least score 1 so scaling up to 100% can cover all body text,
      // while high-AI-likelihood academic sentences always remain ranked at the very top
      const rawScore = eligible ? scoreSentenceAiLikelihood(plain) : 0;
      const score = eligible ? Math.max(1, rawScore) : 0;

      const blockInfo: ParsedAiBlock = {
        pageIndex,
        sectionIndex: currentSectionIndex,
        lineIndex: blocks.length,
        plain,
        tokens,
        wordCount: tokens.length,
        eligible,
        score,
      };
      blocks.push(blockInfo);

      if (eligible) {
        candidates.push(blockInfo);
      }
    }

    parsedByPage.push(blocks);
  });

  if (safePct <= 0 || totalEligibleWords === 0 || candidates.length === 0) {
    return {
      pages: cleanedPages,
      highlightedWords: 0,
      totalEligibleWords,
      highlightedSentences: 0,
    };
  }

  const targetWords = Math.min(
    totalEligibleWords,
    Math.max(1, Math.round((safePct / 100) * totalEligibleWords))
  );

  // Boost contiguous sentence neighborhoods for authentic DrillBit AI highlight clusters
  const scoredCandidates = candidates.map((cand) => {
    const pageBlocks = parsedByPage[cand.pageIndex];
    const prevScore = pageBlocks[cand.lineIndex - 1]?.score ?? 0;
    const nextScore = pageBlocks[cand.lineIndex + 1]?.score ?? 0;
    const clusterScore = cand.score + prevScore * 0.22 + nextScore * 0.22;
    return { ...cand, clusterScore };
  });

  // Apportion targetWords evenly across all (pageIndex, sectionIndex) buckets by word count
  const buckets = groupItemsIntoPageSectionBuckets(scoredCandidates, 50);
  const bucketQuotas = allocateWordQuotasByBucket(
    buckets.map((b) => b.totalWords),
    targetWords
  );

  // Map `pageIndex:lineIndex` -> number of words to highlight from the start of that line
  const selectedWordCounts = new Map<string, number>();
  let highlightedWords = 0;

  for (let bIdx = 0; bIdx < buckets.length; bIdx++) {
    const quota = bucketQuotas[bIdx];
    if (quota <= 0) continue;

    const sortedInBucket = [...buckets[bIdx].items].sort((a, b) => {
      if (b.clusterScore !== a.clusterScore) return b.clusterScore - a.clusterScore;
      if (a.pageIndex !== b.pageIndex) return a.pageIndex - b.pageIndex;
      return a.lineIndex - b.lineIndex;
    });

    let bucketAssigned = 0;
    for (const item of sortedInBucket) {
      if (bucketAssigned >= quota) break;
      const takeWords = Math.min(item.tokens.length, quota - bucketAssigned);
      if (takeWords <= 0) break;

      selectedWordCounts.set(`${item.pageIndex}:${item.lineIndex}`, takeWords);
      bucketAssigned += takeWords;
      highlightedWords += takeWords;
    }
  }

  const nextPages: DocPage[] = cleanedPages.map((page, pageIndex) => {
    const blocks = parsedByPage[pageIndex];
    if (blocks.length === 0) return page;

    let cursor = 0;
    const updatedHtml = page.html.replace(
      /(<(h[1-6]|p|div|li)\b[^>]*>)([\s\S]*?)(<\/\2>)/gi,
      (fullMatch, openTag: string, _tag: string, innerHtml: string, closeTag: string) => {
        const lineIdx = cursor;
        cursor += 1;
        const takeWords = selectedWordCounts.get(`${pageIndex}:${lineIdx}`);
        if (!takeWords) return fullMatch;

        const blockInfo = blocks[lineIdx];
        if (!blockInfo || blockInfo.tokens.length === 0) return fullMatch;

        if (takeWords >= blockInfo.tokens.length) {
          const trimmedInner = innerHtml.replace(/^\s+/, '').replace(/\s+$/, '');
          if (!trimmedInner) return fullMatch;
          return `${openTag}<span class="highlight-ai" data-ai-highlight="true">${trimmedInner} </span>${closeTag}`;
        }

        // Exact partial sentence prefix highlight on the single boundary sentence for smooth word-level scaling
        const plain = blockInfo.plain;
        const cutEnd = blockInfo.tokens[takeWords - 1].end;
        const highlightedPart = plain.slice(0, cutEnd).trim();
        const remainderPart = plain.slice(cutEnd).replace(/^\s+/, '');
        if (!highlightedPart) return fullMatch;

        return `${openTag}<span class="highlight-ai" data-ai-highlight="true">${escapeHtml(highlightedPart)} </span>${escapeHtml(remainderPart)}${closeTag}`;
      }
    );

    return { ...page, html: updatedHtml };
  });

  return {
    pages: nextPages,
    highlightedWords,
    totalEligibleWords,
    highlightedSentences: selectedWordCounts.size,
  };
}
