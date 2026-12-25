import type { DocPage, HighlightColor, MatchedSource } from '../types/report';
import {
  getSourceColorMeta,
  HTML_LEAF_BLOCK_REGEX,
  htmlFragmentContainsReferenceBoundary,
  isNonHighlightableParagraph,
  isReferenceSectionBoundaryText,
} from './highlightEngine.js';
import { clearHighlightsInHtml, escapeHtml } from './docPageEditor.js';

export interface EligibleParagraph {
  index: number;
  pageIndex: number;
  text: string;
}

export interface PlagiarismMatchPhrase {
  phrase: string;
  sourceRank: number; // 1-based rank matching MatchedSource order
  paragraphIndex?: number;
}

export interface RealPlagiarismSourceCandidate {
  matchedDomain: string;
  sourceType: 'Publication' | 'Internet Data';
  similarityPercent: number;
  sourceUrl?: string;
  sourceTitle?: string;
  matchedPhrases: string[];
}

export interface RealPlagiarismAnalyzeResponse {
  sources: RealPlagiarismSourceCandidate[];
  groundedCount: number;
}

const UNSAFE_SCHEME_RE = /^(?:javascript|data|vbscript|file):/i;

/**
 * Strips protocol, leading `www.`, query strings, and invalid characters to produce
 * a canonical uniqueness key so the same website is never added twice.
 */
export function normalizeDomainKey(rawInput: string): string {
  const cleaned = extractCleanDomain(rawInput);
  if (!cleaned) return '';
  const withoutWww = cleaned.replace(/^www\./i, '');
  const hostOnly = withoutWww.split('/')[0] || '';
  return hostOnly.toLowerCase();
}

/**
 * Converts a URL or domain string into a clean DrillBit-style matched domain
 * (e.g. `https://www.sciencedirect.com/science/article/pii/123` -> `sciencedirect.com`,
 * `https://pmc.ncbi.nlm.nih.gov/articles/PMC123` -> `pmc.ncbi.nlm.nih.gov`).
 * Rejects dangerous schemes and non-domain strings.
 */
