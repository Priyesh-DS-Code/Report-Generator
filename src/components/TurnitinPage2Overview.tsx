import React from 'react';
import type {
  TurnitinFilters,
  TurnitinIntegrityFlags,
  TurnitinMatchGroups,
  TurnitinMetadata,
  TurnitinSourceBreakdown,
} from '../types/turnitin';
import { InlineEditable, WordEditableText } from './InlineEditable';
import { TurnitinRunningBar } from './TurnitinHeaderFooter';

interface MatchGroupsSummaryGridProps {
  matchGroups: TurnitinMatchGroups;
  breakdown: TurnitinSourceBreakdown;
  onUpdateMatchGroups: (patch: Partial<TurnitinMatchGroups>) => void;
  onUpdateBreakdown: (patch: Partial<TurnitinSourceBreakdown>) => void;
}

const MatchGroupNotCitedIcon: React.FC = () => (
  <span
    className="w-[12.5pt] h-[12pt] rounded-full bg-[#f86371] flex items-center justify-center shrink-0"
    aria-hidden="true"
  >
    <svg width="6pt" height="6.8pt" viewBox="0 0 10 11" fill="none">
      <rect x="1.5" y="1" width="7" height="9" rx="0.8" fill="#191919" />
      <rect x="2.8" y="3" width="4.4" height="0.9" fill="#f86371" />
      <rect x="2.8" y="4.9" width="4.4" height="0.9" fill="#f86371" />
      <rect x="2.8" y="6.8" width="3" height="0.9" fill="#f86371" />
    </svg>
  </span>
);

const MatchGroupMissingQuotesIcon: React.FC = () => (
  <span
    className="w-[12.5pt] h-[12pt] rounded-full bg-[#f68e4a] flex items-center justify-center shrink-0"
    aria-hidden="true"
  >
    <svg width="6.5pt" height="4.5pt" viewBox="0 0 12 8" fill="none">
      <circle cx="3.2" cy="3.2" r="1.8" fill="#191919" />
      <path d="M4.8 3.2C4.8 5.2 3.8 6.4 2.2 6.8" stroke="#191919" strokeWidth="1.2" strokeLinecap="round" />
      <circle cx="8.8" cy="3.2" r="1.8" fill="#191919" />
      <path d="M10.4 3.2C10.4 5.2 9.4 6.4 7.8 6.8" stroke="#191919" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  </span>
);

const MatchGroupMissingCitationIcon: React.FC = () => (
  <span
    className="w-[12.5pt] h-[12pt] rounded-full bg-[#f4e4aa] flex items-center justify-center shrink-0"
    aria-hidden="true"
  >
    <svg width="6pt" height="4.5pt" viewBox="0 0 10 8" fill="none">
      <rect x="1" y="1.5" width="8" height="1.3" fill="#191919" />
      <rect x="1" y="5.0" width="8" height="1.3" fill="#191919" />
    </svg>
  </span>
);

const MatchGroupCitedQuotedIcon: React.FC = () => (
  <span
    className="w-[12.5pt] h-[12pt] rounded-full bg-[#c1ecdf] flex items-center justify-center shrink-0"
    aria-hidden="true"
  >
    <svg width="6.5pt" height="6.5pt" viewBox="0 0 12 12" fill="none">
      <path d="M6 2L1.2 4.4L6 6.8L10.8 4.4L6 2Z" fill="#191919" />
      <path d="M3 5.8V8.4C3 9.2 4.3 9.9 6 9.9C7.7 9.9 9 9.2 9 8.4V5.8L6 7.3L3 5.8Z" fill="#191919" />
    </svg>
  </span>
);

