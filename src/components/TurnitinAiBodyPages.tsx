import React, { useEffect, useImperativeHandle, useRef } from 'react';
import type { DocPage } from '../types/report';
import type { TurnitinAiHighlightKind, TurnitinAiToolMode } from '../types/turnitinAi';
import {
  isNonHighlightableParagraph,
  isReferenceSectionBoundaryText,
  isStandaloneReferenceEntryText,
} from '../utils/highlightEngine';
import { aiHtmlContainsReferenceBoundary } from '../utils/aiReportEngine';
import { sanitizeDocHtml } from '../utils/docPageEditor';
import { TurnitinRunningBar } from './TurnitinHeaderFooter';

export interface TurnitinAiBodyPagesHandle {
  flushAllPagesToState: () => DocPage[];
  applyFormatCommand: (
    command: 'bold' | 'italic' | 'underline' | 'justifyLeft' | 'justifyCenter' | 'justifyFull'
  ) => void;
  applyHighlightToSelection: (kind: TurnitinAiHighlightKind) => void;
  clearHighlightFromSelection: () => void;
  insertPageBreakAtSelection: () => {
    pageIndex: number;
    htmlWithMarker: string;
    markerId: string;
  } | null;
}

interface TurnitinAiBodyPagesProps {
  pages: DocPage[];
  totalReportPages: number;
  submissionId: string;
  syncVersion: number;
  activePageIndex: number;
  toolMode: TurnitinAiToolMode;
  onSelectActivePage: (index: number) => void;
  onCommitPageHtml: (pageId: string, html: string) => void;
  onChangeSubmissionId: (nextId: string) => void;
}

function getTurnitinAiSpanAncestor(
  node: Node | null,
  root: HTMLElement
): HTMLSpanElement | null {
  let curr: Node | null = node;
  while (curr && curr !== root) {
    if (curr instanceof HTMLSpanElement && curr.hasAttribute('data-trn-ai-hl')) {
      return curr;
    }
    curr = curr.parentNode;
  }
  return null;
}

function unwrapTurnitinAiSpan(span: HTMLSpanElement): void {
  const parent = span.parentNode;
  if (!parent) return;
  while (span.firstChild) {
    parent.insertBefore(span.firstChild, span);
  }
  parent.removeChild(span);
}

function setTurnitinAiSpanKind(span: HTMLSpanElement, kind: TurnitinAiHighlightKind): void {
  span.classList.remove('turnitin-ai-cyan', 'turnitin-ai-purple');
  span.classList.add(
    'turnitin-ai-hl',
    kind === 'ai-paraphrased' ? 'turnitin-ai-purple' : 'turnitin-ai-cyan'
  );
  span.setAttribute('data-trn-ai-hl', kind);
}

