import type { DocBlock, GradeInfo, MatchedSource } from '../types/report';

export function generateSubmissionId(rng: () => number = Math.random): string {
  const min = 1000000;
  const max = 9999999;
  const value = Math.floor(rng() * (max - min + 1)) + min;
  return String(value);
}

export function formatTimestamp(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const yyyy = date.getFullYear();
  const mm = pad(date.getMonth() + 1);
  const dd = pad(date.getDate());
  const hh = pad(date.getHours());
  const mi = pad(date.getMinutes());
  const ss = pad(date.getSeconds());
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`;
}

export function clampPercent(value: number, min = 0, max = 100): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function clampDecimalPercent(value: number, min = 0, max = 100): number {
  if (!Number.isFinite(value)) return min;
  const clamped = Math.max(min, Math.min(max, value));
  return Math.round(clamped * 100) / 100;
}

export function getOverallSimilarity(journalPercent: number, internetPercent: number): number {
  return clampPercent(journalPercent + internetPercent, 0, 100);
}

export function getGradeInfo(similarityPercent: number): GradeInfo {
  const pct = clampPercent(similarityPercent, 0, 100);
  if (pct <= 10) {
    return {
      grade: 'A',
      label: 'A-Satisfactory (0-10%)',
      range: '0-10%',
      colorHex: '#0E7A2B',
      bgHex: '#0E7A2B',
      borderHex: '#0B5E22',
    };
  }
  if (pct <= 40) {
    return {
      grade: 'B',
      label: 'B-Upgrade (11-40%)',
      range: '11-40%',
      colorHex: '#2B3A99',
      bgHex: '#2B3A99',
      borderHex: '#1F2A70',
    };
  }
  if (pct <= 60) {
    return {
      grade: 'C',
      label: 'C-Poor (41-60%)',
      range: '41-60%',
      colorHex: '#D49B00',
      bgHex: '#D49B00',
      borderHex: '#A67900',
    };
  }
  return {
    grade: 'D',
    label: 'D-Unacceptable (61-100%)',
    range: '61-100%',
    colorHex: '#C5221F',
    bgHex: '#C5221F',
    borderHex: '#9E1B34',
  };
}

export function getSimilarityColor(similarityPercent: number): string {
  const pct = clampPercent(similarityPercent, 0, 100);
  if (pct <= 10) return '#0E7A2B';
  if (pct <= 40) return '#2B3A99';
  if (pct <= 60) return '#D49B00';
  return '#C5221F';
}

export function countWordsInText(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function calculateWordCount(blocks: DocBlock[]): number {
  let total = 0;
  for (const block of blocks) {
    if (block.type === 'paragraph' || block.type === 'heading') {
      const joined = block.segments.map((s) => s.text).join('');
      total += countWordsInText(joined);
    } else if (block.type === 'table') {
      for (const row of block.rows) {
        for (const cell of row) {
          total += countWordsInText(cell);
        }
      }
      if (block.caption) {
        total += countWordsInText(block.caption);
      }
    } else if (block.type === 'image' && block.caption) {
      total += countWordsInText(block.caption);
    }
  }
  return total;
}

export function estimatePageCount(blocks: DocBlock[], wordCount?: number): number {
  const words = wordCount ?? calculateWordCount(blocks);
  const imageCount = blocks.filter((b) => b.type === 'image').length;
  const tableCount = blocks.filter((b) => b.type === 'table').length;
  // Standard academic manuscript density (~280 words/page + tables & figures)
  const contentPages = Math.max(1, Math.ceil(words / 280 + imageCount * 0.45 + tableCount * 0.35));
  return contentPages;
}

export function syncSourcesToChartPercentages(sources: MatchedSource[]): {
  journalPercent: number;
  internetPercent: number;
} {
  let journalRaw = 0;
  let internetRaw = 0;
  for (const src of sources) {
    const val = Math.max(0, Number(src.similarityPercent) || 0);
    if (src.sourceType === 'Publication') {
      journalRaw += val;
    } else {
      internetRaw += val;
    }
  }
  let journalPercent = Math.round(journalRaw);
  let internetPercent = Math.round(internetRaw);
  if (journalPercent + internetPercent > 100) {
    const scale = 100 / (journalPercent + internetPercent);
    journalPercent = Math.round(journalPercent * scale);
    internetPercent = Math.max(0, 100 - journalPercent);
  }
  return { journalPercent, internetPercent };
}

export interface PieGeometry {
  journalRatio: number;
  internetRatio: number;
  journalAngleDeg: number;
  internetAngleDeg: number;
}

export function computePieGeometry(journalPercent: number, internetPercent: number): PieGeometry {
  const j = Math.max(0, journalPercent);
  const i = Math.max(0, internetPercent);
  const sum = j + i;
  if (sum <= 0) {
    return {
      journalRatio: 0.5,
      internetRatio: 0.5,
      journalAngleDeg: 180,
      internetAngleDeg: 180,
    };
  }
  const journalRatio = j / sum;
  const internetRatio = i / sum;
  return {
    journalRatio,
    internetRatio,
    journalAngleDeg: journalRatio * 360,
    internetAngleDeg: internetRatio * 360,
  };
}

export interface DonutGeometry {
  wordsRatio: number;
  refBibRatio: number;
  remainingRatio: number;
  wordsAngleDeg: number;
  refBibAngleDeg: number;
  remainingAngleDeg: number;
}

export function computeDonutGeometry(wordsLt14Percent: number, refBibPercent: number): DonutGeometry {
  const w = clampDecimalPercent(wordsLt14Percent, 0, 100);
  const r = clampDecimalPercent(refBibPercent, 0, 100);
  const sum = w + r;
  if (sum <= 0) {
    return {
      wordsRatio: 0,
      refBibRatio: 0,
      remainingRatio: 1,
      wordsAngleDeg: 0,
      refBibAngleDeg: 0,
      remainingAngleDeg: 360,
    };
  }
  // When sum <= 100, show proportions relative to total 100% ring (remaining is white/light track)
  // Actually in DrillBit's Report Content donut, Words < 14 and Ref/Bib share the ring proportionally
  // or against 100% — let's check visually: in DrillBit, 23% lavender takes ~88% of ring and 3% soft warm gray takes ~12% of ring, OR proportionally w/(w+r).
  // Let's normalize by sum if we want both segments clearly visible like DrillBit's 23% vs 3% donut (where 23/(23+3)=88.5% lavender and 3/(23+3)=11.5% warm gray)!
  const wordsRatio = w / sum;
  const refBibRatio = r / sum;
  return {
    wordsRatio,
    refBibRatio,
    remainingRatio: 0,
    wordsAngleDeg: wordsRatio * 360,
    refBibAngleDeg: refBibRatio * 360,
    remainingAngleDeg: 0,
  };
}

export function polarToCartesian(cx: number, cy: number, radius: number, angleInDegrees: number) {
  const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180.0;
  return {
    x: cx + radius * Math.cos(angleInRadians),
    y: cy + radius * Math.sin(angleInRadians),
  };
}

export interface ChartCalloutGeometry {
  side: 'left' | 'right';
  midAngleDeg: number;
  anchor: { x: number; y: number };
  elbow: { x: number; y: number };
  boxEnd: { x: number; y: number };
  boxTopPct: number;
  visible: boolean;
}

export interface ComputeCalloutOptions {
  cx: number;
  cy: number;
  viewWidth: number;
  viewHeight: number;
  startAngleDeg: number;
  endAngleDeg: number;
  anchorRadius: number;
  elbowRadius: number;
  fallbackSide: 'left' | 'right';
  fallbackCenterY: number;
  leftBoxEndX: number;
  rightBoxEndX: number;
  minCenterY: number;
  maxCenterY: number;
}

export function computeChartCalloutGeometry(opts: ComputeCalloutOptions): ChartCalloutGeometry {
  const {
    cx,
    cy,
    viewHeight,
    startAngleDeg,
    endAngleDeg,
    anchorRadius,
    elbowRadius,
    fallbackSide,
    fallbackCenterY,
    leftBoxEndX,
    rightBoxEndX,
    minCenterY,
    maxCenterY,
  } = opts;

  const sweep = Math.max(0, endAngleDeg - startAngleDeg);
  if (sweep <= 0.01) {
    const y = Math.max(minCenterY, Math.min(maxCenterY, fallbackCenterY));
    const endX = fallbackSide === 'left' ? leftBoxEndX : rightBoxEndX;
    return {
      side: fallbackSide,
      midAngleDeg: ((startAngleDeg % 360) + 360) % 360,
      anchor: { x: cx, y: cy },
      elbow: { x: endX, y },
      boxEnd: { x: endX, y },
      boxTopPct: (y / viewHeight) * 100,
      visible: false,
    };
  }

  const rawMid = (startAngleDeg + endAngleDeg) / 2;
  const midAngleDeg = ((rawMid % 360) + 360) % 360;

  let side: 'left' | 'right' = fallbackSide;
  if (midAngleDeg > 0.001 && midAngleDeg < 179.999) {
    side = 'right';
  } else if (midAngleDeg > 180.001 && midAngleDeg < 359.999) {
    side = 'left';
  }

  const anchor = polarToCartesian(cx, cy, anchorRadius, midAngleDeg);
  const rawElbow = polarToCartesian(cx, cy, elbowRadius, midAngleDeg);
  const clampedY = Math.max(minCenterY, Math.min(maxCenterY, rawElbow.y));
  const boxEndX = side === 'left' ? leftBoxEndX : rightBoxEndX;

  return {
    side,
    midAngleDeg,
    anchor,
    elbow: { x: rawElbow.x, y: clampedY },
    boxEnd: { x: boxEndX, y: clampedY },
    boxTopPct: (clampedY / viewHeight) * 100,
    visible: true,
  };
}

export function describePieSlice(
  cx: number,
  cy: number,
  radius: number,
  startAngle: number,
  endAngle: number
): string {
  const sweep = endAngle - startAngle;
  if (sweep >= 359.99) {
    // Full circle as two semicircles
    const top = polarToCartesian(cx, cy, radius, 0);
    const bottom = polarToCartesian(cx, cy, radius, 180);
    return [
      `M ${cx} ${cy}`,
      `L ${top.x} ${top.y}`,
      `A ${radius} ${radius} 0 1 1 ${bottom.x} ${bottom.y}`,
      `A ${radius} ${radius} 0 1 1 ${top.x} ${top.y}`,
      'Z',
    ].join(' ');
  }
  if (sweep <= 0.01) return '';
  const start = polarToCartesian(cx, cy, radius, startAngle);
  const end = polarToCartesian(cx, cy, radius, endAngle);
  const largeArcFlag = sweep > 180 ? '1' : '0';
  return [
    `M ${cx} ${cy}`,
    `L ${start.x} ${start.y}`,
    `A ${radius} ${radius} 0 ${largeArcFlag} 1 ${end.x} ${end.y}`,
    'Z',
  ].join(' ');
}

export function describeDonutArc(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startAngle: number,
  endAngle: number
): string {
  const sweep = endAngle - startAngle;
  if (sweep <= 0.01) return '';
  if (sweep >= 359.99) {
    return [
      `M ${cx} ${cy - outerR}`,
      `A ${outerR} ${outerR} 0 1 1 ${cx} ${cy + outerR}`,
      `A ${outerR} ${outerR} 0 1 1 ${cx} ${cy - outerR}`,
      `M ${cx} ${cy - innerR}`,
      `A ${innerR} ${innerR} 0 1 0 ${cx} ${cy + innerR}`,
      `A ${innerR} ${innerR} 0 1 0 ${cx} ${cy - innerR}`,
      'Z',
    ].join(' ');
  }
  const outerStart = polarToCartesian(cx, cy, outerR, startAngle);
  const outerEnd = polarToCartesian(cx, cy, outerR, endAngle);
  const innerEnd = polarToCartesian(cx, cy, innerR, endAngle);
  const innerStart = polarToCartesian(cx, cy, innerR, startAngle);
  const largeArc = sweep > 180 ? '1' : '0';
  return [
    `M ${outerStart.x} ${outerStart.y}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${outerEnd.x} ${outerEnd.y}`,
    `L ${innerEnd.x} ${innerEnd.y}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${innerStart.x} ${innerStart.y}`,
    'Z',
  ].join(' ');
}

export interface EstimateBlockOptions {
  charsPerParagraphLine?: number;
  paragraphLineHeightPx?: number;
  paragraphMarginBottomPx?: number;
  charsPerHeadingLine?: number;
  headingLineHeightPx?: number;
  headingH1LineHeightPx?: number;
  headingMarginPx?: number;
}

const DEFAULT_BLOCK_ESTIMATE: Required<EstimateBlockOptions> = {
  charsPerParagraphLine: 112,
  paragraphLineHeightPx: 22.5,
  paragraphMarginBottomPx: 10,
  charsPerHeadingLine: 84,
  headingLineHeightPx: 21,
  headingH1LineHeightPx: 26,
  headingMarginPx: 18,
};

function countWrappedLines(text: string, charsPerLine: number): number {
  const safeChars = Math.max(20, charsPerLine);
  const parts = text.split('\n');
  let total = 0;
  for (const part of parts) {
    const len = part.trim().length;
    total += Math.max(1, Math.ceil(len / safeChars));
  }
  return Math.max(1, total);
}

export function isDividerBlock(block: DocBlock): boolean {
  if (block.type !== 'paragraph') return false;
  const text = block.segments.map((s) => s.text).join('').trim();
  return text.length > 0 && /^[\s\-_=─—.*•~]+$/.test(text);
}

function isHeadingOrDivider(block: DocBlock): boolean {
  return block.type === 'heading' || isDividerBlock(block);
}

/**
 * Estimates visual vertical units for pagination onto A4/Letter pages (~910px printable body height).
 */
export function estimateBlockHeightPx(block: DocBlock, opts?: EstimateBlockOptions): number {
  const cfg = { ...DEFAULT_BLOCK_ESTIMATE, ...opts };
  if (block.type === 'heading') {
    const text = block.segments.map((s) => s.text).join('');
    const lines = countWrappedLines(
      text,
      block.level === 1 ? Math.round(cfg.charsPerHeadingLine * 0.78) : cfg.charsPerHeadingLine
    );
    const lh = block.level === 1 ? cfg.headingH1LineHeightPx : cfg.headingLineHeightPx;
    return lines * lh + cfg.headingMarginPx;
  }
  if (block.type === 'paragraph') {
    const text = block.segments.map((s) => s.text).join('');
    const lines = countWrappedLines(text, cfg.charsPerParagraphLine);
    return lines * cfg.paragraphLineHeightPx + cfg.paragraphMarginBottomPx;
  }
  if (block.type === 'table') {
    const rowHeights = block.rows.reduce((acc, row) => {
      const longestCell = Math.max(...row.map((c) => c.length), 10);
      const colCount = Math.max(1, row.length);
      const charsPerLine = Math.max(14, Math.floor(96 / colCount));
      const lines = Math.max(1, Math.ceil(longestCell / charsPerLine));
      return acc + lines * 18 + 12;
    }, 0);
    return rowHeights + (block.caption ? 24 : 0) + 22;
  }
  // Image block
  return 240 + (block.caption ? 24 : 0) + 20;
}

type ParagraphBlock = Extract<DocBlock, { type: 'paragraph' }>;

function sliceBlockSegments(
  block: ParagraphBlock,
  splitOffset: number
): [ParagraphBlock, ParagraphBlock] | null {
  const leftSegs: ParagraphBlock['segments'] = [];
  const rightSegs: ParagraphBlock['segments'] = [];
  let cursor = 0;

  for (const seg of block.segments) {
    const segLen = seg.text.length;
    const segEnd = cursor + segLen;
    if (segEnd <= splitOffset) {
      leftSegs.push(seg);
    } else if (cursor >= splitOffset) {
      rightSegs.push(seg);
    } else {
      const localCut = splitOffset - cursor;
      const leftText = seg.text.slice(0, localCut);
      const rightText = seg.text.slice(localCut);
      if (leftText.length > 0) {
        leftSegs.push({ ...seg, id: `${seg.id}-a`, text: leftText });
      }
      if (rightText.length > 0) {
        rightSegs.push({ ...seg, id: `${seg.id}-b`, text: rightText });
      }
    }
    cursor = segEnd;
  }

  // Trim trailing whitespace on left, leading whitespace on right
  while (leftSegs.length > 0) {
    const last = leftSegs[leftSegs.length - 1];
    const trimmed = last.text.replace(/\s+$/, '');
    if (trimmed.length === 0) {
      leftSegs.pop();
    } else {
      leftSegs[leftSegs.length - 1] = { ...last, text: trimmed };
      break;
    }
  }
  while (rightSegs.length > 0) {
    const first = rightSegs[0];
    const trimmed = first.text.replace(/^\s+/, '');
    if (trimmed.length === 0) {
      rightSegs.shift();
    } else {
      rightSegs[0] = { ...first, text: trimmed };
      break;
    }
  }

  if (leftSegs.length === 0 || rightSegs.length === 0) return null;
  return [
    { ...block, segments: leftSegs },
    { ...block, id: `${block.id}-cont`, segments: rightSegs },
  ];
}

export function splitParagraphBlockToFit(
  block: ParagraphBlock,
  availableHeightPx: number,
  opts?: EstimateBlockOptions
): [ParagraphBlock, ParagraphBlock] | null {
  const cfg = { ...DEFAULT_BLOCK_ESTIMATE, ...opts };
  const fullText = block.segments.map((s) => s.text).join('');
  if (fullText.trim().length < 80) return null;

  const fitLines = Math.floor(
    (availableHeightPx - cfg.paragraphMarginBottomPx) / cfg.paragraphLineHeightPx
  );
  if (fitLines < 2) return null;

  const targetChars = Math.min(
    fullText.length - 20,
    Math.floor(fitLines * cfg.charsPerParagraphLine)
  );
  if (targetChars < 40) return null;

  // Prefer a clean sentence boundary in the last 30% of the fitted budget
  const minSentenceCut = Math.max(40, Math.floor(targetChars * 0.65));
  let splitIdx = -1;
  const slice = fullText.slice(0, targetChars + 1);
  for (let i = slice.length - 1; i >= minSentenceCut; i--) {
    const ch = slice[i];
    if ((ch === '.' || ch === '!' || ch === '?') && /\s/.test(fullText[i + 1] || '')) {
      splitIdx = i + 1;
      break;
    }
  }

  // Otherwise fall back to the nearest whitespace word boundary at or before targetChars
  if (splitIdx === -1) {
    for (let i = Math.min(targetChars, fullText.length - 1); i >= 30; i--) {
      if (/\s/.test(fullText[i])) {
        splitIdx = i;
        break;
      }
    }
  }

  if (splitIdx <= 0 || splitIdx >= fullText.length - 10) return null;
  return sliceBlockSegments(block, splitIdx);
}

export function paginateBlocks(
  blocks: DocBlock[],
  maxPageHeightPx = 910,
  opts?: EstimateBlockOptions
): DocBlock[][] {
  if (blocks.length === 0) return [[]];
  const cfg = { ...DEFAULT_BLOCK_ESTIMATE, ...opts };
  const minChunkHeightPx = cfg.paragraphLineHeightPx * 2.6 + cfg.paragraphMarginBottomPx;

  const pages: DocBlock[][] = [];
  let currentPage: DocBlock[] = [];
  let currentHeight = 0;

  const queue: DocBlock[] = [...blocks];

  const isOnlyHeadingsOrDividers = (page: DocBlock[]) =>
    page.length > 0 && page.every(isHeadingOrDivider);

  const computeGroupRequiredHeight = (startIdx: number): number => {
    let total = 0;
    let idx = startIdx;
    while (idx < queue.length && isHeadingOrDivider(queue[idx])) {
      total += estimateBlockHeightPx(queue[idx], cfg);
      idx += 1;
    }
    if (idx < queue.length) {
      const nextH = estimateBlockHeightPx(queue[idx], cfg);
      // Require room for at least ~3 lines of a following paragraph (or capped figure height)
      total +=
        queue[idx].type === 'paragraph'
          ? Math.min(nextH, cfg.paragraphLineHeightPx * 3 + cfg.paragraphMarginBottomPx)
          : Math.min(nextH, 260);
    }
    return total;
  };

  let i = 0;
  while (i < queue.length) {
    const block = queue[i];
    const h = estimateBlockHeightPx(block, cfg);

    if (isHeadingOrDivider(block)) {
      const requiredHeight = computeGroupRequiredHeight(i);
      if (
        currentPage.length > 0 &&
        !isOnlyHeadingsOrDividers(currentPage) &&
        currentHeight + requiredHeight > maxPageHeightPx
      ) {
        pages.push(currentPage);
        currentPage = [block];
        currentHeight = h;
      } else {
        currentPage.push(block);
        currentHeight += h;
      }
      i += 1;
      continue;
    }

    if (currentHeight + h <= maxPageHeightPx) {
      currentPage.push(block);
      currentHeight += h;
      i += 1;
      continue;
    }

    // Block overflows remaining space on current page
    const remaining = maxPageHeightPx - currentHeight;

    if (block.type === 'paragraph') {
      const mustStayWithHeading = isOnlyHeadingsOrDividers(currentPage);
      const canTrySplit =
        currentPage.length === 0 || mustStayWithHeading || remaining >= minChunkHeightPx;

      if (canTrySplit) {
        const splitBudget =
          currentPage.length === 0 ? maxPageHeightPx : Math.max(remaining, minChunkHeightPx);
        const parts = splitParagraphBlockToFit(block, splitBudget, cfg);
        if (parts) {
          const [firstHalf, secondHalf] = parts;
          currentPage.push(firstHalf);
          pages.push(currentPage);
          currentPage = [];
          currentHeight = 0;
          queue[i] = secondHalf;
          continue;
        }
      }

      if (currentPage.length === 0 || mustStayWithHeading) {
        currentPage.push(block);
        currentHeight += h;
      } else {
        pages.push(currentPage);
        currentPage = [block];
        currentHeight = h;
      }
      i += 1;
      continue;
    }

    // Atomic table or image block: never orphan a preceding heading group alone on a page
    if (currentPage.length > 0 && !isOnlyHeadingsOrDividers(currentPage)) {
      pages.push(currentPage);
      currentPage = [block];
      currentHeight = h;
    } else {
      currentPage.push(block);
      currentHeight += h;
    }
    i += 1;
  }

  if (currentPage.length > 0) {
    pages.push(currentPage);
  }
  return pages;
}
