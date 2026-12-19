import React from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  Bold,
  Calculator,
  Eraser,
  FilePlus2,
  Highlighter,
  Italic,
  Scissors,
  Trash2,
  Underline,
} from 'lucide-react';
import type { TurnitinAiHighlightKind } from '../types/turnitinAi';

interface TurnitinAiFormattingToolbarProps {
  drawerOpen: boolean;
  activeBodyPageIndex: number;
  bodyPageCount: number;
  recalcNotice: string | null;
  onFormatCommand: (
    command: 'bold' | 'italic' | 'underline' | 'justifyLeft' | 'justifyCenter' | 'justifyFull'
  ) => void;
  onApplyHighlight: (kind: TurnitinAiHighlightKind) => void;
  onClearSelectionHighlight: () => void;
  onInsertPageBreak: () => void;
  onAddBlankPage: () => void;
  onDeleteCurrentPage: () => void;
  onRecalculateCounts: () => void;
}

export const TurnitinAiFormattingToolbar: React.FC<TurnitinAiFormattingToolbarProps> = ({
  drawerOpen,
  activeBodyPageIndex,
  bodyPageCount,
  recalcNotice,
  onFormatCommand,
  onApplyHighlight,
  onClearSelectionHighlight,
  onInsertPageBreak,
  onAddBlankPage,
  onDeleteCurrentPage,
  onRecalculateCounts,
}) => {
  const preserveSelection = (e: React.MouseEvent) => {
    e.preventDefault();
  };

  const displayActivePageNum = activeBodyPageIndex + 3;

  return (
    <div
      className={`no-print sticky top-14 z-25 bg-white/95 backdrop-blur-xs border-b border-slate-200/90 transition-all duration-200 px-4 py-1.5 ${
        drawerOpen ? 'lg:pl-[344px]' : 'lg:pl-4'
      }`}
    >
      <div
        role="toolbar"
        aria-label="Turnitin AI formatting and highlight toolbar"
        data-testid="turnitin-ai-formatting-toolbar"
        className="mx-auto max-w-[1040px] flex items-center justify-center gap-x-1.5 overflow-x-auto text-xs text-slate-700"
      >
        {/* Text Formatting */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onMouseDown={preserveSelection}
            onClick={() => onFormatCommand('bold')}
            aria-label="Bold"
            className="p-1.5 rounded hover:bg-slate-100 text-slate-800 cursor-pointer"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={preserveSelection}
            onClick={() => onFormatCommand('italic')}
            aria-label="Italic"
            className="p-1.5 rounded hover:bg-slate-100 text-slate-800 cursor-pointer"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={preserveSelection}
            onClick={() => onFormatCommand('underline')}
            aria-label="Underline"
            className="p-1.5 rounded hover:bg-slate-100 text-slate-800 cursor-pointer"
          >
            <Underline className="w-3.5 h-3.5" />
          </button>

          <span className="mx-1 h-4 w-px bg-slate-200" aria-hidden="true" />

          <button
            type="button"
            onMouseDown={preserveSelection}
            onClick={() => onFormatCommand('justifyLeft')}
            aria-label="Align Left"
            className="p-1.5 rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
          >
            <AlignLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={preserveSelection}
            onClick={() => onFormatCommand('justifyCenter')}
            aria-label="Align Center"
            className="p-1.5 rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
          >
            <AlignCenter className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={preserveSelection}
            onClick={() => onFormatCommand('justifyFull')}
            aria-label="Align Justify"
            className="p-1.5 rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
          >
            <AlignJustify className="w-3.5 h-3.5" />
          </button>
        </div>

        <span className="h-5 w-px bg-slate-200" aria-hidden="true" />

        {/* Turnitin AI Cyan & Purple Highlight Controls */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onMouseDown={preserveSelection}
            onClick={() => onApplyHighlight('ai-only')}
            aria-label="Highlight selection as Cyan AI-generated only"
            style={{ backgroundColor: '#c2f0f7', borderColor: '#0891b2' }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-bold text-slate-900 hover:brightness-95 cursor-pointer whitespace-nowrap"
          >
            <Highlighter className="w-3 h-3" />
            <span>Cyan AI</span>
          </button>

          <button
            type="button"
            onMouseDown={preserveSelection}
            onClick={() => onApplyHighlight('ai-paraphrased')}
            aria-label="Highlight selection as Purple AI-paraphrased"
            style={{ backgroundColor: '#e4d4fc', borderColor: '#7c3aed' }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-bold text-slate-900 hover:brightness-95 cursor-pointer whitespace-nowrap"
          >
            <Highlighter className="w-3 h-3" />
            <span>Purple Paraphrased</span>
          </button>

          <button
            type="button"
            onMouseDown={preserveSelection}
            onClick={onClearSelectionHighlight}
            aria-label="Clear Highlight"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-white hover:bg-red-50 hover:text-red-700 hover:border-red-200 text-[11px] font-medium text-slate-700 cursor-pointer whitespace-nowrap"
          >
            <Eraser className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        </div>

        <span className="h-5 w-px bg-slate-200" aria-hidden="true" />

        {/* Page Controls */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onMouseDown={preserveSelection}
            onClick={onInsertPageBreak}
            aria-label="Insert Page Break"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-medium text-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Scissors className="w-3.5 h-3.5 text-slate-600" />
            <span>Page Break</span>
          </button>

          <button
            type="button"
            onClick={onAddBlankPage}
            aria-label="Add Blank Page"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-medium text-slate-800 cursor-pointer whitespace-nowrap"
          >
            <FilePlus2 className="w-3.5 h-3.5 text-slate-600" />
            <span>Add Page</span>
          </button>

          <button
            type="button"
            onClick={onDeleteCurrentPage}
            disabled={bodyPageCount <= 1}
            aria-label={`Delete Current Page (Page ${displayActivePageNum})`}
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-white hover:bg-red-50 hover:text-red-700 hover:border-red-200 disabled:opacity-40 disabled:cursor-not-allowed text-[11px] font-medium text-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete Pg {displayActivePageNum}</span>
          </button>

          <button
            type="button"
            onClick={onRecalculateCounts}
            aria-label="Recalculate Pages, Words, and Characters"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#1371D4]/30 bg-[#1371D4]/8 hover:bg-[#1371D4]/15 text-[11px] font-semibold text-[#1371D4] cursor-pointer whitespace-nowrap"
          >
            <Calculator className="w-3.5 h-3.5" />
            <span>{recalcNotice ?? 'Recalculate'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
