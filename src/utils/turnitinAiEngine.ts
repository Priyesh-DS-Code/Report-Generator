import type { DocBlock, DocPage } from '../types/report';
import type { TurnitinAiDetectionStats, TurnitinAiHighlightKind } from '../types/turnitinAi';
import { countWordsFromHtml, escapeHtml, makeDocPageId } from './docPageEditor';
import {
  isHeadingLikeParagraph,
  isReferenceHeadingText,
  isStandaloneReferenceEntryText,
} from './highlightEngine';
import { splitIntoAiSentences } from './aiReportEngine';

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

function isCenteredBlock(openTag: string): boolean {
  return /text-align\s*:\s*center/i.test(openTag);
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

function sliceFirstWordsOffset(text: string, maxWords: number): number {
  if (maxWords <= 0) return 0;
  const regex = /\S+/g;
  let count = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    count += 1;
    if (count >= maxWords) {
      return match.index + match[0].length;
    }
  }
  return text.length;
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
    blockIndex: number;
    plainText: string;
    totalWords: number;
    units: SentenceUnit[];
  }

  const eligibleParas: ParsedPara[] = [];
  let totalEligibleWords = 0;
  let inReferencesSection = false;

  cleanedPages.forEach((page, pageIndex) => {
    const blockRegex = /(<(h[1-6]|p|div|li)\b[^>]*>)([\s\S]*?)(<\/\2>)/gi;
    let match: RegExpExecArray | null;
    let blockIndex = 0;

    while ((match = blockRegex.exec(page.html)) !== null) {
      const openTag = match[1];
      const lowerTag = match[2].toLowerCase();
      const innerHtml = match[3];
      const plainText = stripTurnitinAiHtmlToPlain(innerHtml);
      const currentBlockIdx = blockIndex;
      blockIndex += 1;

      if (isReferenceHeadingText(plainText)) {
        inReferencesSection = true;
        continue;
      }

      const eligible =
        !inReferencesSection &&
        lowerTag === 'p' &&
        !/\bdoc-h[1-6]\b/i.test(openTag) &&
        !isCenteredBlock(openTag) &&
        !isHeadingLikeParagraph(plainText, isInnerHtmlAllBold(innerHtml)) &&
        !isStandaloneReferenceEntryText(plainText) &&
        !/<(table|figure|img)\b/i.test(innerHtml) &&
        plainText.length >= 30;

      if (!eligible) continue;

      const units = splitParagraphIntoSentenceOffsets(plainText);
      const wc = units.reduce((acc, u) => acc + u.wordCount, 0);
      if (wc < 5) continue;

      totalEligibleWords += wc;
      eligibleParas.push({
        pageIndex,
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
    blockIndex: number;
    paraOrder: number;
    sentOrder: number;
    unit: SentenceUnit;
  }

  const allSentences: SentenceCandidate[] = [];
  eligibleParas.forEach((p, pIdx) => {
    p.units.forEach((u, sIdx) => {
      allSentences.push({
        pageIndex: p.pageIndex,
        blockIndex: p.blockIndex,
        paraOrder: pIdx,
        sentOrder: sIdx,
        unit: u,
      });
    });
  });

  // Deterministic interleaved priority order so highlights expand naturally from Page 3 paragraphs onward
  const rangesByBlockKey = new Map<string, AiHighlightRange[]>();
  const usedSentences = new Set<string>();
  let aiOnlyWords = 0;
  let aiParaphrasedWords = 0;

  const assignKind = (kind: TurnitinAiHighlightKind, targetWords: number, startOffset: number) => {
    if (targetWords <= 0) return 0;
    let assigned = 0;
    for (let i = 0; i < allSentences.length && assigned < targetWords; i++) {
      const idx = (startOffset + i) % allSentences.length;
      const item = allSentences[idx];
      const key = `${item.paraOrder}:${item.sentOrder}`;
      if (usedSentences.has(key)) continue;

      const remaining = targetWords - assigned;
      const blockKey = `${item.pageIndex}:${item.blockIndex}`;
      const list = rangesByBlockKey.get(blockKey) ?? [];

      if (item.unit.wordCount <= remaining + 3) {
        usedSentences.add(key);
        list.push({
          start: item.unit.start,
          end: item.unit.end,
          kind,
        });
        rangesByBlockKey.set(blockKey, list);
        assigned += item.unit.wordCount;
      } else {
        // Take exact partial slice when close to target so word counts scale smoothly step-by-step
        const sentenceText = eligibleParas[item.paraOrder].plainText.slice(
          item.unit.start,
          item.unit.end
        );
        const partialEndOffset = sliceFirstWordsOffset(sentenceText, remaining);
        if (partialEndOffset > 0) {
          usedSentences.add(key);
          list.push({
            start: item.unit.start,
            end: item.unit.start + partialEndOffset,
            kind,
          });
          rangesByBlockKey.set(blockKey, list);
          assigned += remaining;
        }
      }
    }
    return assigned;
  };

  aiOnlyWords = assignKind('ai-only', targetOnlyWords, 0);
  // Assign purple paraphrased sentences starting from later sentences so both colors read distinctly
  const purpleStart = Math.min(
    Math.max(0, allSentences.length - 1),
    Math.floor(allSentences.length * 0.45)
  );
  aiParaphrasedWords = assignKind('ai-paraphrased', targetParaWords, purpleStart);

  let aiOnlyGroupCount = 0;
  let aiParaphrasedGroupCount = 0;

  const updatedPages: DocPage[] = cleanedPages.map((page, pageIndex) => {
    let blockIndex = 0;
    const updatedHtml = page.html.replace(
      /(<(h[1-6]|p|div|li)\b[^>]*>)([\s\S]*?)(<\/\2>)/gi,
      (fullMatch, openTag: string, _tag: string, innerHtml: string, closeTag: string) => {
        const currentBlockIdx = blockIndex;
        blockIndex += 1;
        const ranges = rangesByBlockKey.get(`${pageIndex}:${currentBlockIdx}`);
        if (!ranges || ranges.length === 0) return fullMatch;

        const plainText = stripTurnitinAiHtmlToPlain(innerHtml);
        const rendered = renderTurnitinAiParagraphHtml(plainText, ranges);

        // Count merged contiguous groups per kind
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
