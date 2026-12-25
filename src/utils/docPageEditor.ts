import type { DocBlock, DocPage, HighlightColor, TextSegment } from '../types/report';
import { paginateBlocks } from './reportMath.js';
import {
  getSourceColorMeta,
  isNonHighlightableParagraph,
  isReferenceSectionBoundaryText,
} from './highlightEngine.js';

let pageUidCounter = 1;

export function makeDocPageId(prefix = 'docpage'): string {
  pageUidCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${pageUidCounter}`;
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Strips potentially unsafe script/iframe/event-handler markup while preserving
 * all rich Word formatting, DrillBit highlight spans, tables, and embedded images.
 */
export function sanitizeDocHtml(html: string): string {
  return html
    .replace(/<\s*(script|iframe|object|embed)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|iframe|object|embed)[^>]*\/?\s*>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(['"])\s*javascript:[^'"]*\2/gi, '$1=$2#$2');
}

function renderSegmentToHtml(seg: TextSegment): string {
  let inner = escapeHtml(seg.text);
  if (seg.underline) inner = `<u>${inner}</u>`;
  if (seg.italic) inner = `<em>${inner}</em>`;
  if (seg.bold) inner = `<strong>${inner}</strong>`;

  if (seg.highlightColor) {
    const sup =
      seg.sourceIndex !== null && seg.sourceIndex !== undefined
        ? `<sup class="source-sup" contenteditable="false" data-source-index="${seg.sourceIndex}">${seg.sourceIndex}</sup>`
        : '';
    return `<span class="highlight-${seg.highlightColor}" data-highlight-span="true" data-highlight-color="${seg.highlightColor}">${sup}${inner}</span>`;
  }

  return inner;
}

function renderBlockToHtml(block: DocBlock): string {
  if (block.type === 'heading') {
    const tag = block.level === 1 ? 'h2' : block.level === 2 ? 'h3' : 'h4';
    const sizeClass =
      block.level === 1
        ? 'doc-h1'
        : block.level === 2
          ? 'doc-h2'
          : 'doc-h3';
    const alignStyle = block.align === 'center' ? ' style="text-align: center;"' : '';
    // Headings must never carry plagiarism highlights or source badges
    const content = block.segments
      .map((seg) => renderSegmentToHtml({ ...seg, highlightColor: null, sourceIndex: null }))
      .join('');
    return `<${tag} class="${sizeClass}"${alignStyle}>${content}</${tag}>`;
  }

  if (block.type === 'paragraph') {
    const alignStyle =
      block.align && block.align !== 'left' ? ` style="text-align: ${block.align};"` : '';
    const content = block.segments.map(renderSegmentToHtml).join('');
    return `<p class="doc-p"${alignStyle}>${content}</p>`;
  }

  if (block.type === 'table') {
    const rowsHtml = block.rows
      .map((row, rIdx) => {
        const rowClass = rIdx === 0 ? ' class="doc-tr-head"' : '';
        const cellsHtml = row
          .map((cell) => `<td class="doc-td">${escapeHtml(cell)}</td>`)
          .join('');
        return `<tr${rowClass}>${cellsHtml}</tr>`;
      })
      .join('');
    const captionHtml = block.caption
      ? `<figcaption class="doc-caption">${escapeHtml(block.caption)}</figcaption>`
      : '';
    return `<figure class="doc-figure-table"><table class="doc-table"><tbody>${rowsHtml}</tbody></table>${captionHtml}</figure>`;
  }

  const widthPct = block.widthPercent ?? 85;
  const safeSrc = block.src.startsWith('javascript:') ? '' : escapeHtml(block.src);
  const safeAlt = escapeHtml(block.alt || 'Embedded manuscript figure');
  const captionHtml = block.caption
    ? `<figcaption class="doc-caption">${escapeHtml(block.caption)}</figcaption>`
    : '';
  return `<figure class="doc-figure-img"><img src="${safeSrc}" alt="${safeAlt}" referrerpolicy="no-referrer" style="width: ${widthPct}%;" class="doc-img" />${captionHtml}</figure>`;
}

/**
 * Converts structured DocBlock items into paginated A4 DocPage HTML snapshots
 * ready for live Word-style contentEditable editing.
 */
export function blocksToDocPages(blocks: DocBlock[], maxPageHeightPx = 880): DocPage[] {
  const paginated = paginateBlocks(blocks, maxPageHeightPx);
  if (paginated.length === 0) {
    return [createBlankDocPage()];
  }
  return paginated.map((pageBlocks, idx) => ({
    id: makeDocPageId(`page-${idx + 3}`),
    html:
      pageBlocks.length > 0
        ? pageBlocks.map(renderBlockToHtml).join('\n')
        : '<p class="doc-p">Start typing your manuscript content here...</p>',
  }));
}

export function createBlankDocPage(initialText = ''): DocPage {
  const body = initialText
    ? `<p class="doc-p">${escapeHtml(initialText)}</p>`
    : '<p class="doc-p"><br /></p>';
  return {
    id: makeDocPageId('blank'),
    html: body,
  };
}

/**
 * Counts real words inside an editable HTML page while excluding `.source-sup` badge digits.
 */
export function countWordsFromHtml(html: string): number {
  const withoutBadges = html
    .replace(/<sup[^>]*class="[^"]*source-sup[^"]*"[^>]*>[\s\S]*?<\/sup>/gi, ' ')
    .replace(
      /<span[^>]*class="[^"]*turnitin-gutter-anchor[^"]*"[^>]*>(?:<span[^>]*>[\s\S]*?<\/span>|[\s\S])*?<\/span>/gi,
      ' '
    );
  const withoutTags = withoutBadges
    .replace(/<(br|\/p|\/div|\/h[1-6]|\/li|\/td|\/th|\/tr|\/figcaption)\b[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#39;/gi, "'")
    .replace(/&quot;/gi, '"');

  const trimmed = withoutTags.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

/**
 * Computes total report pages (Page 1 Summary + Page 2 Sources + editable document body pages)
 * and exact total word count across all editable document body pages.
 */
export function countWordsAndPages(pages: DocPage[]): {
  totalPages: number;
  totalWords: number;
} {
  const totalWords = pages.reduce((sum, page) => sum + countWordsFromHtml(page.html), 0);
  const totalPages = Math.max(1, pages.length + 2);
  return { totalPages, totalWords };
}

/**
 * Removes all DrillBit highlight spans and red superscript badges from page HTML
 * while keeping every edited character and formatting tag intact.
 */
export function clearHighlightsInHtml(html: string): string {
  let result = html.replace(
    /<sup[^>]*class="[^"]*source-sup[^"]*"[^>]*>[\s\S]*?<\/sup>/gi,
    ''
  );
  // Iteratively unwrap highlight spans (handles nested spans cleanly)
  const highlightSpanRegex =
    /<span[^>]*data-highlight-span="true"[^>]*>([\s\S]*?)<\/span>/i;
  let guard = 0;
  while (highlightSpanRegex.test(result) && guard < 200) {
    result = result.replace(highlightSpanRegex, '$1');
    guard += 1;
  }
  return result;
}

function stripHtmlToPlainText(html: string): string {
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

/**
 * Checks whether an editable HTML page contains a References / Bibliography heading block.
 */
export function htmlContainsReferenceHeading(html: string): boolean {
  const blockRegex = /<(h[1-6]|p|div|li)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(html)) !== null) {
    const plain = stripHtmlToPlainText(match[2]);
    if (isReferenceSectionBoundaryText(plain)) {
      return true;
    }
  }
  return false;
}

/**
 * Auto-highlights realistic sample phrases across body paragraphs inside editable HTML pages
 * cycling through all 4 official DrillBit source colors (pink, gray, rose, blue).
 * Strictly skips all headings and everything in the References / Bibliography section across pages.
 */
export function autoHighlightHtmlPages(pages: DocPage[], sourceCount: number): DocPage[] {
  const safeSourceCount = Math.max(1, sourceCount);
  let matchCursor = 0;
  let inReferencesSection = false;

  return pages.map((page) => {
    const cleaned = clearHighlightsInHtml(page.html);
    const updated = cleaned.replace(
      /(<(h[1-6]|p|div|li)\b[^>]*>)([\s\S]*?)(<\/\2>)/gi,
      (fullMatch, openTag: string, tagName: string, innerHtml: string, closeTag: string) => {
        const lowerTag = tagName.toLowerCase();
        const plainText = stripHtmlToPlainText(innerHtml);

        // Track References / Bibliography section boundary across all pages
        if (isReferenceSectionBoundaryText(plainText)) {
          inReferencesSection = true;
          return fullMatch;
        }

        // Never highlight any heading element or doc-h1/h2/h3 class
        if (
          /^h[1-6]$/.test(lowerTag) ||
          /\bdoc-h[1-6]\b/i.test(openTag)
        ) {
          return fullMatch;
        }

        // Never highlight anything inside the References / Bibliography section
        if (inReferencesSection) {
          return fullMatch;
        }

        // Only auto-highlight plain body paragraphs (skip div wrappers, list items, headings, author/affiliation metadata, and standalone references)
        if (lowerTag !== 'p') {
          return fullMatch;
        }
        if (
          isNonHighlightableParagraph(plainText, {
            isAllBold: isInnerHtmlAllBold(innerHtml),
            isCentered: /text-align\s*:\s*center/i.test(openTag),
          })
        ) {
          return fullMatch;
        }

        // Only auto-highlight plain text paragraphs without nested complex elements
        if (/<(table|figure|img|span|sup)\b/i.test(innerHtml)) {
          return fullMatch;
        }
        if (plainText.length < 75) {
          return fullMatch;
        }
        const tokens = innerHtml.split(/(\s+)/);
        const wordIndices: number[] = [];
        tokens.forEach((tok, idx) => {
          if (tok.trim().length > 0 && !tok.includes('<') && !tok.includes('>')) {
            wordIndices.push(idx);
          }
        });
        if (wordIndices.length < 8) {
          return fullMatch;
        }

        const startIdx = Math.min(
          wordIndices.length - 6,
          (matchCursor * 5 + 2) % Math.max(1, wordIndices.length - 6)
        );
        const phraseLen = Math.min(7 + (matchCursor % 4), wordIndices.length - startIdx);
        const startTokenPos = wordIndices[startIdx];
        const endTokenPos = wordIndices[startIdx + phraseLen - 1];

        const color: HighlightColor = getSourceColorMeta(matchCursor).id;
        const sourceIndex = (matchCursor % safeSourceCount) + 1;
        matchCursor += 1;

        const before = tokens.slice(0, startTokenPos).join('');
        let target = tokens.slice(startTokenPos, endTokenPos + 1).join('').replace(/^\s+/, '');
        let after = tokens.slice(endTokenPos + 1).join('');
        if (/^\s/.test(after)) {
          target = `${target} `;
          after = after.slice(1);
        } else {
          target = `${target} `;
        }

        return `${openTag}${before}<span class="highlight-${color}" data-highlight-span="true" data-highlight-color="${color}"><sup class="source-sup" contenteditable="false" data-source-index="${sourceIndex}">${sourceIndex}</sup>${target}</span>${after}${closeTag}`;
      }
    );

    return { ...page, html: updated };
  });
}

/**
 * Splits a page's HTML around an inserted unique page-break marker span cleanly.
 */
export function splitHtmlAtMarker(
  html: string,
  markerId: string
): { beforeHtml: string; afterHtml: string } {
  const escapedId = markerId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const markerRegex = new RegExp(
    `<span[^>]*data-page-break-marker="${escapedId}"[^>]*>[\\s\\S]*?<\\/span>`,
    'i'
  );
  const match = markerRegex.exec(html);
  if (!match) {
    return {
      beforeHtml: html,
      afterHtml: '<p class="doc-p"><br /></p>',
    };
  }

  let rawBefore = html.slice(0, match.index).trim();
  let rawAfter = html.slice(match.index + match[0].length).trim();

  // If the break happened inside a <p class="doc-p">...</p>, close the first half
  // and wrap the leading remainder cleanly into a new <p class="doc-p">
  const lastOpenP = rawBefore.lastIndexOf('<p');
  const lastCloseP = rawBefore.lastIndexOf('</p>');
  if (lastOpenP !== -1 && lastOpenP > lastCloseP) {
    rawBefore = `${rawBefore}</p>`;
    if (/^[\s\S]*?<\/p>/i.test(rawAfter) && !/^\s*<p\b/i.test(rawAfter)) {
      rawAfter = `<p class="doc-p">${rawAfter}`;
    }
  }

  return {
    beforeHtml: rawBefore || '<p class="doc-p"><br /></p>',
    afterHtml: rawAfter || '<p class="doc-p"><br /></p>',
  };
}
