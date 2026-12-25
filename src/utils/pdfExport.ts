import { toCanvas } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { buildAuthorReportFileName } from './qrReport';

export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;
export const LETTER_WIDTH_MM = 215.9;
export const LETTER_HEIGHT_MM = 279.4;

export const PRINT_DPI_PIXEL_RATIO = 3.125; // Exact 300 DPI at 96-DPI CSS layout (A4: 2481x3508px, Letter: 2550x3300px)

let cachedCssText: string | null = null;
let cachedCssSignature = '';
let cachedEmbeddedFontsPromise: Promise<string> | null = null;
const sharedImageDataUrlCache = new Map<string, string>();

/**
 * Builds the official DrillBit PDF filename from the Author Name:
 * e.g. "Muskan Shrestha" -> "db_report_Muskan_Shrestha.pdf"
 */
export function buildPdfFileName(authorName: string): string {
  return buildAuthorReportFileName(authorName);
}

/**
 * Always returns full 300-DPI print-grade pixel ratio (3.125x) for maximum PDF quality
 * regardless of page count.
 */
export function chooseAdaptivePdfPixelRatio(_pageCount: number): number {
  return PRINT_DPI_PIXEL_RATIO;
}

/**
 * Returns true only when flushed contentEditable HTML or page numbers differ from React state,
 * preventing redundant full-report re-renders on click when nothing was edited.
 */
export function haveDocPagesChanged(
  prevPages: ReadonlyArray<{ id: string; html: string }>,
  nextPages: ReadonlyArray<{ id: string; html: string }>
): boolean {
  if (prevPages.length !== nextPages.length) return true;
  for (let i = 0; i < prevPages.length; i++) {
    if (prevPages[i].id !== nextPages[i].id || prevPages[i].html !== nextPages[i].html) {
      return true;
    }
  }
  return false;
}

/**
 * Computes exact A4/Letter image placement in millimeters without distorting aspect ratio.
 */
export function computePdfImagePlacement(
  pixelWidth: number,
  pixelHeight: number,
  pageWidthMm = A4_WIDTH_MM,
  pageHeightMm = A4_HEIGHT_MM
): { x: number; y: number; widthMm: number; heightMm: number } {
  const safeW = Math.max(1, pixelWidth);
  const safeH = Math.max(1, pixelHeight);
  const aspect = safeH / safeW;
  const targetAspect = pageHeightMm / pageWidthMm;

  if (Math.abs(aspect - targetAspect) < 0.015) {
    return { x: 0, y: 0, widthMm: pageWidthMm, heightMm: pageHeightMm };
  }

  if (aspect > targetAspect) {
    const heightMm = pageHeightMm;
    const widthMm = pageHeightMm / aspect;
    return {
      x: Math.max(0, (pageWidthMm - widthMm) / 2),
      y: 0,
      widthMm,
      heightMm,
    };
  }

  const widthMm = pageWidthMm;
  const heightMm = pageWidthMm * aspect;
  return {
    x: 0,
    y: 0,
    widthMm,
    heightMm,
  };
}

export interface PdfPageLayout {
  orientation: 'portrait' | 'landscape';
  pageWidthMm: number;
  pageHeightMm: number;
  placement: { x: number; y: number; widthMm: number; heightMm: number };
}

/**
 * Computes exact per-sheet PDF page orientation, physical dimensions (mm), and image placement
 * without distorting aspect ratio, forcing portrait onto landscape sheets, or shrinking width
 * into a skinny column when a flowing sheet is taller than nominal A4/Letter height.
 */
