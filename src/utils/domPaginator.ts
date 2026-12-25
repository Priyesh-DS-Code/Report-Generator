import type { DocPage } from '../types/report';
import { makeDocPageId, sanitizeDocHtml } from './docPageEditor';

export type DomPaginationMode = 'turnitin' | 'turnitin-ai' | 'drillbit';

interface ModeMetrics {
  wrapperClass: string;
  editorClass: string;
  widthCss: string;
  maxPageHeightPx: number;
  minChunkHeightPx: number;
  minParagraphPreviewPx: number;
  minAtomicPreviewPx: number;
}

function getModeMetrics(
  mode: DomPaginationMode,
  orientation: 'portrait' | 'landscape'
): ModeMetrics {
  const isLandscape = orientation === 'landscape';
  if (mode === 'turnitin') {
    return {
      wrapperClass: 'turnitin-submission-body',
      editorClass: 'turnitin-doc-editor',
      widthCss: isLandscape ? '720pt' : '540pt',
      // Letter 792pt (1056px) - padding 51.5pt (68.7px) - running bars 44px - flow padding 16px - safety 12px
      maxPageHeightPx: isLandscape ? 675 : 915,
      minChunkHeightPx: 58,
      minParagraphPreviewPx: 68,
      minAtomicPreviewPx: 220,
    };
  }
  if (mode === 'turnitin-ai') {
    return {
      wrapperClass: 'turnitin-submission-body',
      editorClass: 'turnitin-doc-editor turnitin-ai-doc-editor',
      widthCss: isLandscape ? '720pt' : '540pt',
      maxPageHeightPx: isLandscape ? 675 : 915,
      minChunkHeightPx: 64,
      minParagraphPreviewPx: 74,
      minAtomicPreviewPx: 220,
    };
  }
  // DrillBit A4: 297mm (1122.5px) - outer pad 14mm (52.9px) - frame pad 26mm (98.3px) - border/safety 16px
  return {
    wrapperClass: 'report-sheet',
    editorClass: 'report-body-prose doc-page-editor',
    widthCss: isLandscape ? '249mm' : '162mm',
    maxPageHeightPx: isLandscape ? 628 : 955,
    minChunkHeightPx: 56,
    minParagraphPreviewPx: 66,
    minAtomicPreviewPx: 220,
  };
}

function isHeadingOrDividerElement(el: Element): boolean {
  const tag = el.tagName.toUpperCase();
  if (/^H[1-6]$/.test(tag)) return true;
  if (
    el.classList.contains('doc-h1') ||
    el.classList.contains('doc-h2') ||
    el.classList.contains('doc-h3')
  ) {
    return true;
  }
  if (tag === 'P' || tag === 'DIV') {
    const text = (el.textContent || '').trim();
    if (text.length > 0 && /^[\s\-_=─—.*•~]+$/.test(text)) {
      return true;
    }
  }
  return false;
}

function isOnlyHeadingsOrDividers(host: HTMLElement): boolean {
  const kids = Array.from(host.children);
  return kids.length > 0 && kids.every(isHeadingOrDividerElement);
}

function isMeaningfulBlock(el: Element): boolean {
  if (el.querySelector('img, table, figure, svg')) return true;
  const text = (el.textContent || '').replace(/\u00a0/g, ' ').trim();
  return text.length > 0;
}

function measureHeightPx(host: HTMLElement): number {
  if (host.children.length === 0) return 0;
  return host.getBoundingClientRect().height;
}

interface TextBoundary {
  node: Text;
  offset: number;
  globalPos: number;
  isSentenceEnd: boolean;
}

function collectWordBoundaries(root: HTMLElement): {
  boundaries: TextBoundary[];
  totalLen: number;
} {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Array<{ node: Text; start: number; text: string }> = [];
  let totalLen = 0;
  let curr = walker.nextNode();
  while (curr) {
    const textNode = curr as Text;
    const text = textNode.data;
    if (text.length > 0) {
      nodes.push({ node: textNode, start: totalLen, text });
      totalLen += text.length;
    }
    curr = walker.nextNode();
  }

  const fullText = nodes.map((n) => n.text).join('');
  const locate = (globalPos: number): { node: Text; offset: number } | null => {
    for (const entry of nodes) {
      const end = entry.start + entry.text.length;
      if (globalPos <= end) {
        return { node: entry.node, offset: Math.max(0, globalPos - entry.start) };
      }
    }
    return null;
  };

  const boundaries: TextBoundary[] = [];
  for (let i = 1; i < fullText.length - 1; i++) {
    if (!/\s/.test(fullText[i]) || /\s/.test(fullText[i - 1])) continue;
    // Skip boundaries that would leave only a few chars on either side
    if (i < 15 || fullText.length - i < 12) continue;
    const prevCh = fullText[i - 1];
    const isSentenceEnd = prevCh === '.' || prevCh === '!' || prevCh === '?';
    const pos = locate(i);
    if (pos) {
      boundaries.push({
        node: pos.node,
        offset: pos.offset,
        globalPos: i,
        isSentenceEnd,
      });
    }
  }

  return { boundaries, totalLen };
}

