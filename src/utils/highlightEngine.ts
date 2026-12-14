import type { DocBlock, HighlightColor, MatchedSource, TextSegment } from '../types/report';

let segmentUidCounter = 1;

export function makeSegmentId(prefix = 'seg'): string {
  segmentUidCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${segmentUidCounter}`;
}

export function mergeAdjacentPlainSegments(segments: TextSegment[]): TextSegment[] {
  const result: TextSegment[] = [];
  for (const seg of segments) {
    if (!seg.text) continue;
    const prev = result[result.length - 1];
    const sameFormatting =
      prev &&
      !prev.highlightColor &&
      !seg.highlightColor &&
      Boolean(prev.bold) === Boolean(seg.bold) &&
      Boolean(prev.italic) === Boolean(seg.italic) &&
      Boolean(prev.underline) === Boolean(seg.underline);
    if (sameFormatting) {
      prev.text += seg.text;
    } else {
      result.push({ ...seg });
    }
  }
  return result.length > 0 ? result : [{ id: makeSegmentId(), text: '' }];
}

/**
 * Normalizes a plain-text highlight range so it NEVER begins with leading whitespace
 * (starts directly on the first character) and ALWAYS ends with one trailing space
 * when space is available (or trims multiple trailing spaces down to one).
 */
export function normalizeHighlightRangeOffsets(
  fullText: string,
  startOffset: number,
  endOffset: number
): { start: number; end: number; appendTrailingSpace: boolean } | null {
  let start = Math.max(0, Math.min(startOffset, endOffset, fullText.length));
  let end = Math.max(start, Math.min(Math.max(startOffset, endOffset), fullText.length));

  // Trim all leading whitespace outside the highlight start
  while (start < end && /\s/.test(fullText[start])) {
    start += 1;
  }
  if (start >= end) return null;

  // Trim all trailing whitespace first, then re-include at most ONE trailing space
  let coreEnd = end;
  while (coreEnd > start && /\s/.test(fullText[coreEnd - 1])) {
    coreEnd -= 1;
  }
  if (coreEnd <= start) return null;

  if (coreEnd < fullText.length && /\s/.test(fullText[coreEnd])) {
    return { start, end: coreEnd + 1, appendTrailingSpace: false };
  }

  return { start, end: coreEnd, appendTrailingSpace: true };
}

/**
 * Applies a highlight color (or null to clear) across [startOffset, endOffset) in plain character offsets.
 */
export function applyHighlightRange(
  segments: TextSegment[],
  startOffset: number,
  endOffset: number,
  color: HighlightColor | null,
  sourceIndex: number | null
): TextSegment[] {
  let start = Math.max(0, Math.min(startOffset, endOffset));
  let end = Math.max(start, endOffset);
  if (start === end) return segments;

  let appendTrailingSpace = false;
  if (color) {
    const fullText = segments.map((s) => s.text).join('');
    const normalized = normalizeHighlightRangeOffsets(fullText, start, end);
    if (!normalized) return segments;
    start = normalized.start;
    end = normalized.end;
    appendTrailingSpace = normalized.appendTrailingSpace;
  }

  const next: TextSegment[] = [];
  let cursor = 0;
  let assignedSourceBadge = false;

  for (const seg of segments) {
    const segStart = cursor;
    const segEnd = cursor + seg.text.length;
    cursor = segEnd;

    if (segEnd <= start || segStart >= end) {
      next.push({ ...seg });
      continue;
    }

    const overlapStart = Math.max(segStart, start) - segStart;
    const overlapEnd = Math.min(segEnd, end) - segStart;

    if (overlapStart > 0) {
      next.push({
        ...seg,
        id: makeSegmentId(),
        text: seg.text.slice(0, overlapStart),
      });
    }

    let highlightedText = seg.text.slice(overlapStart, overlapEnd);
    if (highlightedText.length > 0) {
      if (color && appendTrailingSpace && segStart + overlapEnd === end) {
        highlightedText = `${highlightedText} `;
      }
      next.push({
        ...seg,
        id: makeSegmentId('hl'),
        text: highlightedText,
        highlightColor: color,
        sourceIndex: color && !assignedSourceBadge ? sourceIndex : null,
      });
      if (color) {
        assignedSourceBadge = true;
      }
    }

    if (overlapEnd < seg.text.length) {
      next.push({
        ...seg,
        id: makeSegmentId(),
        text: seg.text.slice(overlapEnd),
        // Avoid duplicating superscript badge on trailing split
        sourceIndex: seg.highlightColor ? null : seg.sourceIndex,
      });
    }
  }

  return mergeAdjacentPlainSegments(next);
}

export function updateSegmentById(
  segments: TextSegment[],
  segmentId: string,
  patch: Partial<TextSegment>
): TextSegment[] {
  const updated = segments.map((seg) => {
    if (seg.id !== segmentId) return seg;
    const merged: TextSegment = { ...seg, ...patch };
    if (!merged.highlightColor) {
      merged.sourceIndex = null;
    }
    return merged;
  });
  return mergeAdjacentPlainSegments(updated);
}

export function removeHighlightById(segments: TextSegment[], segmentId: string): TextSegment[] {
  return updateSegmentById(segments, segmentId, {
    highlightColor: null,
    sourceIndex: null,
  });
}

export function clearAllHighlights(blocks: DocBlock[]): DocBlock[] {
  return blocks.map((block) => {
    if (block.type !== 'paragraph' && block.type !== 'heading') return block;
    const plain = block.segments.map((seg) => ({
      ...seg,
      highlightColor: null,
      sourceIndex: null,
    }));
    return {
      ...block,
      segments: mergeAdjacentPlainSegments(plain),
    };
  });
}

export interface HighlightColorMeta {
  id: HighlightColor;
  label: string;
  bgHex: string;
  borderHex: string;
  domainTextHex: string;
  badgeTextHex: string;
  defaultRank: number;
}

export const HIGHLIGHT_PALETTE: HighlightColorMeta[] = [
  {
    id: 'pink',
    label: 'Pink',
    bgHex: '#F4C7E0',
    borderHex: '#E6008A',
    domainTextHex: '#E6008A',
    badgeTextHex: '#9E1B34',
    defaultRank: 1,
  },
  {
    id: 'gray',
    label: 'Gray',
    bgHex: '#C5C7CC',
    borderHex: '#595959',
    domainTextHex: '#595959',
    badgeTextHex: '#9E1B34',
    defaultRank: 2,
  },
  {
    id: 'rose',
    label: 'Rose',
    bgHex: '#EBD8DC',
    borderHex: '#B86B77',
    domainTextHex: '#B86B77',
    badgeTextHex: '#9E1B34',
    defaultRank: 3,
  },
  {
    id: 'blue',
    label: 'Blue',
    bgHex: '#A5D4F3',
    borderHex: '#1B5E85',
    domainTextHex: '#1B5E85',
    badgeTextHex: '#9E1B34',
    defaultRank: 4,
  },
];

export function getSourceColorMeta(rankIndexZeroBased: number): HighlightColorMeta {
  const idx =
    ((rankIndexZeroBased % HIGHLIGHT_PALETTE.length) + HIGHLIGHT_PALETTE.length) %
    HIGHLIGHT_PALETTE.length;
  return HIGHLIGHT_PALETTE[idx];
}

/**
 * Intelligently highlights realistic academic phrases across paragraphs using all 4 DrillBit
 * source colors (pink, gray, rose, blue) matching the configured Matched Sources.
 */
export function autoHighlightBlocks(
  blocks: DocBlock[],
  sources: MatchedSource[]
): DocBlock[] {
  const cleaned = clearAllHighlights(blocks);
  const sourceCount = Math.max(1, sources.length);
  const substantialCount = cleaned.filter(
    (b) => b.type === 'paragraph' && b.segments.map((s) => s.text).join('').length >= 75
  ).length;
  const skipAlternate = substantialCount > 6;
  let matchCursor = 0;

  return cleaned.map((block, blockIdx) => {
    if (block.type !== 'paragraph') return block;
    const fullText = block.segments.map((s) => s.text).join('');
    if (fullText.length < 75) return block;
    if (skipAlternate && blockIdx % 2 === 1 && matchCursor > 0) return block;

    // Pick a natural phrase boundary (~30 to 95 chars) inside the paragraph
    const words = fullText.split(/(\s+)/);
    const wordOffsets: Array<{ start: number; end: number; token: string }> = [];
    let pos = 0;
    for (const token of words) {
      if (token.trim().length > 0) {
        wordOffsets.push({ start: pos, end: pos + token.length, token });
      }
      pos += token.length;
    }

    if (wordOffsets.length < 8) return block;

    const startWordIdx = Math.min(
      wordOffsets.length - 6,
      (matchCursor * 5 + 2) % Math.max(1, wordOffsets.length - 6)
    );
    const phraseLength = Math.min(7 + (matchCursor % 5), wordOffsets.length - startWordIdx);
    const startOffset = wordOffsets[startWordIdx].start;
    const endOffset = wordOffsets[startWordIdx + phraseLength - 1].end;

    const color: HighlightColor = getSourceColorMeta(matchCursor).id;
    const sourceIndex = (matchCursor % sourceCount) + 1;
    matchCursor += 1;

    return {
      ...block,
      segments: applyHighlightRange(block.segments, startOffset, endOffset, color, sourceIndex),
    };
  });
}
