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
 * Matches innermost document block elements (`h1-h6`, `p`, `div`, `li`, `blockquote`, `td`, `th`)
 * without letting an outer wrapper `<div>` swallow inner headings such as `<h3>References</h3>`.
 */
export const HTML_LEAF_BLOCK_REGEX =
  /(<(h[1-6]|p|div|li|blockquote|td|th)\b[^>]*>)((?:(?!<\/?(?:h[1-6]|p|div|li|blockquote|table|tr|td|th)\b)[\s\S])*?)(<\/\2>)/gi;

function normalizeReferenceLine(raw: string): string {
  let cleaned = String(raw || '')
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // Strip leading bullet/section markers (e.g. "• References", "§ 5 References")
  cleaned = cleaned.replace(/^(?:[•▪◦·*–—\-§]+\s*)+/, '').trim();
  // Unwrap matching outer brackets/parens like "[References]" or "(References)"
  if (
    (cleaned.startsWith('[') && cleaned.endsWith(']')) ||
    (cleaned.startsWith('(') && cleaned.endsWith(')'))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned;
}

/**
 * Detects academic Reference / Bibliography section headings (e.g. "References",
 * "5. References", "CHAPTER 6: REFERENCES", "REFERENCES.", "Bibliography",
 * "Works Cited", "Literature Cited", "References and Sources", "Web References", "Sources").
 */
export function isReferenceHeadingText(text: string): boolean {
  const normalized = normalizeReferenceLine(text);
  if (!normalized || normalized.length > 110) return false;
  return /^(?:(?:chapter|section|sec\.?)\s+(?:\d+(?:\.\d+)*|[IVXLCDM]+)\s*[.):\-–—]?\s*|(?:(?:\d+(?:\.\d+)*|[IVXLCDM]+)\s*[.):\-–—]?\s*))?(?:(?:selected|list\s+of|annotated|primary|key|major|general|web|online|electronic|suggested|further)\s+)?(?:references?(?:\s+(?:cited|list))?(?:\s*(?:&|and|\/)\s*(?:bibliography|notes|citations|sources|appendix|appendices|further\s+reading))?|bibliography|works?\s+cited|reference\s+list|literature\s+cited|cited\s+literature|sources?\s+cited|cited\s+sources|further\s+reading|suggested\s+reading|sources)(?:\s*(?:\([^)]{1,30}\)|[—–\-]\s*[A-Za-z0-9\s]{1,24}))?\s*[:.\-–—]?\s*$/i.test(
    normalized
  );
}

/**
 * Detects either a standalone Reference / Bibliography heading OR an inline / multi-line
 * reference section boundary such as:
 * - "Reference: Abebe, T., & Bekele, G. (2021)..."
 * - "References\n[1] Smith, J. (2022)..."
 * - "References [1] Smith, J. (2022)..."
 */