const TopSourceGlobeIcon: React.FC = () => (
  <svg width="8.5pt" height="8.5pt" viewBox="0 0 12 12" fill="none" aria-hidden="true" className="shrink-0">
    <circle cx="6" cy="6" r="4.8" stroke="#636363" strokeWidth="1" />
    <ellipse cx="6" cy="6" rx="2.2" ry="4.8" stroke="#636363" strokeWidth="0.9" />
    <line x1="1.3" y1="6" x2="10.7" y2="6" stroke="#636363" strokeWidth="0.9" />
    <line x1="2.2" y1="3.6" x2="9.8" y2="3.6" stroke="#636363" strokeWidth="0.8" />
    <line x1="2.2" y1="8.4" x2="9.8" y2="8.4" stroke="#636363" strokeWidth="0.8" />
  </svg>
);

const TopSourceBookIcon: React.FC = () => (
  <svg width="9pt" height="6.5pt" viewBox="0 0 14 10" fill="none" aria-hidden="true" className="shrink-0">
    <rect x="1.2" y="1" width="5.2" height="8" rx="0.6" fill="#636363" />
    <rect x="7.6" y="1" width="5.2" height="8" rx="0.6" fill="#636363" />
    <line x1="2.2" y1="3" x2="5.4" y2="3" stroke="#FFFFFF" strokeWidth="0.8" />
    <line x1="2.2" y1="5" x2="5.4" y2="5" stroke="#FFFFFF" strokeWidth="0.8" />
    <line x1="8.6" y1="3" x2="11.8" y2="3" stroke="#FFFFFF" strokeWidth="0.8" />
    <line x1="8.6" y1="5" x2="11.8" y2="5" stroke="#FFFFFF" strokeWidth="0.8" />
  </svg>
);

const TopSourceStudentIcon: React.FC = () => (
  <svg width="6.5pt" height="6.5pt" viewBox="0 0 10 10" fill="none" aria-hidden="true" className="shrink-0">
    <circle cx="5" cy="3.1" r="2" fill="#636363" />
    <path d="M1.4 9C1.4 6.9 3 5.7 5 5.7C7 5.7 8.6 6.9 8.6 9H1.4Z" fill="#636363" />
  </svg>
);

