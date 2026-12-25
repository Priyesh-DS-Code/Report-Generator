import JSZip from 'jszip';
import type { DocBlock, TextSegment } from '../types/report';
import { calculateWordCount, estimatePageCount } from './reportMath';
import { makeSegmentId, mergeAdjacentPlainSegments } from './highlightEngine';

export interface ParsedDocxResult {
  title: string;
  authorName: string;
  blocks: DocBlock[];
  wordCount: number;
  pageCount: number;
  pageOrientation?: 'portrait' | 'landscape';
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function guessMimeType(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  return 'image/png';
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

/**
 * Extracts text inside <tag>...</tag> (for simple metadata tags in core.xml).
 */
function extractTagText(xml: string, tagName: string): string {
  const regex = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = xml.match(regex);
  return match ? decodeXmlEntities(match[1]).trim() : '';
}

/**
 * Parses word/_rels/document.xml.rels to map rId -> target media path.
 */
function parseRelationships(relsXml: string): Map<string, string> {
  const map = new Map<string, string>();
  const relRegex = /<Relationship\b([^>]*?)\/?>/gi;
  let match: RegExpExecArray | null;
  while ((match = relRegex.exec(relsXml)) !== null) {
    const attrs = match[1];
    const idMatch = attrs.match(/\bId="([^"]+)"/i);
    const targetMatch = attrs.match(/\bTarget="([^"]+)"/i);
    if (idMatch && targetMatch) {
      map.set(idMatch[1], targetMatch[1]);
    }
  }
  return map;
}

/**
 * Extracts top-level children (<w:p> and <w:tbl>) from <w:body>...</w:body> preserving exact order.
 */
function extractBodyTopLevelElements(documentXml: string): Array<{ tag: 'p' | 'tbl'; xml: string }> {
  const bodyMatch = documentXml.match(/<w:body\b[^>]*>([\s\S]*?)<\/w:body>/i);
  const bodyContent = bodyMatch ? bodyMatch[1] : documentXml;

  const elements: Array<{ tag: 'p' | 'tbl'; xml: string }> = [];
  let idx = 0;
  const len = bodyContent.length;

  while (idx < len) {
    const nextP = bodyContent.indexOf('<w:p', idx);
    const nextTbl = bodyContent.indexOf('<w:tbl', idx);

    // Ensure tag boundary (<w:p> or <w:p ...>, not <w:pPr>)
    const validP =
      nextP !== -1 && (bodyContent[nextP + 4] === '>' || /\s/.test(bodyContent[nextP + 4] || ''))
        ? nextP
        : -1;
    const validTbl =
      nextTbl !== -1 &&
      (bodyContent[nextTbl + 6] === '>' || /\s/.test(bodyContent[nextTbl + 6] || ''))
        ? nextTbl
        : -1;

    if (validP === -1 && validTbl === -1) break;

    let tag: 'p' | 'tbl';
    let start: number;

    if (validP !== -1 && (validTbl === -1 || validP < validTbl)) {
      tag = 'p';
      start = validP;
    } else {
      tag = 'tbl';
      start = validTbl;
    }

    const openToken = tag === 'p' ? '<w:p' : '<w:tbl';
    const closeToken = tag === 'p' ? '</w:p>' : '</w:tbl>';

    // Check self-closing <w:p/>
    const firstCloseAngle = bodyContent.indexOf('>', start);
    if (firstCloseAngle !== -1 && bodyContent[firstCloseAngle - 1] === '/') {
      elements.push({ tag, xml: bodyContent.slice(start, firstCloseAngle + 1) });
      idx = firstCloseAngle + 1;
      continue;
    }

    // Track nesting depth (tables can nest tables and contain paragraphs)
    let depth = 1;
    let searchPos = firstCloseAngle + 1;
    let endPos = -1;

    while (depth > 0 && searchPos < len) {
      const nextOpen = bodyContent.indexOf(openToken, searchPos);
      const nextClose = bodyContent.indexOf(closeToken, searchPos);

      if (nextClose === -1) break;

      const isValidNestedOpen =
        nextOpen !== -1 &&
        nextOpen < nextClose &&
        (bodyContent[nextOpen + openToken.length] === '>' ||
          /\s/.test(bodyContent[nextOpen + openToken.length] || ''));

      if (isValidNestedOpen) {
        const nestedAngle = bodyContent.indexOf('>', nextOpen);
        if (nestedAngle !== -1 && bodyContent[nestedAngle - 1] !== '/') {
          depth += 1;
        }
        searchPos = nextOpen + openToken.length;
      } else {
        depth -= 1;
        searchPos = nextClose + closeToken.length;
        if (depth === 0) {
          endPos = searchPos;
        }
      }
    }

    if (endPos === -1) {
      idx = start + openToken.length;
      continue;
    }

    elements.push({ tag, xml: bodyContent.slice(start, endPos) });
    idx = endPos;
  }

  return elements;
}

