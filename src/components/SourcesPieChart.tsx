import React, { useRef, useState } from 'react';
import {
  clampDecimalPercent,
  computeChartCalloutGeometry,
  computePieGeometry,
  describePieSlice,
  polarToCartesian,
} from '../utils/reportMath';

interface SourcesPieChartProps {
  journalPercent: number;
  internetPercent: number;
  onChangeJournal: (value: number) => void;
  onChangeInternet: (value: number) => void;
}

export const SourcesPieChart: React.FC<SourcesPieChartProps> = ({
  journalPercent,
  internetPercent,
  onChangeJournal,
  onChangeInternet,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingHandle, setDraggingHandle] = useState(false);

  const viewWidth = 294;
  const viewHeight = 212;
  const cx = 147;
  const cy = 106;
  const radius = 50;
  const shadowDx = 4;
  const shadowDy = 5;

  const { journalAngleDeg, internetAngleDeg } = computePieGeometry(journalPercent, internetPercent);
  // Official DrillBit PDF orientation: red Journal/Publication slice ends at 12:00 (360deg),
  // salmon Internet slice sweeps clockwise from 12:00 (0deg) to (360 - journalAngleDeg).
  const clampedJournalDeg = Math.min(360, Math.max(0, journalAngleDeg));
  const clampedInternetDeg = Math.min(360, Math.max(0, internetAngleDeg));
  const internetStart = 0;
  const internetEnd = clampedInternetDeg;
  const journalStart = internetEnd;
  const journalEnd = internetEnd + clampedJournalDeg;

  const journalPath = describePieSlice(cx, cy, radius, journalStart, journalEnd);
  const internetPath = describePieSlice(cx, cy, radius, internetStart, internetEnd);

  const journalCallout = computeChartCalloutGeometry({
    cx,
    cy,
    viewWidth,
    viewHeight,
    startAngleDeg: journalStart,
    endAngleDeg: journalEnd,
    anchorRadius: clampedJournalDeg < 25 ? radius * 0.78 : radius * 0.68,
    elbowRadius: radius + 14,
    fallbackSide: 'left',
    fallbackCenterY: 42,
    leftBoxEndX: 66,
    rightBoxEndX: 236,
    minCenterY: 36,
    maxCenterY: 176,
  });

  const internetCallout = computeChartCalloutGeometry({
    cx,
    cy,
    viewWidth,
    viewHeight,
    startAngleDeg: internetStart,
    endAngleDeg: internetEnd,
    anchorRadius: clampedInternetDeg < 25 ? radius * 0.78 : radius * 0.68,
    elbowRadius: radius + 14,
    fallbackSide: 'right',
    fallbackCenterY: 42,
    leftBoxEndX: 66,
    rightBoxEndX: 236,
    minCenterY: 30,
    maxCenterY: 182,
  });

  const handlePoint = polarToCartesian(cx, cy, radius, internetEnd);

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingHandle || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const scaleX = viewWidth / rect.width;
    const scaleY = viewHeight / rect.height;
    const px = (e.clientX - rect.left) * scaleX;
    const py = (e.clientY - rect.top) * scaleY;

    const rawDeg = (Math.atan2(py - cy, px - cx) * 180) / Math.PI + 90;
    const normalized = ((rawDeg % 360) + 360) % 360;
    const total = Math.max(0.5, journalPercent + internetPercent);
    const nextInternet = clampDecimalPercent((normalized / 360) * total, 0, total);
    const nextJournal = clampDecimalPercent(Math.max(0, total - nextInternet), 0, total);
    onChangeInternet(nextInternet);
    onChangeJournal(nextJournal);
  };

  const handleSliceClick = (slice: 'journal' | 'internet') => {
    if (slice === 'journal') {
      const next = journalPercent >= 50 ? 1 : clampDecimalPercent(journalPercent + 1, 0, 100);
      onChangeJournal(clampDecimalPercent(next, 0, Math.max(0, 100 - internetPercent)));
    } else {
      const next = internetPercent >= 50 ? 1 : clampDecimalPercent(internetPercent + 1, 0, 100);
      onChangeInternet(clampDecimalPercent(next, 0, Math.max(0, 100 - journalPercent)));
    }
  };

  const journalWidthCh = Math.max(2, String(journalPercent).length) + 0.9;
  const internetWidthCh = Math.max(2, String(internetPercent).length) + 0.9;

  return (
    <div className="flex flex-col items-center w-full">
      <div
        contentEditable={true}
        suppressContentEditableWarning={true}
        className="drillbit-chart-title drillbit-sans word-editable w-full whitespace-nowrap text-center mb-1 px-1"
      >
        Sources Type
      </div>

      <div
        className="relative w-full h-[212px] drillbit-chart-box select-none"
        data-testid="sources-pie-chart"
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${viewWidth} ${viewHeight}`}
          className="w-full h-full overflow-visible"
          role="img"
          aria-label={`Sources Type pie chart: Journal and Publication ${journalPercent} percent, Internet ${internetPercent} percent`}
          onPointerMove={handlePointerMove}
          onPointerUp={() => setDraggingHandle(false)}
          onPointerLeave={() => setDraggingHandle(false)}
        >
          {/* Hard Offset Dark-Gray 2D Drop Shadow (#6E6E6E) */}
          <circle cx={cx + shadowDx} cy={cy + shadowDy} r={radius} fill="#6E6E6E" />

          {/* Flat 2D Interactive Slices with crisp #666666 outline */}
          {internetPath && (
            <path
              d={internetPath}
              fill="#EB9C9C"
              stroke="#666666"
              strokeWidth="0.75"
              className="cursor-pointer transition-opacity hover:opacity-90"
              onClick={() => handleSliceClick('internet')}
            >
              <title>Internet: {internetPercent}% (Click to increment)</title>
            </path>
          )}
          {journalPath && (
            <path
              d={journalPath}
              fill="#FF4D4D"
              stroke="#666666"
              strokeWidth="0.75"
              className="cursor-pointer transition-opacity hover:opacity-90"
              onClick={() => handleSliceClick('journal')}
            >
              <title>Journal/Publication: {journalPercent}% (Click to increment)</title>
            </path>
          )}

          {/* Interactive Drag Handle on slice boundary (hidden in print) */}
          <circle
            cx={handlePoint.x}
            cy={handlePoint.y}
            r="4.2"
            fill="#FFFFFF"
            stroke="#9E1B34"
            strokeWidth="1.6"
            className="no-print cursor-grab active:cursor-grabbing"
            onPointerDown={(e) => {
              e.stopPropagation();
              (e.target as Element).setPointerCapture(e.pointerId);
              setDraggingHandle(true);
            }}
          >
            <title>Drag to rebalance Journal vs Internet slice proportions</title>
          </circle>

          {/* Dynamic Thin Black Bent Leader Line: Journal/Publication -> red slice midpoint */}
          {journalCallout.visible && (
            <polyline
              data-testid="pie-leader-journal"
              points={`${journalCallout.boxEnd.x},${journalCallout.boxEnd.y} ${journalCallout.elbow.x},${journalCallout.elbow.y} ${journalCallout.anchor.x},${journalCallout.anchor.y}`}
              fill="none"
              stroke="#222222"
              strokeWidth="0.9"
            />
          )}

          {/* Dynamic Thin Black Bent Leader Line: Internet -> salmon slice midpoint */}
          {internetCallout.visible && (
            <polyline
              data-testid="pie-leader-internet"
              points={`${internetCallout.boxEnd.x},${internetCallout.boxEnd.y} ${internetCallout.elbow.x},${internetCallout.elbow.y} ${internetCallout.anchor.x},${internetCallout.anchor.y}`}
              fill="none"
              stroke="#222222"
              strokeWidth="0.9"
            />
          )}
        </svg>

        {/* Dynamic Callout Box 1: Journal/Publication */}
        <div
          data-testid="pie-callout-journal"
          className={`absolute z-10 text-center drillbit-callout drillbit-sans ${
            journalCallout.side === 'left' ? 'left-1.5' : 'right-1.5'
          }`}
          style={{
            top: `${journalCallout.boxTopPct}%`,
            transform: 'translateY(-50%)',
            minWidth: '68px',
          }}
        >
          <div
            contentEditable={true}
            suppressContentEditableWarning={true}
            className="whitespace-nowrap word-editable"
          >
            Journal/
          </div>
          <div
            contentEditable={true}
            suppressContentEditableWarning={true}
            className="whitespace-nowrap word-editable"
          >
            Publication
          </div>
          <label className="block whitespace-nowrap text-center tabular-nums mt-0.5">
            <span className="sr-only">Journal/Publication Percentage</span>
            <input
              type="number"
              step="any"
              min={0}
              max={100}
              aria-label="Journal/Publication Percentage"
              value={journalPercent}
              style={{ width: `${journalWidthCh}ch` }}
              onChange={(e) => {
                const next = clampDecimalPercent(Number(e.target.value), 0, 100);
                onChangeJournal(clampDecimalPercent(Math.min(next, 100 - internetPercent), 0, 100));
              }}
              className="pdf-screen-input text-right bg-transparent border-b border-transparent hover:border-[#1967A3] focus:border-[#1967A3] focus:outline-none tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            />
            <span className="pdf-static-value">{journalPercent}</span>
            <span>%</span>
          </label>
        </div>

        {/* Dynamic Callout Box 2: Internet */}
        <div
          data-testid="pie-callout-internet"
          className={`absolute z-10 text-center drillbit-callout drillbit-sans ${
            internetCallout.side === 'left' ? 'left-1.5' : 'right-1.5'
          }`}
          style={{
            top: `${internetCallout.boxTopPct}%`,
            transform: 'translateY(-50%)',
            minWidth: '58px',
          }}
        >
          <div
            contentEditable={true}
            suppressContentEditableWarning={true}
            className="whitespace-nowrap word-editable"
          >
            Internet
          </div>
          <label className="block whitespace-nowrap text-center tabular-nums mt-0.5">
            <span className="sr-only">Internet Percentage</span>
            <input
              type="number"
              step="any"
              min={0}
              max={100}
              aria-label="Internet Percentage"
              value={internetPercent}
              style={{ width: `${internetWidthCh}ch` }}
              onChange={(e) => {
                const next = clampDecimalPercent(Number(e.target.value), 0, 100);
                onChangeInternet(clampDecimalPercent(Math.min(next, 100 - journalPercent), 0, 100));
              }}
              className="pdf-screen-input text-right bg-transparent border-b border-transparent hover:border-[#1967A3] focus:border-[#1967A3] focus:outline-none tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            />
            <span className="pdf-static-value">{internetPercent}</span>
            <span>%</span>
          </label>
        </div>
      </div>
    </div>
  );
};
