import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Check, Eraser, X } from 'lucide-react';
import type { DocPage, HighlightColor, HighlightToolMode } from '../types/report';
import {
  HIGHLIGHT_PALETTE,
  isNonHighlightableParagraph,
  isReferenceSectionBoundaryText,
} from '../utils/highlightEngine';
import { htmlContainsReferenceHeading, sanitizeDocHtml } from '../utils/docPageEditor';

export interface DocumentBodyPagesHandle {
  flushAllPagesToState: () => DocPage[];
  applyFormatCommand: (
    command: 'bold' | 'italic' | 'underline' | 'justifyLeft' | 'justifyCenter' | 'justifyFull'
  ) => void;
  applyHighlightToSelection: (color: HighlightColor, sourceIndex: number) => void;
  updateSourceBadgeOnSelection: (sourceIndex: number) => void;
  clearHighlightFromSelection: () => void;
  insertPageBreakAtSelection: () => {
    pageIndex: number;
    htmlWithMarker: string;
    markerId: string;
  } | null;
}

interface DocumentBodyPagesProps {
  pages: DocPage[];
  syncVersion: number;
  activePageIndex: number;
  toolMode: HighlightToolMode;
  defaultSourceIndex: number;
  maxSourceIndex: number;
  onSelectActivePage: (index: number) => void;
  onCommitPageHtml: (pageId: string, html: string) => void;
}

interface BadgePopoverState {
  pageId: string;
  spanEl: HTMLSpanElement;
  color: HighlightColor;
  sourceIndex: number | null;
  x: number;
  y: number;
}

function getHighlightAncestor(node: Node | null, root: HTMLElement): HTMLSpanElement | null {
  let curr: Node | null = node;
  while (curr && curr !== root) {
    if (
      curr instanceof HTMLSpanElement &&
      curr.getAttribute('data-highlight-span') === 'true'
    ) {
      return curr;
    }
    curr = curr.parentNode;
  }
  return null;
}

function unwrapHighlightSpan(span: HTMLSpanElement): void {
  const sups = span.querySelectorAll('sup.source-sup');
  sups.forEach((s) => s.remove());
  const parent = span.parentNode;
  if (!parent) return;
  while (span.firstChild) {
    parent.insertBefore(span.firstChild, span);
  }
  parent.removeChild(span);
}

function isDomBlockAllBold(block: HTMLElement): boolean {
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let hasText = false;
  let curr = walker.nextNode();
  while (curr) {
    const parentEl = curr.parentElement;
    if (parentEl && !parentEl.closest('sup.source-sup')) {
      const text = (curr.nodeValue || '').trim();
      if (text.length > 0) {
        hasText = true;
        const inBoldTag = Boolean(parentEl.closest('strong, b'));
        const fontWeight = Number(window.getComputedStyle(parentEl).fontWeight);
        if (!inBoldTag && !(Number.isFinite(fontWeight) && fontWeight >= 600)) {
          return false;
        }
      }
    }
    curr = walker.nextNode();
  }
  return hasText;
}

function getBlockPlainTextWithoutBadges(block: HTMLElement): string {
  const clone = block.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('sup.source-sup').forEach((s) => s.remove());
  return (clone.textContent || '').replace(/\s+/g, ' ').trim();
}

function setHighlightSpanColor(span: HTMLSpanElement, color: HighlightColor): void {
  span.classList.remove('highlight-pink', 'highlight-gray', 'highlight-rose', 'highlight-blue');
  span.classList.add(`highlight-${color}`);
  span.setAttribute('data-highlight-color', color);
}