function parseParagraphXml(
  pXml: string,
  imageMap: Map<string, string>,
  blockIndex: number
): DocBlock[] {
  const blocks: DocBlock[] = [];

  // Detect heading level & alignment from <w:pPr>
  const pPrMatch = pXml.match(/<w:pPr\b[^>]*>([\s\S]*?)<\/w:pPr>/i);
  const pPr = pPrMatch ? pPrMatch[1] : '';
  const styleMatch = pPr.match(/<w:pStyle\b[^>]*w:val="([^"]+)"/i);
  const styleVal = (styleMatch ? styleMatch[1] : '').toLowerCase();

  let headingLevel: 1 | 2 | 3 | null = null;
  if (styleVal.includes('title') || styleVal === 'heading1' || styleVal === '1') {
    headingLevel = 1;
  } else if (styleVal === 'heading2' || styleVal === '2' || styleVal.includes('subtitle')) {
    headingLevel = 2;
  } else if (styleVal.startsWith('heading') || styleVal === '3') {
    headingLevel = 3;
  }

  const jcMatch = pPr.match(/<w:jc\b[^>]*w:val="([^"]+)"/i);
  const jc = jcMatch ? jcMatch[1].toLowerCase() : '';
  const align =
    jc === 'center'
      ? 'center'
      : jc === 'right'
        ? 'right'
        : jc === 'both' || jc === 'distribute'
          ? 'justify'
          : 'left';

  // Extract embedded image rIds inside paragraph
  const imageRids: string[] = [];
  const blipRegex = /(?:r:embed|r:id)="([^"]+)"/gi;
  let blipMatch: RegExpExecArray | null;
  while ((blipMatch = blipRegex.exec(pXml)) !== null) {
    const rid = blipMatch[1];
    if (imageMap.has(rid) && !imageRids.includes(rid)) {
      imageRids.push(rid);
    }
  }

  // Extract text runs <w:r>...</w:r>
  const segments: TextSegment[] = [];
  const runRegex = /<w:r\b[^>]*>([\s\S]*?)<\/w:r>/gi;
  let runMatch: RegExpExecArray | null;
  let maxFontSizeHalfPts = 0;

  while ((runMatch = runRegex.exec(pXml)) !== null) {
    const runXml = runMatch[1];
    const rPrMatch = runXml.match(/<w:rPr\b[^>]*>([\s\S]*?)<\/w:rPr>/i);
    const rPr = rPrMatch ? rPrMatch[1] : '';

    const bold = /<w:b(?:\s|\/|>)/.test(rPr) && !/<w:b\b[^>]*w:val="(?:0|false)"/i.test(rPr);
    const italic = /<w:i(?:\s|\/|>)/.test(rPr) && !/<w:i\b[^>]*w:val="(?:0|false)"/i.test(rPr);
    const underline =
      /<w:u(?:\s|\/|>)/.test(rPr) && !/<w:u\b[^>]*w:val="none"/i.test(rPr);

    const szMatch = rPr.match(/<w:sz\b[^>]*w:val="(\d+)"/i);
    if (szMatch) {
      maxFontSizeHalfPts = Math.max(maxFontSizeHalfPts, Number(szMatch[1]));
    }

    // Collect <w:t>, <w:tab/>, <w:br/>
    let runText = '';
    const tokenRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/>|<w:br\b[^>]*\/>/gi;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tokenRegex.exec(runXml)) !== null) {
      if (tMatch[1] !== undefined) {
        runText += decodeXmlEntities(tMatch[1]);
      } else if (tMatch[0].startsWith('<w:tab')) {
        runText += ' ';
      } else if (tMatch[0].startsWith('<w:br')) {
        runText += '\n';
      }
    }

    if (runText.length > 0) {
      segments.push({
        id: makeSegmentId('r'),
        text: runText,
        bold: bold || undefined,
        italic: italic || undefined,
        underline: underline || undefined,
      });
    }
  }

  const mergedSegments = mergeAdjacentPlainSegments(segments);
  const fullText = mergedSegments.map((s) => s.text).join('').trim();

  // Heuristic heading detection when Word styles are not explicitly applied
  if (!headingLevel && fullText.length > 0 && fullText.length <= 130) {
    const allBold = mergedSegments.every((s) => s.bold || !s.text.trim());
    const isDividerLine = /^[\s\-_=─—.*•~]+$/.test(fullText);
    const isCaptionOrMeta =
      /^(?:fig(?:ure)?|table|scheme|plate|chart|equation|eq)\s*\.?\s*\d/i.test(fullText) ||
      /^(?:e-?mail|correspondence|corresponding\s+author|keywords?|index\s+terms?|key\s+words?|affiliations?|orcid)\b/i.test(
        fullText
      ) ||
      /@[a-z0-9.-]+\.[a-z]{2,}/i.test(fullText);
    const looksLikeAuthorLine =
      /^\s*(?:[A-Z]\.\s*)+[A-Za-z-]+(?:\s*[\d,*†‡]+)*(?:\s*,\s*(?:[A-Z]\.\s*)+[A-Za-z-]+(?:\s*[\d,*†‡]+)*)*\s*$/.test(
        fullText
      );

    if (!isDividerLine && !isCaptionOrMeta && !looksLikeAuthorLine) {
      if (maxFontSizeHalfPts >= 32) {
        headingLevel = 1;
      } else if (
        maxFontSizeHalfPts >= 26 ||
        (allBold && fullText.length <= 90 && !fullText.endsWith('.'))
      ) {
        headingLevel = 2;
      }
    }
  }

  if (fullText.length > 0) {
    if (headingLevel) {
      blocks.push({
        id: `blk-h-${blockIndex}`,
        type: 'heading',
        level: headingLevel,
        segments: mergedSegments,
        align: align === 'center' ? 'center' : 'left',
      });
    } else {
      blocks.push({
        id: `blk-p-${blockIndex}`,
        type: 'paragraph',
        segments: mergedSegments,
        align,
      });
    }
  }

  imageRids.forEach((rid, idx) => {
    const src = imageMap.get(rid);
    if (src) {
      blocks.push({
        id: `blk-img-${blockIndex}-${idx}`,
        type: 'image',
        src,
        alt: `Document figure ${blockIndex + 1}`,
        widthPercent: 82,
      });
    }
  });

  return blocks;
}