export function computePdfPageLayout(
  pixelWidth: number,
  pixelHeight: number,
  baseWidthMm = A4_WIDTH_MM,
  baseHeightMm = A4_HEIGHT_MM
): PdfPageLayout {
  const safeW = Math.max(1, pixelWidth);
  const safeH = Math.max(1, pixelHeight);
  const isLandscape = safeW > safeH;
  const orientation: 'portrait' | 'landscape' = isLandscape ? 'landscape' : 'portrait';

  const shortMm = Math.min(baseWidthMm, baseHeightMm);
  const longMm = Math.max(baseWidthMm, baseHeightMm);
  const targetWidthMm = isLandscape ? longMm : shortMm;
  const targetHeightMm = isLandscape ? shortMm : longMm;

  const aspect = safeH / safeW;
  const targetAspect = targetHeightMm / targetWidthMm;

  if (Math.abs(aspect - targetAspect) < 0.015) {
    return {
      orientation,
      pageWidthMm: targetWidthMm,
      pageHeightMm: targetHeightMm,
      placement: { x: 0, y: 0, widthMm: targetWidthMm, heightMm: targetHeightMm },
    };
  }

  // Keep full sheet width so text scale, border frames, and left/right margins match the app 1:1.
  // When a flowing page is taller than nominal height, grow that PDF page's height instead of
  // shrinking the page horizontally with wide white side margins.
  if (aspect > targetAspect) {
    const exactHeightMm = Math.round(targetWidthMm * aspect * 100) / 100;
    const resolvedOrientation: 'portrait' | 'landscape' =
      targetWidthMm > exactHeightMm ? 'landscape' : 'portrait';
    return {
      orientation: resolvedOrientation,
      pageWidthMm: targetWidthMm,
      pageHeightMm: exactHeightMm,
      placement: { x: 0, y: 0, widthMm: targetWidthMm, heightMm: exactHeightMm },
    };
  }

  // Wider than nominal ratio: place top-aligned at full width without vertical stretching.
  const exactHeightMm = Math.round(targetWidthMm * aspect * 100) / 100;
  return {
    orientation,
    pageWidthMm: targetWidthMm,
    pageHeightMm: targetHeightMm,
    placement: { x: 0, y: 0, widthMm: targetWidthMm, heightMm: exactHeightMm },
  };
}

function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 0));
}

function yieldToPaint(): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      window.setTimeout(resolve, 0);
    };
    if (typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(done);
    }
    // Fallback if tab is backgrounded and rAF is throttled
    window.setTimeout(done, 32);
  });
}

/**
 * Syncs live DOM input/select values from `sourceRoot` onto `targetRoot` attributes
 * so SVG foreignObject serialization captures user-edited inputs without touching live DOM.
 */