export function extractCleanDomain(rawInput: string): string {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed || UNSAFE_SCHEME_RE.test(trimmed)) return '';

  // Remove angle brackets, quotes, whitespace, or accidental markdown wrappers
  const stripped = trimmed
    .replace(/^[<("'`[\s]+|[>)"'`\].,;:\s]+$/g, '')
    .trim();
  if (!stripped || UNSAFE_SCHEME_RE.test(stripped)) return '';

  let candidateHost = '';
  try {
    const withProto = /^https?:\/\//i.test(stripped) ? stripped : `https://${stripped}`;
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    candidateHost = parsed.hostname.toLowerCase();
  } catch {
    const fallback = stripped
      .replace(/^https?:\/\//i, '')
      .split(/[/?#\s]/)[0]
      .toLowerCase();
    candidateHost = fallback;
  }

  // Strip leading `www.` unless the user prefers clean DrillBit domain display
  const cleanHost = candidateHost.replace(/^www\./i, '');

  // Must look like a valid hostname with at least one dot and safe characters
  if (
    !cleanHost ||
    cleanHost.length < 4 ||
    cleanHost.length > 120 ||
    !cleanHost.includes('.') ||
    !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])$/.test(cleanHost) ||
    cleanHost.includes('..')
  ) {
    return '';
  }

  // Reject internal / loopback / placeholder / Google redirect proxy hosts
  if (
    cleanHost === 'localhost' ||
    cleanHost.endsWith('.local') ||
    cleanHost.endsWith('.internal') ||
    cleanHost === 'vertexaisearch.cloud.google.com' ||
    cleanHost === 'grounding-api-redirect.googleusercontent.com' ||
    cleanHost === 'example.com' ||
    cleanHost === 'example.org'
  ) {
    return '';
  }

  return cleanHost;
}

/**
 * Validates that a URL uses http: or https: and is safe to store/display as a reference link.
 */
export function sanitizeReferenceUrl(rawUrl: string | undefined): string | undefined {
  if (!rawUrl) return undefined;
  const trimmed = String(rawUrl).trim();
  if (!trimmed || UNSAFE_SCHEME_RE.test(trimmed)) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === 'vertexaisearch.cloud.google.com' ||
      host.endsWith('.internal')
    ) {
      return undefined;
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
}

/**
 * Classifies a domain into DrillBit's two official Source Type buckets:
 * `'Publication'` (journals, publishers, academic repositories) or `'Internet Data'`.
 */
export function inferSourceTypeFromDomain(
  domain: string,
  hint?: string
): 'Publication' | 'Internet Data' {
  const lowerHint = String(hint || '').toLowerCase();
  if (lowerHint.includes('pub') || lowerHint.includes('journal')) return 'Publication';
  if (lowerHint.includes('internet') || lowerHint.includes('web')) return 'Internet Data';

  const d = domain.toLowerCase();
  const publicationSignals = [
    'sciencedirect.com',
    'springer.com',
    'springeropen.com',
    'nature.com',
    'wiley.com',
    'tandfonline.com',
    'ieee.org',
    'acm.org',
    'mdpi.com',
    'frontiersin.org',
    'plos.org',
    'nih.gov',
    'ncbi.nlm.nih.gov',
    'pubmed',
    'sagepub.com',
    'oup.com',
    'cambridge.org',
    'elsevier.com',
    'arxiv.org',
    'biorxiv.org',
    'medrxiv.org',
    'ssrn.com',
    'jstor.org',
    'acs.org',
    'rsc.org',
    'bmj.com',
    'thelancet.com',
    'cell.com',
    'scielo',
    'hindawi.com',
    'ij',
    'journal',
  ];
  if (publicationSignals.some((sig) => d.includes(sig))) {
    return 'Publication';
  }
  return 'Internet Data';
}

/**
 * Deduplicates candidate sources against `existingDomains` and against each other
 * so every single website added to Page 2 is unique.
 */
export function dedupeSourcesByDomain(
  candidates: RealPlagiarismSourceCandidate[],
  existingDomains: string[] = [],
  limit = 12
): RealPlagiarismSourceCandidate[] {
  const seen = new Set<string>();
  for (const existing of existingDomains) {
    const key = normalizeDomainKey(existing);
    if (key) seen.add(key);
  }

  const result: RealPlagiarismSourceCandidate[] = [];
  for (const item of candidates) {
    if (result.length >= limit) break;
    const cleanDomain = extractCleanDomain(item.matchedDomain || item.sourceUrl || '');
    const key = normalizeDomainKey(cleanDomain);
    if (!cleanDomain || !key || seen.has(key)) continue;
    seen.add(key);

    const safePct = Math.max(
      1,
      Math.min(25, Math.round(Number(item.similarityPercent) || 1))
    );
    const cleanPhrases = Array.isArray(item.matchedPhrases)
      ? item.matchedPhrases
          .map((p) => String(p || '').replace(/\s+/g, ' ').trim())
          .filter((p) => p.length >= 18 && p.length <= 320)
      : [];

    result.push({
      matchedDomain: cleanDomain,
      sourceType: inferSourceTypeFromDomain(cleanDomain, item.sourceType),
      similarityPercent: safePct,
      sourceUrl: sanitizeReferenceUrl(item.sourceUrl),
      sourceTitle: item.sourceTitle
        ? String(item.sourceTitle).replace(/\s+/g, ' ').trim().slice(0, 160)
        : undefined,
      matchedPhrases: cleanPhrases,
    });
  }

  return result;
}

function stripHtmlEntitiesToPlain(html: string): string {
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

/**
 * Extracts eligible body paragraphs from editable DocPages for real plagiarism scanning.
 * Strictly skips all headings and everything in or after the References / Bibliography section.
 */
export function extractEligibleParagraphsFromPages(pages: DocPage[]): EligibleParagraph[] {
  const paragraphs: EligibleParagraph[] = [];
  let inReferencesSection = false;

  pages.forEach((page, pageIndex) => {
    const cleaned = clearHighlightsInHtml(page.html);
    const blockRegex = new RegExp(HTML_LEAF_BLOCK_REGEX.source, 'gi');
    let match: RegExpExecArray | null;

    while ((match = blockRegex.exec(cleaned)) !== null) {
      const openTag = match[1];
      const lowerTag = match[2].toLowerCase();
      const innerHtml = match[3];
      const plainText = stripHtmlEntitiesToPlain(innerHtml);

      if (htmlFragmentContainsReferenceBoundary(innerHtml) || isReferenceSectionBoundaryText(plainText)) {
        inReferencesSection = true;
        continue;
      }
      if (inReferencesSection) continue;
      if (/^h[1-6]$/.test(lowerTag) || /\bdoc-h[1-6]\b/i.test(openTag)) continue;
      if (lowerTag !== 'p') continue;
      if (
        isNonHighlightableParagraph(plainText, {
          isAllBold: isInnerHtmlAllBold(innerHtml),
          isCentered: /text-align\s*:\s*center/i.test(openTag),
          isAllItalic: isAuthorBylineOrCenteredParagraph('', innerHtml),
        })
      ) {
        continue;
      }
      if (/<(table|figure|img)\b/i.test(innerHtml)) continue;
      if (plainText.length < 40) continue;

      paragraphs.push({
        index: paragraphs.length,
        pageIndex,
        text: plainText,
      });
    }
  });

  return paragraphs;
}

/**
 * Finds the best character [start, end) range of `phrase` inside `paragraphText`,
 * supporting exact case-insensitive matches first and normalized punctuation/whitespace
 * token-sequence fallback second.
 */
export function findPhraseOffsetInText(
  paragraphText: string,
  phrase: string
): { start: number; end: number } | null {
  const cleanPhrase = phrase.replace(/\s+/g, ' ').trim();
  if (cleanPhrase.length < 12) return null;

  // 1. Exact case-insensitive substring match
  const lowerPara = paragraphText.toLowerCase();
  const lowerPhrase = cleanPhrase.toLowerCase();
  const directIdx = lowerPara.indexOf(lowerPhrase);
  if (directIdx !== -1) {
    return { start: directIdx, end: directIdx + cleanPhrase.length };
  }

  // 2. Normalized alphanumeric word-sequence match (handles smart quotes, dashes, extra spaces)
  const wordRegex = /[a-z0-9]+/gi;
  const paraWords: Array<{ word: string; start: number; end: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = wordRegex.exec(paragraphText)) !== null) {
    paraWords.push({
      word: m[0].toLowerCase(),
      start: m.index,
      end: m.index + m[0].length,
    });
  }

  const phraseWords = cleanPhrase
    .toLowerCase()
    .match(/[a-z0-9]+/g);
  if (!phraseWords || phraseWords.length < 4 || paraWords.length < phraseWords.length) {
    return null;
  }

  // Exact contiguous token sequence
  for (let i = 0; i <= paraWords.length - phraseWords.length; i++) {
    let allMatch = true;
    for (let j = 0; j < phraseWords.length; j++) {
      if (paraWords[i + j].word !== phraseWords[j]) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) {
      return {
        start: paraWords[i].start,
        end: paraWords[i + phraseWords.length - 1].end,
      };
    }
  }

  // Sub-window anchor match (at least 5 consecutive words from the phrase)
  const subLen = Math.min(6, phraseWords.length);
  if (subLen >= 5) {
    for (let offset = 0; offset <= phraseWords.length - subLen; offset += 2) {
      const sub = phraseWords.slice(offset, offset + subLen);
      for (let i = 0; i <= paraWords.length - subLen; i++) {
        let ok = true;
        for (let j = 0; j < subLen; j++) {
          if (paraWords[i + j].word !== sub[j]) {
            ok = false;
            break;
          }
        }
        if (ok) {
          const spanEndIdx = Math.min(paraWords.length - 1, i + Math.min(phraseWords.length, 14) - 1);
          return {
            start: paraWords[i].start,
            end: paraWords[spanEndIdx].end,
          };
        }
      }
    }
  }

  return null;
}

/**
 * Wraps a list of non-overlapping [start, end) ranges in a plain text paragraph into
 * official DrillBit highlight spans (strictly starting on the first character with NO leading
 * space and ending with ONE trailing space).
 */
function renderParagraphWithHighlights(
  plainText: string,
  ranges: Array<{ start: number; end: number; sourceRank: number }>
): string {
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  const nonOverlapping: Array<{ start: number; end: number; sourceRank: number }> = [];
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

/**
 * Applies real plagiarism matches (phrases linked to specific Page 2 source ranks) across
 * eligible document body paragraphs. Strictly skips all headings and everything inside
 * References / Bibliography sections across all pages.
 */
export function applyRealPlagiarismHighlightsToPages(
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
    const workingHtml = preserveExisting ? page.html : clearHighlightsInHtml(page.html);
    const reportPageNumber = pageIndex + 3;

    const updatedHtml = workingHtml.replace(
      /(<(h[1-6]|p|div|li)\b[^>]*>)([\s\S]*?)(<\/\2>)/gi,
      (fullMatch, openTag: string, tagName: string, innerHtml: string, closeTag: string) => {
        const lowerTag = tagName.toLowerCase();
        const plainText = stripHtmlEntitiesToPlain(innerHtml);

        if (isReferenceSectionBoundaryText(plainText)) {
          inReferencesSection = true;
          return fullMatch;
        }
        if (/^h[1-6]$/.test(lowerTag) || /\bdoc-h[1-6]\b/i.test(openTag)) {
          return fullMatch;
        }
        if (inReferencesSection) {
          return fullMatch;
        }
        if (lowerTag !== 'p') {
          return fullMatch;
        }
        if (
          isNonHighlightableParagraph(plainText, {
            isAllBold: isInnerHtmlAllBold(innerHtml),
            isCentered: /text-align\s*:\s*center/i.test(openTag),
            isAllItalic: isAuthorBylineOrCenteredParagraph('', innerHtml),
          })
        ) {
          return fullMatch;
        }
        if (/<(table|figure|img)\b/i.test(innerHtml)) {
          return fullMatch;
        }
        // When preserving existing highlights (incremental + Add Source), skip paragraphs already highlighted
        if (preserveExisting && /data-highlight-span="true"/i.test(innerHtml)) {
          return fullMatch;
        }

        const ranges: Array<{ start: number; end: number; sourceRank: number }> = [];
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

        if (ranges.length === 0) {
          return fullMatch;
        }

        return `${openTag}${renderParagraphWithHighlights(plainText, ranges)}${closeTag}`;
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

/**
 * Converts server `RealPlagiarismSourceCandidate[]` into `MatchedSource[]` items for Page 2.
 */
export function candidatesToMatchedSources(
  candidates: RealPlagiarismSourceCandidate[],
  startRank: number,
  totalPages: number,
  matchedLocationsBySource?: Map<number, string>
): MatchedSource[] {
  const safeTotalPages = Math.max(3, totalPages);
  return candidates.map((c, idx) => {
    const rank = startRank + idx;
    const defaultPage = Math.min(safeTotalPages, 3 + (idx % Math.max(1, safeTotalPages - 2)));
    return {
      id: `src-${Date.now().toString(36)}-${rank}-${idx}`,
      similarityPercent: Math.max(1, Math.min(25, Math.round(c.similarityPercent || 1))),
      matchedDomain: c.matchedDomain,
      location: matchedLocationsBySource?.get(rank) ?? `Page ${defaultPage}`,
      sourceType: c.sourceType,
      sourceUrl: c.sourceUrl,
      sourceTitle: c.sourceTitle,
      matchedExcerpt: c.matchedPhrases[0],
    };
  });
}

/**
 * Robustly extracts a JSON object from Gemini's text output (strips markdown code fences
 * or leading/trailing prose safely).
 */
export function parseGeminiPlagiarismJson<T = unknown>(rawText: string): T | null {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return null;

  // 1. Direct parse
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    // Continue to fence extraction
  }

  // 2. Markdown code block ```json ... ```
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    try {
      return JSON.parse(fenceMatch[1].trim()) as T;
    } catch {
      // Continue to brace extraction
    }
  }

  // 3. First `{ ... }` or `[ ... ]` block
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1)) as T;
    } catch {
      // Failed to parse
    }
  }

  return null;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'over', 'under', 'between',
  'through', 'during', 'across', 'within', 'without', 'about', 'above', 'below', 'after',
  'before', 'while', 'where', 'when', 'which', 'their', 'there', 'these', 'those', 'they',
  'them', 'then', 'than', 'have', 'has', 'had', 'were', 'was', 'are', 'been', 'being',
  'will', 'would', 'could', 'should', 'may', 'might', 'must', 'can', 'also', 'such', 'more',
  'most', 'many', 'some', 'other', 'each', 'both', 'all', 'any', 'but', 'not', 'only',
  'very', 'using', 'used', 'based', 'study', 'paper', 'research', 'results', 'however',
  'therefore', 'thus', 'well', 'high', 'low', 'new', 'two', 'three', 'first', 'second',
  'table', 'figure', 'section', 'our', 'its', 'your', 'here', 'show', 'shown', 'shows',
]);

