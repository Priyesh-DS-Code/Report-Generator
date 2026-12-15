import React from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  Bold,
  Calculator,
  Eraser,
  FilePlus2,
  Italic,
  Scissors,
  Trash2,
  Underline,
} from 'lucide-react';
import type { HighlightColor } from '../types/report';
import { HIGHLIGHT_PALETTE } from '../utils/highlightEngine';

interface WordFormattingToolbarProps {
  drawerOpen: boolean;
  activeBodyPageIndex: number;
  bodyPageCount: number;
  sourceBadgeNumber: number;
  maxSourceIndex: number;
  recalcNotice: string | null;
  onFormatCommand: (command: 'bold' | 'italic' | 'underline' | 'justifyLeft' | 'justifyCenter' | 'justifyFull') => void;
  onApplyHighlight: (color: HighlightColor) => void;
  onChangeSourceBadgeNumber: (num: number) => void;
  onApplySourceBadgeNumber: (num: number) => void;
  onClearSelectionHighlight: () => void;
  onInsertPageBreak: () => void;
  onAddBlankPage: () => void;
  onDeleteCurrentPage: () => void;
  onRecalculateCounts: () => void;
}

export const WordFormattingToolbar: React.FC<WordFormattingToolbarProps> = ({
  drawerOpen,
  activeBodyPageIndex,
  bodyPageCount,
  sourceBadgeNumber,
  maxSourceIndex,
  recalcNotice,
  onFormatCommand,
  onApplyHighlight,
  onChangeSourceBadgeNumber,
  onApplySourceBadgeNumber,
  onClearSelectionHighlight,
  onInsertPageBreak,
  onAddBlankPage,
  onDeleteCurrentPage,
  onRecalculateCounts,
}) => {
  // Prevent toolbar buttons from stealing focus / collapsing active text selection
  const preserveSelection = (e: React.MouseEvent) => {
    e.preventDefault();
  };

  const displayActivePageNum = activeBodyPageIndex + 3;

  return (
    <div
      className={`no-print sticky top-14 z-25 transition-all duration-200 px-4 pt-2.5 pb-1 pointer-events-none ${
        drawerOpen ? 'lg:pl-[344px]' : 'lg:pl-4'
      }`}
    >
      <div
        role="toolbar"
        aria-label="Word formatting and highlight toolbar"
        data-testid="word-formatting-toolbar"
        className="pointer-events-auto mx-auto max-w-[920px] bg-white/95 backdrop-blur-xs border border-slate-300/90 rounded-lg shadow-sm px-2.5 py-1.5 flex flex-wrap items-center justify-center gap-x-2 gap-y-1.5 text-xs text-slate-700"
      >
        {/* 1. Text Formatting Group */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onMouseDown={preserveSelection}
            onClick={() => onFormatCommand('bold')}
            aria-label="Bold (Ctrl+B)"
            title="Bold (Ctrl+B)"
            className="p-1.5 rounded hover:bg-slate-100 active:bg-slate-200 text-slate-800 cursor-pointer transition-colors"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={preserveSelection}
            onClick={() => onFormatCommand('italic')}
            aria-label="Italic (Ctrl+I)"
            title="Italic (Ctrl+I)"
            className="p-1.5 rounded hover:bg-slate-100 active:bg-slate-200 text-slate-800 cursor-pointer transition-colors"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={preserveSelection}
            onClick={() => onFormatCommand('underline')}
            aria-label="Underline (Ctrl+U)"
            title="Underline (Ctrl+U)"
            className="p-1.5 rounded hover:bg-slate-100 active:bg-slate-200 text-slate-800 cursor-pointer transition-colors"
          >
            <Underline className="w-3.5 h-3.5" />
          </button>

          <span className="mx-1 h-4 w-px bg-slate-200" aria-hidden="true" />

          <button
            type="button"
            onMouseDown={preserveSelection}
            onClick={() => onFormatCommand('justifyLeft')}
            aria-label="Align Left"
            title="Align Left"
            className="p-1.5 rounded hover:bg-slate-100 active:bg-slate-200 text-slate-700 cursor-pointer transition-colors"
          >
            <AlignLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={preserveSelection}
            onClick={() => onFormatCommand('justifyCenter')}
            aria-label="Align Center"
            title="Align Center"
            className="p-1.5 rounded hover:bg-slate-100 active:bg-slate-200 text-slate-700 cursor-pointer transition-colors"
          >
            <AlignCenter className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={preserveSelection}
            onClick={() => onFormatCommand('justifyFull')}
            aria-label="Align Justify"
            title="Justify"
            className="p-1.5 rounded hover:bg-slate-100 active:bg-slate-200 text-slate-700 cursor-pointer transition-colors"
          >
            <AlignJustify className="w-3.5 h-3.5" />
          </button>
        </div>

        <span className="h-5 w-px bg-slate-200" aria-hidden="true" />

        {/* 2. DrillBit Highlight & Red Source # Controls */}
        <div className="flex items-center gap-1">
          {HIGHLIGHT_PALETTE.map((swatch) => (
            <button
              key={swatch.id}
              type="button"
              onMouseDown={preserveSelection}
              onClick={() => onApplyHighlight(swatch.id)}
              aria-label={`Apply ${swatch.label} Highlight`}
              title={`Apply ${swatch.label} Highlight to selection`}
              style={{
                backgroundColor: swatch.bgHex,
                borderColor: swatch.borderHex,
              }}
              className="px-2 py-1 rounded border text-[11px] font-semibold text-slate-900 hover:brightness-95 cursor-pointer transition-all whitespace-nowrap"
            >
              {swatch.id === 'blue' ? 'Sky Blue' : swatch.label}
            </button>
          ))}

          <label className="inline-flex items-center gap-1 ml-1 pl-1.5 pr-1 py-0.5 rounded border border-slate-200 bg-slate-50 text-[11px] text-slate-700">
            <span className="font-semibold text-[#c81e2b]">#</span>
            <select
              aria-label={`Source badge number 1 to ${Math.max(10, maxSourceIndex)}`}
              title={`Add or edit red source number (1–${Math.max(10, maxSourceIndex)})`}
              value={sourceBadgeNumber}
              onChange={(e) => {
                const upper = Math.max(10, maxSourceIndex);
                const next = Math.max(1, Math.min(upper, Number(e.target.value) || 1));
                onChangeSourceBadgeNumber(next);
                onApplySourceBadgeNumber(next);
              }}
              className="bg-transparent font-bold text-slate-900 focus:outline-none cursor-pointer tabular-nums"
            >
              {Array.from({ length: Math.max(10, maxSourceIndex) }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onMouseDown={preserveSelection}
            onClick={onClearSelectionHighlight}
            aria-label="Clear Highlight"
            title="Clear highlight from selected text"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-white hover:bg-red-50 hover:text-red-700 hover:border-red-200 text-[11px] font-medium text-slate-700 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Eraser className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        </div>

        <span className="h-5 w-px bg-slate-200" aria-hidden="true" />

        {/* 3. Page & Content Controls */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onMouseDown={preserveSelection}
            onClick={onInsertPageBreak}
            aria-label="Insert Page Break"
            title="Split current page at cursor into a new A4 page"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-medium text-slate-800 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Scissors className="w-3.5 h-3.5 text-slate-600" />
            <span>Page Break</span>
          </button>

          <button
            type="button"
            onClick={onAddBlankPage}
            aria-label="Add Blank Page"
            title="Add a new blank A4 page after the current page"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-medium text-slate-800 cursor-pointer transition-colors whitespace-nowrap"
          >
            <FilePlus2 className="w-3.5 h-3.5 text-slate-600" />
            <span>Add Page</span>
          </button>

          <button
            type="button"
            onClick={onDeleteCurrentPage}
            disabled={bodyPageCount <= 1}
            aria-label={`Delete Current Page (Page ${displayActivePageNum})`}
            title={
              bodyPageCount <= 1
                ? 'At least one document body page is required'
                : `Delete Page ${displayActivePageNum}`
            }
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-white hover:bg-red-50 hover:text-red-700 hover:border-red-200 disabled:opacity-40 disabled:cursor-not-allowed text-[11px] font-medium text-slate-800 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete Pg {displayActivePageNum}</span>
          </button>

          <button
            type="button"
            onClick={onRecalculateCounts}
            aria-label="Recalculate Total Pages and Total Words"
            title="Recalculate Page 1 Total Pages & Total Words from edited document"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#1967A3]/30 bg-[#1967A3]/8 hover:bg-[#1967A3]/15 text-[11px] font-semibold text-[#1967A3] cursor-pointer transition-colors whitespace-nowrap"
          >
            <Calculator className="w-3.5 h-3.5" />
            <span>{recalcNotice ?? 'Recalculate'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