function syncFormAttributesAcrossRoots(sourceRoot: HTMLElement, targetRoot: HTMLElement): void {
  const srcInputs = sourceRoot.querySelectorAll('input');
  const dstInputs = targetRoot.querySelectorAll('input');
  const inputCount = Math.min(srcInputs.length, dstInputs.length);
  for (let i = 0; i < inputCount; i++) {
    const src = srcInputs[i];
    const dst = dstInputs[i];
    if (src.type === 'checkbox' || src.type === 'radio') {
      if (src.checked) {
        dst.setAttribute('checked', 'checked');
      } else {
        dst.removeAttribute('checked');
      }
    } else {
      dst.setAttribute('value', src.value);
    }
  }

  const srcSelects = sourceRoot.querySelectorAll('select');
  const dstSelects = targetRoot.querySelectorAll('select');
  const selectCount = Math.min(srcSelects.length, dstSelects.length);
  for (let i = 0; i < selectCount; i++) {
    const selectedValue = srcSelects[i].value;
    Array.from(dstSelects[i].options).forEach((opt) => {
      if (opt.value === selectedValue) {
        opt.setAttribute('selected', 'selected');
      } else {
        opt.removeAttribute('selected');
      }
    });
  }

  const srcTextareas = sourceRoot.querySelectorAll('textarea');
  const dstTextareas = targetRoot.querySelectorAll('textarea');
  const textareaCount = Math.min(srcTextareas.length, dstTextareas.length);
  for (let i = 0; i < textareaCount; i++) {
    dstTextareas[i].textContent = srcTextareas[i].value;
    dstTextareas[i].value = srcTextareas[i].value;
  }
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export interface ExportReportPdfOptions {
  container: HTMLElement;
  fileName: string;
  onProgress?: (currentPage: number, totalPages: number) => void;
}

/**
 * Collects all active CSSOM rules from `document.styleSheets` ONCE and caches the combined string
 * across exports whenever the stylesheet count/rule signature is unchanged.
 */
function collectDocumentCssText(): string {
  const sheets = Array.from(document.styleSheets);
  let ruleCountTotal = 0;

  for (const sheet of sheets) {
    try {
      ruleCountTotal += sheet.cssRules?.length ?? 0;
    } catch {
      // Cross-origin stylesheet
    }
  }

  const sig = `${sheets.length}:${ruleCountTotal}`;
  if (cachedCssText !== null && cachedCssSignature === sig) {
    return cachedCssText;
  }

  const chunks: string[] = [];
  for (const sheet of sheets) {
    try {
      const rules = sheet.cssRules;
      if (!rules) continue;
      for (let i = 0; i < rules.length; i++) {
        const rule = rules[i];
        // Skip print-only overrides (sheet sizing uses screen layout dimensions directly)
        if (typeof CSSMediaRule !== 'undefined' && rule instanceof CSSMediaRule) {
          const mediaText = (rule.conditionText || rule.media?.mediaText || '').toLowerCase();
          if (mediaText === 'print') continue;
        }
        // Skip external @import statements that cannot resolve inside standalone SVG XML
        if (typeof CSSImportRule !== 'undefined' && rule instanceof CSSImportRule) {
          continue;
        }
        chunks.push(rule.cssText.replace(/:root(?=\s*[,{])/g, ':root, .pdf-export-mode'));
      }
    } catch {
      // Cross-origin stylesheet (e.g., Google Fonts CDN); fallback fonts apply natively
    }
  }

  chunks.push(
    '.pdf-export-mode .report-sheet { box-shadow: none !important; --tw-ring-shadow: 0 0 #0000 !important; outline: none !important; margin: 0 !important; -webkit-font-smoothing: antialiased; text-rendering: geometricPrecision; shape-rendering: geometricPrecision; }'
  );
  cachedCssText = chunks.join('\n');
  cachedCssSignature = sig;
  return cachedCssText;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(parts.join(''));
}

function isUnicodeRangeLatinRelevant(blockText: string): boolean {
  const rangeMatch = blockText.match(/unicode-range\s*:\s*([^;]+);/i);
  if (!rangeMatch) return true;
  const rangeVal = rangeMatch[1].toUpperCase();
  // Always keep basic Latin, punctuation, symbols, and Latin-ext blocks; skip huge unused scripts (Cyrillic/Vietnamese/Greek)
  return (
    rangeVal.includes('U+0000-00FF') ||
    rangeVal.includes('U+0100-02') ||
    rangeVal.includes('U+2000-206F') ||
    rangeVal.includes('U+20A0-20CF') ||
    rangeVal.includes('U+0020-007F')
  );
}

/**
 * Fetches cross-origin Google Font stylesheets referenced by the page once per session and
 * inlines their Latin @font-face woff2 files as base64 data URLs so standalone SVG foreignObject
 * renders exact typography (Plus Jakarta Sans, Source Serif 4, Noto Sans, JetBrains Mono).
 */
function collectEmbeddedFontFaceCss(): Promise<string> {
  if (cachedEmbeddedFontsPromise) return cachedEmbeddedFontsPromise;

  cachedEmbeddedFontsPromise = (async () => {
    try {
      const fontLinks = Array.from(
        document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href]')
      ).filter((link) => /fonts\.googleapis\.com/i.test(link.href));

      if (fontLinks.length === 0) return '';

      const fontUrlCache = new Map<string, string>();
      const embeddedBlocks: string[] = [];

      for (const link of fontLinks) {
        try {
          const resp = await fetch(link.href);
          if (!resp.ok) continue;
          const css = await resp.text();
          const faceBlocks = css.match(/@font-face\s*\{[^}]+\}/gi) ?? [];

          await Promise.all(
            faceBlocks.map(async (block) => {
              if (!isUnicodeRangeLatinRelevant(block)) return;
              const urlMatch = block.match(/url\((['"]?)(https?:\/\/[^'")]+)\1\)/i);
              if (!urlMatch) return;
              const fontUrl = urlMatch[2];
              let dataUrl = fontUrlCache.get(fontUrl);
              if (!dataUrl) {
                const fontResp = await fetch(fontUrl);
                if (!fontResp.ok) return;
                const mime = fontResp.headers.get('content-type') || 'font/woff2';
                const buf = await fontResp.arrayBuffer();
                dataUrl = `data:${mime.split(';')[0]};base64,${arrayBufferToBase64(buf)}`;
                fontUrlCache.set(fontUrl, dataUrl);
              }
              embeddedBlocks.push(block.replace(urlMatch[0], `url("${dataUrl}")`));
            })
          );
        } catch {
          // Graceful fallback to system fonts if CDN fetch fails
        }
      }

      const combined = embeddedBlocks.join('\n');
      if (!combined) {
        cachedEmbeddedFontsPromise = null;
      }
      return combined;
    } catch {
      cachedEmbeddedFontsPromise = null;
      return '';
    }
  })();

  return cachedEmbeddedFontsPromise;
}

async function waitForSheetImages(sheet: HTMLElement): Promise<void> {
  const images = Array.from(sheet.querySelectorAll('img'));
  if (images.length === 0) return;

  await Promise.all(
    images.map(async (img) => {
      if (!img.complete) {
        await new Promise<void>((resolve) => {
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          window.setTimeout(done, 1200);
        });
      }
    })
  );
}

async function resolveImgSrcToDataUrl(
  imgEl: HTMLImageElement,
  cache: Map<string, string>
): Promise<string | null> {
  const rawSrc = imgEl.getAttribute('src') || imgEl.src || '';
  if (!rawSrc || rawSrc.startsWith('data:')) return rawSrc || null;
  if (cache.has(rawSrc)) return cache.get(rawSrc) || null;

  try {
    if (imgEl.complete && imgEl.naturalWidth > 0 && imgEl.naturalHeight > 0) {
      const c = document.createElement('canvas');
      c.width = imgEl.naturalWidth;
      c.height = imgEl.naturalHeight;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.drawImage(imgEl, 0, 0);
        const dataUrl = c.toDataURL('image/png');
        cache.set(rawSrc, dataUrl);
        return dataUrl;
      }
    }
  } catch {
    // Tainted canvas or CORS image -> try fetch below
  }

  try {
    const resp = await fetch(rawSrc);
    if (!resp.ok) return null;
    const blob = await resp.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read image'));
      reader.readAsDataURL(blob);
    });
    if (dataUrl) {
      cache.set(rawSrc, dataUrl);
      return dataUrl;
    }
  } catch {
    // Non-fatal
  }
  return null;
}

function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Canvas PNG conversion returned empty blob.'));
          return;
        }
        blob
          .arrayBuffer()
          .then((buf) => resolve(new Uint8Array(buf)))
          .catch(reject);
      },
      'image/png'
    );
  });
}

