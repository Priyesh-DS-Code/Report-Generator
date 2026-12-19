import React from 'react';
import type { TurnitinAiDetectionStats, TurnitinAiMetadata } from '../types/turnitinAi';
import {
  computeOverallTurnitinAiPercent,
  isTurnitinAiMaskedBelowTwenty,
} from '../utils/turnitinAiEngine';
import { InlineEditable, WordEditableText } from './InlineEditable';
import { TurnitinRunningBar } from './TurnitinHeaderFooter';

interface TurnitinAiPage2OverviewProps {
  metadata: TurnitinAiMetadata;
  totalReportPages: number;
  detection: TurnitinAiDetectionStats;
  disclaimerText: string;
  onUpdateMetadata: (patch: Partial<TurnitinAiMetadata>) => void;
  onUpdateDetection: (patch: Partial<TurnitinAiDetectionStats>) => void;
  onUpdateDisclaimer: (nextText: string) => void;
}

const AiGeneratedBotBadgeIcon: React.FC = () => (
  <svg width="16pt" height="16pt" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
    <circle cx="12" cy="12" r="11" fill="#5fd1e0" />
    {/* Bot head & antenna */}
    <line x1="12" y1="5.2" x2="12" y2="7.5" stroke="#191919" strokeWidth="1.4" strokeLinecap="round" />
    <circle cx="12" cy="4.6" r="1.1" fill="#191919" />
    <rect x="6.5" y="7.8" width="11" height="8.2" rx="2.4" fill="#191919" />
    <circle cx="9.6" cy="11.6" r="1.15" fill="#5fd1e0" />
    <circle cx="14.4" cy="11.6" r="1.15" fill="#5fd1e0" />
    <path d="M9.6 14.1H14.4" stroke="#5fd1e0" strokeWidth="1.2" strokeLinecap="round" />
    {/* Bot shoulders */}
    <path d="M8.5 18.2C9.3 16.9 10.6 16.4 12 16.4C13.4 16.4 14.7 16.9 15.5 18.2" stroke="#191919" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

const AiParaphrasedBadgeIcon: React.FC = () => (
  <svg width="16pt" height="16pt" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
    <circle cx="12" cy="12" r="11" fill="#c7a2f6" />
    <path
      d="M7.8 9.2H14.8L13.1 7.4M16.2 14.8H9.2L10.9 16.6"
      stroke="#191919"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <rect x="10.2" y="10.7" width="3.6" height="2.6" rx="0.6" fill="#191919" />
  </svg>
);

/**
 * Custom Turnitin FAQ illustration:
 * Document sheet with cyan & blue highlight strips + overlapping microchip grid + magnifying glass.
 */
const TurnitinAiFaqIllustration: React.FC = () => (
  <svg
    width="104pt"
    height="104pt"
    viewBox="0 0 140 140"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className="shrink-0 select-none"
  >
    <defs>
      <filter id="trnSheetShadow" x="0" y="0" width="140" height="140" filterUnits="userSpaceOnUse">
        <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#0F172A" floodOpacity="0.09" />
      </filter>
    </defs>

    {/* Document Sheet Card */}
    <g filter="url(#trnSheetShadow)">
      <rect x="16" y="14" width="76" height="92" rx="4" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="1" />
    </g>

    {/* Green Corner Spark Dot */}
    <circle cx="24" cy="24" r="1.4" fill="#10B981" />

    {/* Highlighted Document Lines matching screenshot */}
    <rect x="27" y="29" width="52" height="7" rx="1" fill="#A5EEF5" />
    <rect x="27" y="40" width="34" height="5" rx="1" fill="#E5E7EB" />
    <rect x="27" y="49" width="50" height="5" rx="1" fill="#E5E7EB" />
    <rect x="27" y="58" width="22" height="5" rx="1" fill="#E5E7EB" />
    <rect x="52" y="58" width="25" height="7" rx="1" fill="#BAE6FD" />
    <rect x="27" y="70" width="48" height="5" rx="1" fill="#E5E7EB" />
    <rect x="27" y="79" width="38" height="5" rx="1" fill="#E5E7EB" />

    {/* Microchip Pins (Top, Bottom, Left, Right) */}
    <g stroke="#334155" strokeWidth="1.8" strokeLinecap="round">
      <line x1="77" y1="65" x2="77" y2="71" />
      <line x1="87" y1="65" x2="87" y2="71" />
      <line x1="97" y1="65" x2="97" y2="71" />
      <line x1="107" y1="65" x2="107" y2="71" />

      <line x1="77" y1="115" x2="77" y2="121" />
      <line x1="87" y1="115" x2="87" y2="121" />
      <line x1="97" y1="115" x2="97" y2="121" />

      <line x1="63" y1="79" x2="69" y2="79" />
      <line x1="63" y1="89" x2="69" y2="89" />
      <line x1="63" y1="99" x2="69" y2="99" />
      <line x1="63" y1="109" x2="69" y2="109" />

      <line x1="115" y1="79" x2="121" y2="79" />
      <line x1="115" y1="89" x2="121" y2="89" />
      <line x1="115" y1="99" x2="121" y2="99" />
    </g>

    {/* Microchip Body */}
    <rect
      x="69"
      y="71"
      width="46"
      height="44"
      rx="5"
      fill="#FFFFFF"
      stroke="#1E293B"
      strokeWidth="1.8"
    />

    {/* 3x3 Teal Dot Grid inside Microchip */}
    <circle cx="80" cy="82" r="3.4" fill="#18D0DE" />
    <circle cx="92" cy="82" r="3.4" fill="#18D0DE" />
    <circle cx="104" cy="82" r="3.4" fill="#18D0DE" />

    <circle cx="80" cy="93" r="3.4" fill="#18D0DE" />
    <circle cx="92" cy="93" r="3.4" fill="#18D0DE" />
    <circle cx="104" cy="93" r="3.4" fill="#18D0DE" />

    <circle cx="80" cy="104" r="3.4" fill="#18D0DE" />
    <circle cx="92" cy="104" r="3.4" fill="#18D0DE" />
    <circle cx="104" cy="104" r="3.4" fill="#CBD5E1" />

    {/* Magnifying Glass Lens & Handle */}
    <circle
      cx="106"
      cy="107"
      r="11.5"
      fill="#FFFFFF"
      fillOpacity="0.88"
      stroke="#0284C7"
      strokeWidth="2.4"
    />
    <circle cx="106" cy="107" r="4.2" fill="#0EA5E9" fillOpacity="0.28" />
    <line
      x1="114.5"
      y1="115.5"
      x2="123"
      y2="124"
      stroke="#0284C7"
      strokeWidth="4.2"
      strokeLinecap="round"
    />
  </svg>
);

export const TurnitinAiPage2Overview: React.FC<TurnitinAiPage2OverviewProps> = ({
  metadata,
  totalReportPages,
  detection,
  disclaimerText,
  onUpdateMetadata,
  onUpdateDetection,
  onUpdateDisclaimer,
}) => {
  const overallPercent = computeOverallTurnitinAiPercent(
    detection.aiOnlyPercent,
    detection.aiParaphrasedPercent
  );
  const masked = isTurnitinAiMaskedBelowTwenty(detection);

  return (
    <section
      className="report-sheet turnitin-sheet turnitin-sheet-exact mx-auto"
      aria-label="Turnitin AI Writing Overview Page 2"
      data-testid="turnitin-ai-page-2-overview"
    >
      {/* Top Running Header */}
      <TurnitinRunningBar
        pageNumber={2}
        totalPages={totalReportPages}
        sectionLabel="AI Writing Overview"
        submissionId={metadata.submissionId}
        onChangeSubmissionId={(v) => onUpdateMetadata({ submissionId: v })}
        position="header"
      />

      {/* Main Content Body */}
      <div className="flex-1 pt-[18pt] flex flex-col">
        {/* Top Hero: Percentage / Masked *% on left + Caution Callout Box on right */}
        <div
          className="flex items-start justify-between gap-[20pt] pb-[15pt]"
          style={{ borderBottom: '0.5pt solid #d4d4d4' }}
        >
          <div className="flex-1 min-w-0 pt-[4pt]">
            <h1
              className="text-[17.5pt] font-bold text-[#191919] leading-[22pt] tracking-[-0.015em] mb-[5pt] tabular-nums"
              data-testid="turnitin-ai-hero-headline"
            >
              {masked ? (
                <span>*%</span>
              ) : (
                <>
                  <InlineEditable
                    type="number"
                    min={0}
                    max={100}
                    value={String(overallPercent)}
                    onChange={(v) => {
                      const next = Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
                      const nextPara = Math.min(detection.aiParaphrasedPercent, next);
                      onUpdateDetection({
                        aiOnlyPercent: Math.max(0, next - nextPara),
                        aiParaphrasedPercent: nextPara,
                      });
                    }}
                    ariaLabel="Detected as AI Percentage"
                    className="font-bold text-[#191919]"
                  />
                  <span>%</span>
                </>
              )}{' '}
              <WordEditableText>detected as AI</WordEditableText>
            </h1>

            {masked ? (
              <WordEditableText
                as="p"
                className="text-[7.8pt] text-[#3a3a3a] font-normal leading-[11.2pt]"
              >
                AI detection includes the possibility of false positives. Although some text in
                this submission is likely AI generated, scores below the 20% threshold are not
                surfaced because they have a higher likelihood of false positives.
              </WordEditableText>
            ) : (
              <WordEditableText
                as="p"
                className="text-[7.8pt] text-[#3a3a3a] font-normal leading-[11.2pt]"
              >
                The percentage indicates the combined amount of likely AI-generated text as well
                as likely AI-generated text that was also likely AI-paraphrased.
              </WordEditableText>
            )}
          </div>

          {/* Right: Official Sky-Blue Caution Callout Card */}
          <div className="w-[248pt] shrink-0 bg-[#cfe8fb] rounded-[6pt] px-[14pt] py-[11pt] text-[#191919]">
            <WordEditableText
              as="div"
              className="text-[7.5pt] font-bold text-[#191919] leading-[10.5pt] mb-[5pt]"
            >
              Caution: Review required.
            </WordEditableText>
            <WordEditableText
              as="p"
              className="text-[7pt] font-normal text-[#26323d] leading-[10pt]"
            >
              It is essential to understand the limitations of AI detection before making decisions
              about a student&apos;s work. We encourage you to learn more about Turnitin&apos;s AI
              detection capabilities before using the tool.
            </WordEditableText>
          </div>
        </div>

        {/* Detection Groups Section (surfaced whenever NOT masked under 20% threshold) */}
        {!masked && (
          <div
            className="pt-[13pt] pb-[13pt]"
            style={{ borderBottom: '0.5pt solid #d4d4d4' }}
            data-testid="turnitin-ai-detection-groups"
          >
            <WordEditableText
              as="h2"
              className="text-[10.5pt] font-bold text-[#191919] leading-[13.5pt] mb-[9pt]"
            >
              Detection Groups
            </WordEditableText>

            <div className="space-y-[8.5pt]">
              {/* Group 1: AI-generated only */}
              <div className="flex items-start gap-[8.5pt]">
                <div className="pt-[0.5pt]">
                  <AiGeneratedBotBadgeIcon />
                </div>
                <div className="min-w-0">
                  <div className="text-[7.8pt] text-[#191919] leading-[11pt] tabular-nums">
                    <InlineEditable
                      type="number"
                      min={0}
                      max={999}
                      value={String(detection.aiOnlyGroupCount)}
                      onChange={(v) =>
                        onUpdateDetection({
                          aiOnlyGroupCount: Math.max(0, Math.round(Number(v) || 0)),
                        })
                      }
                      ariaLabel="AI-generated only group count"
                      className="font-bold text-[#191919]"
                    />
                    <span className="font-semibold ml-[4pt]">AI-generated only</span>
                    <span className="ml-[5pt] text-[#2b2b2b]">
                      <InlineEditable
                        type="number"
                        min={0}
                        max={100}
                        value={String(detection.aiOnlyPercent)}
                        onChange={(v) => {
                          const next = Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
                          const clampedPara = Math.min(detection.aiParaphrasedPercent, 100 - next);
                          onUpdateDetection({
                            aiOnlyPercent: next,
                            aiParaphrasedPercent: clampedPara,
                          });
                        }}
                        ariaLabel="AI-generated only percentage"
                        className="text-[#2b2b2b]"
                      />
                      %
                    </span>
                  </div>
                  <WordEditableText
                    as="div"
                    className="text-[7.3pt] text-[#595959] font-normal leading-[10.2pt]"
                  >
                    Likely AI-generated text from a large-language model.
                  </WordEditableText>
                </div>
              </div>

              {/* Group 2: AI-generated text that was AI-paraphrased */}
              <div className="flex items-start gap-[8.5pt]">
                <div className="pt-[0.5pt]">
                  <AiParaphrasedBadgeIcon />
                </div>
                <div className="min-w-0">
                  <div className="text-[7.8pt] text-[#191919] leading-[11pt] tabular-nums">
                    <InlineEditable
                      type="number"
                      min={0}
                      max={999}
                      value={String(detection.aiParaphrasedGroupCount)}
                      onChange={(v) =>
                        onUpdateDetection({
                          aiParaphrasedGroupCount: Math.max(0, Math.round(Number(v) || 0)),
                        })
                      }
                      ariaLabel="AI-paraphrased group count"
                      className="font-bold text-[#191919]"
                    />
                    <span className="font-semibold ml-[4pt]">
                      AI-generated text that was AI-paraphrased
                    </span>
                    <span className="ml-[5pt] text-[#2b2b2b]">
                      <InlineEditable
                        type="number"
                        min={0}
                        max={100}
                        value={String(detection.aiParaphrasedPercent)}
                        onChange={(v) => {
                          const next = Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
                          const clampedOnly = Math.min(detection.aiOnlyPercent, 100 - next);
                          onUpdateDetection({
                            aiOnlyPercent: clampedOnly,
                            aiParaphrasedPercent: next,
                          });
                        }}
                        ariaLabel="AI-paraphrased percentage"
                        className="text-[#2b2b2b]"
                      />
                      %
                    </span>
                  </div>
                  <WordEditableText
                    as="div"
                    className="text-[7.3pt] text-[#595959] font-normal leading-[10.2pt]"
                  >
                    Likely AI-generated text that was likely revised using an AI-paraphrase tool or
                    word spinner.
                  </WordEditableText>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Disclaimer Section */}
        <div
          className="pt-[11pt] pb-[11pt]"
          style={{ borderBottom: '0.5pt solid #d4d4d4' }}
        >
          <WordEditableText
            as="div"
            className="text-[6.2pt] font-bold text-[#333333] leading-[9pt] mb-[2pt]"
          >
            Disclaimer
          </WordEditableText>
          <div className="text-[6.2pt] text-[#525252] font-normal leading-[9.2pt]">
            <InlineEditable
              value={disclaimerText}
              onChange={onUpdateDisclaimer}
              multiline
              ariaLabel="Turnitin AI Disclaimer"
              className="w-full text-[#525252]"
            />
          </div>
        </div>

        {/* Frequently Asked Questions Section */}
        <div className="pt-[13pt]">
          <WordEditableText
            as="h2"
            className="text-[10.5pt] font-bold text-[#191919] leading-[13.5pt] mb-[10pt]"
          >
            Frequently Asked Questions
          </WordEditableText>

          <div className="flex items-start justify-between gap-[16pt]">
            <div className="flex-1 min-w-0 text-[6.8pt] text-[#3a3a3a] leading-[10.2pt] space-y-[7.5pt]">
              <div>
                <WordEditableText
                  as="div"
                  className="text-[7.1pt] font-bold text-[#191919] leading-[10.4pt] mb-[1.5pt]"
                >
                  How should I interpret Turnitin&apos;s AI writing percentage and false positives?
                </WordEditableText>
                <div className="space-y-[6.5pt]">
                  <WordEditableText as="p">
                    The percentage shown in the AI writing report is the amount of qualifying text
                    within the submission that Turnitin&apos;s AI writing detection model determines
                    was either likely AI-generated text from a large-language model or likely
                    AI-generated text that was likely revised using an AI paraphrase tool or word
                    spinner.
                  </WordEditableText>
                  <WordEditableText as="p">
                    False positives (incorrectly flagging human-written text as AI-generated) are a
                    possibility in AI models.
                  </WordEditableText>
                  <WordEditableText as="p">
                    AI detection scores under 20%, which we do not surface in new reports, have a
                    higher likelihood of false positives. To reduce the likelihood of
                    misinterpretation, no score or highlights are attributed and are indicated with
                    an asterisk in the report (*%).
                  </WordEditableText>
                  <WordEditableText as="p">
                    The AI writing percentage should not be the sole basis to determine whether
                    misconduct has occurred. The reviewer/instructor should use the percentage as a
                    means to start a formative conversation with their student and/or use it to
                    examine the submitted assignment in accordance with their school&apos;s policies.
                  </WordEditableText>
                </div>
              </div>

              <div className="pt-[2pt]">
                <WordEditableText
                  as="div"
                  className="text-[7.1pt] font-bold text-[#191919] leading-[10.4pt] mb-[1.5pt]"
                >
                  What does &apos;qualifying text&apos; mean?
                </WordEditableText>
                <div className="space-y-[6.5pt]">
                  <WordEditableText as="p">
                    Our model only processes qualifying text in the form of long-form writing.
                    Long-form writing means individual sentences contained in paragraphs that make
                    up a longer piece of written work, such as an essay, a dissertation, or an
                    article, etc. Qualifying text that has been determined to be likely AI-generated
                    will be highlighted in cyan in the submission, and likely AI-generated and then
                    likely AI-paraphrased will be highlighted purple.
                  </WordEditableText>
                  <WordEditableText as="p">
                    Non-qualifying text, such as bullet points, annotated bibliographies, etc., will
                    not be processed and can create disparity between the submission highlights and
                    the percentage shown.
                  </WordEditableText>
                </div>
              </div>
            </div>

            <div className="w-[104pt] shrink-0 pt-[22pt] flex justify-center">
              <TurnitinAiFaqIllustration />
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Running Footer */}
      <TurnitinRunningBar
        pageNumber={2}
        totalPages={totalReportPages}
        sectionLabel="AI Writing Overview"
        submissionId={metadata.submissionId}
        onChangeSubmissionId={(v) => onUpdateMetadata({ submissionId: v })}
        position="footer"
      />
    </section>
  );
};
