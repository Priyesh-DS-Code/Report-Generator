import React from 'react';
import { ExternalLink, Globe, Loader2, Plus, Sparkles, Trash2 } from 'lucide-react';
import type {
  TurnitinMatchGroups,
  TurnitinMatchedSource,
  TurnitinMetadata,
  TurnitinSourceBreakdown,
  TurnitinSourceCategory,
} from '../types/turnitin';
import {
  formatTurnitinSourcePercent,
  getTurnitinColorMeta,
  parseTurnitinSourcePercentInput,
} from '../utils/turnitinEngine';
import { InlineEditable, WordEditableText } from './InlineEditable';
import { TurnitinRunningBar } from './TurnitinHeaderFooter';
import { MatchGroupsSummaryGrid } from './TurnitinPage2Overview';

interface TurnitinPage3SourcesProps {
  metadata: TurnitinMetadata;
  totalReportPages: number;
  matchGroups: TurnitinMatchGroups;
  breakdown: TurnitinSourceBreakdown;
  sources: TurnitinMatchedSource[];
  syncSourcesToOverall: boolean;
  plagiarismScanning: boolean;
  addingSources: boolean;
  plagiarismNotice: string | null;
  plagiarismError: string | null;
  onUpdateMetadata: (patch: Partial<TurnitinMetadata>) => void;
  onUpdateMatchGroups: (patch: Partial<TurnitinMatchGroups>) => void;
  onUpdateBreakdown: (patch: Partial<TurnitinSourceBreakdown>) => void;
  onToggleSyncSources: (sync: boolean) => void;
  onUpdateSource: (id: string, patch: Partial<TurnitinMatchedSource>) => void;
  onAddSources: (count: number) => void;
  onFillSourcesTo: (targetTotal: number) => void;
  onScanRealPlagiarism: (targetCount?: number) => void;
  onRemoveSource: (id: string) => void;
}

const NEXT_CATEGORY_MAP: Record<TurnitinSourceCategory, TurnitinSourceCategory> = {
  Internet: 'Publication',
  Publication: 'Submitted works',
  'Submitted works': 'Internet',
};