function sliceElementAtBoundary(
  el: HTMLElement,
  boundary: TextBoundary,
  side: 'left' | 'right'
): HTMLElement {
  const range = document.createRange();
  if (side === 'left') {
    range.setStart(el, 0);
    range.setEnd(boundary.node, boundary.offset);
  } else {
    range.setStart(boundary.node, boundary.offset);
    range.setEnd(el, el.childNodes.length);
  }

  const wrapper = el.cloneNode(false) as HTMLElement;
  wrapper.appendChild(range.cloneContents());

  // Trim trailing whitespace on left or leading whitespace on right
  if (side === 'left') {
    const walker = document.createTreeWalker(wrapper, NodeFilter.SHOW_TEXT);
    let last: Text | null = null;
    let cur = walker.nextNode();
    while (cur) {
      last = cur as Text;
      cur = walker.nextNode();
    }
    if (last) last.data = last.data.replace(/\s+$/, '');
  } else {
    const walker = document.createTreeWalker(wrapper, NodeFilter.SHOW_TEXT);
    const first = walker.nextNode() as Text | null;
    if (first) first.data = first.data.replace(/^\s+/, '');
  }

  return wrapper;
}

function splitParagraphElementToFit(
  el: HTMLElement,
  pageHost: HTMLElement,
  maxPageHeightPx: number
): [HTMLElement, HTMLElement] | null {
  const { boundaries, totalLen } = collectWordBoundaries(el);
  if (boundaries.length === 0 || totalLen < 80) return null;

  // Binary search for the largest boundary where leftHalf fits inside maxPageHeightPx
  let lo = 0;
  let hi = boundaries.length - 1;
  let bestIdx = -1;

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const candidate = sliceElementAtBoundary(el, boundaries[mid], 'left');
    pageHost.appendChild(candidate);
    const fits = measureHeightPx(pageHost) <= maxPageHeightPx;
    pageHost.removeChild(candidate);

    if (fits) {
      bestIdx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  if (bestIdx < 0) return null;

  // Prefer a clean sentence break if one sits in the upper 32% of the fitted budget
  const minPreferredPos = boundaries[bestIdx].globalPos * 0.68;
  for (let i = bestIdx; i >= 0; i--) {
    if (boundaries[i].globalPos < minPreferredPos) break;
    if (boundaries[i].isSentenceEnd) {
      bestIdx = i;
      break;
    }
  }

  const chosen = boundaries[bestIdx];
  const leftEl = sliceElementAtBoundary(el, chosen, 'left');
  const rightEl = sliceElementAtBoundary(el, chosen, 'right');

  const leftText = (leftEl.textContent || '').trim();
  const rightText = (rightEl.textContent || '').trim();
  if (!leftText || !rightText) return null;

  // Require at least ~1 line worth of content on the current page
  pageHost.appendChild(leftEl);
  const leftOk =
    leftText.length >= 25 && measureHeightPx(pageHost) <= maxPageHeightPx;
  pageHost.removeChild(leftEl);
  if (!leftOk) return null;

  return [leftEl, rightEl];
}

async function waitForImagesInContainer(root: HTMLElement): Promise<void> {
  const imgs = Array.from(root.querySelectorAll<HTMLImageElement>('img'));
  if (imgs.length === 0) return;

  await Promise.all(
    imgs.map((img) => {
      if (img.complete && img.naturalHeight > 0) return Promise.resolve();
      return new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 1500);
        const done = () => {
          window.clearTimeout(timer);
          resolve();
        };
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
      });
    })
  );
}

/**
 * Repaginates already-rendered DocPages inside an invisible, identically styled
 * measurement container so every page fills naturally with exact rendered heights,
 * zero orphan headings, and clean word/sentence splits across pages.
 */