function setHighlightSpanBadge(span: HTMLSpanElement, sourceIndex: number | null): void {
  const existing = span.querySelector<HTMLElement>('sup.source-sup');
  if (sourceIndex === null) {
    existing?.remove();
    return;
  }
  if (existing) {
    existing.textContent = String(sourceIndex);
    existing.setAttribute('data-source-index', String(sourceIndex));
  } else {
    const sup = document.createElement('sup');
    sup.className = 'source-sup';
    sup.setAttribute('contenteditable', 'false');
    sup.setAttribute('data-source-index', String(sourceIndex));
    sup.textContent = String(sourceIndex);
    span.insertBefore(sup, span.firstChild);
  }
}

interface EditablePageSheetProps {
  page: DocPage;
  pageIdx: number;
  syncVersion: number;
  isActive: boolean;
  toolMode: HighlightToolMode;
  defaultSourceIndex: number;
  registerEditorEl: (pageId: string, el: HTMLDivElement | null) => void;
  onActivate: () => void;
  onCommitHtml: (pageId: string, html: string) => void;
  onApplyBrushSelection: (pageId: string, color: HighlightColor | 'eraser') => void;
  onOpenBadgePopover: (pageId: string, span: HTMLSpanElement) => void;
}

const EditablePageSheet: React.FC<EditablePageSheetProps> = ({
  page,
  pageIdx,
  syncVersion,
  isActive,
  toolMode,
  registerEditorEl,
  onActivate,
  onCommitHtml,
  onApplyBrushSelection,
  onOpenBadgePopover,
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const appliedVersionRef = useRef<number>(-1);
  const displayPageNum = pageIdx + 3;

  // Only push state HTML into DOM on mount or explicit programmatic syncVersion bump
  // so cursor position NEVER jumps while the user types!
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (appliedVersionRef.current !== syncVersion) {
      el.innerHTML = sanitizeDocHtml(page.html);
      appliedVersionRef.current = syncVersion;
    }
  }, [page.id, page.html, syncVersion]);

  useEffect(() => {
    registerEditorEl(page.id, editorRef.current);
    return () => registerEditorEl(page.id, null);
  }, [page.id, registerEditorEl]);

  const handleMouseUp = () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return;
    if (
      toolMode === 'pink' ||
      toolMode === 'gray' ||
      toolMode === 'rose' ||
      toolMode === 'blue' ||
      toolMode === 'eraser'
    ) {
      onApplyBrushSelection(page.id, toolMode);
    }
  };

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    onActivate();
    const target = e.target as HTMLElement | null;
    if (!target) return;

    // Clicking the red superscript badge opens quick source/color popover
    const sup = target.closest('sup.source-sup');
    if (sup) {
      const span = sup.closest<HTMLSpanElement>('[data-highlight-span="true"]');
      if (span) {
        e.preventDefault();
        e.stopPropagation();
        onOpenBadgePopover(page.id, span);
      }
      return;
    }

    if (toolMode === 'eraser') {
      const span = target.closest<HTMLSpanElement>('[data-highlight-span="true"]');
      if (span && editorRef.current?.contains(span)) {
        unwrapHighlightSpan(span);
        onCommitHtml(page.id, editorRef.current.innerHTML);
      }
    }
  };

  return (
    <section
      className={`report-sheet mx-auto text-[#111111] ${
        page.pageOrientation === 'landscape' ? 'sheet-landscape' : ''
      } ${isActive ? 'ring-1 ring-[#1967A3]/35 print:ring-0' : ''}`}
      aria-label={`Document Body Page ${displayPageNum}`}
      data-testid={`document-body-page-${displayPageNum}`}
      onMouseDown={onActivate}
    >
      <div className="report-page-frame-body relative">
        {/* Subtle screen-only active page indicator (hidden in Print & PDF) */}
        <div className="no-print absolute top-2 right-3 text-[10px] font-medium text-slate-400 select-none pointer-events-none">
          {isActive ? `Editing Page ${displayPageNum}` : `Page ${displayPageNum}`}
        </div>

        {/* Full Word-Style contentEditable A4 Document Canvas */}
        <div
          ref={editorRef}
          contentEditable={true}
          suppressContentEditableWarning={true}
          role="textbox"
          aria-multiline="true"
          aria-label={`Editable Document Body Page ${displayPageNum}`}
          spellCheck={true}
          onFocus={onActivate}
          onBlur={(e) => onCommitHtml(page.id, e.currentTarget.innerHTML)}
          onMouseUp={handleMouseUp}
          onClick={handleClick}
          className="report-body-prose doc-page-editor flex-1"
        />
      </div>
    </section>
  );
};