export const MatchGroupsSummaryGrid: React.FC<MatchGroupsSummaryGridProps> = ({
  matchGroups,
  breakdown,
  onUpdateMatchGroups,
  onUpdateBreakdown,
}) => {
  return (
    <div className="flex items-start">
      {/* Left: Match Groups (262.5pt wide -> Top Sources starts at x=298.5pt) */}
      <div className="w-[262.5pt] shrink-0">
        <WordEditableText as="h3" className="text-[10pt] font-bold text-[#191919] leading-[12pt] mb-[9.5pt]">
          Match Groups
        </WordEditableText>

        <div className="space-y-[5pt] text-[7pt] leading-[10pt]">
          {/* 1. Not Cited or Quoted */}
          <div className="flex items-start gap-[4.5pt] h-[20pt]">
            <MatchGroupNotCitedIcon />
            <div>
              <div className="text-[#191919] tabular-nums leading-[10pt]">
                <span className="inline-block min-w-[13.5pt]">
                  <InlineEditable
                    type="number"
                    min={0}
                    max={999}
                    value={String(matchGroups.notCitedOrQuotedCount)}
                    onChange={(v) =>
                      onUpdateMatchGroups({ notCitedOrQuotedCount: Math.max(0, Number(v) || 0) })
                    }
                    ariaLabel="Not Cited or Quoted Count"
                    className="font-bold text-[#191919]"
                  />
                </span>
                <span className="font-normal text-[#191919]">
                  <WordEditableText>Not Cited or Quoted</WordEditableText>{' '}
                  <InlineEditable
                    type="number"
                    min={0}
                    max={100}
                    value={String(matchGroups.notCitedOrQuotedPercent)}
                    onChange={(v) => {
                      const next = Math.max(0, Math.min(100, Number(v) || 0));
                      onUpdateMatchGroups({ notCitedOrQuotedPercent: next });
                      onUpdateBreakdown({ overallSimilarityPercent: next });
                    }}
                    ariaLabel="Not Cited or Quoted Percentage"
                    suffix="%"
                    className="font-normal text-[#191919]"
                  />
                </span>
              </div>
              <WordEditableText as="div" className="text-[#636363] font-normal text-[7pt] leading-[10pt]">
                Matches with neither in-text citation nor quotation marks
              </WordEditableText>
            </div>
          </div>

          {/* 2. Missing Quotations */}
          <div className="flex items-start gap-[4.5pt] h-[20pt]">
            <MatchGroupMissingQuotesIcon />
            <div>
              <div className="text-[#191919] tabular-nums leading-[10pt]">
                <span className="inline-block min-w-[13.5pt]">
                  <InlineEditable
                    type="number"
                    min={0}
                    max={999}
                    value={String(matchGroups.missingQuotationsCount)}
                    onChange={(v) =>
                      onUpdateMatchGroups({ missingQuotationsCount: Math.max(0, Number(v) || 0) })
                    }
                    ariaLabel="Missing Quotations Count"
                    className="font-bold text-[#191919]"
                  />
                </span>
                <span className="font-normal text-[#191919]">
                  <WordEditableText>Missing Quotations</WordEditableText>{' '}
                  <InlineEditable
                    type="number"
                    min={0}
                    max={100}
                    value={String(matchGroups.missingQuotationsPercent)}
                    onChange={(v) =>
                      onUpdateMatchGroups({
                        missingQuotationsPercent: Math.max(0, Math.min(100, Number(v) || 0)),
                      })
                    }
                    ariaLabel="Missing Quotations Percentage"
                    suffix="%"
                    className="font-normal text-[#191919]"
                  />
                </span>
              </div>
              <WordEditableText as="div" className="text-[#636363] font-normal text-[7pt] leading-[10pt]">
                Matches that are still very similar to source material
              </WordEditableText>
            </div>
          </div>

          {/* 3. Missing Citation */}
          <div className="flex items-start gap-[4.5pt] h-[20pt]">
            <MatchGroupMissingCitationIcon />
            <div>
              <div className="text-[#191919] tabular-nums leading-[10pt]">
                <span className="inline-block min-w-[13.5pt]">
                  <InlineEditable
                    type="number"
                    min={0}
                    max={999}
                    value={String(matchGroups.missingCitationCount)}
                    onChange={(v) =>
                      onUpdateMatchGroups({ missingCitationCount: Math.max(0, Number(v) || 0) })
                    }
                    ariaLabel="Missing Citation Count"
                    className="font-bold text-[#191919]"
                  />
                </span>
                <span className="font-normal text-[#191919]">
                  <WordEditableText>Missing Citation</WordEditableText>{' '}
                  <InlineEditable
                    type="number"
                    min={0}
                    max={100}
                    value={String(matchGroups.missingCitationPercent)}
                    onChange={(v) =>
                      onUpdateMatchGroups({
                        missingCitationPercent: Math.max(0, Math.min(100, Number(v) || 0)),
                      })
                    }
                    ariaLabel="Missing Citation Percentage"
                    suffix="%"
                    className="font-normal text-[#191919]"
                  />
                </span>
              </div>
              <WordEditableText as="div" className="text-[#636363] font-normal text-[7pt] leading-[10pt]">
                Matches that have quotation marks, but no in-text citation
              </WordEditableText>
            </div>
          </div>

          {/* 4. Cited and Quoted */}
          <div className="flex items-start gap-[4.5pt] h-[20pt]">
            <MatchGroupCitedQuotedIcon />
            <div>
              <div className="text-[#191919] tabular-nums leading-[10pt]">
                <span className="inline-block min-w-[13.5pt]">
                  <InlineEditable
                    type="number"
                    min={0}
                    max={999}
                    value={String(matchGroups.citedAndQuotedCount)}
                    onChange={(v) =>
                      onUpdateMatchGroups({ citedAndQuotedCount: Math.max(0, Number(v) || 0) })
                    }
                    ariaLabel="Cited and Quoted Count"
                    className="font-bold text-[#191919]"
                  />
                </span>
                <span className="font-normal text-[#191919]">
                  <WordEditableText>Cited and Quoted</WordEditableText>{' '}
                  <InlineEditable
                    type="number"
                    min={0}
                    max={100}
                    value={String(matchGroups.citedAndQuotedPercent)}
                    onChange={(v) =>
                      onUpdateMatchGroups({
                        citedAndQuotedPercent: Math.max(0, Math.min(100, Number(v) || 0)),
                      })
                    }
                    ariaLabel="Cited and Quoted Percentage"
                    suffix="%"
                    className="font-normal text-[#191919]"
                  />
                </span>
              </div>
              <WordEditableText as="div" className="text-[#636363] font-normal text-[7pt] leading-[10pt]">
                Matches with in-text citation present, but no quotation marks
              </WordEditableText>
            </div>
          </div>
        </div>
      </div>

      {/* Right: Top Sources Database Summary (starts at x=298.5pt) */}
      <div className="flex-1 min-w-0">
        <WordEditableText as="h3" className="text-[10pt] font-bold text-[#191919] leading-[12pt] mb-[11pt]">
          Top Sources
        </WordEditableText>

        <div className="space-y-[4pt] text-[7pt] font-normal text-[#191919] leading-[10pt]">
          <div className="flex items-center tabular-nums h-[10pt]">
            <span className="w-[23.5pt] shrink-0 font-normal text-[#191919]">
              <InlineEditable
                type="number"
                min={0}
                max={100}
                value={String(breakdown.internetPercent)}
                onChange={(v) =>
                  onUpdateBreakdown({ internetPercent: Math.max(0, Math.min(100, Number(v) || 0)) })
                }
                ariaLabel="Internet Sources Percentage"
                suffix="%"
                className="font-normal text-[#191919]"
              />
            </span>
            <span className="w-[14pt] shrink-0 flex items-center justify-start">
              <TopSourceGlobeIcon />
            </span>
            <WordEditableText>Internet sources</WordEditableText>
          </div>

          <div className="flex items-center tabular-nums h-[10pt]">
            <span className="w-[23.5pt] shrink-0 font-normal text-[#191919]">
              <InlineEditable
                type="number"
                min={0}
                max={100}
                value={String(breakdown.publicationsPercent)}
                onChange={(v) =>
                  onUpdateBreakdown({
                    publicationsPercent: Math.max(0, Math.min(100, Number(v) || 0)),
                  })
                }
                ariaLabel="Publications Percentage"
                suffix="%"
                className="font-normal text-[#191919]"
              />
            </span>
            <span className="w-[14pt] shrink-0 flex items-center justify-start">
              <TopSourceBookIcon />
            </span>
            <WordEditableText>Publications</WordEditableText>
          </div>

          <div className="flex items-center tabular-nums h-[10pt]">
            <span className="w-[23.5pt] shrink-0 font-normal text-[#191919]">
              <InlineEditable
                type="number"
                min={0}
                max={100}
                value={String(breakdown.submittedWorksPercent)}
                onChange={(v) =>
                  onUpdateBreakdown({
                    submittedWorksPercent: Math.max(0, Math.min(100, Number(v) || 0)),
                  })
                }
                ariaLabel="Submitted Works Percentage"
                suffix="%"
                className="font-normal text-[#191919]"
              />
            </span>
            <span className="w-[14pt] shrink-0 flex items-center justify-start">
              <TopSourceStudentIcon />
            </span>
            <WordEditableText>Submitted works (Student Papers)</WordEditableText>
          </div>
        </div>
      </div>
    </div>
  );
};