interface PreparedSvgSheet {
  widthPx: number;
  heightPx: number;
  img: HTMLImageElement;
}

async function prepareCloneSvgImage(
  sheet: HTMLElement,
  widthPx: number,
  heightPx: number,
  cssText: string,
  imageCache: Map<string, string>
): Promise<PreparedSvgSheet> {
  const clone = sheet.cloneNode(true) as HTMLElement;
  syncFormAttributesAcrossRoots(sheet, clone);

  clone.classList.add('pdf-export-mode');
  clone.style.boxShadow = 'none';
  clone.style.outline = 'none';
  clone.style.margin = '0';
  clone.style.boxSizing = 'border-box';
  clone.style.width = `${widthPx}px`;
  clone.style.minHeight = `${heightPx}px`;
  if (sheet.classList.contains('turnitin-sheet-exact')) {
    clone.style.height = `${heightPx}px`;
    clone.style.overflow = 'hidden';
  } else {
    clone.style.height = 'auto';
    clone.style.overflow = 'visible';
  }

  clone.querySelectorAll('.no-print, .pdf-screen-input').forEach((el) => el.remove());
  clone.querySelectorAll<HTMLElement>('.pdf-static-value').forEach((el) => {
    el.style.setProperty('display', 'inline', 'important');
  });
  clone.querySelectorAll<HTMLElement>('[contenteditable]').forEach((el) => {
    el.removeAttribute('contenteditable');
    el.setAttribute('spellcheck', 'false');
  });

  // Inline any external/relative <img> sources in parallel so standalone SVG foreignObject paints cleanly
  const srcImages = Array.from(sheet.querySelectorAll('img'));
  const dstImages = Array.from(clone.querySelectorAll('img'));
  const imgCount = Math.min(srcImages.length, dstImages.length);
  if (imgCount > 0) {
    await Promise.all(
      Array.from({ length: imgCount }, async (_, i) => {
        const dataUrl = await resolveImgSrcToDataUrl(srcImages[i], imageCache);
        if (dataUrl) {
          dstImages[i].setAttribute('src', dataUrl);
        }
        dstImages[i].removeAttribute('loading');
        dstImages[i].removeAttribute('decoding');
      })
    );
  }

  const bodyComputed = window.getComputedStyle(document.body);
  const wrapper = document.createElement('div');
  wrapper.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
  wrapper.className = 'pdf-export-mode';
  wrapper.style.width = `${widthPx}px`;
  wrapper.style.height = `${heightPx}px`;
  wrapper.style.margin = '0';
  wrapper.style.padding = '0';
  wrapper.style.boxSizing = 'border-box';
  wrapper.style.background = '#ffffff';
  wrapper.style.color = bodyComputed.color || '#111111';
  wrapper.style.fontFamily = bodyComputed.fontFamily || 'sans-serif';
  wrapper.style.fontSize = bodyComputed.fontSize || '16px';
  wrapper.style.lineHeight = bodyComputed.lineHeight || 'normal';
  wrapper.style.letterSpacing = bodyComputed.letterSpacing || 'normal';
  wrapper.style.overflow = sheet.classList.contains('turnitin-sheet-exact') ? 'hidden' : 'visible';

  const styleEl = document.createElement('style');
  styleEl.textContent = cssText;
  wrapper.appendChild(styleEl);
  wrapper.appendChild(clone);

  const serializedXhtml = new XMLSerializer().serializeToString(wrapper);
  const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" width="${widthPx}" height="${heightPx}" viewBox="0 0 ${widthPx} ${heightPx}"><foreignObject x="0" y="0" width="100%" height="100%">${serializedXhtml}</foreignObject></svg>`;
  const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const svgBlobUrl = URL.createObjectURL(svgBlob);

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => {
      URL.revokeObjectURL(svgBlobUrl);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(svgBlobUrl);
      reject(new Error('SVG foreignObject image decode failed'));
    };
    image.src = svgBlobUrl;
  });

  return { widthPx, heightPx, img };
}