export interface RetrievedWebSource {
  domain: string;
  url?: string;
  title: string;
  abstractText: string;
  sourceTypeHint?: string;
}

/**
 * Reconstructs plain text from OpenAlex's `abstract_inverted_index` map.
 */
export function reconstructOpenAlexAbstract(
  invertedIndex: Record<string, number[]> | null | undefined
): string {
  if (!invertedIndex || typeof invertedIndex !== 'object') return '';
  const words: string[] = [];
  for (const [token, positions] of Object.entries(invertedIndex)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (typeof pos === 'number' && pos >= 0 && pos < 1200) {
        words[pos] = token;
      }
    }
  }
  return words.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * Strips JATS/XML/HTML markup from Crossref or Wikipedia abstract snippets.
 */
export function stripXmlSnippet(raw: string | undefined): string {
  if (!raw) return '';
  return String(raw)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts high-signal topic keywords from a report's title and body paragraphs
 * for building live scholarly and web search queries.
 */
export function extractTopicKeywords(
  title: string,
  paragraphs: string[],
  maxKeywords = 10
): string[] {
  const scores = new Map<string, number>();

  const addWords = (text: string, weight: number) => {
    const matches = String(text || '').toLowerCase().match(/[a-z][a-z0-9-]{3,}/g) || [];
    for (const w of matches) {
      const clean = w.replace(/^-+|-+$/g, '');
      if (clean.length < 4 || STOP_WORDS.has(clean)) continue;
      scores.set(clean, (scores.get(clean) ?? 0) + weight);
    }
  };

  addWords(title, 5);
  paragraphs.slice(0, 14).forEach((p) => addWords(p, 1));

  return Array.from(scores.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxKeywords)
    .map(([word]) => word);
}

function tokenizeWordsWithOffsets(
  text: string
): Array<{ raw: string; norm: string; start: number; end: number }> {
  const tokens: Array<{ raw: string; norm: string; start: number; end: number }> = [];
  const regex = /[A-Za-z0-9][A-Za-z0-9'-]*/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    tokens.push({
      raw: m[0],
      norm: m[0].toLowerCase().replace(/^'+|'+$/g, ''),
      start: m.index,
      end: m.index + m[0].length,
    });
  }
  return tokens;
}

