import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { DocBlock, TextSegment } from '../types/report';
import type { ParsedDocxResult } from './docxParser';
import { calculateWordCount } from './reportMath';
import {
  isHeadingLikeParagraph,
  isReferenceHeadingText,
  isStandaloneReferenceEntryText,
  makeSegmentId,
  mergeAdjacentPlainSegments,
} from './highlightEngine';

// Configure local Vite-bundled PDF.js worker in browser environments
if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString();
}

interface PositionedTextRun {
  str: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
  bold: boolean;
  italic: boolean;
}

interface ReconstructedLine {
  pageIndex: number;
  pageHeight: number;
  y: number;
  xStart: number;
  xEnd: number;
  fontSize: number;
  text: string;
  allBold: boolean;
  allItalic: boolean;
  runs: PositionedTextRun[];
}

function cleanFileNameTitle(fileName: string): string {
  return (
    fileName
      .replace(/\.pdf$/i, '')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'Uploaded PDF Manuscript'
  );
}

function isRunningHeaderOrPageNumber(line: ReconstructedLine): boolean {
  const trimmed = line.text.trim();
  if (!trimmed) return true;
  const nearBottom = line.y < line.pageHeight * 0.085;
  const nearTop = line.y > line.pageHeight * 0.935;
  if (!nearBottom && !nearTop) return false;
  // Isolated page numbers like "1", "- 4 -", "Page 3", "3 / 12"
  return /^(?:[-–—]\s*)?(?:page\s*)?\d{1,4}(?:\s*(?:\/|of)\s*\d{1,4})?(?:\s*[-–—])?$/i.test(
    trimmed
  );
}

