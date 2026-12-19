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
        style={{ width: '55pt', height: '16.5pt' }}
      >
        <svg
          width="100%"
          height="100%"
          viewBox="0 0 110 33"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          {/* Official Turnitin blue rounded open bracket */}
          <path
            d="M15.2 4.4H6.6C4.95 4.4 3.6 5.75 3.6 7.4V25.6C3.6 27.25 4.95 28.6 6.6 28.6H22.8C24.45 28.6 25.8 27.25 25.8 25.6V18.8"
            stroke="#0F71D8"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          {/* Curved return arrow entering from bottom inside bracket */}
          <path
            d="M14.8 23.2V14.2C14.8 11.9 16.6 10.1 18.9 10.1H25.2"
            stroke="#0F71D8"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M21.2 6.3L25.4 10.1L21.2 13.9"
            stroke="#0F71D8"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Crisp turnitin wordmark */}
          <text
            x="33.2"
            y="24.0"
            fill="#191919"
            fontFamily="Plus Jakarta Sans, Noto Sans, Segoe UI, Arial, sans-serif"
            fontSize="21.2"
            fontWeight="500"
            letterSpacing="-0.55"
          >
            turnitin
          </text>
        </svg>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 select-none shrink-0">
      <svg
        width={compact ? 15 : 17}
        height={compact ? 15 : 17}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M11 4H6.5C5.12 4 4 5.12 4 6.5V17.5C4 18.88 5.12 20 6.5 20H17.5C18.88 20 20 18.88 20 17.5V13"
          stroke="#1371D4"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <path
          d="M12 15.5V9.5C12 8.4 12.9 7.5 14 7.5H19.5"
          stroke="#1371D4"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <path
          d="M16.8 4.8L19.8 7.5L16.8 10.2"
          stroke="#1371D4"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span
        className={`font-semibold tracking-tight text-[#191919] leading-none ${
          compact ? 'text-[14px]' : 'text-[15.5px]'
        }`}
      >
        turnitin
      </span>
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
