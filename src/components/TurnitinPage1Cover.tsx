import React from 'react';
import type { TurnitinMetadata } from '../types/turnitin';
import { InlineEditable, WordEditableText } from './InlineEditable';
import { TurnitinRunningBar } from './TurnitinHeaderFooter';

interface TurnitinPage1CoverProps {
  metadata: TurnitinMetadata & { coverKicker?: string };
  totalReportPages: number;
  onUpdateMetadata: (patch: Partial<TurnitinMetadata> & { coverKicker?: string }) => void;
}

const CoverFolderIcon: React.FC = () => (
  <svg width="12pt" height="12pt" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
    <rect x="2.5" y="2" width="11" height="12" rx="1.2" fill="#828282" />
    <rect x="4.5" y="4.2" width="7" height="1.2" rx="0.5" fill="#FFFFFF" />
    <rect x="4.5" y="6.8" width="7" height="1.2" rx="0.5" fill="#FFFFFF" />
    <rect x="4.5" y="9.4" width="4.5" height="1.2" rx="0.5" fill="#FFFFFF" />
  </svg>
);

const CoverAssignmentTrayIcon: React.FC = () => (
  <svg width="12pt" height="12pt" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
    <rect x="2" y="3" width="12" height="10" rx="1.4" stroke="#828282" strokeWidth="1.4" fill="#FFFFFF" />
    <path d="M2.5 8.5H5.5L6.5 10.2H9.5L10.5 8.5H13.5" stroke="#828282" strokeWidth="1.4" strokeLinejoin="round" />
  </svg>
);

const CoverInstitutionIcon: React.FC = () => (
  <svg width="12pt" height="12pt" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
    <path d="M8 2.4L1.5 5.6L8 8.8L14.5 5.6L8 2.4Z" fill="#828282" />
    <path d="M4.2 7.5V10.8C4.2 11.9 5.9 12.8 8 12.8C10.1 12.8 11.8 11.9 11.8 10.8V7.5L8 9.4L4.2 7.5Z" fill="#828282" />
    <rect x="13.2" y="6.2" width="1.1" height="4.8" fill="#828282" />
  </svg>
);