export const DocumentBodyPages = React.forwardRef<
  DocumentBodyPagesHandle,
  DocumentBodyPagesProps
>(
  (
    {
      pages,
      syncVersion,
      activePageIndex,
      toolMode,
      defaultSourceIndex,
      maxSourceIndex,
      onSelectActivePage,
      onCommitPageHtml,
    },
    ref
  ) => {
    const editorMapRef = useRef<Map<string, HTMLDivElement>>(new Map());
    const lastRangeRef = useRef<Range | null>(null);
    const [badgePopover, setBadgePopover] = useState<BadgePopoverState | null>(null);
    const popoverRef = useRef<HTMLDivElement | null>(null);

    const registerEditorEl = React.useCallback((pageId: string, el: HTMLDivElement | null) => {
      if (el) {
        editorMapRef.current.set(pageId, el);
      } else {
        editorMapRef.current.delete(pageId);
      }
    }, []);

    // Track last valid selection inside any editable element so toolbar dropdowns can restore it
    useEffect(() => {
      const handleSelectionChange = () => {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return;
        const range = sel.getRangeAt(0);
        const anchorEl =
          range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
            ? (range.commonAncestorContainer as HTMLElement)
            : range.commonAncestorContainer.parentElement;
        if (anchorEl && anchorEl.closest('.report-sheet')) {
          lastRangeRef.current = range.cloneRange();
        }
      };

      const handleOutsideClick = (e: MouseEvent) => {
        const target = e.target as HTMLElement | null;
        if (!target) return;
        if (popoverRef.current?.contains(target)) return;
        if (target.closest('sup.source-sup')) return;
        setBadgePopover(null);
      };

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          setBadgePopover(null);
        }
      };

      document.addEventListener('selectionchange', handleSelectionChange);
      document.addEventListener('mousedown', handleOutsideClick);
      document.addEventListener('keydown', handleKeyDown);
      return () => {
        document.removeEventListener('selectionchange', handleSelectionChange);
        document.removeEventListener('mousedown', handleOutsideClick);
        document.removeEventListener('keydown', handleKeyDown);
      };
    }, []);

    const findPageForNode = (node: Node | null): { pageId: string; root: HTMLDivElement; index: number } | null => {
      if (!node) return null;
      for (let i = 0; i < pages.length; i++) {
        const p = pages[i];
        const root = editorMapRef.current.get(p.id);
        if (root && root.contains(node)) {
          return { pageId: p.id, root, index: i };
        }
      }
      return null;
    };

    const getEffectiveRange = (): Range | null => {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const r = sel.getRangeAt(0);
        const container =
          r.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
            ? (r.commonAncestorContainer as HTMLElement)
            : r.commonAncestorContainer.parentElement;
        if (container && container.closest('.report-sheet')) {
          return r;
        }
      }
      if (lastRangeRef.current) {
        const sel2 = window.getSelection();
        if (sel2) {
          sel2.removeAllRanges();
          sel2.addRange(lastRangeRef.current);
          return lastRangeRef.current;
        }
      }
      return null;
    };

    const isRangeInHeadingOrReferences = (
      range: Range,
      pageHit: { pageId: string; root: HTMLDivElement; index: number } | null
    ): boolean => {
      const startEl =
        range.startContainer.nodeType === Node.ELEMENT_NODE
          ? (range.startContainer as HTMLElement)
          : range.startContainer.parentElement;
      const endEl =
        range.endContainer.nodeType === Node.ELEMENT_NODE
          ? (range.endContainer as HTMLElement)
          : range.endContainer.parentElement;

      if (
        startEl?.closest('h1, h2, h3, h4, h5, h6, .doc-h1, .doc-h2, .doc-h3') ||
        endEl?.closest('h1, h2, h3, h4, h5, h6, .doc-h1, .doc-h2, .doc-h3')
      ) {
        return true;
      }

      if (!pageHit) return false;

      // If any preceding document page already started the References / Bibliography section,
      // this entire continuation page belongs to References and cannot be highlighted.
      for (let i = 0; i < pageHit.index; i++) {
        const prevPage = pages[i];
        const prevRoot = editorMapRef.current.get(prevPage.id);
        const prevHtml = prevRoot ? prevRoot.innerHTML : prevPage.html;
        if (htmlContainsReferenceHeading(prevHtml)) {
          return true;
        }
      }

      // Walk blocks in exact document order on the current page
      const blocks = Array.from(
        pageHit.root.querySelectorAll<HTMLElement>(
          'h1, h2, h3, h4, h5, h6, p, div, li, blockquote'
        )
      );
      let seenRefHeading = false;

      for (const block of blocks) {
        const plain = getBlockPlainTextWithoutBadges(block);
        if (isReferenceSectionBoundaryText(plain)) {
          seenRefHeading = true;
        }

        const intersects = range.collapsed
          ? block.contains(range.startContainer)
          : range.intersectsNode(block);

        if (!intersects) continue;

        if (
          /^H[1-6]$/.test(block.tagName) ||
          block.classList.contains('doc-h1') ||
          block.classList.contains('doc-h2') ||
          block.classList.contains('doc-h3')
        ) {
          return true;
        }
        if (seenRefHeading) {
          return true;
        }
        if (
          isNonHighlightableParagraph(plain, {
            isAllBold: isDomBlockAllBold(block),
            isCentered: window.getComputedStyle(block).textAlign === 'center',
          })
        ) {
          return true;
        }
      }

      return false;
    };

    const applyHighlightInternal = (color: HighlightColor, sourceIndex: number) => {
      const range = getEffectiveRange();
      if (!range) return;

      const pageHit = findPageForNode(range.commonAncestorContainer);
      const rootEl = pageHit?.root ?? (range.commonAncestorContainer instanceof HTMLElement ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement);
      if (!rootEl) return;

      // Never allow highlights inside any heading or References/Bibliography section
      if (isRangeInHeadingOrReferences(range, pageHit)) {
        return;
      }

      // If caret is collapsed inside an existing highlight span, recolor that highlight
      if (range.collapsed) {
        if (pageHit) {
          const existing = getHighlightAncestor(range.startContainer, pageHit.root);
          if (existing) {
            setHighlightSpanColor(existing, color);
            setHighlightSpanBadge(existing, sourceIndex);
            onCommitPageHtml(pageHit.pageId, pageHit.root.innerHTML);
          }
        }
        return;
      }

      // Check if selection is entirely inside an existing highlight span
      if (pageHit) {
        const existing = getHighlightAncestor(range.commonAncestorContainer, pageHit.root);
        if (existing) {
          setHighlightSpanColor(existing, color);
          setHighlightSpanBadge(existing, sourceIndex);
          onCommitPageHtml(pageHit.pageId, pageHit.root.innerHTML);
          return;
        }
      }

      // Wrap selected contents cleanly in a DrillBit highlight span with red superscript badge
      const span = document.createElement('span');
      span.className = `highlight-${color}`;
      span.setAttribute('data-highlight-span', 'true');
      span.setAttribute('data-highlight-color', color);

      const sup = document.createElement('sup');
      sup.className = 'source-sup';
      sup.setAttribute('contenteditable', 'false');
      sup.setAttribute('data-source-index', String(sourceIndex));
      sup.textContent = String(sourceIndex);

      const extracted = range.extractContents();
      // Unwrap any nested highlight spans inside extracted fragment to avoid double highlights
      const nestedSpans = extracted.querySelectorAll<HTMLSpanElement>('[data-highlight-span="true"]');
      nestedSpans.forEach((nested) => unwrapHighlightSpan(nested));
      const straySups = extracted.querySelectorAll('sup.source-sup');
      straySups.forEach((s) => s.remove());

      // Collect text nodes inside the extracted fragment
      const getTextNodes = (container: Node): Text[] => {
        const list: Text[] = [];
        const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
        let curr = walker.nextNode();
        while (curr) {
          list.push(curr as Text);
          curr = walker.nextNode();
        }
        return list;
      };

      const textNodes = getTextNodes(extracted);
      const rawCombined = textNodes.map((n) => n.data).join('');
      if (!rawCombined.trim()) {
        // Restore whitespace-only selection without creating an empty highlight
        range.insertNode(extracted);
        return;
      }

      // 1. Move ALL leading whitespace outside BEFORE the highlight span
      let leadingWhitespace = '';
      for (const tn of textNodes) {
        const match = tn.data.match(/^(\s+)/);
        if (!match) break;
        leadingWhitespace += match[1];
        tn.data = tn.data.slice(match[1].length);
        if (tn.data.length > 0) break;
      }

      // 2. Strip trailing whitespace from the extracted fragment; keep exactly 1 space inside
      // and move any extra trailing spaces outside AFTER the highlight span
      let trailingWhitespace = '';
      for (let i = textNodes.length - 1; i >= 0; i--) {
        const tn = textNodes[i];
        const match = tn.data.match(/(\s+)$/);
        if (!match) break;
        trailingWhitespace = match[1] + trailingWhitespace;
        tn.data = tn.data.slice(0, tn.data.length - match[1].length);
        if (tn.data.length > 0) break;
      }

      const extraAfterWhitespace = trailingWhitespace.length > 1 ? trailingWhitespace.slice(1) : '';
      const hadTrailingSpaceInSelection = trailingWhitespace.length >= 1;

      span.appendChild(sup);
      span.appendChild(extracted);
      // Always end the highlighted text with exactly ONE space inside the span
      span.appendChild(document.createTextNode(' '));

      // Insert leading whitespace (unhighlighted) before span, then span, then any extra trailing spaces
      if (extraAfterWhitespace) {
        range.insertNode(document.createTextNode(extraAfterWhitespace));
      }
      range.insertNode(span);
      if (leadingWhitespace) {
        range.insertNode(document.createTextNode(leadingWhitespace));
      }

      // If the user didn't select a trailing space, absorb 1 leading space from the immediately
      // following text node so we don't introduce a double space in the paragraph
      if (!hadTrailingSpaceInSelection && !extraAfterWhitespace) {
        let nextNode: Node | null = span.nextSibling;
        while (nextNode && nextNode.nodeType === Node.TEXT_NODE && (nextNode as Text).data === '') {
          nextNode = nextNode.nextSibling;
        }
        if (nextNode && nextNode.nodeType === Node.TEXT_NODE) {
          const nextText = nextNode as Text;
          if (/^\s/.test(nextText.data)) {
            nextText.data = nextText.data.slice(1);
          }
        }
      }

      // Move caret nicely after the highlighted phrase
      const sel = window.getSelection();
      if (sel) {
        const after = document.createRange();
        after.setStartAfter(span);
        after.collapse(true);
        sel.removeAllRanges();
        sel.addRange(after);
        lastRangeRef.current = after.cloneRange();
      }

      if (pageHit) {
        onCommitPageHtml(pageHit.pageId, pageHit.root.innerHTML);
      }
    };

    const clearHighlightInternal = () => {
      const range = getEffectiveRange();
      if (!range) return;
      const pageHit = findPageForNode(range.commonAncestorContainer);
      if (!pageHit) return;

      const directAncestor = getHighlightAncestor(range.commonAncestorContainer, pageHit.root);
      if (directAncestor) {
        unwrapHighlightSpan(directAncestor);
        onCommitPageHtml(pageHit.pageId, pageHit.root.innerHTML);
        return;
      }

      const allSpans = Array.from(
        pageHit.root.querySelectorAll<HTMLSpanElement>('[data-highlight-span="true"]')
      );
      let changed = false;
      for (const sp of allSpans) {
        if (range.intersectsNode(sp)) {
          unwrapHighlightSpan(sp);
          changed = true;
        }
      }
      if (changed) {
        onCommitPageHtml(pageHit.pageId, pageHit.root.innerHTML);
      }
    };

    const updateSourceBadgeInternal = (sourceIndex: number) => {
      const range = getEffectiveRange();
      if (!range) return;
      const pageHit = findPageForNode(range.commonAncestorContainer);
      if (!pageHit) return;

      const ancestor = getHighlightAncestor(range.commonAncestorContainer, pageHit.root);
      if (ancestor) {
        setHighlightSpanBadge(ancestor, sourceIndex);
        onCommitPageHtml(pageHit.pageId, pageHit.root.innerHTML);
        return;
      }

      // If selection spans over a highlight, update its badge
      const allSpans = Array.from(
        pageHit.root.querySelectorAll<HTMLSpanElement>('[data-highlight-span="true"]')
      );
      let changed = false;
      for (const sp of allSpans) {
        if (range.intersectsNode(sp)) {
          setHighlightSpanBadge(sp, sourceIndex);
          changed = true;
        }
      }
      if (changed) {
        onCommitPageHtml(pageHit.pageId, pageHit.root.innerHTML);
      }
    };

    useImperativeHandle(
      ref,
      () => ({
        flushAllPagesToState() {
          return pages.map((p) => {
            const el = editorMapRef.current.get(p.id);
            return el ? { ...p, html: el.innerHTML } : p;
          });
        },
        applyFormatCommand(command) {
          getEffectiveRange();
          document.execCommand(command, false);
          const sel = window.getSelection();
          if (sel && sel.rangeCount > 0) {
            const hit = findPageForNode(sel.getRangeAt(0).commonAncestorContainer);
            if (hit) {
              onCommitPageHtml(hit.pageId, hit.root.innerHTML);
            }
          }
        },
        applyHighlightToSelection(color, sourceIndex) {
          applyHighlightInternal(color, sourceIndex);
        },
        updateSourceBadgeOnSelection(sourceIndex) {
          updateSourceBadgeInternal(sourceIndex);
        },
        clearHighlightFromSelection() {
          clearHighlightInternal();
        },
        insertPageBreakAtSelection() {
          const range = getEffectiveRange();
          const hit = range ? findPageForNode(range.startContainer) : null;
          if (!hit || !range) return null;

          const markerId = `pb-${Date.now().toString(36)}`;
          const marker = document.createElement('span');
          marker.setAttribute('data-page-break-marker', markerId);
          range.collapse(true);
          range.insertNode(marker);

          const htmlWithMarker = hit.root.innerHTML;
          marker.remove();
          return {
            pageIndex: hit.index,
            htmlWithMarker,
            markerId,
          };
        },
      }),
      [pages, onCommitPageHtml]
    );

    const handleApplyBrushSelection = (
      _pageId: string,
      brush: HighlightColor | 'eraser'
    ) => {
      if (brush === 'eraser') {
        clearHighlightInternal();
      } else {
        applyHighlightInternal(brush, defaultSourceIndex);
      }
    };

    const handleOpenBadgePopover = (pageId: string, span: HTMLSpanElement) => {
      const rect = span.getBoundingClientRect();
      const rawColor = (span.getAttribute('data-highlight-color') || 'pink') as HighlightColor;
      const sup = span.querySelector('sup.source-sup');
      const parsedNum = sup ? Number(sup.textContent) : null;
      setBadgePopover({
        pageId,
        spanEl: span,
        color: rawColor,
        sourceIndex: parsedNum && Number.isFinite(parsedNum) ? parsedNum : null,
        x: Math.max(160, Math.min(window.innerWidth - 180, rect.left + rect.width / 2)),
        y: Math.max(90, rect.top - 10),
      });
    };

    const commitPopoverPage = (pageId: string) => {
      const el = editorMapRef.current.get(pageId);
      if (el) {
        onCommitPageHtml(pageId, el.innerHTML);
      }
    };

    return (
      <>
        {pages.map((page, idx) => (
          <EditablePageSheet
            key={page.id}
            page={page}
            pageIdx={idx}
            syncVersion={syncVersion}
            isActive={idx === activePageIndex}
            toolMode={toolMode}
            defaultSourceIndex={defaultSourceIndex}
            registerEditorEl={registerEditorEl}
            onActivate={() => onSelectActivePage(idx)}
            onCommitHtml={onCommitPageHtml}
            onApplyBrushSelection={handleApplyBrushSelection}
            onOpenBadgePopover={handleOpenBadgePopover}
          />
        ))}

        {/* Quick Popover when clicking a Red Superscript Source Badge */}
        {badgePopover && (
          <div
            ref={popoverRef}
            className="no-print fixed z-50 -translate-x-1/2 -translate-y-full bg-white border border-slate-300 rounded-lg shadow-xl p-2.5 w-[296px] text-xs text-slate-800"
            style={{ left: badgePopover.x, top: badgePopover.y }}
            role="dialog"
            aria-label="Edit highlight options"
            data-testid="highlight-popover"
          >
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-200">
              <span className="font-semibold text-slate-900">Edit Highlight &amp; Source #</span>
              <button
                type="button"
                onClick={() => setBadgePopover(null)}
                aria-label="Close highlight popover"
                className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1.5 mb-2">
              {HIGHLIGHT_PALETTE.map((c) => {
                const active = badgePopover.color === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setHighlightSpanColor(badgePopover.spanEl, c.id);
                      setBadgePopover((prev) => (prev ? { ...prev, color: c.id } : null));
                      commitPopoverPage(badgePopover.pageId);
                    }}
                    style={{
                      backgroundColor: c.bgHex,
                      borderColor: active ? c.borderHex : '#cbd5e1',
                      boxShadow: active ? `0 0 0 1px ${c.borderHex}` : undefined,
                    }}
                    className="py-1.5 px-1 rounded border text-[11px] font-semibold text-slate-950 flex items-center justify-center gap-0.5 cursor-pointer hover:brightness-95"
                  >
                    {active && <Check className="w-3 h-3 shrink-0" />}
                    <span>{c.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-1.5 mb-2.5">
              <span className="text-[11px] font-medium text-slate-700 whitespace-nowrap">
                Source #
              </span>
              <div className="flex items-center gap-1 flex-wrap justify-end">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].slice(0, Math.max(5, Math.min(9, maxSourceIndex))).map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => {
                      setHighlightSpanBadge(badgePopover.spanEl, num);
                      setBadgePopover((prev) => (prev ? { ...prev, sourceIndex: num } : null));
                      commitPopoverPage(badgePopover.pageId);
                    }}
                    className={`w-5 h-5 rounded text-[10.5px] font-bold tabular-nums border cursor-pointer ${
                      badgePopover.sourceIndex === num
                        ? 'bg-red-600 text-white border-red-700'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {num}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                unwrapHighlightSpan(badgePopover.spanEl);
                commitPopoverPage(badgePopover.pageId);
                setBadgePopover(null);
              }}
              className="w-full py-1 px-2.5 rounded border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Eraser className="w-3 h-3" />
              <span>Clear Highlight</span>
            </button>
          </div>
        )}
      </>
    );
  }
);

DocumentBodyPages.displayName = 'DocumentBodyPages';