interface TurnitinPage2OverviewProps {
  metadata: TurnitinMetadata;
  totalReportPages: number;
  filters: TurnitinFilters;
  matchGroups: TurnitinMatchGroups;
  breakdown: TurnitinSourceBreakdown;
  integrityFlags: TurnitinIntegrityFlags;
  onUpdateMetadata: (patch: Partial<TurnitinMetadata>) => void;
  onUpdateFilters: (patch: Partial<TurnitinFilters>) => void;
  onUpdateMatchGroups: (patch: Partial<TurnitinMatchGroups>) => void;
  onUpdateBreakdown: (patch: Partial<TurnitinSourceBreakdown>) => void;
  onUpdateIntegrityFlags: (patch: Partial<TurnitinIntegrityFlags>) => void;
}

const FilterTriangleBullet: React.FC = () => (
  <svg width="3.2pt" height="4.2pt" viewBox="0 0 6 8" fill="none" aria-hidden="true" className="shrink-0">
    <path d="M1 0.8L5 4L1 7.2V0.8Z" fill="#191919" />
  </svg>
);

export const TurnitinPage2Overview: React.FC<TurnitinPage2OverviewProps> = ({
  metadata,
  totalReportPages,
  filters,
  matchGroups,
  breakdown,
  integrityFlags,
  onUpdateMetadata,
  onUpdateFilters,
  onUpdateMatchGroups,
  onUpdateBreakdown,
  onUpdateIntegrityFlags,
}) => {
  return (
    <section
      className="report-sheet turnitin-sheet turnitin-sheet-exact mx-auto"
      aria-label="Turnitin Report Page 2 Integrity Overview"
      data-testid="turnitin-page-2-overview"
    >
      <div>
        <TurnitinRunningBar
          pageNumber={2}
          totalPages={totalReportPages}
          sectionLabel="Integrity Overview"
          submissionId={metadata.submissionId}
          onChangeSubmissionId={(v) => onUpdateMetadata({ submissionId: v })}
          position="header"
        />

        {/* Big Overall Similarity Headline (baseline y=72pt) */}
        <div className="pt-[15.5pt]">
          <h2
            className="text-[17pt] font-bold tracking-[-0.01em] text-[#191919] leading-[20pt] tabular-nums"
            data-testid="turnitin-overall-similarity-heading"
          >
            <InlineEditable
              type="number"
              min={0}
              max={100}
              value={String(breakdown.overallSimilarityPercent)}
              onChange={(v) =>
                onUpdateBreakdown({
                  overallSimilarityPercent: Math.max(0, Math.min(100, Number(v) || 0)),
                })
              }
              ariaLabel="Overall Similarity Percentage"
              suffix="%"
              className="font-bold text-[#191919]"
            />{' '}
            <WordEditableText>Overall Similarity</WordEditableText>
          </h2>
          <WordEditableText as="p" className="mt-[2.5pt] text-[7pt] font-normal text-[#636363] leading-[10pt]">
            The combined total of all matches, including overlapping sources, for each database.
          </WordEditableText>
        </div>

        {/* Filtered from the Report (baseline y=110pt) */}
        <div className="mt-[15pt]">
          <WordEditableText as="h3" className="text-[10pt] font-bold text-[#191919] leading-[12pt] mb-[8.5pt]">
            Filtered from the Report
          </WordEditableText>

          <ul className="space-y-[4pt] text-[7pt] font-normal text-[#191919] leading-[10pt]">
            <li className="flex items-center h-[10pt]">
              <span className="w-[12pt] pl-[3pt] shrink-0 flex items-center">
                <FilterTriangleBullet />
              </span>
              <button
                type="button"
                onClick={() => onUpdateFilters({ excludeBibliography: !filters.excludeBibliography })}
                className={`text-left cursor-pointer hover:underline ${
                  filters.excludeBibliography ? 'text-[#191919]' : 'text-[#9CA3AF] line-through'
                }`}
                title="Click to toggle Bibliography filter"
              >
                Bibliography
              </button>
            </li>

            <li className="flex items-center h-[10pt]">
              <span className="w-[12pt] pl-[3pt] shrink-0 flex items-center">
                <FilterTriangleBullet />
              </span>
              <button
                type="button"
                onClick={() => onUpdateFilters({ excludeQuotedText: !filters.excludeQuotedText })}
                className={`text-left cursor-pointer hover:underline ${
                  filters.excludeQuotedText ? 'text-[#191919]' : 'text-[#9CA3AF] line-through'
                }`}
                title="Click to toggle Quoted Text filter"
              >
                Quoted Text
              </button>
            </li>

            <li className="flex items-center h-[10pt]">
              <span className="w-[12pt] pl-[3pt] shrink-0 flex items-center">
                <FilterTriangleBullet />
              </span>
              <button
                type="button"
                onClick={() => onUpdateFilters({ excludeCitedText: !filters.excludeCitedText })}
                className={`text-left cursor-pointer hover:underline ${
                  filters.excludeCitedText ? 'text-[#191919]' : 'text-[#9CA3AF] line-through'
                }`}
                title="Click to toggle Cited Text filter"
              >
                Cited Text
              </button>
            </li>

            {filters.excludeSmallMatches && (
              <li className="flex items-center h-[10pt]">
                <span className="w-[12pt] pl-[3pt] shrink-0 flex items-center">
                  <FilterTriangleBullet />
                </span>
                <span className="text-[#191919]">
                  Small Matches ({filters.smallMatchesWords} words)
                </span>
              </li>
            )}
          </ul>
        </div>

        {/* Hairline Divider y=175pt & Match Groups + Top Sources Summary */}
        <div
          className="mt-[13.5pt]"
          style={{ borderTop: '0.5pt solid #cccccc', paddingTop: '14pt' }}
        >
          <MatchGroupsSummaryGrid
            matchGroups={matchGroups}
            breakdown={breakdown}
            onUpdateMatchGroups={onUpdateMatchGroups}
            onUpdateBreakdown={onUpdateBreakdown}
          />
        </div>

        {/* Hairline Divider y=317.5pt & Integrity Flags + Blue Callout Box */}
        <div
          className="mt-[9.5pt] flex items-start"
          style={{ borderTop: '0.5pt solid #cccccc', paddingTop: '11.5pt' }}
        >
          <div className="w-[265pt] shrink-0">
            <WordEditableText as="h3" className="text-[10pt] font-bold text-[#191919] leading-[12pt] mb-[4.5pt]">
              Integrity Flags
            </WordEditableText>
            <div className="text-[7pt] font-bold text-[#191919] leading-[10pt] mb-[5pt] tabular-nums">
              <InlineEditable
                type="number"
                min={0}
                max={99}
                value={String(integrityFlags.flagCount)}
                onChange={(v) =>
                  onUpdateIntegrityFlags({ flagCount: Math.max(0, Number(v) || 0) })
                }
                ariaLabel="Integrity Flags Count"
                className="font-bold text-[#191919]"
              />{' '}
              <WordEditableText>Integrity Flags for Review</WordEditableText>
            </div>
            <div className="text-[7pt] font-normal text-[#636363] leading-[10pt]">
              <InlineEditable
                value={integrityFlags.summaryText}
                onChange={(v) => onUpdateIntegrityFlags({ summaryText: v })}
                ariaLabel="Integrity Flags Summary"
                multiline
                className="w-full text-[#636363]"
              />
            </div>
          </div>

          <div style={{ marginTop: '16pt' }}>
            <div className="w-[266pt] min-h-[64pt] bg-[#d0e8f9] rounded-[6pt] px-[12pt] py-[9.5pt] text-[6pt] font-normal leading-[8pt] text-[#2d2d2d]">
              <WordEditableText as="p">
                Our system&apos;s algorithms look deeply at a document for any inconsistencies that
                would set it apart from a normal submission. If we notice something strange, we flag
                it for you to review.
              </WordEditableText>
              <WordEditableText as="p" className="mt-[8pt]">
                A Flag is not necessarily an indicator of a problem. However, we&apos;d recommend you
                focus your attention there for further review.
              </WordEditableText>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Running Footer */}
      <TurnitinRunningBar
        pageNumber={2}
        totalPages={totalReportPages}
        sectionLabel="Integrity Overview"
        submissionId={metadata.submissionId}
        onChangeSubmissionId={(v) => onUpdateMetadata({ submissionId: v })}
        position="footer"
      />
    </section>
  );
};
