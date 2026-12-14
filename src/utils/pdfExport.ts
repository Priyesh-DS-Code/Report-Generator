import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { buildAuthorReportFileName } from './qrReport';

export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;

/**
 * Builds the official DrillBit PDF filename from the Author Name:
 * e.g. "Muskan Shrestha" -> "db_report_Muskan_Shrestha.pdf"
 */
export function buildPdfFileName(authorName: string): string {
  return buildAuthorReportFileName(authorName);
}

/**
 * Computes exact A4 image placement in millimeters without distorting aspect ratio.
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
    // Taller than A4: fit height cleanly and center horizontally
    const heightMm = pageHeightMm;
    const widthMm = pageHeightMm / aspect;
    return {
      x: Math.max(0, (pageWidthMm - widthMm) / 2),
      y: 0,
      widthMm,
      heightMm,
    };
  }

  // Wider than A4: fit width cleanly and align to top
  const widthMm = pageWidthMm;
  const heightMm = pageWidthMm * aspect;
  return {
    x: 0,
    y: 0,
    widthMm,
    heightMm,
  };
}

/**
 * Syncs live DOM input/select values into HTML attributes so SVG foreignObject serialization
 * captures user-edited chart percentages and source types faithfully.
 */
function syncFormAttributesForSerialization(root: HTMLElement): void {
  const inputs = root.querySelectorAll('input');
  inputs.forEach((input) => {
    if (input.type === 'checkbox' || input.type === 'radio') {
      if (input.checked) {
        input.setAttribute('checked', 'checked');
      } else {
        input.removeAttribute('checked');
      }
    } else {
      input.setAttribute('value', input.value);
    }
  });

  const selects = root.querySelectorAll('select');
  selects.forEach((select) => {
    const selectedValue = select.value;
    Array.from(select.options).forEach((opt) => {
      if (opt.value === selectedValue) {
        opt.setAttribute('selected', 'selected');
      } else {
        opt.removeAttribute('selected');
      }
    });
  });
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

async function waitForSheetAssets(sheet: HTMLElement): Promise<void> {
  if (typeof document !== 'undefined' && 'fonts' in document && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Ignore font readiness errors
    }
  }

  const images = Array.from(sheet.querySelectorAll('img'));
  await Promise.all(
    images.map(async (img) => {
      if (!img.complete) {
        await new Promise<void>((resolve) => {
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          window.setTimeout(done, 2500);
        });
      }
      if (typeof img.decode === 'function') {
        try {
          await img.decode();
        } catch {
          // Ignore decode errors on already-painted bitmaps
        }
      }
    })
  );
}

/**
 * Temporarily prepares a `.report-sheet` for exact 1:1 visual PDF capture:
 * - Forces `.no-print` elements (including SVG drag handles inside `<svg>`) to `display: none`
 *   so native SVG cloning inside `html-to-image` cannot leak interactive handles.
 * - Suppresses browser spellcheck underlines on `contenteditable` fields during capture.
 * - Adds `.pdf-export-mode` directly on the sheet so `<foreignObject>` selectors match.
 * Returns a cleanup callback that restores every modified node identically.
 */
function prepareSheetForExactCapture(sheet: HTMLElement): () => void {
  const restoreCallbacks: Array<() => void> = [];

  sheet.classList.add('pdf-export-mode');
  restoreCallbacks.push(() => sheet.classList.remove('pdf-export-mode'));

  const hiddenElements = sheet.querySelectorAll<Element>('.no-print, .pdf-screen-input');
  hiddenElements.forEach((el) => {
    if (el instanceof HTMLElement || el instanceof SVGElement) {
      const prevDisplay = el.style.getPropertyValue('display');
      const prevPriority = el.style.getPropertyPriority('display');
      el.style.setProperty('display', 'none', 'important');
      restoreCallbacks.push(() => {
        if (prevDisplay) {
          el.style.setProperty('display', prevDisplay, prevPriority);
        } else {
          el.style.removeProperty('display');
        }
      });
    }
  });

  const staticValueElements = sheet.querySelectorAll<HTMLElement>('.pdf-static-value');
  staticValueElements.forEach((el) => {
    const prevDisplay = el.style.getPropertyValue('display');
    const prevPriority = el.style.getPropertyPriority('display');
    el.style.setProperty('display', 'inline', 'important');
    restoreCallbacks.push(() => {
      if (prevDisplay) {
        el.style.setProperty('display', prevDisplay, prevPriority);
      } else {
        el.style.removeProperty('display');
      }
    });
  });

  const editableElements = sheet.querySelectorAll<HTMLElement>('[contenteditable="true"]');
  editableElements.forEach((el) => {
    const prevSpellcheck = el.getAttribute('spellcheck');
    el.setAttribute('spellcheck', 'false');
    restoreCallbacks.push(() => {
      if (prevSpellcheck === null) {
        el.removeAttribute('spellcheck');
      } else {
        el.setAttribute('spellcheck', prevSpellcheck);
      }
    });
  });

  return () => {
    for (let idx = restoreCallbacks.length - 1; idx >= 0; idx--) {
      restoreCallbacks[idx]();
    }
  };
}

/**
 * Captures every `.report-sheet` A4 page inside `container` at 2x print resolution
 * and triggers a direct browser `.pdf` file download.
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

  // Blur any active inline editor so editing inputs settle into static text
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }

  // Clear any text selection highlight before capturing pages
  window.getSelection()?.removeAllRanges();

  document.body.classList.add('pdf-export-mode');

  try {
    // Allow layout to apply `.pdf-export-mode` styles before capture
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    for (let i = 0; i < sheets.length; i++) {
      const sheet = sheets[i];
      onProgress?.(i + 1, sheets.length);

      const restoreSheet = prepareSheetForExactCapture(sheet);
      try {
        syncFormAttributesForSerialization(sheet);
        await waitForSheetAssets(sheet);

        // Wait one frame for inline display changes (static percentages & hidden handles) to settle
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

        const widthPx = Math.round(sheet.offsetWidth || sheet.getBoundingClientRect().width);
        const heightPx = Math.round(sheet.offsetHeight || sheet.getBoundingClientRect().height);

        const dataUrl = await toPng(sheet, {
          pixelRatio: 2,
          width: widthPx,
          height: heightPx,
          backgroundColor: '#ffffff',
          skipFonts: true,
          cacheBust: false,
          filter: (node) => {
            if (
              node instanceof Element &&
              (node.classList.contains('no-print') ||
                node.classList.contains('pdf-screen-input'))
            ) {
              return false;
            }
            return true;
          },
        });

        if (i > 0) {
          pdf.addPage('a4', 'portrait');
        }

        const placement = computePdfImagePlacement(widthPx, heightPx);
        pdf.addImage(
          dataUrl,
          'PNG',
          placement.x,
          placement.y,
          placement.widthMm,
          placement.heightMm,
          undefined,
          'FAST'
        );
      } finally {
        restoreSheet();
      }
    }

    const pdfBlob = pdf.output('blob');
    triggerBlobDownload(pdfBlob, fileName);

    return {
      pageCount: sheets.length,
      byteSize: pdfBlob.size,
      pdfBlob,
    };
  } finally {
    document.body.classList.remove('pdf-export-mode');
  }
}