export function isReferenceSectionBoundaryText(text: string): boolean {
  const raw = String(text || '');
  if (!raw) return false;
  const lines = raw.split(/\r?\n/);
  for (const line of lines) {
    const normalized = normalizeReferenceLine(line);
    if (!normalized) continue;
    if (isReferenceHeadingText(normalized)) return true;
    if (
      /^(?:(?:chapter|section|sec\.?)\s+(?:\d+(?:\.\d+)*|[IVXLCDM]+)\s*[.):\-–—]?\s*|(?:\d+(?:\.\d+)*|[IVXLCDM]+)\s*[.):\-–—]?\s*)?(?:references?|bibliography|works?\s+cited|literature\s+cited|reference\s+list)\s*(?:[:.\-–—]\s*\S|\[\d{1,3}\]\s+[A-Z])/i.test(
        normalized
      )
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Checks whether an HTML fragment (a single block, nested wrapper, or full page)
 * contains a Reference / Bibliography heading or inline boundary, preserving `<br>`
 * and block element endings as line breaks so `<p>References<br>Entry</p>` is detected.
 */
export function htmlFragmentContainsReferenceBoundary(html: string): boolean {
  if (!html) return false;
  const plainLines = html
    .replace(/<span[^>]*class="[^"]*turnitin-gutter-anchor[^"]*"[^>]*>(?:<span[^>]*>[\s\S]*?<\/span>|[\s\S])*?<\/span>/gi, '')
    .replace(/<sup[^>]*class="[^"]*source-sup[^"]*"[^>]*>[\s\S]*?<\/sup>/gi, '')
    .replace(/<(br\s*\/?|\/p|\/div|\/h[1-6]|\/li|\/td|\/th|\/tr|\/blockquote)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#39;/gi, "'")
    .replace(/&quot;/gi, '"');
  return isReferenceSectionBoundaryText(plainLines);
}

/**
 * Detects paragraphs that act as document/section headings (e.g. standalone all-bold titles
 * or standard academic section labels typed as plain paragraphs in Word).
 */
export function isHeadingLikeParagraph(text: string, isAllBold = false): boolean {
  const trimmed = text.replace(/\s+/g, ' ').trim();
  if (!trimmed) return false;
  if (isReferenceHeadingText(trimmed)) return true;
  if (
    /^(?:(?:\d+(?:\.\d+)*|[IVXLCDM]+)\s*[.):\-–—]?\s*)?(?:abstract|introduction|background|literature\s+review|materials?\s+and\s+methods?|methodology|experimental(?:\s+section|\s+methodology)?|results?(?:\s+and\s+discussion)?|discussion|conclusions?(?:\s+and\s+future\s+work)?|summary|acknowledg(?:e)?ments?|funding|conflict(?:s)?\s+of\s+interest|data\s+availability|appendix(?:\s+[a-z0-9]+)?|table\s+of\s+contents?)\s*:?\s*$/i.test(
      trimmed
    )
  ) {
    return true;
  }
  if (isAllBold && trimmed.length <= 140 && !/[.!?]\s+[A-Z]/.test(trimmed)) {
    return true;
  }
  return false;
}

/**
 * Detects author blocks, affiliation lines, role labels, bracketed template placeholders,
 * emails, keywords lines, and research-proposal status disclaimers that must NEVER be highlighted
 * in DrillBit Plagiarism or Turnitin Plagiarism.
 */
export function isAuthorOrAffiliationMetadataText(text: string): boolean {
  const trimmed = text.replace(/\s+/g, ' ').trim();
  if (!trimmed) return false;

  // 1. Bracketed template placeholders (e.g. "[Department / Branch Name]", "[Institution Name]", "[City, State, India]", "[Email Address]")
  const placeholderMatches = trimmed.match(
    /\[(?:department|branch|institution|college|university|school|faculty|city|state|country|email|e-mail|address|author|guide|supervisor|advisor|mentor|name|roll|usn|id|reg|orcid|affiliation|date|phone|mobile|contact|zip|pin)[^\]]{0,60}\]/gi
  );
  if (placeholderMatches && placeholderMatches.length >= 1) {
    return true;
  }
  // Repeated generic bracketed form fields on the same line (e.g. "[Foo] [Bar]")
  const allBracketedFields = trimmed.match(/\[[^\]]{2,45}\]/g);
  if (allBracketedFields && allBracketedFields.length >= 2) {
    // Only treat as metadata if it's NOT normal prose containing multiple numeric citations like [1] [2]
    const nonNumericFields = allBracketedFields.filter((f) => !/^\[\d{1,3}(?:[\s,\-–]\d{1,3})*\]$/.test(f));
    if (nonNumericFields.length >= 2) {
      return true;
    }
  }

  // 2. Explicit author/role/affiliation labels & institutional placeholder text
  if (
    /\b(?:student\s+authors?|faculty\s+guides?|faculty\s+advisors?|project\s+guides?|corresponding\s+authors?|co[-\s]?authors?|research\s+scholars?|principal\s+investigators?|under\s+the\s+guidance\s+of|submitted\s+by|prepared\s+by|department\s*\/\s*branch\s+name|institution\s+name|city\s*,\s*state\s*,\s*india|email\s+address|orcid(?:\s+id)?)\b/i.test(
      trimmed
    )
  ) {
    return true;
  }

  // 3. Lines containing email addresses (except long regular prose paragraphs that merely mention an example)
  const hasEmail = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(trimmed);
  if (hasEmail && trimmed.length <= 260) {
    return true;
  }
  if (/^(?:e-?mail|authors?|co-?authors?|affiliations?|guides?|supervisors?|submitted\s+by|prepared\s+by|keywords?|index\s+terms?|key\s+words?|correspondence)\s*[:\-–—]/i.test(trimmed)) {
    return true;
  }

  // 4. Institutional affiliation lines (e.g. "Dr. R. K. Verma, S. Nair — Department of Agricultural Systems Engineering, Centre for Water Resource Informatics")
  const withoutTitlesAndInitials = trimmed
    .replace(/\b(?:Dr|Prof|Mr|Mrs|Ms|Er|Ir|St|Jr|Sr|Dept|Univ|Vol|No)\./gi, '')
    .replace(/\b[A-Z]\./g, '');
  const hasSentenceBody = /[.!?]\s+[A-Z][a-z]{2,}/.test(withoutTitlesAndInitials);
  if (
    !hasSentenceBody &&
    trimmed.length <= 260 &&
    /(?:^(?:department|dept\.?|faculty|school|college|institute|institution|university|centre|center)\s+(?:of|for)\b|[—–]\s*(?:department|dept\.?|faculty|school|college|institute|institution|university|centre|center)\s+(?:of|for)\b)/i.test(
      trimmed
    )
  ) {
    return true;
  }

  // 5. Research proposal / draft / disclaimer status notes
  if (
    /^(?:research\s+proposal\s*[;:\-–—]|draft\s*[;:\-–—]\s*not\s+for|disclaimer\s*:|note\s*:\s*(?:experimental\s+results|this\s+is\s+a\s+research\s+proposal))/i.test(
      trimmed
    ) ||
    /\bexperimental\s+results\s+have\s+not\s+(?:yet\s+)?been\s+generated\b/i.test(trimmed)
  ) {
    return true;
  }

  // 6. Pure unpunctuated short author-name line (2..10 capitalized words, no period/verb cue) is already caught when bold/heading,
  // or when containing titles like "Dr." / "Prof." / "Mr." / "Ms." with commas/ampersands and no sentence structure
  if (
    !hasSentenceBody &&
    trimmed.length <= 160 &&
    /^(?:(?:dr|prof|mr|mrs|ms|er|ir)\.\s+)+[A-Z][A-Za-z.\s,&\-–—']{2,140}$/.test(trimmed) &&
    !/\b(?:is|are|was|were|have|has|had|shows?|demonstrates?|presents?|evaluated|examined|analyzed|analysed|observed|reported|proposed|conducted|studied|found)\b/i.test(
      trimmed
    )
  ) {
    return true;
  }

  return false;
}