function parseTableXml(tblXml: string, blockIndex: number): DocBlock | null {
  const rows: string[][] = [];
  const trRegex = /<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/gi;
  let trMatch: RegExpExecArray | null;

  while ((trMatch = trRegex.exec(tblXml)) !== null) {
    const rowCells: string[] = [];
    const tcRegex = /<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/gi;
    let tcMatch: RegExpExecArray | null;
    while ((tcMatch = tcRegex.exec(trMatch[1])) !== null) {
      const cellXml = tcMatch[1];
      const cellParts: string[] = [];
      const tRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>/gi;
      let tMatch: RegExpExecArray | null;
      while ((tMatch = tRegex.exec(cellXml)) !== null) {
        cellParts.push(decodeXmlEntities(tMatch[1]));
      }
      rowCells.push(cellParts.join('').trim());
    }
    if (rowCells.length > 0) {
      rows.push(rowCells);
    }
  }

  if (rows.length === 0) return null;
  return {
    id: `blk-tbl-${blockIndex}`,
    type: 'table',
    rows,
  };
}

export async function parseDocxArrayBuffer(
  buffer: ArrayBuffer | Uint8Array,
  fallbackFileName = 'Uploaded_Document.docx'
): Promise<ParsedDocxResult> {
  const zip = await JSZip.loadAsync(buffer);

  const documentEntry = zip.file('word/document.xml');
  if (!documentEntry) {
    throw new Error('Invalid .docx archive: missing word/document.xml');
  }
  const documentXml = await documentEntry.async('string');

  // Extract metadata from docProps/core.xml if present
  let coreTitle = '';
  let coreAuthor = '';
  const coreEntry = zip.file('docProps/core.xml');
  if (coreEntry) {
    const coreXml = await coreEntry.async('string');
    coreTitle = extractTagText(coreXml, 'dc:title');
    coreAuthor = extractTagText(coreXml, 'dc:creator');
  }

  // Extract embedded media via relationships
  const imageMap = new Map<string, string>();
  const relsEntry = zip.file('word/_rels/document.xml.rels');
  if (relsEntry) {
    const relsXml = await relsEntry.async('string');
    const rels = parseRelationships(relsXml);
    for (const [rid, target] of rels.entries()) {
      const normalized = target.startsWith('/')
        ? target.slice(1)
        : target.startsWith('word/')
          ? target
          : `word/${target.replace(/^\.\//, '')}`;
      if (normalized.includes('media/')) {
        const mediaFile = zip.file(normalized);
        if (mediaFile) {
          const bytes = await mediaFile.async('uint8array');
          const mime = guessMimeType(normalized);
          const b64 = uint8ArrayToBase64(bytes);
          imageMap.set(rid, `data:${mime};base64,${b64}`);
        }
      }
    }
  }

  const elements = extractBodyTopLevelElements(documentXml);
  const blocks: DocBlock[] = [];

  elements.forEach((el, idx) => {
    if (el.tag === 'p') {
      blocks.push(...parseParagraphXml(el.xml, imageMap, idx));
    } else if (el.tag === 'tbl') {
      const tbl = parseTableXml(el.xml, idx);
      if (tbl) blocks.push(tbl);
    }
  });

  // Auto-extract Title & Author from first lines if core.xml didn't provide them
  const textBlocks = blocks.filter(
    (b): b is Extract<DocBlock, { type: 'heading' | 'paragraph' }> =>
      b.type === 'heading' || b.type === 'paragraph'
  );

  const firstText = textBlocks[0]?.segments.map((s) => s.text).join('').trim() || '';
  const secondText = textBlocks[1]?.segments.map((s) => s.text).join('').trim() || '';

  const cleanFileBase = fallbackFileName.replace(/\.docx$/i, '').replace(/[_-]+/g, ' ').trim();
  const title = coreTitle || (firstText.length >= 6 && firstText.length <= 220 ? firstText : cleanFileBase) || 'Untitled Manuscript';

  let authorName = coreAuthor;
  if (!authorName) {
    if (secondText && secondText.length <= 80 && !secondText.toLowerCase().startsWith('abstract')) {
      authorName = secondText.replace(/^by\s+/i, '').trim();
    } else {
      authorName = 'Dr. Researcher';
    }
  }

  const wordCount = calculateWordCount(blocks);
  const pageCount = estimatePageCount(blocks, wordCount);

  // Detect page orientation from section properties (<w:pgSz>)
  let pageOrientation: 'portrait' | 'landscape' = 'portrait';
  const pgSzMatch = documentXml.match(/<w:pgSz\b[^>]*>/i);
  if (pgSzMatch) {
    const tag = pgSzMatch[0];
    const orientMatch = tag.match(/\bw:orient="([^"]+)"/i);
    if (orientMatch && orientMatch[1].toLowerCase() === 'landscape') {
      pageOrientation = 'landscape';
    } else {
      const wMatch = tag.match(/\bw:w="(\d+)"/i);
      const hMatch = tag.match(/\bw:h="(\d+)"/i);
      if (wMatch && hMatch && Number(wMatch[1]) > Number(hMatch[1])) {
        pageOrientation = 'landscape';
      }
    }
  }

  return {
    title,
    authorName,
    blocks,
    wordCount,
    pageCount,
    pageOrientation,
  };
}
