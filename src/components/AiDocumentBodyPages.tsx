import React, { useEffect, useImperativeHandle, useRef } from 'react';
import type { DocPage } from '../types/report';
import type { AiHighlightToolMode } from '../types/aiReport';
import { sanitizeDocHtml } from '../utils/docPageEditor';
import {
  aiHtmlContainsReferenceBoundary,
  isAiReferenceBoundaryLine,
} from '../utils/aiReportEngine';
import {
  isNonHighlightableParagraph,
  isStandaloneReferenceEntryText,
} from '../utils/highlightEngine';

export interface AiDocumentBodyPagesHandle {
  flushAllPagesToState: () => DocPage[];
  applyFormatCommand: (
    command: 'bold' | 'italic' | 'underline' | 'justifyLeft' | 'justifyCenter' | 'justifyFull'
  ) => void;
  applyAiHighlightToSelection: () => void;
  clearAiHighlightFromSelection: () => void;
  insertPageBreakAtSelection: () => {
    pageIndex: number;
    htmlWithMarker: string;
    markerId: string;
  } | null;
}

interface AiDocumentBodyPagesProps {
  pages: DocPage[];
  syncVersion: number;
  activePageIndex: number;
  toolMode: AiHighlightToolMode;
  onSelectActivePage: (index: number) => void;
  onCommitPageHtml: (pageId: string, html: string) => void;
}

function getAiHighlightAncestor(node: Node | null, root: HTMLElement): HTMLSpanElement | null {
  let curr: Node | null = node;
  while (curr && curr !== root) {
    if (
      curr instanceof HTMLSpanElement &&
      curr.getAttribute('data-ai-highlight') === 'true'
    ) {
      return curr;
    }
    curr = curr.parentNode;
  }
  return null;
}

function unwrapAiHighlightSpan(span: HTMLSpanElement): void {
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

interface EditableAiPageSheetProps {
  page: DocPage;
  pageIdx: number;
  syncVersion: number;
  isActive: boolean;
  toolMode: AiHighlightToolMode;
  registerEditorEl: (pageId: string, el: HTMLDivElement | null) => void;
  onActivate: () => void;
  onCommitHtml: (pageId: string, html: string) => void;
  onApplyBrushSelection: (pageId: string, mode: 'ai' | 'eraser') => void;
}

const EditableAiPageSheet: React.FC<EditableAiPageSheetProps> = ({
  page,
  pageIdx,
  syncVersion,
  isActive,
  toolMode,
  registerEditorEl,
  onActivate,
  onCommitHtml,
  onApplyBrushSelection,
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const appliedVersionRef = useRef<number>(-1);
  // Official DrillBit AI starts Document Body directly on Page 2 (no Matched Sources page)
  const displayPageNum = pageIdx + 2;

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
    if (toolMode === 'ai' || toolMode === 'eraser') {
      onApplyBrushSelection(page.id, toolMode);
    }
  };

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    onActivate();
    const target = e.target as HTMLElement | null;
    if (!target) return;

    if (toolMode === 'eraser') {
      const span = target.closest<HTMLSpanElement>('[data-ai-highlight="true"]');
      if (span && editorRef.current?.contains(span)) {
        unwrapAiHighlightSpan(span);
        onCommitHtml(page.id, editorRef.current.innerHTML);
      }
    }
  };

  return (
    <section
      className={`report-sheet mx-auto text-[#111111] ${
        page.pageOrientation === 'landscape' ? 'sheet-landscape' : ''
      } ${isActive ? 'ring-1 ring-[#009FE3]/40 print:ring-0' : ''}`}
      aria-label={`AI Document Body Page ${displayPageNum}`}
      data-testid={`ai-document-body-page-${displayPageNum}`}
      onMouseDown={onActivate}
    >
      <div className="report-page-frame-ai-body relative">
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
          aria-label={`Editable AI Document Body Page ${displayPageNum}`}
          spellCheck={true}
          onFocus={onActivate}
          onBlur={(e) => onCommitHtml(page.id, e.currentTarget.innerHTML)}
          onMouseUp={handleMouseUp}
          onClick={handleClick}
          className="drillbit-ai-body doc-page-editor flex-1"
        />
      </div>
    </section>
  );
};

export const AiDocumentBodyPages = React.forwardRef<
  AiDocumentBodyPagesHandle,
  AiDocumentBodyPagesProps