function drawPreparedSvgToReusableCanvas(
  canvas: HTMLCanvasElement,
  prepared: PreparedSvgSheet,
  pixelRatio: number
): Promise<Uint8Array> {
  const targetW = Math.max(1, Math.round(prepared.widthPx * pixelRatio));
  const targetH = Math.max(1, Math.round(prepared.heightPx * pixelRatio));
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context');
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.scale(pixelRatio, pixelRatio);
  ctx.drawImage(prepared.img, 0, 0, prepared.widthPx, prepared.heightPx);
  // Release decoded bitmap immediately after compositing
  prepared.img.src = '';

  return canvasToPngBytes(canvas);
}

/**
 * Fallback exact-capture helper if a page contains custom SVG markup that fails fast serialization.
 */
function prepareSheetForFallbackCapture(sheet: HTMLElement): () => void {
  const restoreCallbacks: Array<() => void> = [];
  const saveAndSetStyle = (el: HTMLElement | SVGElement, prop: string, val: string) => {
    const prevValue = el.style.getPropertyValue(prop);
    const prevPriority = el.style.getPropertyPriority(prop);
    el.style.setProperty(prop, val, 'important');
    restoreCallbacks.push(() => {
      if (prevValue) el.style.setProperty(prop, prevValue, prevPriority);
      else el.style.removeProperty(prop);
    });
  };

  sheet.classList.add('pdf-export-mode');
  restoreCallbacks.push(() => sheet.classList.remove('pdf-export-mode'));
  // Apply sheet-level resets directly because `.pdf-export-mode .report-sheet` doesn't match `sheet` itself
  saveAndSetStyle(sheet, 'box-shadow', 'none');
  saveAndSetStyle(sheet, '--tw-ring-shadow', '0 0 #0000');
  saveAndSetStyle(sheet, 'outline', 'none');
  saveAndSetStyle(sheet, 'margin', '0');

  sheet.querySelectorAll<Element>('.no-print, .pdf-screen-input').forEach((el) => {
    if (el instanceof HTMLElement || el instanceof SVGElement) {
      saveAndSetStyle(el, 'display', 'none');
    }
  });

  sheet.querySelectorAll<HTMLElement>('.pdf-static-value').forEach((el) => {
    saveAndSetStyle(el, 'display', 'inline');
  });

  return () => {
    for (let idx = restoreCallbacks.length - 1; idx >= 0; idx--) {
      restoreCallbacks[idx]();
    }
  };
}