export const TurnitinPage1Cover: React.FC<TurnitinPage1CoverProps> = ({
  metadata,
  totalReportPages,
  onUpdateMetadata,
}) => {
  const hasKicker = typeof metadata.coverKicker === 'string' && metadata.coverKicker.trim().length > 0;

  return (
    <section
      className="report-sheet turnitin-sheet turnitin-sheet-exact mx-auto"
      aria-label="Turnitin Report Page 1 Cover Page"
      data-testid="turnitin-page-1-cover"
    >
      {/* Top Running Header */}
      <TurnitinRunningBar
        pageNumber={1}
        totalPages={totalReportPages}
        sectionLabel="Cover Page"
        submissionId={metadata.submissionId}
        onChangeSubmissionId={(v) => onUpdateMetadata({ submissionId: v })}
        position="header"
      />

      {/* Exact PDF Cover Layout (Title at y=354pt baseline, Document Details at y=454pt) */}
      <div className="flex-1" style={{ paddingTop: hasKicker ? '265pt' : '295.5pt' }}>
        {typeof metadata.coverKicker === 'string' && (
          <div className="text-[21.5pt] font-bold text-[#191919] leading-[26pt] tracking-[-0.015em] mb-[4.5pt]">
            <InlineEditable
              value={metadata.coverKicker}
              onChange={(v) => onUpdateMetadata({ coverKicker: v })}
              ariaLabel="Cover Heading"
              className="font-bold text-[#191919]"
            />
          </div>
        )}

        {/* Document Title */}
        <h1 className="text-[17pt] font-bold text-[#191919] leading-[20pt] tracking-[-0.01em] mb-[7.5pt]">
          <InlineEditable
            value={metadata.documentTitle}
            onChange={(v) => onUpdateMetadata({ documentTitle: v })}
            ariaLabel="Document Cover Title"
            multiline
            className="w-full font-bold text-[#191919]"
          />
        </h1>

        {/* 3 Institutional / Assignment Icon Rows (16pt vertical pitch) */}
        <div className="space-y-[4pt] text-[8pt] font-normal text-[#636363] leading-[12pt] mb-[16pt]">
          <div className="flex items-center gap-[8pt] h-[12pt]">
            <CoverFolderIcon />
            <InlineEditable
              value={metadata.folderName}
              onChange={(v) => onUpdateMetadata({ folderName: v })}
              ariaLabel="Folder Name"
              className="text-[8pt] font-normal text-[#636363] leading-none"
            />
          </div>

          <div className="flex items-center gap-[8pt] h-[12pt]">
            <CoverAssignmentTrayIcon />
            <InlineEditable
              value={metadata.assignmentName}
              onChange={(v) => onUpdateMetadata({ assignmentName: v })}
              ariaLabel="Assignment Name"
              className="text-[8pt] font-normal text-[#636363] leading-none"
            />
          </div>

          <div className="flex items-center gap-[8pt] h-[12pt]">
            <CoverInstitutionIcon />
            <InlineEditable
              value={metadata.institutionName}
              onChange={(v) => onUpdateMetadata({ institutionName: v })}
              ariaLabel="Institution Name"
              className="text-[8pt] font-normal text-[#636363] leading-none"
            />
          </div>
        </div>

        {/* Hairline Divider at y=425pt (0.5pt solid #cccccc) */}
        <div style={{ borderTop: '0.5pt solid #cccccc', paddingTop: '18.5pt' }}>
          <WordEditableText
            as="h2"
            className="text-[10pt] font-bold text-[#191919] leading-[13pt] mb-[12pt]"
            ariaLabel="Document Details Heading"
          >
            Document Details
          </WordEditableText>

          <div className="flex items-start">
            {/* Left Column: 367pt wide so right metrics box starts at exact x=403pt */}
            <div className="w-[367pt] shrink-0 space-y-[12pt] text-[7pt]">
              <div>
                <WordEditableText as="div" className="text-[#636363] font-normal leading-[10pt] mb-[4pt]">
                  Submission ID
                </WordEditableText>
                <div className="font-bold text-[#191919] leading-[10pt] tabular-nums" data-testid="turnitin-cover-submission-id">
                  <InlineEditable
                    value={metadata.submissionId}
                    onChange={(v) => onUpdateMetadata({ submissionId: v })}
                    ariaLabel="Submission ID"
                    className="font-bold text-[#191919]"
                  />
                </div>
              </div>

              <div>
                <WordEditableText as="div" className="text-[#636363] font-normal leading-[10pt] mb-[4pt]">
                  Submission Date
                </WordEditableText>
                <div className="font-bold text-[#191919] leading-[10pt] tabular-nums">
                  <InlineEditable
                    value={metadata.submissionDate}
                    onChange={(v) => onUpdateMetadata({ submissionDate: v })}
                    ariaLabel="Submission Date"
                    className="font-bold text-[#191919]"
                  />
                </div>
              </div>

              <div>
                <WordEditableText as="div" className="text-[#636363] font-normal leading-[10pt] mb-[4pt]">
                  Download Date
                </WordEditableText>
                <div className="font-bold text-[#191919] leading-[10pt] tabular-nums">
                  <InlineEditable
                    value={metadata.downloadDate}
                    onChange={(v) => onUpdateMetadata({ downloadDate: v })}
                    ariaLabel="Download Date"
                    className="font-bold text-[#191919]"
                  />
                </div>
              </div>

              <div>
                <WordEditableText as="div" className="text-[#636363] font-normal leading-[10pt] mb-[4pt]">
                  File Name
                </WordEditableText>
                <div className="font-bold text-[#191919] leading-[10pt] break-all">
                  <InlineEditable
                    value={metadata.fileName}
                    onChange={(v) => onUpdateMetadata({ fileName: v })}
                    ariaLabel="File Name"
                    className="font-bold text-[#191919]"
                  />
                </div>
              </div>

              <div>
                <WordEditableText as="div" className="text-[#636363] font-normal leading-[10pt] mb-[4pt]">
                  File Size
                </WordEditableText>
                <div className="font-bold text-[#191919] leading-[10pt] tabular-nums">
                  <InlineEditable
                    value={metadata.fileSize}
                    onChange={(v) => onUpdateMetadata({ fileSize: v })}
                    ariaLabel="File Size"
                    className="font-bold text-[#191919]"
                  />
                </div>
              </div>
            </div>

            {/* Right Column: Exact 89pt x 78pt #f8f8f8 Metrics Box at x=403pt */}
            <div
              className="min-w-[89pt] w-max max-w-[173pt] min-h-[78pt] bg-[#f8f8f8] px-[12pt] pt-[14pt] pb-[14pt] flex flex-col justify-between gap-[11pt] text-[7pt] font-bold text-[#191919] leading-[10pt] tabular-nums"
              style={{ marginTop: '-2pt' }}
            >
              <div className="flex items-center gap-[2.5pt]">
                <InlineEditable
                  type="number"
                  min={1}
                  max={999}
                  value={String(metadata.totalPages)}
                  onChange={(v) => onUpdateMetadata({ totalPages: Math.max(1, Number(v) || 1) })}
                  ariaLabel="Total Pages"
                  className="font-bold text-[#191919]"
                />
                <WordEditableText>Pages</WordEditableText>
              </div>

              <div className="flex items-center gap-[2.5pt]">
                <InlineEditable
                  value={metadata.totalWords.toLocaleString('en-US')}
                  onChange={(v) => {
                    const n = Number(v.replace(/[^0-9]/g, ''));
                    if (Number.isFinite(n) && n >= 0) {
                      onUpdateMetadata({ totalWords: n });
                    }
                  }}
                  ariaLabel="Total Words"
                  className="font-bold text-[#191919]"
                />
                <WordEditableText>Words</WordEditableText>
              </div>

              <div className="flex items-center gap-[2.5pt]">
                <InlineEditable
                  value={metadata.totalCharacters.toLocaleString('en-US')}
                  onChange={(v) => {
                    const n = Number(v.replace(/[^0-9]/g, ''));
                    if (Number.isFinite(n) && n >= 0) {
                      onUpdateMetadata({ totalCharacters: n });
                    }
                  }}
                  ariaLabel="Total Characters"
                  className="font-bold text-[#191919]"
                />
                <WordEditableText>Characters</WordEditableText>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Running Footer */}
      <TurnitinRunningBar
        pageNumber={1}
        totalPages={totalReportPages}
        sectionLabel="Cover Page"
        submissionId={metadata.submissionId}
        onChangeSubmissionId={(v) => onUpdateMetadata({ submissionId: v })}
        position="footer"
      />
    </section>
  );
};