>(
  (
    {
      pages,
      syncVersion,
      activePageIndex,
      toolMode,
      onSelectActivePage,
      onCommitPageHtml,
    },
    ref
  ) => {
    const editorMapRef = useRef<Map<string, HTMLDivElement>>(new Map());
    const lastRangeRef = useRef<Range | null>(null);

    const registerEditorEl = React.useCallback((pageId: string, el: HTMLDivElement | null) => {
      if (el) {
        editorMapRef.current.set(pageId, el);
      } else {
        editorMapRef.current.delete(pageId);
      }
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
        if (anchorEl && anchorEl.closest('.report-sheet')) {
          lastRangeRef.current = range.cloneRange();
        }
      };

      document.addEventListener('selectionchange', handleSelectionChange);
      return () => {
        document.removeEventListener('selectionchange', handleSelectionChange);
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

    const isRangeInReferences = (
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

      // If any preceding body page started the References / Bibliography section, skip highlighting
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
      let seenRef = false;
      for (const block of blocks) {
        const plain = (block.textContent || '').replace(/\s+/g, ' ').trim();
        if (isAiReferenceBoundaryLine(plain)) {
          seenRef = true;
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
        if (seenRef) return true;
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
        if (isStandaloneReferenceEntryText(plain)) {
          return true;
        }
      }

      return false;
    };

    const applyAiHighlightInternal = () => {
      const range = getEffectiveRange();
      if (!range || range.collapsed) return;

      const pageHit = findPageForNode(range.commonAncestorContainer);
      if (!pageHit) return;

      if (isRangeInReferences(range, pageHit)) {
        return;
      }

      const existing = getAiHighlightAncestor(range.commonAncestorContainer, pageHit.root);
      if (existing) {
        return;
      }

      const span = document.createElement('span');
      span.className = 'highlight-ai';
      span.setAttribute('data-ai-highlight', 'true');

      const extracted = range.extractContents();
      const nestedSpans = extracted.querySelectorAll<HTMLSpanElement>('[data-ai-highlight="true"]');
      nestedSpans.forEach((nested) => unwrapAiHighlightSpan(nested));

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

      // Move all leading whitespace outside BEFORE the highlight span
      let leadingWhitespace = '';
      for (const tn of textNodes) {
        const match = tn.data.match(/^(\s+)/);
        if (!match) break;
        leadingWhitespace += match[1];
        tn.data = tn.data.slice(match[1].length);
        if (tn.data.length > 0) break;
      }

      // Normalize trailing whitespace to a single trailing space inside the span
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

      span.appendChild(extracted);
      span.appendChild(document.createTextNode(' '));

      if (extraAfterWhitespace) {
        range.insertNode(document.createTextNode(extraAfterWhitespace));
      }
      range.insertNode(span);
      if (leadingWhitespace) {
        range.insertNode(document.createTextNode(leadingWhitespace));
      }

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

    const clearAiHighlightInternal = () => {
      const range = getEffectiveRange();
      if (!range) return;
      const pageHit = findPageForNode(range.commonAncestorContainer);
      if (!pageHit) return;

      const directAncestor = getAiHighlightAncestor(range.commonAncestorContainer, pageHit.root);
      if (directAncestor) {
        unwrapAiHighlightSpan(directAncestor);
        onCommitPageHtml(pageHit.pageId, pageHit.root.innerHTML);
        return;
      }

      const allSpans = Array.from(
        pageHit.root.querySelectorAll<HTMLSpanElement>('[data-ai-highlight="true"]')
      );
      let changed = false;
      for (const sp of allSpans) {
        if (range.intersectsNode(sp)) {
          unwrapAiHighlightSpan(sp);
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
        applyAiHighlightToSelection() {
          applyAiHighlightInternal();
        },
        clearAiHighlightFromSelection() {
          clearAiHighlightInternal();
        },
        insertPageBreakAtSelection() {
          const range = getEffectiveRange();
          const hit = range ? findPageForNode(range.startContainer) : null;
          if (!hit || !range) return null;

          const markerId = `ai-pb-${Date.now().toString(36)}`;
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

    const handleApplyBrushSelection = (_pageId: string, mode: 'ai' | 'eraser') => {
      if (mode === 'eraser') {
        clearAiHighlightInternal();
      } else {
        applyAiHighlightInternal();
      }
    };

    return (
      <>
        {pages.map((page, idx) => (
          <EditableAiPageSheet
            key={page.id}
            page={page}
            pageIdx={idx}
            syncVersion={syncVersion}
            isActive={idx === activePageIndex}
            toolMode={toolMode}
            registerEditorEl={registerEditorEl}
            onActivate={() => onSelectActivePage(idx)}
            onCommitHtml={onCommitPageHtml}
            onApplyBrushSelection={handleApplyBrushSelection}
          />
        ))}
      </>
    );
  }
);

AiDocumentBodyPages.displayName = 'AiDocumentBodyPages';
