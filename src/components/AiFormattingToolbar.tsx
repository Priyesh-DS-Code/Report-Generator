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

interface AiFormattingToolbarProps {
  drawerOpen: boolean;
  activeBodyPageIndex: number;
  bodyPageCount: number;
  recalcNotice: string | null;
  onFormatCommand: (
    command: 'bold' | 'italic' | 'underline' | 'justifyLeft' | 'justifyCenter' | 'justifyFull'
  ) => void;
  onApplyAiHighlight: () => void;
  onClearSelectionHighlight: () => void;
  onInsertPageBreak: () => void;
  onAddBlankPage: () => void;
  onDeleteCurrentPage: () => void;
  onRecalculateCounts: () => void;
}

export const AiFormattingToolbar: React.FC<AiFormattingToolbarProps> = ({
  drawerOpen,
  activeBodyPageIndex,
  bodyPageCount,
  recalcNotice,
  onFormatCommand,
  onApplyAiHighlight,
  onClearSelectionHighlight,
  onInsertPageBreak,
  onAddBlankPage,
  onDeleteCurrentPage,
  onRecalculateCounts,
}) => {
  const preserveSelection = (e: React.MouseEvent) => {
    e.preventDefault();
  };

  // Official DrillBit AI Document Body starts on Page 2
  const displayActivePageNum = activeBodyPageIndex + 2;

  return (
    <div
      className={`no-print sticky top-14 z-25 transition-all duration-200 px-4 pt-2.5 pb-1 pointer-events-none ${
        drawerOpen ? 'lg:pl-[344px]' : 'lg:pl-4'
      }`}
    >
      <div
        role="toolbar"
        aria-label="AI report formatting and highlight toolbar"
        data-testid="ai-formatting-toolbar"
        className="pointer-events-auto mx-auto max-w-[860px] bg-white/95 backdrop-blur-xs border border-slate-300/90 rounded-lg shadow-sm px-2.5 py-1.5 flex flex-wrap items-center justify-center gap-x-2 gap-y-1.5 text-xs text-slate-700"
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

        {/* 2. Official DrillBit AI Cyan Highlight & Clear */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onMouseDown={preserveSelection}
            onClick={onApplyAiHighlight}
            aria-label="Apply AI Cyan Highlight"
            title="Apply DrillBit AI cyan highlight to selected text"
            style={{
              backgroundColor: '#ccf0fc',
              borderColor: '#38bdf8',
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-semibold text-slate-900 hover:brightness-95 cursor-pointer transition-all whitespace-nowrap"
          >
            <Highlighter className="w-3 h-3" />
            <span>AI Highlight</span>
          </button>

          <button
            type="button"
            onMouseDown={preserveSelection}
            onClick={onClearSelectionHighlight}
            aria-label="Clear Highlight"
            title="Remove AI highlight from selected text"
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
            aria-label="Recalculate Pages, Sentences, and Words"
            title="Recalculate Page 1 [Pages, Sentences, Words] from edited document"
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