function computeMedian(values: number[]): number {
  if (values.length === 0) return 11;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function buildLinesFromRuns(
  runs: PositionedTextRun[],
  pageIndex: number,
  pageHeight: number
): ReconstructedLine[] {
  if (runs.length === 0) return [];

  // Sort primarily top-to-bottom (descending Y), secondarily left-to-right (ascending X)
  const sorted = [...runs].sort((a, b) => {
    const tol = Math.max(2.5, Math.min(a.fontSize, b.fontSize) * 0.35);
    if (Math.abs(a.y - b.y) > tol) {
      return b.y - a.y;
    }
    return a.x - b.x;
  });

  const grouped: PositionedTextRun[][] = [];
  for (const run of sorted) {
    const currentGroup = grouped[grouped.length - 1];
    if (!currentGroup) {
      grouped.push([run]);
      continue;
    }
    const refRun = currentGroup[0];
    const tol = Math.max(2.5, Math.min(refRun.fontSize, run.fontSize) * 0.38);
    if (Math.abs(refRun.y - run.y) <= tol) {
      currentGroup.push(run);
    } else {
      grouped.push([run]);
    }
  }

  const lines: ReconstructedLine[] = [];
  for (const group of grouped) {
    group.sort((a, b) => a.x - b.x);
    let combined = '';
    let prevEnd = group[0].x;
    let maxFont = 0;
    let nonEmptyCount = 0;
    let boldCount = 0;
    let italicCount = 0;

    for (let i = 0; i < group.length; i++) {
      const r = group[i];
      maxFont = Math.max(maxFont, r.fontSize);
      if (i > 0) {
        const gap = r.x - prevEnd;
        const needsSpace =
          gap > Math.max(1.4, r.fontSize * 0.16) &&
          combined.length > 0 &&
          !/\s$/.test(combined) &&
          !/^\s/.test(r.str);
        if (needsSpace) {
          combined += ' ';
        }
      }
      combined += r.str;
      prevEnd = Math.max(prevEnd, r.x + r.width);

      if (r.str.trim().length > 0) {
        nonEmptyCount += 1;
        if (r.bold) boldCount += 1;
        if (r.italic) italicCount += 1;
      }
    }

    const cleanedText = combined.replace(/\s+/g, ' ').trim();
    if (!cleanedText) continue;

    lines.push({
      pageIndex,
      pageHeight,
      y: group[0].y,
      xStart: group[0].x,
      xEnd: prevEnd,
      fontSize: maxFont || 11,
      text: cleanedText,
      allBold: nonEmptyCount > 0 && boldCount === nonEmptyCount,
      allItalic: nonEmptyCount > 0 && italicCount === nonEmptyCount,
      runs: group,
    });
  }

  return lines.filter((line) => !isRunningHeaderOrPageNumber(line));
}

function joinLineTexts(lines: ReconstructedLine[]): string {
  let out = '';
  for (let i = 0; i < lines.length; i++) {
    const part = lines[i].text;
    if (i === 0) {
      out = part;
      continue;
    }
    // Rejoin hyphenated line breaks cleanly when next line starts with a lowercase letter
    if (/[a-zA-Z]-$/.test(out) && /^[a-z]/.test(part)) {
      out = out.slice(0, -1) + part;
    } else {
      out = `${out} ${part}`;
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

function isLineHeadingCandidate(
  line: ReconstructedLine,
  medianBodyFontSize: number,
  isFirstPageTop: boolean
): { isHeading: boolean; level: 1 | 2 | 3 } {
  const text = line.text.trim();
  if (!text || text.length > 180) {
    return { isHeading: false, level: 2 };
  }

  if (isReferenceHeadingText(text)) {
    return { isHeading: true, level: 2 };
  }

  // Distinctly larger font than normal body text
  if (line.fontSize >= medianBodyFontSize * 1.28) {
    return { isHeading: true, level: isFirstPageTop ? 1 : 2 };
  }
  if (line.fontSize >= medianBodyFontSize * 1.12 && text.length <= 140) {
    return { isHeading: true, level: isFirstPageTop ? 1 : 2 };
  }

  // Standard section labels or short standalone all-bold headings
  if (isHeadingLikeParagraph(text, line.allBold)) {
    return { isHeading: true, level: isFirstPageTop ? 1 : 2 };
  }

  // Numbered headings like "1. Introduction" or "2.1 Soil Moisture"
  if (
    /^(?:\d+(?:\.\d+)*|[IVXLCDM]+)\s*[.)]\s+[A-Z][^\n]{1,95}$/.test(text) &&
    !/[.!?]\s+[A-Z]/.test(text) &&
    !isStandaloneReferenceEntryText(text)
  ) {
    return { isHeading: true, level: 2 };
  }

  return { isHeading: false, level: 2 };
}

/**
 * Parses a binary .pdf ArrayBuffer or Uint8Array using PDF.js and reconstructs
 * structured academic headings, paragraphs, metadata, word count, and exact page count.
 */
export async function parsePdfArrayBuffer(
  buffer: ArrayBuffer | Uint8Array,
  fileName = 'document.pdf'
): Promise<ParsedDocxResult> {
  const bytes =
    buffer instanceof Uint8Array
      ? new Uint8Array(buffer)
      : new Uint8Array(buffer);

  if (bytes.byteLength < 5) {
    throw new Error('This PDF file appears to be empty or corrupted.');
  }

  const headerSig = String.fromCharCode(...bytes.subarray(0, 5));
  if (headerSig !== '%PDF-') {
    throw new Error('Invalid PDF file format. Please upload a valid .pdf or .docx document.');
  }

  let loadingTask: pdfjsLib.PDFDocumentLoadingTask;
  let pdf: pdfjsLib.PDFDocumentProxy;
  try {
    loadingTask = pdfjsLib.getDocument({
      data: bytes,
      useSystemFonts: true,
      disableFontFace: true,
      verbosity: 0,
    });
    pdf = await loadingTask.promise;
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/password/i.test(msg)) {
      throw new Error(
        'This PDF is password-protected. Please upload an unlocked PDF or Word (.docx) file.'
      );
    }
    throw new Error(
      'Unable to read this PDF file. Please verify it is a valid .pdf or .docx document.'
    );
  }

  try {
    // 1. Read PDF document metadata
    let metaTitle = '';
    let metaAuthor = '';
    try {
      const meta = await pdf.getMetadata();
      const info = (meta?.info ?? {}) as Record<string, unknown>;
      if (typeof info.Title === 'string') metaTitle = info.Title.trim();
      if (typeof info.Author === 'string') metaAuthor = info.Author.trim();
    } catch {
      // Metadata is optional
    }

    // 2. Extract positioned text runs across all PDF pages
    const allLines: ReconstructedLine[] = [];
    const bodyFontSamples: number[] = [];
    let landscapePageCount = 0;

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1 });
      if (viewport.width > viewport.height) {
        landscapePageCount += 1;
      }
      const textContent = await page.getTextContent();
      const styles = (textContent.styles ?? {}) as Record<
        string,
        { fontFamily?: string }
      >;

      const runs: PositionedTextRun[] = [];
      for (const rawItem of textContent.items) {
        if (!('str' in rawItem)) continue;
        const str = rawItem.str;
        if (!str) continue;

        const transform = rawItem.transform ?? [1, 0, 0, 1, 0, 0];
        const x = Number(transform[4]) || 0;
        const y = Number(transform[5]) || 0;
        const scaleX = Math.hypot(Number(transform[0]) || 0, Number(transform[1]) || 0);
        const scaleY = Math.hypot(Number(transform[2]) || 0, Number(transform[3]) || 0);
        const fontSize = Math.round((scaleY || scaleX || rawItem.height || 11) * 10) / 10;
        const width = Math.max(0, Number(rawItem.width) || 0);

        const fontKey = rawItem.fontName || '';
        const fontFamily = styles[fontKey]?.fontFamily || '';
        const fontDesc = `${fontKey} ${fontFamily}`;
        const bold = /bold|black|heavy|semibold|demi|medi/i.test(fontDesc);
        const italic = /italic|oblique/i.test(fontDesc);

        runs.push({ str, x, y, width, fontSize, bold, italic });
        if (str.trim().length >= 3) {
          bodyFontSamples.push(fontSize);
        }
      }

      const pageLines = buildLinesFromRuns(runs, pageNum - 1, viewport.height);
      allLines.push(...pageLines);
    }

    if (allLines.length === 0) {
      throw new Error(
        'No selectable text was found in this PDF (it may be a scanned image). Please upload a text-based PDF or Word (.docx) file.'
      );
    }

    const medianBodyFontSize = computeMedian(bodyFontSamples);

    // Estimate typical body line spacing and right margin per page
    const spacingSamples: number[] = [];
    const maxRightByPage = new Map<number, number>();
    for (let i = 0; i < allLines.length; i++) {
      const line = allLines[i];
      maxRightByPage.set(
        line.pageIndex,
        Math.max(maxRightByPage.get(line.pageIndex) ?? 0, line.xEnd)
      );
      if (i > 0 && allLines[i - 1].pageIndex === line.pageIndex) {
        const dy = allLines[i - 1].y - line.y;
        if (dy > line.fontSize * 0.7 && dy < line.fontSize * 2.2) {
          spacingSamples.push(dy);
        }
      }
    }
    const typicalLineSpacing =
      spacingSamples.length > 0
        ? computeMedian(spacingSamples)
        : medianBodyFontSize * 1.35;

    // 3. Reconstruct structured heading and paragraph DocBlocks
    const blocks: DocBlock[] = [];
    let pendingParagraphLines: ReconstructedLine[] = [];
    let firstHeadingTitle = '';
    let seenTitleBlock = false;
    let inReferencesSection = false;

    const flushParagraph = () => {
      if (pendingParagraphLines.length === 0) return;
      const text = joinLineTexts(pendingParagraphLines);
      if (text) {
        const allBold = pendingParagraphLines.every((l) => l.allBold);
        const allItalic = pendingParagraphLines.every((l) => l.allItalic);
        const segments: TextSegment[] = mergeAdjacentPlainSegments([
          {
            id: makeSegmentId('pdf'),
            text,
            bold: allBold || undefined,
            italic: allItalic || undefined,
          },
        ]);
        blocks.push({
          id: makeSegmentId('blk-pdf-p'),
          type: 'paragraph',
          align: inReferencesSection ? 'left' : 'justify',
          segments,
        });
      }
      pendingParagraphLines = [];
    };

    let idx = 0;
    while (idx < allLines.length) {
      const line = allLines[idx];
      const isFirstPageTop = line.pageIndex === 0 && !seenTitleBlock && blocks.length === 0;
      const headingCheck = isLineHeadingCandidate(line, medianBodyFontSize, isFirstPageTop);

      if (headingCheck.isHeading) {
        flushParagraph();

        // Merge multi-line large titles (e.g. a 2-line centered manuscript title on Page 1)
        const headingLines: ReconstructedLine[] = [line];
        if (headingCheck.level === 1 && isFirstPageTop) {
          while (idx + 1 < allLines.length) {
            const next = allLines[idx + 1];
            const dy = line.y - next.y;
            const sameLargeFont = Math.abs(next.fontSize - line.fontSize) <= 1.2;
            const closeVertically =
              next.pageIndex === line.pageIndex &&
              dy > 0 &&
              dy < line.fontSize * 2.2 * headingLines.length;
            if (sameLargeFont && closeVertically && !isReferenceHeadingText(next.text)) {
              headingLines.push(next);
              idx += 1;
            } else {
              break;
            }
          }
          seenTitleBlock = true;
        }

        const headingText = joinLineTexts(headingLines);
        if (isReferenceHeadingText(headingText)) {
          inReferencesSection = true;
        }
        if (!firstHeadingTitle && headingText.length >= 4) {
          firstHeadingTitle = headingText;
        }

        blocks.push({
          id: makeSegmentId('blk-pdf-h'),
          type: 'heading',
          level: headingCheck.level,
          align: headingCheck.level === 1 ? 'center' : 'left',
          segments: [
            {
              id: makeSegmentId('pdf-h'),
              text: headingText,
              bold: true,
            },
          ],
        });
        idx += 1;
        continue;
      }

      // Decide whether to start a new paragraph before appending this body line
      if (pendingParagraphLines.length > 0) {
        const prev = pendingParagraphLines[pendingParagraphLines.length - 1];
        const samePage = prev.pageIndex === line.pageIndex;
        const dy = samePage ? prev.y - line.y : Number.POSITIVE_INFINITY;
        const pageRight = maxRightByPage.get(prev.pageIndex) ?? prev.xEnd;
        const prevLineRatio = pageRight > 0 ? prev.xEnd / pageRight : 1;

        const hasLargeVerticalGap =
          samePage && dy > Math.max(typicalLineSpacing * 1.32, prev.fontSize * 1.75);
        const startsNewListOrRef =
          /^(?:\[\d{1,3}\]|\d{1,3}[.)]|[•●▪◦\-–—])\s+/.test(line.text) ||
          isStandaloneReferenceEntryText(line.text);
        const endsShortSentence =
          samePage &&
          prevLineRatio < 0.78 &&
          /[.!?:"”’)]$/.test(prev.text);
        const indentedNewParagraph =
          samePage &&
          line.xStart - prev.xStart > Math.max(12, line.fontSize * 1.2) &&
          /[.!?:"”’)]$/.test(prev.text);
        const newPageAfterSentence =
          !samePage && (inReferencesSection || /[.!?:"”’)]$/.test(prev.text));

        if (
          hasLargeVerticalGap ||
          startsNewListOrRef ||
          endsShortSentence ||
          indentedNewParagraph ||
          newPageAfterSentence
        ) {
          flushParagraph();
        }
      }

      pendingParagraphLines.push(line);
      idx += 1;
    }

    flushParagraph();

    const genericTitle =
      !metaTitle ||
      /^(untitled|microsoft word|document\d*|slide\s*\d*)$/i.test(metaTitle) ||
      /\.(docx?|pdf)$/i.test(metaTitle);

    const resolvedTitle = !genericTitle
      ? metaTitle
      : firstHeadingTitle || cleanFileNameTitle(fileName);

    const resolvedAuthor = metaAuthor || 'Author Name';
    const wordCount = calculateWordCount(blocks);

    const pageOrientation: 'portrait' | 'landscape' =
      landscapePageCount > pdf.numPages / 2 ? 'landscape' : 'portrait';

    return {
      title: resolvedTitle,
      authorName: resolvedAuthor,
      blocks,
      wordCount,
      pageCount: Math.max(1, pdf.numPages),
      pageOrientation,
    };
  } finally {
    await loadingTask.destroy().catch(() => {});
  }
}