/**
 * Performs real n-gram and content-term textual overlap detection between the user's
 * manuscript paragraphs and a live retrieved web/academic source's title + abstract.
 * Returns the highest-overlap verbatim passage from the manuscript (avoiding spans already
 * highlighted by earlier sources).
 */
export function findBestRealOverlapPassage(
  paragraphs: string[],
  sourceText: string,
  usedSpansByPara: Map<number, Array<{ start: number; end: number }>>
): { paragraphIndex: number; phrase: string; score: number; start: number; end: number } | null {
  const sourceTokens = tokenizeWordsWithOffsets(sourceText).map((t) => t.norm);
  if (sourceTokens.length < 3 || paragraphs.length === 0) return null;

  const sourceContentWords = new Set(
    sourceTokens.filter((w) => w.length >= 4 && !STOP_WORDS.has(w))
  );
  const sourceBigrams = new Set<string>();
  const sourceTrigrams = new Set<string>();

  for (let i = 0; i < sourceTokens.length - 1; i++) {
    const a = sourceTokens[i];
    const b = sourceTokens[i + 1];
    if (!STOP_WORDS.has(a) || !STOP_WORDS.has(b)) {
      sourceBigrams.add(`${a} ${b}`);
    }
    if (i < sourceTokens.length - 2) {
      sourceTrigrams.add(`${a} ${b} ${sourceTokens[i + 2]}`);
    }
  }

  let best: {
    paragraphIndex: number;
    phrase: string;
    score: number;
    start: number;
    end: number;
  } | null = null;

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
    const para = paragraphs[pIdx];
    const pTokens = tokenizeWordsWithOffsets(para);
    if (pTokens.length < 7) continue;

    const usedInPara = usedSpansByPara.get(pIdx) ?? [];
    const windowSizes = [10, 14, 18];

    for (const winLen of windowSizes) {
      const actualWin = Math.min(winLen, pTokens.length);
      if (actualWin < 7) continue;

      for (let i = 0; i <= pTokens.length - actualWin; i += 2) {
        const slice = pTokens.slice(i, i + actualWin);
        const spanStart = slice[0].start;
        const spanEnd = slice[slice.length - 1].end;

        // Avoid overlapping an already-claimed highlight range in this paragraph
        const overlapsUsed = usedInPara.some(
          (u) => spanStart < u.end && spanEnd > u.start
        );
        if (overlapsUsed) continue;

        let score = 0;
        const matchedWords = new Set<string>();

        for (let k = 0; k < slice.length; k++) {
          const w = slice[k].norm;
          if (sourceContentWords.has(w) && !matchedWords.has(w)) {
            matchedWords.add(w);
            score += w.length >= 7 ? 3.2 : 2.2;
          }
          if (k < slice.length - 1) {
            const bg = `${w} ${slice[k + 1].norm}`;
            if (sourceBigrams.has(bg)) {
              score += 7.5;
            }
          }
          if (k < slice.length - 2) {
            const tg = `${w} ${slice[k + 1].norm} ${slice[k + 2].norm}`;
            if (sourceTrigrams.has(tg)) {
              score += 16;
            }
          }
        }

        if (score <= 0) continue;

        // Slight preference for spreading matches across less-used paragraphs
        const adjustedScore = score - usedInPara.length * 4.5;
        if (!best || adjustedScore > best.score) {
          const phrase = para.slice(spanStart, spanEnd).trim();
          if (phrase.length >= 28 && phrase.length <= 240) {
            best = {
              paragraphIndex: pIdx,
              phrase,
              score: adjustedScore,
              start: spanStart,
              end: spanEnd,
            };
          }
        }
      }
    }
  }

  return best;
}