/**
 * Detects standalone numbered IEEE/Vancouver (`[1] Author...`), APA/Harvard
 * (`Surname, A. B. (2024). ...`), DOI, or standalone URL bibliography entries
 * even without a preceding heading.
 */
export function isStandaloneReferenceEntryText(text: string): boolean {
  const trimmed = text.replace(/\s+/g, ' ').trim();
  if (!trimmed) return false;
  // Bracketed numbered reference entry: "[1] Verma, R. K..."
  if (/^\[\d{1,3}\]\s+[A-Z]/.test(trimmed)) {
    return true;
  }
  // APA / Harvard author-year reference entry (single or multiple authors):
  // e.g. "Patel, N., & Deshmukh, A. (2023)." or "Allen, R. G., Pereira, L. S., & Smith, M. (2021)."
  if (
    /^(?:\d{1,3}\.\s+)?[A-Z][A-Za-z'-]+,\s+(?:[A-Z]\.\s*){1,3}(?:(?:,\s*(?:&\s+|and\s+)?|\s+(?:&|and)\s+)[A-Z][A-Za-z'-]+,\s+(?:[A-Z]\.\s*){1,3}|,?\s*et\s+al\.?,?)*\s*\(?(?:19|20)\d{2}[a-z]?\)?[.,]/.test(
      trimmed
    )
  ) {
    return true;
  }
  // Standalone DOI or URL reference line
  if (/^(?:doi\s*:|https?:\/\/\S+$)/i.test(trimmed)) {
    return true;
  }
  return false;
}

/**
 * Single shared exclusion predicate used by BOTH DrillBit Plagiarism and Turnitin Plagiarism
 * (automatic scan, % scaling, and manual highlight brush) so rules are always 100% identical.
 */
export function isNonHighlightableParagraph(
  text: string,
  options: {
    isAllBold?: boolean;
    isCentered?: boolean;
    isAllItalic?: boolean;
  } = {}
): boolean {
  const trimmed = text.replace(/\s+/g, ' ').trim();
  if (!trimmed) return true;
  if (options.isCentered || options.isAllItalic) return true;
  if (isReferenceSectionBoundaryText(trimmed)) return true;
  if (isHeadingLikeParagraph(trimmed, Boolean(options.isAllBold))) return true;
  if (isStandaloneReferenceEntryText(trimmed)) return true;
  if (isAuthorOrAffiliationMetadataText(trimmed)) return true;
  return false;
}

function isBlockAllBold(segments: TextSegment[]): boolean {
  const nonEmpty = segments.filter((s) => s.text.trim().length > 0);
  return nonEmpty.length > 0 && nonEmpty.every((s) => Boolean(s.bold));
}

/**
 * Intelligently highlights realistic academic phrases across body paragraphs using all 4 DrillBit
 * source colors (pink, gray, rose, blue) matching the configured Matched Sources.
 * Strictly skips all headings and everything inside the References / Bibliography section.
 */
export function autoHighlightBlocks(
  blocks: DocBlock[],
  sources: MatchedSource[]
): DocBlock[] {
  const cleaned = clearAllHighlights(blocks);
  const sourceCount = Math.max(1, sources.length);

  // Identify eligible body paragraphs (excluding headings and reference sections)
  let scanInReferences = false;
  const eligibleIndices = new Set<number>();
  cleaned.forEach((b, idx) => {
    if (b.type === 'heading') {
      const headingText = b.segments.map((s) => s.text).join('');
      if (isReferenceHeadingText(headingText)) {
        scanInReferences = true;
      }
      return;
    }
    if (b.type !== 'paragraph') return;
    const text = b.segments.map((s) => s.text).join('');
    if (isReferenceSectionBoundaryText(text)) {
      scanInReferences = true;
      return;
    }
    if (scanInReferences) return;
    if (isNonHighlightableParagraph(text, { isAllBold: isBlockAllBold(b.segments) })) return;
    if (text.trim().length >= 75) {
      eligibleIndices.add(idx);
    }
  });

  const skipAlternate = eligibleIndices.size > 6;
  let matchCursor = 0;

  return cleaned.map((block, blockIdx) => {
    if (!eligibleIndices.has(blockIdx) || block.type !== 'paragraph') return block;
    const fullText = block.segments.map((s) => s.text).join('');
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