function isDomBlockAllBold(block: HTMLElement): boolean {
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let hasText = false;
  let curr = walker.nextNode();
  while (curr) {
    const parentEl = curr.parentElement;
    if (parentEl) {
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

function isDomBlockAllItalic(block: HTMLElement): boolean {
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let hasText = false;
  let curr = walker.nextNode();
  while (curr) {
    const parentEl = curr.parentElement;
    if (parentEl) {
      const text = (curr.nodeValue || '').trim();
      if (text.length > 0) {
        hasText = true;
        const inItalicTag = Boolean(parentEl.closest('em, i'));
        const fontStyle = window.getComputedStyle(parentEl).fontStyle;
        if (!inItalicTag && fontStyle !== 'italic' && fontStyle !== 'oblique') {
          return false;
        }
      }
    }
    curr = walker.nextNode();
  }
  return hasText;
}

interface EditableTurnitinAiPageProps {
  page: DocPage;
  pageIdx: number;
  totalReportPages: number;
  submissionId: string;
  syncVersion: number;
  isActive: boolean;
  toolMode: TurnitinAiToolMode;
  registerEditorEl: (pageId: string, el: HTMLDivElement | null) => void;
  onActivate: () => void;
  onCommitHtml: (pageId: string, html: string) => void;
  onApplyBrushSelection: (mode: 'ai-only' | 'ai-paraphrased' | 'eraser') => void;
  onChangeSubmissionId: (nextId: string) => void;
}

const EditableTurnitinAiPage: React.FC<EditableTurnitinAiPageProps> = ({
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
  onChangeSubmissionId,
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const appliedVersionRef = useRef<number>(-1);
  const displayPageNum = pageIdx + 3;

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
    if (toolMode === 'ai-only' || toolMode === 'ai-paraphrased' || toolMode === 'eraser') {
      onApplyBrushSelection(toolMode);
    }
  };

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    onActivate();
    const target = e.target as HTMLElement | null;
    if (!target) return;

    if (toolMode === 'eraser') {
      const span = target.closest<HTMLSpanElement>('[data-trn-ai-hl]');
      if (span && editorRef.current?.contains(span)) {
        unwrapTurnitinAiSpan(span);
        onCommitHtml(page.id, editorRef.current.innerHTML);
      }
    }
  };

  return (
    <section
      className={`report-sheet turnitin-sheet mx-auto ${
        page.pageOrientation === 'landscape' ? 'sheet-landscape' : ''
      } ${isActive ? 'ring-1 ring-[#1371D4]/35 print:ring-0' : ''}`}
      aria-label={`Turnitin AI Writing Submission Page ${displayPageNum}`}
      data-testid={`turnitin-ai-body-page-${displayPageNum}`}
      onMouseDown={onActivate}
    >
      <TurnitinRunningBar
        pageNumber={displayPageNum}
        totalPages={totalReportPages}
        sectionLabel="AI Writing Submission"
        submissionId={submissionId}
        onChangeSubmissionId={onChangeSubmissionId}
        position="header"
      />

      <div className="turnitin-body-flow turnitin-submission-body relative my-1">
        <div className="no-print absolute -top-2 right-0 text-[10px] font-medium text-slate-400 select-none pointer-events-none">
          {isActive ? `Editing Page ${displayPageNum}` : `Page ${displayPageNum}`}
        </div>

        <div
          ref={editorRef}
          contentEditable={true}
          suppressContentEditableWarning={true}
          role="textbox"
          aria-multiline="true"
          aria-label={`Editable Turnitin AI Submission Page ${displayPageNum}`}
          spellCheck={true}
          onFocus={onActivate}
          onBlur={(e) => onCommitHtml(page.id, e.currentTarget.innerHTML)}
          onMouseUp={handleMouseUp}
          onClick={handleClick}
          className="turnitin-doc-editor turnitin-ai-doc-editor flex-1"
        />
      </div>

      <TurnitinRunningBar
        pageNumber={displayPageNum}
        totalPages={totalReportPages}
        sectionLabel="AI Writing Submission"
        submissionId={submissionId}
        onChangeSubmissionId={onChangeSubmissionId}
        position="footer"
      />
    </section>
  );
};

export const TurnitinAiBodyPages = React.forwardRef<
  TurnitinAiBodyPagesHandle,
  TurnitinAiBodyPagesProps
>(
  (
    {
      pages,
      totalReportPages,
      submissionId,
      syncVersion,
      activePageIndex,
      toolMode,
      onSelectActivePage,
      onCommitPageHtml,
      onChangeSubmissionId,
    },
    ref
  ) => {
    const editorMapRef = useRef<Map<string, HTMLDivElement>>(new Map());
    const lastRangeRef = useRef<Range | null>(null);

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
        if (anchorEl && anchorEl.closest('.turnitin-ai-doc-editor')) {
          lastRangeRef.current = range.cloneRange();
        }
      };

      document.addEventListener('selectionchange', handleSelectionChange);
      return () => document.removeEventListener('selectionchange', handleSelectionChange);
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
        if (container && container.closest('.turnitin-ai-doc-editor')) {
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
        startEl?.closest('h1, h2, h3, h4, h5, h6, .doc-h1, .doc-h2, .doc-h3, table, figure') ||
        endEl?.closest('h1, h2, h3, h4, h5, h6, .doc-h1, .doc-h2, .doc-h3, table, figure')
      ) {
        return true;
      }

      if (!pageHit) return false;

      for (let i = 0; i < pageHit.index; i++) {
        const prevPage = pages[i];
        const prevRoot = editorMapRef.current.get(prevPage.id);
        const prevHtml = prevRoot ? prevRoot.innerHTML : prevPage.html;
        if (aiHtmlContainsReferenceBoundary(prevHtml)) {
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
        const plain = (block.textContent || '').replace(/\s+/g, ' ').trim();
        const clone = block.cloneNode(true) as HTMLElement;
        clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
        if (isReferenceSectionBoundaryText(clone.textContent || '')) {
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
          block.classList.contains('doc-h3') ||
          Boolean(block.closest('table, figure'))
        ) {
          return true;
        }
        if (seenRefHeading) return true;
        const isCentered =
          block.style.textAlign === 'center' ||
          window.getComputedStyle(block).textAlign === 'center';
        if (
          isNonHighlightableParagraph(plain, {
            isAllBold: isDomBlockAllBold(block),
            isCentered,
            isAllItalic: isDomBlockAllItalic(block),
          })
        ) {
          return true;
        }
        if (isStandaloneReferenceEntryText(plain)) return true;
      }

      return false;
    };

    const applyHighlightInternal = (kind: TurnitinAiHighlightKind) => {
      const range = getEffectiveRange();
      if (!range) return;

      const pageHit = findPageForNode(range.commonAncestorContainer);
      if (!pageHit) return;

      if (isRangeInHeadingOrReferences(range, pageHit)) {
        return;
      }

      if (range.collapsed) {
        const existing = getTurnitinAiSpanAncestor(range.startContainer, pageHit.root);
        if (existing) {
          setTurnitinAiSpanKind(existing, kind);
          onCommitPageHtml(pageHit.pageId, pageHit.root.innerHTML);
        }
        return;
      }

      const existing = getTurnitinAiSpanAncestor(range.commonAncestorContainer, pageHit.root);
      if (existing) {
        setTurnitinAiSpanKind(existing, kind);
        onCommitPageHtml(pageHit.pageId, pageHit.root.innerHTML);
        return;
      }

      const span = document.createElement('span');
      setTurnitinAiSpanKind(span, kind);

      const extracted = range.extractContents();
      extracted
        .querySelectorAll<HTMLSpanElement>('[data-trn-ai-hl]')
        .forEach((nested) => unwrapTurnitinAiSpan(nested));

      const walker = document.createTreeWalker(extracted, NodeFilter.SHOW_TEXT);
      const textNodes: Text[] = [];
      let curr = walker.nextNode();
      while (curr) {
        textNodes.push(curr as Text);
        curr = walker.nextNode();
      }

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

      onCommitPageHtml(pageHit.pageId, pageHit.root.innerHTML);
    };

    const clearHighlightInternal = () => {
      const range = getEffectiveRange();
      if (!range) return;
      const pageHit = findPageForNode(range.commonAncestorContainer);
      if (!pageHit) return;

      const direct = getTurnitinAiSpanAncestor(range.commonAncestorContainer, pageHit.root);
      if (direct) {
        unwrapTurnitinAiSpan(direct);
        onCommitPageHtml(pageHit.pageId, pageHit.root.innerHTML);
        return;
      }

      const allSpans = Array.from(
        pageHit.root.querySelectorAll<HTMLSpanElement>('[data-trn-ai-hl]')
      );
      let changed = false;
      for (const sp of allSpans) {
        if (range.intersectsNode(sp)) {
          unwrapTurnitinAiSpan(sp);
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
        applyHighlightToSelection(kind) {
          applyHighlightInternal(kind);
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

    const handleApplyBrushSelection = (mode: 'ai-only' | 'ai-paraphrased' | 'eraser') => {
      if (mode === 'eraser') clearHighlightInternal();
      else applyHighlightInternal(mode);
    };

    return (
      <>
        {pages.map((page, idx) => (
          <EditableTurnitinAiPage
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
            onChangeSubmissionId={onChangeSubmissionId}
          />
        ))}
      </>
    );
  }
);

TurnitinAiBodyPages.displayName = 'TurnitinAiBodyPages';