export async function repaginateDocPagesInBrowser(
  pages: DocPage[],
  mode: DomPaginationMode,
  orientation: 'portrait' | 'landscape' = 'portrait'
): Promise<DocPage[]> {
  if (typeof document === 'undefined' || typeof window === 'undefined' || pages.length === 0) {
    return pages;
  }

  const metrics = getModeMetrics(mode, orientation);

  const stage = document.createElement('div');
  stage.setAttribute('aria-hidden', 'true');
  stage.style.position = 'fixed';
  stage.style.left = '-12000px';
  stage.style.top = '0';
  stage.style.visibility = 'hidden';
  stage.style.pointerEvents = 'none';
  stage.style.zIndex = '-1';
  stage.style.background = '#ffffff';

  const wrapper = document.createElement('div');
  wrapper.className = metrics.wrapperClass;
  wrapper.style.width = metrics.widthCss;
  wrapper.style.minHeight = '0';
  wrapper.style.height = 'auto';
  wrapper.style.padding = '0';
  wrapper.style.margin = '0';
  wrapper.style.border = 'none';
  wrapper.style.boxShadow = 'none';
  wrapper.style.display = 'block';

  const measureHost = document.createElement('div');
  measureHost.className = metrics.editorClass;
  measureHost.style.width = metrics.widthCss;
  measureHost.style.minHeight = '0';
  measureHost.style.height = 'auto';
  measureHost.style.padding = '0';
  measureHost.style.margin = '0';
  measureHost.style.display = 'block';
  measureHost.style.boxSizing = 'border-box';

  const pageHost = measureHost.cloneNode(false) as HTMLDivElement;

  wrapper.appendChild(measureHost);
  wrapper.appendChild(pageHost);
  stage.appendChild(wrapper);
  document.body.appendChild(stage);

  try {
    // Parse and flatten all block elements across the incoming pages
    const allBlocks: HTMLElement[] = [];
    for (const page of pages) {
      const temp = document.createElement('div');
      temp.innerHTML = sanitizeDocHtml(page.html);
      for (const child of Array.from(temp.children)) {
        if (child instanceof HTMLElement && isMeaningfulBlock(child)) {
          allBlocks.push(child);
        }
      }
    }

    if (allBlocks.length === 0) {
      return pages;
    }

    // Put all blocks into measureHost first so images load & decode cleanly
    for (const block of allBlocks) {
      measureHost.appendChild(block);
    }
    await waitForImagesInContainer(measureHost);

    // Measure individual block heights (approximate standalone height)
    const blockHeights = allBlocks.map((b) => Math.ceil(b.getBoundingClientRect().height) + 10);

    // Detach blocks into a working queue
    measureHost.innerHTML = '';
    const queue: HTMLElement[] = [...allBlocks];
    const outputHtmls: string[] = [];

    const flushPage = () => {
      if (pageHost.children.length === 0) return;
      outputHtmls.push(pageHost.innerHTML);
      pageHost.innerHTML = '';
    };

    const headingGroupFitsOnCurrentPage = (startIdx: number): boolean => {
      const added: HTMLElement[] = [];
      let idx = startIdx;
      while (idx < queue.length && isHeadingOrDividerElement(queue[idx])) {
        const node = queue[idx];
        pageHost.appendChild(node);
        added.push(node);
        idx += 1;
      }

      const groupHeight = measureHeightPx(pageHost);
      let fits = groupHeight <= metrics.maxPageHeightPx;

      if (fits && idx < queue.length) {
        const nextEl = queue[idx];
        const estNextH = blockHeights[idx] ?? 120;
        const previewNeed =
          nextEl.tagName.toUpperCase() === 'P'
            ? Math.min(estNextH, metrics.minParagraphPreviewPx)
            : Math.min(estNextH, metrics.minAtomicPreviewPx);
        fits = groupHeight + previewNeed <= metrics.maxPageHeightPx;
      }

      for (const node of added) {
        if (node.parentNode === pageHost) pageHost.removeChild(node);
      }
      return fits;
    };

    let i = 0;
    while (i < queue.length) {
      const el = queue[i];

      if (isHeadingOrDividerElement(el)) {
        if (
          pageHost.children.length > 0 &&
          !isOnlyHeadingsOrDividers(pageHost) &&
          !headingGroupFitsOnCurrentPage(i)
        ) {
          flushPage();
        }
        pageHost.appendChild(el);
        i += 1;
        continue;
      }

      pageHost.appendChild(el);
      const nextPageHeight = measureHeightPx(pageHost);

      if (nextPageHeight <= metrics.maxPageHeightPx) {
        i += 1;
        continue;
      }

      // Overflowed! Remove el and decide whether to split or break page
      pageHost.removeChild(el);
      const usedHeight = measureHeightPx(pageHost);
      const remaining = metrics.maxPageHeightPx - usedHeight;
      const mustStayWithHeading =
        pageHost.children.length === 0 || isOnlyHeadingsOrDividers(pageHost);

      if (
        el.tagName.toUpperCase() === 'P' &&
        (mustStayWithHeading || remaining >= metrics.minChunkHeightPx)
      ) {
        const splitResult = splitParagraphElementToFit(
          el,
          pageHost,
          metrics.maxPageHeightPx
        );
        if (splitResult) {
          const [firstHalf, secondHalf] = splitResult;
          pageHost.appendChild(firstHalf);
          flushPage();
          queue[i] = secondHalf;
          // Refresh estimated height for continuation
          blockHeights[i] = Math.max(40, (blockHeights[i] ?? 120) - remaining);
          continue;
        }
      }

      if (mustStayWithHeading) {
        // Never leave a heading orphaned alone on a page
        pageHost.appendChild(el);
        i += 1;
      } else {
        flushPage();
        // Do not advance i so el is evaluated cleanly at the top of the fresh page
        // (and split if el alone is taller than a full page)
      }
    }

    flushPage();

    if (outputHtmls.length === 0) return pages;

    const prefix =
      mode === 'turnitin'
        ? 'trn-p'
        : mode === 'turnitin-ai'
          ? 'trn-ai-p'
          : 'doc-p';

    return outputHtmls.map((html, idx) => ({
      id: makeDocPageId(`${prefix}-${idx + 1}`),
      html,
      ...(orientation === 'landscape' ? { pageOrientation: 'landscape' as const } : {}),
    }));
  } catch {
    return pages;
  } finally {
    if (stage.parentNode) stage.parentNode.removeChild(stage);
  }
}
