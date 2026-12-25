import React from 'react';
import { InlineEditable } from './InlineEditable';

export const TurnitinLogoMark: React.FC<{ compact?: boolean; inReport?: boolean }> = ({
  compact = false,
  inReport = false,
}) => {
  if (inReport) {
    return (
      <span
        className="inline-flex items-center select-none shrink-0"
        style={{ height: '16.5pt' }}
      >
        <img
          src="/assets/turnitin-logo.png"
          alt="turnitin"
          width={615}
          height={194}
          decoding="sync"
          draggable={false}
          style={{ height: '14pt', width: 'auto' }}
          className="block w-auto object-contain select-none shrink-0"
        />
      </span>
    );
  }

  return (
    <span className="inline-flex items-center select-none shrink-0">
      <img
        src="/assets/turnitin-logo.png"
        alt="turnitin"
        width={615}
        height={194}
        decoding="sync"
        draggable={false}
        className={`block w-auto object-contain select-none shrink-0 ${
          compact ? 'h-[19px]' : 'h-[22px]'
        }`}
      />
    </span>
  );
};

interface TurnitinRunningBarProps {
  pageNumber: number;
  totalPages: number;
  sectionLabel:
    | 'Cover Page'
    | 'Integrity Overview'
    | 'Integrity Submission'
    | 'AI Writing Overview'
    | 'AI Writing Submission';
  submissionId: string;
  onChangeSubmissionId?: (nextId: string) => void;
  position: 'header' | 'footer';
}

export const TurnitinRunningBar: React.FC<TurnitinRunningBarProps> = ({
  pageNumber,
  totalPages,
  sectionLabel,
  submissionId,
  onChangeSubmissionId,
  position,
}) => {
  return (
    <div
      className="turnitin-running-bar"
      data-testid={`turnitin-${position}-${pageNumber}`}
    >
      <div className="flex items-center min-w-0">
        <TurnitinLogoMark inReport />
        <span
          className="text-[6pt] text-[#191919] font-normal whitespace-nowrap tabular-nums leading-none pt-[1.5pt]"
          style={{ marginLeft: '16pt' }}
        >
          Page {pageNumber} of {totalPages} - {sectionLabel}
        </span>
      </div>

      <div className="text-[6pt] text-[#191919] font-normal whitespace-nowrap tabular-nums leading-none pt-[1.5pt]">
        <span>Submission ID </span>
        {onChangeSubmissionId ? (
          <InlineEditable
            value={submissionId}
            onChange={onChangeSubmissionId}
            ariaLabel={`Page ${pageNumber} ${position} Submission ID`}
            className="text-[6pt] text-[#191919] leading-none"
          />
        ) : (
          <span>{submissionId}</span>
        )}
      </div>
    </div>
  );
};