async function renderSheetFallbackToPng(
  sheet: HTMLElement,
  widthPx: number,
  heightPx: number,
  pixelRatio: number,
  embeddedFontsCss: string
): Promise<Uint8Array> {
  const restore = prepareSheetForFallbackCapture(sheet);
  try {
    syncFormAttributesAcrossRoots(sheet, sheet);
    const canvas = await toCanvas(sheet, {
      pixelRatio,
      width: widthPx,
      height: heightPx,
      backgroundColor: '#ffffff',
      skipFonts: false,
      fontEmbedCSS: embeddedFontsCss || undefined,
      cacheBust: false,
      filter: (node) => {
        if (
          node instanceof Element &&
          (node.classList.contains('no-print') || node.classList.contains('pdf-screen-input'))
        ) {
          return false;
        }
        return true;
      },
    });
    const bytes = await canvasToPngBytes(canvas);
    canvas.width = 0;
    canvas.height = 0;
    return bytes;
  } finally {
    restore();
  }
}

/**
 * Captures every `.report-sheet` page inside `container` at exact 300-DPI print-grade resolution
 * as lossless PNG pages with embedded web fonts, high-quality canvas compositing, and smooth
 * per-page main-thread yields so the browser shows live progress while exporting razor-sharp PDFs.
 */
