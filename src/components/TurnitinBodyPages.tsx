import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Check, Eraser, X } from 'lucide-react';
import type { DocPage } from '../types/report';
import type { TurnitinToolMode } from '../types/turnitin';
import {
  isNonHighlightableParagraph,
  isReferenceSectionBoundaryText,
} from '../utils/highlightEngine';
import { htmlContainsReferenceHeading, sanitizeDocHtml } from '../utils/docPageEditor';
import {
  getTurnitinBodyHighlightMeta,
  TURNITIN_BODY_HIGHLIGHT_PALETTE,
} from '../utils/turnitinEngine';
import { TurnitinRunningBar } from './TurnitinHeaderFooter';

export interface TurnitinBodyPagesHandle {
  flushAllPagesToState: () => DocPage[];
  applyFormatCommand: (
    command: 'bold' | 'italic' | 'underline' | 'justifyLeft' | 'justifyCenter' | 'justifyFull'
  ) => void;
  applyHighlightToSelection: (sourceIndex: number) => void;
  updateSourceBadgeOnSelection: (sourceIndex: number) => void;
  clearHighlightFromSelection: () => void;
  insertPageBreakAtSelection: () => {
    pageIndex: number;
    htmlWithMarker: string;
    markerId: string;
  } | null;
}

interface TurnitinBodyPagesProps {
  pages: DocPage[];
  totalReportPages: number;
  submissionId: string;
  syncVersion: number;
  activePageIndex: number;
  toolMode: TurnitinToolMode;
  defaultSourceIndex: number;
  maxSourceIndex: number;
  onSelectActivePage: (index: number) => void;
  onCommitPageHtml: (pageId: string, html: string) => void;
  onChangeSubmissionId: (nextId: string) => void;
}

interface GutterPopoverState {
  pageId: string;
  spanEl: HTMLSpanElement;
  sourceIndex: number;
  x: number;
  y: number;
}

function getTurnitinHighlightAncestor(
  node: Node | null,
  root: HTMLElement
): HTMLSpanElement | null {
  let curr: Node | null = node;
  while (curr && curr !== root) {
    if (
      curr instanceof HTMLSpanElement &&
      curr.getAttribute('data-turnitin-hl') === 'true'
    ) {
      return curr;
    }
    curr = curr.parentNode;
  }
  return null;
}

function unwrapTurnitinHighlightSpan(span: HTMLSpanElement): void {
  span.querySelectorAll('.turnitin-gutter-anchor').forEach((a) => a.remove());
  span.querySelectorAll('sup.source-sup').forEach((s) => s.remove());
  span.querySelectorAll('.turnitin-hl-head').forEach((head) => {
    const headParent = head.parentNode;
    if (!headParent) return;
    while (head.firstChild) {
      headParent.insertBefore(head.firstChild, head);
    }
    headParent.removeChild(head);
  });
  const parent = span.parentNode;
  if (!parent) return;
  while (span.firstChild) {
    parent.insertBefore(span.firstChild, span);
  }
  parent.removeChild(span);
}

function setTurnitinSpanSourceRank(span: HTMLSpanElement, sourceIndex: number): void {
  const safeRank = Math.max(1, Math.min(99, Math.round(sourceIndex) || 1));
  const meta = getTurnitinBodyHighlightMeta(safeRank);

  TURNITIN_BODY_HIGHLIGHT_PALETTE.forEach((p) => span.classList.remove(p.highlightClass));
  span.classList.add('turnitin-hl', meta.highlightClass);
  span.setAttribute('data-turnitin-hl', 'true');
  span.setAttribute('data-source-index', String(safeRank));
  span.setAttribute('data-highlight-slot', String(meta.slot));

  let anchor = span.querySelector<HTMLSpanElement>('.turnitin-gutter-anchor');
  if (!anchor) {
    anchor = document.createElement('span');
    anchor.className = 'turnitin-gutter-anchor';
    anchor.setAttribute('contenteditable', 'false');
    span.insertBefore(anchor, span.firstChild);
  }
  anchor.setAttribute('data-source-index', String(safeRank));

  let pill = anchor.querySelector<HTMLSpanElement>('.turnitin-gutter-pill');
  if (!pill) {
    pill = document.createElement('span');
    anchor.appendChild(pill);
  }
  TURNITIN_BODY_HIGHLIGHT_PALETTE.forEach((p) => pill!.classList.remove(p.pillClass));
  pill.className = `turnitin-gutter-pill ${meta.pillClass}`;
  pill.setAttribute('data-source-index', String(safeRank));
}