/**
 * Ranks live retrieved real web/academic sources by genuine textual similarity against
 * the manuscript's body paragraphs, deduplicates domains strictly against `existingDomains`,
 * and pairs each source with its best real overlapping passage in the document.
 */
export function rankAndMatchRealSources(
  retrievedSources: RetrievedWebSource[],
  paragraphs: string[],
  existingDomains: string[],
  limit = 12
): RealPlagiarismSourceCandidate[] {
  const seen = new Set<string>();
  for (const d of existingDomains) {
    const key = normalizeDomainKey(d);
    if (key) seen.add(key);
  }

  // First deduplicate raw retrieved sources while keeping the richest abstract per domain
  const uniqueByDomain = new Map<string, RetrievedWebSource>();
  for (const item of retrievedSources) {
    const cleanDomain = extractCleanDomain(item.domain || item.url || '');
    const key = normalizeDomainKey(cleanDomain);
    if (!cleanDomain || !key || seen.has(key)) continue;

    const existing = uniqueByDomain.get(key);
    const currentTextLen = (item.title?.length || 0) + (item.abstractText?.length || 0);
    const prevTextLen = existing
      ? (existing.title?.length || 0) + (existing.abstractText?.length || 0)
      : -1;

    if (!existing || currentTextLen > prevTextLen) {
      uniqueByDomain.set(key, {
        ...item,
        domain: cleanDomain,
        url: sanitizeReferenceUrl(item.url) || `https://${cleanDomain}`,
      });
    }
  }

  // Pre-score each unique source against the manuscript to rank strongest real matches first
  const emptySpans = new Map<number, Array<{ start: number; end: number }>>();
  const scored = Array.from(uniqueByDomain.values()).map((src) => {
    const combinedText = `${src.title} ${src.abstractText}`.trim();
    const probe = findBestRealOverlapPassage(paragraphs, combinedText, emptySpans);
    return {
      src,
      probeScore: probe?.score ?? 0,
    };
  });

  scored.sort((a, b) => b.probeScore - a.probeScore);

  // Assign non-overlapping real passages greedily in similarity-rank order
  const usedSpansByPara = new Map<number, Array<{ start: number; end: number }>>();
  const results: RealPlagiarismSourceCandidate[] = [];

  for (const entry of scored) {
    if (results.length >= limit) break;
    const { src } = entry;
    const combinedText = `${src.title} ${src.abstractText}`.trim();
    const match = findBestRealOverlapPassage(paragraphs, combinedText, usedSpansByPara);

    const matchedPhrases: string[] = [];
    let similarityPercent = 1;
    if (match && match.score >= 6) {
      matchedPhrases.push(match.phrase);
      const existingSpans = usedSpansByPara.get(match.paragraphIndex) ?? [];
      existingSpans.push({ start: match.start, end: match.end });
      usedSpansByPara.set(match.paragraphIndex, existingSpans);

      if (match.score >= 28) similarityPercent = 3;
      else if (match.score >= 14) similarityPercent = 2;
      else similarityPercent = 1;
    }

    results.push({
      matchedDomain: src.domain,
      sourceType: inferSourceTypeFromDomain(src.domain, src.sourceTypeHint),
      similarityPercent,
      sourceUrl: sanitizeReferenceUrl(src.url),
      sourceTitle: src.title ? src.title.slice(0, 160) : undefined,
      matchedPhrases,
    });
  }

  return results;
}

