import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { MatchedSource, MatchedSourceType, ReportMetadata } from '../types/report';
import { clampPercent, getGradeInfo, getSimilarityColor } from '../utils/reportMath';
import { getSourceColorMeta } from '../utils/highlightEngine';
import { DrillBitLogo } from './DrillBitLogo';
import { InlineEditable, WordEditableText } from './InlineEditable';

interface Page2SourcesProps {
  metadata: ReportMetadata;
  overallSimilarity: number;
  sources: MatchedSource[];
  syncSourcesToOverall: boolean;
  onToggleSyncSources: (sync: boolean) => void;
  onUpdateSource: (id: string, patch: Partial<MatchedSource>) => void;
  onAddSource: () => void;
  onRemoveSource: (id: string) => void;
}

const GRADE_SCALE = [
  { grade: 'A', desc: 'A-Satisfactory (0-10%)', color: '#0E7A2B' },
  { grade: 'B', desc: 'B-Upgrade (11-40%)', color: '#2B3A99' },
  { grade: 'C', desc: 'C-Poor (41-60%)', color: '#D49B00' },
  { grade: 'D', desc: 'D-Unacceptable (61-100%)', color: '#C5221F' },
];

export const Page2Sources: React.FC<Page2SourcesProps> = ({
  overallSimilarity,
  sources,
  syncSourcesToOverall,
  onToggleSyncSources,
  onUpdateSource,
  onAddSource,
  onRemoveSource,
}) => {
  const gradeInfo = getGradeInfo(overallSimilarity);
  const simColor = getSimilarityColor(overallSimilarity);

  return (
    <section
      className="report-sheet drillbit-page-2 mx-auto"
      aria-label="DrillBit Report Page 2 Matched Sources"
      data-testid="page-2-sources"
    >
      <div className="report-page-frame">
        <div>
          {/* Official Centered DrillBit Logo (1:1 with PDF Page 2) */}
          <header className="pt-2">
            <div className="flex justify-center">
              <DrillBitLogo />
            </div>

            <div className="mt-4 flex items-center justify-between gap-4 pb-2 border-b border-[#888888]">
              <WordEditableText
                as="h2"
                className="drillbit-page2-title tracking-normal whitespace-nowrap shrink-0"
                ariaLabel="Page 2 Report Heading"
              >
                DrillBit Similarity Report
              </WordEditableText>

              <div className="no-print flex items-center gap-3.5">
                <label className="inline-flex items-center gap-1.5 text-[11.5px] text-slate-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={syncSourcesToOverall}
                    onChange={(e) => onToggleSyncSources(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Sync with overall similarity</span>
                </label>

                <button
                  type="button"
                  onClick={onAddSource}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#1967A3] hover:bg-[#145587] rounded-[3px] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Source</span>
                </button>
              </div>
            </div>
          </header>

          {/* Official Open Summary Strip (NO cards, NO box borders, NO green pill around Grade A) */}
          <div className="py-4 px-2 grid grid-cols-12 items-end gap-2 border-b border-[#888888]">
            {/* SIMILARITY % */}
            <div className="col-span-3 flex flex-col items-center justify-end text-center pb-1">
              <div
                className="text-[48px] font-bold leading-none tabular-nums"
                style={{ color: simColor }}
                data-testid="page2-similarity-number"
              >
                {overallSimilarity}
              </div>
              <WordEditableText className="mt-2.5 drillbit-sans drillbit-page2-metric-label whitespace-nowrap">
                SIMILARITY %
              </WordEditableText>
            </div>

            {/* MATCHED SOURCES */}
            <div className="col-span-4 flex flex-col items-center justify-end text-center pb-1">
              <div
                className="text-[28px] font-bold leading-none text-[#555555] tabular-nums"
                data-testid="page2-sources-count"
              >
                {sources.length}
              </div>
              <WordEditableText className="mt-3 drillbit-sans drillbit-page2-metric-label whitespace-nowrap">
                MATCHED SOURCES
              </WordEditableText>
            </div>

            {/* GRADE (Plain colored serif letter on white background, matching PDF Page 2) */}
            <div className="col-span-2 flex flex-col items-center justify-end text-center pb-1">
              <div
                className="text-[32px] font-bold leading-none"
                style={{ color: gradeInfo.colorHex }}
                data-testid="page2-grade-badge"
              >
                {gradeInfo.grade}
              </div>
              <WordEditableText className="mt-2.5 drillbit-sans drillbit-page2-metric-label whitespace-nowrap">
                GRADE
              </WordEditableText>
            </div>

            {/* Exact 4-Line Colored Grade Legend */}
            <div className="col-span-3 flex flex-col justify-center gap-1 text-[11.5px] leading-[1.35] self-start">
              {GRADE_SCALE.map((item) => (
                <WordEditableText
                  key={item.grade}
                  as="div"
                  className="font-bold whitespace-nowrap"
                  style={{ color: item.color }}
                >
                  {item.desc}
                </WordEditableText>
              ))}
            </div>
          </div>

          {/* Official Matched Sources Table: LOCATION | MATCHED DOMAIN | % | SOURCE TYPE */}
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr style={{ borderBottom: '1px solid #666666' }}>
                <th className="py-2.5 pl-1 pr-3 text-left w-[108px] drillbit-sans drillbit-page2-th whitespace-nowrap">
                  <WordEditableText className="drillbit-sans whitespace-nowrap">LOCATION</WordEditableText>
                </th>
                <th className="py-2.5 px-2 text-left drillbit-sans drillbit-page2-th whitespace-nowrap">
                  <WordEditableText className="drillbit-sans whitespace-nowrap">MATCHED DOMAIN</WordEditableText>
                </th>
                <th className="py-2.5 px-3 text-center w-[64px] drillbit-sans drillbit-page2-th whitespace-nowrap">
                  <WordEditableText className="drillbit-sans whitespace-nowrap">%</WordEditableText>
                </th>
                <th className="py-2.5 pl-3 pr-1 text-left w-[138px] drillbit-sans drillbit-page2-th whitespace-nowrap">
                  <WordEditableText className="drillbit-sans whitespace-nowrap">SOURCE TYPE</WordEditableText>
                </th>
                <th className="no-print py-2.5 px-1 text-center font-bold w-[28px]">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>

            <tbody>
              {sources.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-8 text-center text-[#555555] text-[12px]"
                    style={{ borderBottom: '1px solid #999999' }}
                  >
                    No matched sources listed. Click &ldquo;Add Source&rdquo; to insert a matched domain.
                  </td>
                </tr>
              ) : (
                sources.map((src, index) => {
                  const colorMeta = getSourceColorMeta(index);
                  return (
                    <tr
                      key={src.id}
                      style={{ borderBottom: '1px solid #777777' }}
                      data-testid={`matched-source-row-${index + 1}`}
                    >
                      {/* Square 4-color DrillBit Rank Badge under LOCATION */}
                      <td className="py-3 pl-1 pr-3 align-middle tabular-nums">
                        <span
                          contentEditable={true}
                          suppressContentEditableWarning={true}
                          aria-label={`Source ${index + 1} Location Number`}
                          className="word-editable inline-flex items-center justify-center w-[22px] h-[22px] font-bold text-[13px]"
                          style={{
                            backgroundColor: colorMeta.bgHex,
                            color: colorMeta.badgeTextHex,
                            borderRadius: 0,
                          }}
                          data-source-color={colorMeta.id}
                        >
                          {index + 1}
                        </span>
                      </td>

                      {/* Colored Serif Matched Domain */}
                      <td
                        className="py-3 px-2 text-[15px] font-normal align-middle break-all"
                        style={{ color: colorMeta.domainTextHex }}
                      >
                        <InlineEditable
                          value={src.matchedDomain}
                          onChange={(v) => onUpdateSource(src.id, { matchedDomain: v })}
                          ariaLabel={`Source ${index + 1} Matched Domain`}
                          className="w-full"
                        />
                      </td>

                      {/* Similarity % numeral */}
                      <td className="py-3 px-3 text-center text-[16px] font-normal text-[#111111] align-middle tabular-nums">
                        <InlineEditable
                          type="number"
                          min={0}
                          max={100}
                          value={String(src.similarityPercent)}
                          onChange={(v) =>
                            onUpdateSource(src.id, {
                              similarityPercent: clampPercent(Number(v), 0, 100),
                            })
                          }
                          ariaLabel={`Source ${index + 1} Similarity Percentage`}
                          className="text-center"
                        />
                      </td>

                      {/* Directly Editable Source Type */}
                      <td className="py-3 pl-3 pr-1 text-[11.5px] text-[#444444] align-top whitespace-nowrap">
                        <InlineEditable
                          value={src.sourceType}
                          onChange={(v) => onUpdateSource(src.id, { sourceType: v })}
                          ariaLabel={`Source ${index + 1} Type`}
                          className="w-full text-[#444444] whitespace-nowrap"
                        />
                      </td>

                      {/* Delete Row (screen only) */}
                      <td className="no-print py-3 px-1 text-center align-middle">
                        <button
                          type="button"
                          onClick={() => onRemoveSource(src.id)}
                          aria-label={`Remove source ${index + 1} (${src.matchedDomain})`}
                          title="Remove source row"
                          className="p-1 text-slate-400 hover:text-[#C5221F] transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Clean empty bottom space inside the official page frame — NO QR Code */}
        <div className="h-12" aria-hidden="true" />
      </div>
    </section>
  );
};