export async function exportReportSheetsToPdf({
  container,
  fileName,
  onProgress,
}: ExportReportPdfOptions): Promise<{ pageCount: number; byteSize: number; pdfBlob: Blob }> {
  const sheets = Array.from(container.querySelectorAll<HTMLElement>('.report-sheet'));
  if (sheets.length === 0) {
    throw new Error('No report pages were found to export.');
  }

  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
  window.getSelection()?.removeAllRanges();

  // Let loading spinner / "Preparing..." paint immediately before heavy work starts
  await yieldToPaint();

  if (typeof document !== 'undefined' && 'fonts' in document && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Non-fatal
    }
  }

  const pixelRatio = chooseAdaptivePdfPixelRatio(sheets.length);

  // Collect stylesheet CSS + embedded web fonts once (cached) & wait for any pending <img> elements once
  const [baseCssText, embeddedFontsCss] = await Promise.all([
    Promise.resolve(collectDocumentCssText()),
    collectEmbeddedFontFaceCss(),
    ...sheets.map((sheet) => waitForSheetImages(sheet)),
  ]);
  const fullCssText = embeddedFontsCss ? `${embeddedFontsCss}\n${baseCssText}` : baseCssText;

  const dimensions = sheets.map((sheet) => {
    const isExactFixed = sheet.classList.contains('turnitin-sheet-exact');
    const widthPx = Math.round(sheet.offsetWidth || sheet.getBoundingClientRect().width);
    const baseHeight = Math.round(sheet.offsetHeight || sheet.getBoundingClientRect().height);
    const heightPx = isExactFixed ? baseHeight : Math.max(baseHeight, Math.round(sheet.scrollHeight));
    return {
      widthPx,
      heightPx,
      isTurnitin: sheet.classList.contains('turnitin-sheet'),
    };
  });

  const layouts = dimensions.map((dim) =>
    computePdfPageLayout(
      dim.widthPx,
      dim.heightPx,
      dim.isTurnitin ? LETTER_WIDTH_MM : A4_WIDTH_MM,
      dim.isTurnitin ? LETTER_HEIGHT_MM : A4_HEIGHT_MM
    )
  );

  // All page images are lossless PNGs compressed with lossless FlateDecode (FAST) to stay crisp and shareable
  const firstLayout = layouts[0];
  const pdf = new jsPDF({
    orientation: firstLayout.orientation,
    unit: 'mm',
    format: [firstLayout.pageWidthMm, firstLayout.pageHeightMm],
    compress: true,
  });

  const reusableCanvas = document.createElement('canvas');

  const startPreparedPromise = (index: number): Promise<PreparedSvgSheet> | null => {
    if (index >= sheets.length) return null;
    const { widthPx, heightPx } = dimensions[index];
    return prepareCloneSvgImage(
      sheets[index],
      widthPx,
      heightPx,
      fullCssText,
      sharedImageDataUrlCache
    );
  };

  try {
    let nextPreparedPromise = startPreparedPromise(0);

    for (let i = 0; i < sheets.length; i++) {
      const { widthPx, heightPx } = dimensions[i];
      const pageLayout = layouts[i];
      const currentPreparedPromise = nextPreparedPromise;
      // Pipeline SVG serialization + Image decode for the next page while encoding current page
      nextPreparedPromise = startPreparedPromise(i + 1);

      let pngBytes: Uint8Array;
      try {
        const prepared = await (currentPreparedPromise ??
          prepareCloneSvgImage(
            sheets[i],
            widthPx,
            heightPx,
            fullCssText,
            sharedImageDataUrlCache
          ));
        pngBytes = await drawPreparedSvgToReusableCanvas(reusableCanvas, prepared, pixelRatio);
      } catch {
        pngBytes = await renderSheetFallbackToPng(
          sheets[i],
          widthPx,
          heightPx,
          pixelRatio,
          embeddedFontsCss
        );
      }

      if (i > 0) {
        pdf.addPage([pageLayout.pageWidthMm, pageLayout.pageHeightMm], pageLayout.orientation);
      }

      pdf.addImage(
        pngBytes,
        'PNG',
        pageLayout.placement.x,
        pageLayout.placement.y,
        pageLayout.placement.widthMm,
        pageLayout.placement.heightMm,
        undefined,
        'FAST'
      );

      onProgress?.(i + 1, sheets.length);
      if (i < sheets.length - 1) {
        await yieldToMainThread();
      }
    }
  } finally {
    reusableCanvas.width = 0;
    reusableCanvas.height = 0;
  }

  const pdfBlob = pdf.output('blob');
  triggerBlobDownload(pdfBlob, fileName);

  return {
    pageCount: sheets.length,
    byteSize: pdfBlob.size,
    pdfBlob,
  };
}