function isDomBlockAllBold(block: HTMLElement): boolean {
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let hasText = false;
  let curr = walker.nextNode();
  while (curr) {
    const parentEl = curr.parentElement;
    if (parentEl && !parentEl.closest('.turnitin-gutter-anchor')) {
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
  clone.querySelectorAll('.turnitin-gutter-anchor, sup.source-sup').forEach((s) => s.remove());
  return (clone.textContent || '').replace(/\s+/g, ' ').trim();
}

function getBlockPlainTextWithBreaks(block: HTMLElement): string {
  const clone = block.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('.turnitin-gutter-anchor, sup.source-sup').forEach((s) => s.remove());
  clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  return clone.textContent || '';
}

interface EditableTurnitinPageProps {
  page: DocPage;
  pageIdx: number;
  totalReportPages: number;
  submissionId: string;
  syncVersion: number;
  isActive: boolean;
  toolMode: TurnitinToolMode;
  registerEditorEl: (pageId: string, el: HTMLDivElement | null) => void;
  onActivate: () => void;
  onCommitHtml: (pageId: string, html: string) => void;
  onApplyBrushSelection: (pageId: string, mode: 'highlight' | 'eraser') => void;
  onOpenBadgePopover: (pageId: string, span: HTMLSpanElement) => void;
  onChangeSubmissionId: (nextId: string) => void;
}

const EditableTurnitinPage: React.FC<EditableTurnitinPageProps> = ({
  page,
  pageIdx,
  totalReportPages,
  submissionId,
  syncVersion,
  isActive,
  toolMode,
  registerEditorEl,
  onActivate,
  onCommitHtml,
  onApplyBrushSelection,
  onOpenBadgePopover,
  onChangeSubmissionId,
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const appliedVersionRef = useRef<number>(-1);
  const displayPageNum = pageIdx + 4;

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
    if (toolMode === 'highlight' || toolMode === 'eraser') {
      onApplyBrushSelection(page.id, toolMode);
    }
  };

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    onActivate();
    const target = e.target as HTMLElement | null;
    if (!target) return;

    const anchor = target.closest('.turnitin-gutter-anchor');
    if (anchor) {
      const span = anchor.closest<HTMLSpanElement>('[data-turnitin-hl="true"]');
      if (span) {
        e.preventDefault();
        e.stopPropagation();
        onOpenBadgePopover(page.id, span);
      }
      return;
    }

    if (toolMode === 'eraser') {
      const span = target.closest<HTMLSpanElement>('[data-turnitin-hl="true"]');
      if (span && editorRef.current?.contains(span)) {
        unwrapTurnitinHighlightSpan(span);
        onCommitHtml(page.id, editorRef.current.innerHTML);
      }
    }
  };

  return (
    <section
      className={`report-sheet turnitin-sheet mx-auto ${
        page.pageOrientation === 'landscape' ? 'sheet-landscape' : ''
      } ${isActive ? 'ring-1 ring-[#1371D4]/35 print:ring-0' : ''}`}
      aria-label={`Turnitin Submission Page ${displayPageNum}`}
      data-testid={`turnitin-body-page-${displayPageNum}`}
      onMouseDown={onActivate}
    >
      <TurnitinRunningBar
        pageNumber={displayPageNum}
        totalPages={totalReportPages}
        sectionLabel="Integrity Submission"
        submissionId={submissionId}
        onChangeSubmissionId={onChangeSubmissionId}
        position="header"
      />

      <div className="turnitin-body-flow turnitin-submission-body relative my-1">
        {/* Subtle screen-only active page indicator */}
        <div className="no-print absolute -top-2 right-0 text-[10px] font-medium text-slate-400 select-none pointer-events-none">
          {isActive ? `Editing Page ${displayPageNum}` : `Page ${displayPageNum}`}
        </div>

        <div
          ref={editorRef}
          contentEditable={true}
          suppressContentEditableWarning={true}
          role="textbox"
          aria-multiline="true"
          aria-label={`Editable Turnitin Submission Page ${displayPageNum}`}
          spellCheck={true}
          onFocus={onActivate}
          onBlur={(e) => onCommitHtml(page.id, e.currentTarget.innerHTML)}
          onMouseUp={handleMouseUp}
          onClick={handleClick}
          className="turnitin-doc-editor flex-1"
        />
      </div>

      <TurnitinRunningBar
        pageNumber={displayPageNum}
        totalPages={totalReportPages}
        sectionLabel="Integrity Submission"
        submissionId={submissionId}
        onChangeSubmissionId={onChangeSubmissionId}
        position="footer"
      />
    </section>
  );
};

export const TurnitinBodyPages = React.forwardRef<
  TurnitinBodyPagesHandle,
  TurnitinBodyPagesProps
>(
  (
    {
      pages,
      totalReportPages,
      submissionId,
      syncVersion,
      activePageIndex,
      toolMode,
      defaultSourceIndex,
      maxSourceIndex,
      onSelectActivePage,
      onCommitPageHtml,
      onChangeSubmissionId,
    },
    ref
  ) => {
    const editorMapRef = useRef<Map<string, HTMLDivElement>>(new Map());
    const lastRangeRef = useRef<Range | null>(null);
    const [popover, setPopover] = useState<GutterPopoverState | null>(null);
    const popoverRef = useRef<HTMLDivElement | null>(null);

    const registerEditorEl = React.useCallback((pageId: string, el: HTMLDivElement | null) => {
      if (el) editorMapRef.current.set(pageId, el);
      else editorMapRef.current.delete(pageId);
    }, []);

    useEffect(() => {
      const handleSelectionChange = () => {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return;
        const range = sel.getRangeAt(0);
        const anchorEl =
          range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
            ? (range.commonAncestorContainer as HTMLElement)
            : range.commonAncestorContainer.parentElement;
        if (anchorEl && anchorEl.closest('.turnitin-doc-editor')) {
          lastRangeRef.current = range.cloneRange();
        }
      };

      const handleOutsideClick = (e: MouseEvent) => {
        const target = e.target as HTMLElement | null;
        if (!target) return;
        if (popoverRef.current?.contains(target)) return;
        if (target.closest('.turnitin-gutter-anchor')) return;
        setPopover(null);
      };

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setPopover(null);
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

    const findPageForNode = (
      node: Node | null
    ): { pageId: string; root: HTMLDivElement; index: number } | null => {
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
        if (container && container.closest('.turnitin-doc-editor')) {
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

      for (let i = 0; i < pageHit.index; i++) {
        const prevPage = pages[i];
        const prevRoot = editorMapRef.current.get(prevPage.id);
        const prevHtml = prevRoot ? prevRoot.innerHTML : prevPage.html;
        if (htmlContainsReferenceHeading(prevHtml)) {
          return true;
        }
      }

      const blocks = Array.from(
        pageHit.root.querySelectorAll<HTMLElement>(
          'h1, h2, h3, h4, h5, h6, p, div, li, blockquote'
        )
      );
      let seenRefHeading = false;

      for (const block of blocks) {
        const plain = getBlockPlainTextWithoutBadges(block);
        const plainWithBreaks = getBlockPlainTextWithBreaks(block);
        if (isReferenceSectionBoundaryText(plainWithBreaks)) {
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
        if (seenRefHeading) return true;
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

    const applyHighlightInternal = (sourceIndex: number) => {
      const range = getEffectiveRange();
      if (!range) return;

      const pageHit = findPageForNode(range.commonAncestorContainer);
      const rootEl =
        pageHit?.root ??
        (range.commonAncestorContainer instanceof HTMLElement
          ? range.commonAncestorContainer
          : range.commonAncestorContainer.parentElement);
      if (!rootEl) return;

      if (isRangeInHeadingOrReferences(range, pageHit)) {
        return;
      }

      if (range.collapsed) {
        if (pageHit) {
          const existing = getTurnitinHighlightAncestor(range.startContainer, pageHit.root);
          if (existing) {
            setTurnitinSpanSourceRank(existing, sourceIndex);
            onCommitPageHtml(pageHit.pageId, pageHit.root.innerHTML);
          }
        }
        return;
      }

      if (pageHit) {
        const existing = getTurnitinHighlightAncestor(range.commonAncestorContainer, pageHit.root);
        if (existing) {
          setTurnitinSpanSourceRank(existing, sourceIndex);
          onCommitPageHtml(pageHit.pageId, pageHit.root.innerHTML);
          return;
        }
      }

      const safeRank = Math.max(1, Math.min(99, Math.round(sourceIndex) || 1));
      const meta = getTurnitinBodyHighlightMeta(safeRank);

      const span = document.createElement('span');
      span.className = `turnitin-hl ${meta.highlightClass}`;
      span.setAttribute('data-turnitin-hl', 'true');
      span.setAttribute('data-source-index', String(safeRank));
      span.setAttribute('data-highlight-slot', String(meta.slot));

      const anchor = document.createElement('span');
      anchor.className = 'turnitin-gutter-anchor';
      anchor.setAttribute('contenteditable', 'false');
      anchor.setAttribute('data-source-index', String(safeRank));

      const pill = document.createElement('span');
      pill.className = `turnitin-gutter-pill ${meta.pillClass}`;
      pill.setAttribute('data-source-index', String(safeRank));
      anchor.appendChild(pill);

      const extracted = range.extractContents();
      extracted
        .querySelectorAll<HTMLSpanElement>('[data-turnitin-hl="true"]')
        .forEach((nested) => unwrapTurnitinHighlightSpan(nested));
      extracted.querySelectorAll('.turnitin-gutter-anchor, sup.source-sup').forEach((s) => s.remove());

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
        range.insertNode(extracted);
        return;
      }

      let leadingWhitespace = '';
      for (const tn of textNodes) {
        const m = tn.data.match(/^(\s+)/);
        if (!m) break;
        leadingWhitespace += m[1];
        tn.data = tn.data.slice(m[1].length);
        if (tn.data.length > 0) break;
      }

      let trailingWhitespace = '';
      for (let i = textNodes.length - 1; i >= 0; i--) {
        const tn = textNodes[i];
        const m = tn.data.match(/(\s+)$/);
        if (!m) break;
        trailingWhitespace = m[1] + trailingWhitespace;
        tn.data = tn.data.slice(0, tn.data.length - m[1].length);
        if (tn.data.length > 0) break;
      }

      span.appendChild(anchor);
      span.appendChild(extracted);

      if (trailingWhitespace) {
        range.insertNode(document.createTextNode(trailingWhitespace));
      }
      range.insertNode(span);
      if (leadingWhitespace) {
        range.insertNode(document.createTextNode(leadingWhitespace));
      }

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

      const direct = getTurnitinHighlightAncestor(range.commonAncestorContainer, pageHit.root);
      if (direct) {
        unwrapTurnitinHighlightSpan(direct);
        onCommitPageHtml(pageHit.pageId, pageHit.root.innerHTML);
        return;
      }

      const allSpans = Array.from(
        pageHit.root.querySelectorAll<HTMLSpanElement>('[data-turnitin-hl="true"]')
      );
      let changed = false;
      for (const sp of allSpans) {
        if (range.intersectsNode(sp)) {
          unwrapTurnitinHighlightSpan(sp);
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

      const direct = getTurnitinHighlightAncestor(range.commonAncestorContainer, pageHit.root);
      if (direct) {
        setTurnitinSpanSourceRank(direct, sourceIndex);
        onCommitPageHtml(pageHit.pageId, pageHit.root.innerHTML);
        return;
      }

      const allSpans = Array.from(
        pageHit.root.querySelectorAll<HTMLSpanElement>('[data-turnitin-hl="true"]')
      );
      let changed = false;
      for (const sp of allSpans) {
        if (range.intersectsNode(sp)) {
          setTurnitinSpanSourceRank(sp, sourceIndex);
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
            if (hit) onCommitPageHtml(hit.pageId, hit.root.innerHTML);
          }
        },
        applyHighlightToSelection(sourceIndex) {
          applyHighlightInternal(sourceIndex);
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
          return { pageIndex: hit.index, htmlWithMarker, markerId };
        },
      }),
      [pages, onCommitPageHtml]
    );

    const handleApplyBrushSelection = (_pageId: string, mode: 'highlight' | 'eraser') => {
      if (mode === 'eraser') clearHighlightInternal();
      else applyHighlightInternal(defaultSourceIndex);
    };

    const handleOpenBadgePopover = (pageId: string, span: HTMLSpanElement) => {
      const rect = span.getBoundingClientRect();
      const parsedNum = Number(span.getAttribute('data-source-index') || '1') || 1;
      setPopover({
        pageId,
        spanEl: span,
        sourceIndex: parsedNum,
        x: Math.max(160, Math.min(window.innerWidth - 180, rect.left + rect.width / 2)),
        y: Math.max(90, rect.top - 10),
      });
    };

    const commitPopoverPage = (pageId: string) => {
      const el = editorMapRef.current.get(pageId);
      if (el) onCommitPageHtml(pageId, el.innerHTML);
    };

    return (
      <>
        {pages.map((page, idx) => (
          <EditableTurnitinPage
            key={page.id}
            page={page}
            pageIdx={idx}
            totalReportPages={totalReportPages}
            submissionId={submissionId}
            syncVersion={syncVersion}
            isActive={idx === activePageIndex}
            toolMode={toolMode}
            registerEditorEl={registerEditorEl}
            onActivate={() => onSelectActivePage(idx)}
            onCommitHtml={onCommitPageHtml}
            onApplyBrushSelection={handleApplyBrushSelection}
            onOpenBadgePopover={handleOpenBadgePopover}
            onChangeSubmissionId={onChangeSubmissionId}
          />
        ))}

        {/* Quick Popover when clicking a Turnitin Left-Margin Source Badge */}
        {popover && (
          <div
            ref={popoverRef}
            className="no-print fixed z-50 -translate-x-1/2 -translate-y-full bg-white border border-slate-300 rounded-lg shadow-xl p-2.5 w-[280px] text-xs text-slate-800"
            style={{ left: popover.x, top: popover.y }}
            role="dialog"
            aria-label="Edit Turnitin source highlight"
            data-testid="turnitin-highlight-popover"
          >
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-200">
              <span className="font-semibold text-slate-900">Turnitin Source # &amp; Color</span>
              <button
                type="button"
                onClick={() => setPopover(null)}
                aria-label="Close highlight popover"
                className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-5 gap-1.5 mb-2.5">
              {Array.from({ length: Math.max(9, Math.min(10, maxSourceIndex)) }, (_, i) => i + 1).map(
                (num) => {
                  const meta = getTurnitinBodyHighlightMeta(num);
                  const active = popover.sourceIndex === num;
                  return (
                    <button
                      key={num}
                      type="button"
                      onClick={() => {
                        setTurnitinSpanSourceRank(popover.spanEl, num);
                        setPopover((prev) => (prev ? { ...prev, sourceIndex: num } : null));
                        commitPopoverPage(popover.pageId);
                      }}
                      style={{
                        backgroundColor: active ? meta.pillHex : meta.highlightBgHex,
                        color: active ? '#ffffff' : '#111827',
                        borderColor: meta.pillHex,
                      }}
                      className="py-1 rounded border text-[11px] font-bold tabular-nums flex items-center justify-center gap-0.5 cursor-pointer hover:brightness-95"
                    >
                      {active && <Check className="w-2.5 h-2.5 shrink-0" />}
                      <span>{num}</span>
                    </button>
                  );
                }
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                unwrapTurnitinHighlightSpan(popover.spanEl);
                commitPopoverPage(popover.pageId);
                setPopover(null);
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

TurnitinBodyPages.displayName = 'TurnitinBodyPages';
