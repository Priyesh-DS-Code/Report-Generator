import React, { useEffect, useRef, useState } from 'react';
import {
  computeChartCalloutGeometry,
  describePieSlice,
  polarToCartesian,
} from '../utils/reportMath';
import {
  clampAiPercent,
  computeAiPieGeometry,
  formatAiPiePercent,
} from '../utils/aiReportEngine';

interface AiContentPieChartProps {
  aiPercent: number;
  onChangeAiPercent: (value: number) => void;
}

export const AiContentPieChart: React.FC<AiContentPieChartProps> = ({
  aiPercent,
  onChangeAiPercent,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingHandle, setDraggingHandle] = useState(false);

  const viewWidth = 356;
  const viewHeight = 208;
  const cx = 178;
  const cy = 104;
  const radius = 63;
  const shadowDx = 4;
  const shadowDy = 5;

  const { aiPercent: safeAi, humanPercent: safeHuman, aiAngleDeg, humanAngleDeg } =
    computeAiPieGeometry(aiPercent);

  const aiDisplay = formatAiPiePercent(safeAi);
  const humanDisplay = formatAiPiePercent(safeHuman);

  const [aiDraft, setAiDraft] = useState(aiDisplay);
  const [humanDraft, setHumanDraft] = useState(humanDisplay);
  const [editingField, setEditingField] = useState<'ai' | 'human' | null>(null);

  useEffect(() => {
    if (editingField !== 'ai') setAiDraft(aiDisplay);
    if (editingField !== 'human') setHumanDraft(humanDisplay);
  }, [aiDisplay, humanDisplay, editingField]);

  // Official DrillBit AI PDF orientation:
  // Cyan-blue AI Text slice starts at 12:00 (0deg) and sweeps clockwise to aiAngleDeg.
  // Off-white Human Text slice sweeps clockwise from aiAngleDeg to 360deg.
  const aiStart = 0;
  const aiEnd = Math.min(360, Math.max(0, aiAngleDeg));
  const humanStart = aiEnd;
  const humanEnd = Math.min(360, humanStart + Math.max(0, humanAngleDeg));

  const aiPath = describePieSlice(cx, cy, radius, aiStart, aiEnd);
  const humanPath = describePieSlice(cx, cy, radius, humanStart, humanEnd);

  const aiCallout = computeChartCalloutGeometry({
    cx,
    cy,
    viewWidth,
    viewHeight,
    startAngleDeg: aiStart,
    endAngleDeg: aiEnd,
    anchorRadius: aiAngleDeg < 28 ? radius * 0.78 : radius * 0.72,
    elbowRadius: radius + 16,
    fallbackSide: 'right',
    fallbackCenterY: 40,
    leftBoxEndX: 90,
    rightBoxEndX: 268,
    minCenterY: 36,
    maxCenterY: 172,
  });

  const humanCallout = computeChartCalloutGeometry({
    cx,
    cy,
    viewWidth,
    viewHeight,
    startAngleDeg: humanStart,
    endAngleDeg: humanEnd,
    anchorRadius: humanAngleDeg < 28 ? radius * 0.78 : radius * 0.72,
    elbowRadius: radius + 16,
    fallbackSide: 'left',
    fallbackCenterY: 168,
    leftBoxEndX: 90,
    rightBoxEndX: 268,
    minCenterY: 36,
    maxCenterY: 172,
  });

  // Prevent box collision if both slices land on the same side
  let adjustedHumanTopPct = humanCallout.boxTopPct;
  if (
    aiCallout.side === humanCallout.side &&
    Math.abs(aiCallout.boxTopPct - adjustedHumanTopPct) < 28
  ) {
    adjustedHumanTopPct =
      aiCallout.boxTopPct < 50
        ? Math.min(84, aiCallout.boxTopPct + 32)
        : Math.max(18, aiCallout.boxTopPct - 32);
  }

  const handlePoint = polarToCartesian(cx, cy, radius, aiEnd);

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingHandle || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const scaleX = viewWidth / rect.width;
    const scaleY = viewHeight / rect.height;
    const px = (e.clientX - rect.left) * scaleX;
    const py = (e.clientY - rect.top) * scaleY;

    const rawDeg = (Math.atan2(py - cy, px - cx) * 180) / Math.PI + 90;
    const normalized = ((rawDeg % 360) + 360) % 360;
    const nextAi = clampAiPercent((normalized / 360) * 100);
    onChangeAiPercent(nextAi);
  };

  const handleSliceClick = (slice: 'ai' | 'human') => {
    if (slice === 'ai') {
      const next = safeAi >= 95 ? 5 : clampAiPercent(safeAi + 2);
      onChangeAiPercent(next);
    } else {
      const next = safeAi <= 2 ? 18 : clampAiPercent(safeAi - 2);
      onChangeAiPercent(next);
    }
  };

  const aiWidthCh = Math.max(3, aiDraft.length) + 0.15;
  const humanWidthCh = Math.max(3, humanDraft.length) + 0.15;

  return (
    <div className="flex justify-center w-full">
      <div
        className="relative w-[356px] h-[208px] drillbit-chart-box select-none"
        data-testid="ai-content-pie-chart"
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${viewWidth} ${viewHeight}`}
          className="w-full h-full overflow-visible"
          role="img"
          aria-label={`AI content detection pie chart: AI Text ${aiDisplay} percent, Human Text ${humanDisplay} percent`}
          onPointerMove={handlePointerMove}
          onPointerUp={() => setDraggingHandle(false)}
          onPointerLeave={() => setDraggingHandle(false)}
        >
          {/* Hard Offset Dark-Gray 2D Drop Shadow (#6E6E6E) */}
          <circle cx={cx + shadowDx} cy={cy + shadowDy} r={radius} fill="#6E6E6E" />

          {/* Human Text Slice (Off-white / cool light gray #ECEFED) */}
          {humanPath && (
            <path
              d={humanPath}
              fill="#ECEFED"
              stroke="#666666"
              strokeWidth="0.8"
              className="cursor-pointer transition-opacity hover:opacity-90"
              onClick={() => handleSliceClick('human')}
            >
              <title>Human Text: {humanDisplay}% (Click to adjust)</title>
            </path>
          )}

          {/* AI Text Slice (Bright DrillBit cyan-blue #009FE3) */}
          {aiPath && (
            <path
              d={aiPath}
              fill="#009FE3"
              stroke="#666666"
              strokeWidth="0.8"
              className="cursor-pointer transition-opacity hover:opacity-90"
              onClick={() => handleSliceClick('ai')}
            >
              <title>AI Text: {aiDisplay}% (Click to adjust)</title>
            </path>
          )}

          {/* Interactive Drag Handle on slice boundary (hidden in Print & PDF) */}
          <circle
            cx={handlePoint.x}
            cy={handlePoint.y}
            r="4.5"
            fill="#FFFFFF"
            stroke="#0077B6"
            strokeWidth="1.8"
            className="no-print cursor-grab active:cursor-grabbing"
            onPointerDown={(e) => {
              e.stopPropagation();
              (e.target as Element).setPointerCapture(e.pointerId);
              setDraggingHandle(true);
            }}
          >
            <title>Drag to adjust AI Text vs Human Text percentage</title>
          </circle>

          {/* Dynamic Thin Black Bent Leader Line: AI Text */}
          {aiCallout.visible && (
            <polyline
              data-testid="ai-pie-leader-ai"
              points={`${aiCallout.boxEnd.x},${aiCallout.boxEnd.y} ${aiCallout.elbow.x},${aiCallout.elbow.y} ${aiCallout.anchor.x},${aiCallout.anchor.y}`}
              fill="none"
              stroke="#222222"
              strokeWidth="0.95"
            />
          )}

          {/* Dynamic Thin Black Bent Leader Line: Human Text */}
          {humanCallout.visible && (
            <polyline
              data-testid="ai-pie-leader-human"
              points={`${humanCallout.boxEnd.x},${(adjustedHumanTopPct / 100) * viewHeight} ${humanCallout.elbow.x},${(adjustedHumanTopPct / 100) * viewHeight} ${humanCallout.anchor.x},${humanCallout.anchor.y}`}
              fill="none"
              stroke="#222222"
              strokeWidth="0.95"
            />
          )}
        </svg>

        {/* Dynamic Callout Box 1: AI Text */}
        <div
          data-testid="ai-pie-callout-ai"
          className={`absolute z-10 text-center drillbit-callout drillbit-sans ${
            aiCallout.side === 'left' ? 'left-[18px]' : 'right-[32px]'
          }`}
          style={{
            top: `${aiCallout.boxTopPct}%`,
            transform: 'translateY(-50%)',
            minWidth: '54px',
          }}
        >
          <div
            contentEditable={true}
            suppressContentEditableWarning={true}
            className="whitespace-nowrap word-editable"
          >
            AI Text
          </div>
          <label className="block whitespace-nowrap text-center tabular-nums mt-0.5">
            <span className="sr-only">AI Text Percentage</span>
            <input
              type="text"
              inputMode="decimal"
              aria-label="AI Text Chart Percentage"
              value={aiDraft}
              style={{ width: `${aiWidthCh}ch` }}
              onFocus={() => setEditingField('ai')}
              onChange={(e) => {
                const raw = e.target.value;
                setAiDraft(raw);
                const parsed = Number(raw);
                if (raw.trim() !== '' && Number.isFinite(parsed)) {
                  onChangeAiPercent(clampAiPercent(parsed));
                }
              }}
              onBlur={() => {
                setEditingField(null);
                const parsed = Number(aiDraft);
                const next = Number.isFinite(parsed) ? clampAiPercent(parsed) : safeAi;
                onChangeAiPercent(next);
                setAiDraft(formatAiPiePercent(next));
              }}
              className="pdf-screen-input text-center bg-transparent border-b border-transparent hover:border-[#1967A3] focus:border-[#1967A3] focus:outline-none tabular-nums p-0"
            />
            <span className="pdf-static-value">{aiDisplay}</span>
            <span>%</span>
          </label>
        </div>

        {/* Dynamic Callout Box 2: Human Text */}
        <div
          data-testid="ai-pie-callout-human"
          className={`absolute z-10 text-center drillbit-callout drillbit-sans ${
            humanCallout.side === 'left' ? 'left-[18px]' : 'right-[24px]'
          }`}
          style={{
            top: `${adjustedHumanTopPct}%`,
            transform: 'translateY(-50%)',
            minWidth: '74px',
          }}
        >
          <div
            contentEditable={true}
            suppressContentEditableWarning={true}
            className="whitespace-nowrap word-editable"
          >
            Human
          </div>
          <label className="block whitespace-nowrap text-center tabular-nums mt-0.5">
            <span className="sr-only">Human Text Percentage</span>
            <span
              contentEditable={true}
              suppressContentEditableWarning={true}
              className="word-editable"
            >
              Text{' '}
            </span>
            <input
              type="text"
              inputMode="decimal"
              aria-label="Human Text Chart Percentage"
              value={humanDraft}
              style={{ width: `${humanWidthCh}ch` }}
              onFocus={() => setEditingField('human')}
              onChange={(e) => {
                const raw = e.target.value;
                setHumanDraft(raw);
                const parsed = Number(raw);
                if (raw.trim() !== '' && Number.isFinite(parsed)) {
                  const nextHuman = clampAiPercent(parsed);
                  onChangeAiPercent(clampAiPercent(100 - nextHuman));
                }
              }}
              onBlur={() => {
                setEditingField(null);
                const parsed = Number(humanDraft);
                const nextHuman = Number.isFinite(parsed)
                  ? clampAiPercent(parsed)
                  : safeHuman;
                onChangeAiPercent(clampAiPercent(100 - nextHuman));
                setHumanDraft(formatAiPiePercent(nextHuman));
              }}
              className="pdf-screen-input text-left bg-transparent border-b border-transparent hover:border-[#1967A3] focus:border-[#1967A3] focus:outline-none tabular-nums p-0"
            />
            <span className="pdf-static-value">{humanDisplay}</span>
            <span>%</span>
          </label>
        </div>
      </div>
    </div>
  );
};