export const TurnitinPage3Sources: React.FC<TurnitinPage3SourcesProps> = ({
  metadata,
  totalReportPages,
  matchGroups,
  breakdown,
  sources,
  syncSourcesToOverall,
  plagiarismScanning,
  addingSources,
  plagiarismNotice,
  plagiarismError,
  onUpdateMetadata,
  onUpdateMatchGroups,
  onUpdateBreakdown,
  onToggleSyncSources,
  onUpdateSource,
  onAddSources,
  onFillSourcesTo,
  onScanRealPlagiarism,
  onRemoveSource,
}) => {
  const busy = plagiarismScanning || addingSources;
  const compactList = sources.length >= 10;

  return (
    <div className="flex flex-col items-center">
      {/* Screen-only Top Sources Toolbar positioned cleanly above Page 3 so the sheet stays 1:1 with PDF */}
      <div
        className="no-print mb-2.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 shadow-xs flex flex-wrap items-center justify-between gap-3 text-[11px]"
        style={{ width: '612pt' }}
        data-testid="turnitin-sources-toolbar"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 font-semibold text-slate-700 mr-1">
            <Globe className="w-3.5 h-3.5 text-[#1371D4]" />
            <span>Top Sources Controls:</span>
          </span>
          <button
            type="button"
            onClick={() => onAddSources(1)}
            disabled={busy}
            data-testid="turnitin-add-source-btn"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#1371D4] hover:bg-[#0E5AA8] disabled:opacity-60 text-white font-semibold cursor-pointer"
          >
            {addingSources ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
            <span>{addingSources ? 'Finding...' : '+1 Site'}</span>
          </button>
          <button
            type="button"
            onClick={() => onAddSources(3)}
            disabled={busy}
            className="px-2 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-800 font-semibold cursor-pointer"
          >
            +3 Sites
          </button>
          <button
            type="button"
            onClick={() => onFillSourcesTo(8)}
            disabled={busy || sources.length >= 8}
            className="px-2 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-45 text-slate-800 font-semibold cursor-pointer"
          >
            Fill to 8
          </button>
          <button
            type="button"
            onClick={() => onFillSourcesTo(10)}
            disabled={busy || sources.length >= 10}
            className="px-2 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-45 text-slate-800 font-semibold cursor-pointer"
          >
            Fill to 10
          </button>
          <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 cursor-pointer select-none ml-1.5 whitespace-nowrap">
            <input
              type="checkbox"
              checked={syncSourcesToOverall}
              onChange={(e) => onToggleSyncSources(e.target.checked)}
              className="rounded border-slate-300 text-[#1371D4] focus:ring-[#1371D4]"
            />
            <span>Sync %</span>
          </label>
        </div>

        <button
          type="button"
          onClick={() => onScanRealPlagiarism(Math.max(8, Math.min(10, sources.length || 9)))}
          disabled={busy}
          data-testid="turnitin-page3-scan-btn"
          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-[#1371D4] hover:bg-[#0E5AA8] disabled:opacity-60 text-white font-semibold cursor-pointer whitespace-nowrap"
        >
          {plagiarismScanning ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
          <span>{plagiarismScanning ? 'Scanning Web...' : 'Scan Real Plagiarism'}</span>
        </button>

        {plagiarismError && (
          <p role="alert" className="w-full text-[11px] text-red-700 bg-red-50 border border-red-200 rounded px-2 py-0.5">
            {plagiarismError}
          </p>
        )}
        {!plagiarismError && plagiarismNotice && (
          <p className="w-full text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-2 py-0.5">
            {plagiarismNotice}
          </p>
        )}
      </div>

      {/* Exact Page 3 Sheet (612pt x 792pt) */}
      <section
        className="report-sheet turnitin-sheet turnitin-sheet-exact mx-auto"
        aria-label="Turnitin Report Page 3 Top Sources"
        data-testid="turnitin-page-3-sources"
      >
        <div>
          <TurnitinRunningBar
            pageNumber={3}
            totalPages={totalReportPages}
            sectionLabel="Integrity Overview"
            submissionId={metadata.submissionId}
            onChangeSubmissionId={(v) => onUpdateMetadata({ submissionId: v })}
            position="header"
          />

          {/* Top Match Groups + Top Sources Summary Header at y=64pt */}
          <div className="pt-[13.5pt] pb-[9.5pt]" style={{ borderBottom: '0.5pt solid #cccccc' }}>
            <MatchGroupsSummaryGrid
              matchGroups={matchGroups}
              breakdown={breakdown}
              onUpdateMatchGroups={onUpdateMatchGroups}
              onUpdateBreakdown={onUpdateBreakdown}
            />
          </div>

          {/* Full Top Sources Numbered Section (heading at y=216.5pt) */}
          <div className="pt-[23pt]">
            <WordEditableText as="h3" className="text-[10pt] font-bold text-[#191919] leading-[12pt]">
              Top Sources
            </WordEditableText>
            <WordEditableText as="p" className="mt-[4.5pt] text-[7pt] font-normal text-[#636363] leading-[10pt]">
              The sources with the highest number of matches within the submission. Overlapping
              sources will not be displayed.
            </WordEditableText>

            {/* Turnitin Numbered Source Rows (exact 48pt cadence matching PDF y=245.5 .. 657.5) */}
            <div className="mt-[14pt]" data-testid="turnitin-sources-list">
              {sources.length === 0 ? (
                <div className="py-8 text-center text-[8pt] text-[#636363] border border-dashed border-slate-200 rounded">
                  No matched sources listed. Click &ldquo;+1 Site&rdquo; or &ldquo;Scan Real
                  Plagiarism&rdquo; above to detect related sources.
                </div>
              ) : (
                sources.map((src, idx) => {
                  const rank = idx + 1;
                  const colorMeta = getTurnitinColorMeta(rank);
                  const isLast = idx === sources.length - 1;
                  return (
                    <div
                      key={src.id}
                      className="group relative"
                      style={{
                        paddingTop: idx === 0 ? '0pt' : compactList ? '6pt' : '9pt',
                      }}
                      data-testid={`turnitin-source-row-${rank}`}
                    >
                      <div className="flex items-center gap-[5.5pt]">
                        {/* Exact 24.5pt x 15pt colored rank pill */}
                        <span
                          className="inline-flex items-center justify-center w-[24.5pt] h-[15pt] rounded-[3.5pt] text-[7pt] font-bold text-[#fefefe] tabular-nums leading-none"
                          style={{ backgroundColor: colorMeta.pillHex }}
                        >
                          {rank}
                        </span>

                        {/* Exact 70pt x 15pt pastel category pill */}
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSource(src.id, {
                              category: NEXT_CATEGORY_MAP[src.category],
                            })
                          }
                          title="Click to switch source category (Internet / Publication / Submitted works)"
                          className="inline-flex items-center justify-center w-[70pt] h-[15pt] rounded-full text-[7pt] font-bold cursor-pointer hover:brightness-95 transition-all whitespace-nowrap leading-none"
                          style={{
                            backgroundColor: colorMeta.tagBgHex,
                            color: colorMeta.tagTextHex,
                          }}
                        >
                          {src.category}
                        </button>

                        {/* Hover-only remove / external link tucked cleanly in right margin */}
                        <div className="no-print absolute right-0 top-[2pt] flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                          {src.sourceUrl && /^https?:\/\//i.test(src.sourceUrl) && (
                            <a
                              href={src.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Open source ${rank} (${src.name})`}
                              className="p-0.5 text-slate-400 hover:text-[#1371D4]"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => onRemoveSource(src.id)}
                            aria-label={`Remove source ${rank} (${src.name})`}
                            className="p-0.5 text-slate-400 hover:text-[#cb1476] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Domain / Citation Title & x=386pt Aligned % */}
                      <div
                        className="flex items-baseline text-[8pt] font-bold text-[#191919] leading-[11pt]"
                        style={{ marginTop: compactList ? '4pt' : '6pt' }}
                      >
                        <div className="w-[350pt] shrink-0 pr-[8pt] break-words">
                          <InlineEditable
                            value={src.name}
                            onChange={(v) => onUpdateSource(src.id, { name: v })}
                            ariaLabel={`Top Source ${rank} Name`}
                            multiline
                            className="font-bold text-[#191919] w-full"
                          />
                        </div>

                        <div className="font-bold text-[#191919] tabular-nums whitespace-nowrap shrink-0">
                          <InlineEditable
                            value={formatTurnitinSourcePercent(src.similarityPercent)}
                            onChange={(v) =>
                              onUpdateSource(src.id, {
                                similarityPercent: parseTurnitinSourcePercentInput(v),
                              })
                            }
                            ariaLabel={`Top Source ${rank} Similarity Percentage`}
                            className="font-bold text-[#191919]"
                          />
                        </div>
                      </div>

                      {/* Exact 364pt #cccccc Hairline Divider between rows */}
                      {!isLast && (
                        <div
                          style={{
                            width: '364pt',
                            borderBottom: '0.5pt solid #cccccc',
                            marginTop: compactList ? '4.5pt' : '6pt',
                          }}
                        />
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        <TurnitinRunningBar
          pageNumber={3}
          totalPages={totalReportPages}
          sectionLabel="Integrity Overview"
          submissionId={metadata.submissionId}
          onChangeSubmissionId={(v) => onUpdateMetadata({ submissionId: v })}
          position="footer"
        />
      </section>
    </div>
  );
};
