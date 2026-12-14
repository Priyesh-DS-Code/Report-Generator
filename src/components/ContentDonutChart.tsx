import React, { useRef, useState } from 'react';
import {
  clampDecimalPercent,
  computeChartCalloutGeometry,
  computeDonutGeometry,
  describeDonutArc,
  polarToCartesian,
} from '../utils/reportMath';

interface ContentDonutChartProps {
  wordsLt14Percent: number;
  refBibPercent: number;
  onChangeWordsLt14: (value: number) => void;
  onChangeRefBib: (value: number) => void;
}

export const ContentDonutChart: React.FC<ContentDonutChartProps> = ({
  wordsLt14Percent,
  refBibPercent,
  onChangeWordsLt14,
  onChangeRefBib,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingHandle, setDraggingHandle] = useState(false);

  const viewWidth = 294;
  const viewHeight = 212;
  const cx = 147;
  const cy = 106;
  const outerR = 51;
  const innerR = 38;
  const shadowDx = 4;
  const shadowDy = 5;

  const { wordsAngleDeg, refBibAngleDeg } = computeDonutGeometry(wordsLt14Percent, refBibPercent);

  // Official DrillBit PDF orientation: pale lavender Words < 14 arc ends at 12:00 (360deg),
  // warm light-gray Ref/Bib ring sweeps clockwise from 12:00 (0deg) to (360 - wordsAngleDeg).
  const refStart = 0;
  const refEnd = refBibAngleDeg;
  const wordsStart = refEnd;
  const wordsEnd = refEnd + wordsAngleDeg;

  const wordsPath = describeDonutArc(cx, cy, outerR, innerR, wordsStart, wordsEnd);
  const refPath = describeDonutArc(cx, cy, outerR, innerR, refStart, refEnd);
  const shadowRingPath = describeDonutArc(cx + shadowDx, cy + shadowDy, outerR, innerR, 0, 360);

  const midRingR = (outerR + innerR) / 2;

  const wordsCallout = computeChartCalloutGeometry({
    cx,
    cy,
    viewWidth,
    viewHeight,
    startAngleDeg: wordsStart,
    endAngleDeg: wordsEnd,
    anchorRadius: midRingR,
    elbowRadius: outerR + 14,
    fallbackSide: 'left',
    fallbackCenterY: 36,
    leftBoxEndX: 64,
    rightBoxEndX: 236,
    minCenterY: 30,
    maxCenterY: 182,
  });

  const refCallout = computeChartCalloutGeometry({
    cx,
    cy,
    viewWidth,
    viewHeight,
    startAngleDeg: refStart,
    endAngleDeg: refEnd,
    anchorRadius: midRingR,
    elbowRadius: outerR + 14,
    fallbackSide: 'right',
    fallbackCenterY: 176,
    leftBoxEndX: 64,
    rightBoxEndX: 236,
    minCenterY: 30,
    maxCenterY: 182,
  });

  const handlePoint = polarToCartesian(cx, cy, outerR, refEnd);

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingHandle || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const scaleX = viewWidth / rect.width;
    const scaleY = viewHeight / rect.height;
    const px = (e.clientX - rect.left) * scaleX;
    const py = (e.clientY - rect.top) * scaleY;

    const rawDeg = (Math.atan2(py - cy, px - cx) * 180) / Math.PI + 90;
    const normalized = ((rawDeg % 360) + 360) % 360;
    const total = Math.max(1, wordsLt14Percent + refBibPercent);
    const nextRef = clampDecimalPercent((normalized / 360) * total, 0, total);
    const nextWords = clampDecimalPercent(Math.max(0, total - nextRef), 0, total);
    onChangeRefBib(nextRef);
    onChangeWordsLt14(nextWords);
  };

  const handleArcClick = (segment: 'words' | 'ref') => {
    if (segment === 'words') {
      const next = wordsLt14Percent >= 90 ? 3 : clampDecimalPercent(wordsLt14Percent + 1, 0, 100);
      onChangeWordsLt14(next);
    } else {
      const next = refBibPercent >= 90 ? 5 : clampDecimalPercent(refBibPercent + 1, 0, 100);
      onChangeRefBib(next);
    }
  };

  const wordsWidthCh = Math.max(2, String(wordsLt14Percent).length) + 0.9;
  const refWidthCh = Math.max(2, String(refBibPercent).length) + 0.9;

  return (
    <div className="flex flex-col items-center w-full">
      <div
        contentEditable={true}
        suppressContentEditableWarning={true}
        className="drillbit-chart-title drillbit-sans word-editable w-full whitespace-nowrap text-center mb-1 px-1"
      >
        Report Content
      </div>

      <div
        className="relative w-full h-[212px] drillbit-chart-box select-none"
        data-testid="content-donut-chart"
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${viewWidth} ${viewHeight}`}
          className="w-full h-full overflow-visible"
          role="img"
          aria-label={`Report Content donut chart: Words less than 14 is ${wordsLt14Percent} percent, Ref and Bib is ${refBibPercent} percent`}
          onPointerMove={handlePointerMove}
          onPointerUp={() => setDraggingHandle(false)}
          onPointerLeave={() => setDraggingHandle(false)}
        >
          {/* Hard Offset Dark-Gray Drop Shadow (#6E6E6E) */}
          <path d={shadowRingPath} fill="#6E6E6E" fillRule="evenodd" />

          {/* Empty state subtle ring if both are 0 */}
          {wordsLt14Percent === 0 && refBibPercent === 0 && (
            <circle
              cx={cx}
              cy={cy}
              r={midRingR}
              fill="none"
              stroke="#EDE3E3"
              strokeWidth={outerR - innerR}
            />
          )}

          {/* Flat 2D Ring Donut Segments with crisp #666666 outline */}
          {refPath && (
            <path
              d={refPath}
              fill="#EDE3E3"
              stroke="#666666"
              strokeWidth="0.75"
              className="cursor-pointer transition-opacity hover:opacity-90"
              onClick={() => handleArcClick('ref')}
            >
              <title>Ref/Bib: {refBibPercent}% (Click to increment)</title>
            </path>
          )}
          {wordsPath && (
            <path
              d={wordsPath}
              fill="#DFD0E8"
              stroke="#666666"
              strokeWidth="0.75"
              className="cursor-pointer transition-opacity hover:opacity-90"
              onClick={() => handleArcClick('words')}
            >
              <title>Words &lt; 14: {wordsLt14Percent}% (Click to increment)</title>
            </path>
          )}

          {/* Drag Handle on boundary (hidden in print) */}
          {(wordsLt14Percent > 0 || refBibPercent > 0) && (
            <circle
              cx={handlePoint.x}
              cy={handlePoint.y}
              r="4.2"
              fill="#FFFFFF"
              stroke="#7E5A9B"
              strokeWidth="1.6"
              className="no-print cursor-grab active:cursor-grabbing"
              onPointerDown={(e) => {
                e.stopPropagation();
                (e.target as Element).setPointerCapture(e.pointerId);
                setDraggingHandle(true);
              }}
            >
              <title>Drag to rebalance Words &lt; 14 vs Ref/Bib proportions</title>
            </circle>
          )}

          {/* Dynamic Thin Black Bent Leader Line: Words < 14 -> lavender arc midpoint */}
          {wordsCallout.visible && (
            <polyline
              data-testid="donut-leader-words"
              points={`${wordsCallout.boxEnd.x},${wordsCallout.boxEnd.y} ${wordsCallout.elbow.x},${wordsCallout.elbow.y} ${wordsCallout.anchor.x},${wordsCallout.anchor.y}`}
              fill="none"
              stroke="#222222"
              strokeWidth="0.9"
            />
          )}

          {/* Dynamic Thin Black Bent Leader Line: Ref/Bib -> light-gray ring midpoint */}
          {refCallout.visible && (
            <polyline
              data-testid="donut-leader-ref"
              points={`${refCallout.boxEnd.x},${refCallout.boxEnd.y} ${refCallout.elbow.x},${refCallout.elbow.y} ${refCallout.anchor.x},${refCallout.anchor.y}`}
              fill="none"
              stroke="#222222"
              strokeWidth="0.9"
            />
          )}
        </svg>

        {/* Dynamic Callout Box 1: Words < 14 */}
        <div
          data-testid="donut-callout-words"
          className={`absolute z-10 text-center drillbit-callout drillbit-sans ${
            wordsCallout.side === 'left' ? 'left-1.5' : 'right-1.5'
          }`}
          style={{
            top: `${wordsCallout.boxTopPct}%`,
            transform: 'translateY(-50%)',
            minWidth: '64px',
          }}
        >
          <div
            contentEditable={true}
            suppressContentEditableWarning={true}
            className="whitespace-nowrap word-editable"
          >
            Words &lt;
          </div>
          <label className="block whitespace-nowrap text-center tabular-nums mt-0.5">
            <span
              contentEditable={true}
              suppressContentEditableWarning={true}
              className="mr-0.5 word-editable"
            >
              14,
            </span>
            <span className="sr-only">Words less than 14 Percentage</span>
            <input
              type="number"
              step="any"
              min={0}
              max={100}
              aria-label="Words less than 14 Percentage"
              value={wordsLt14Percent}
              style={{ width: `${wordsWidthCh}ch` }}
              onChange={(e) =>
                onChangeWordsLt14(clampDecimalPercent(Number(e.target.value), 0, 100))
              }
              className="pdf-screen-input text-right bg-transparent border-b border-transparent hover:border-[#1967A3] focus:border-[#1967A3] focus:outline-none tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            />
            <span className="pdf-static-value">{wordsLt14Percent}</span>
            <span>%</span>
          </label>
        </div>

        {/* Dynamic Callout Box 2: Ref/Bib */}
        <div
          data-testid="donut-callout-ref"
          className={`absolute z-10 text-center drillbit-callout drillbit-sans ${
            refCallout.side === 'left' ? 'left-1.5' : 'right-1.5'
          }`}
          style={{
            top: `${refCallout.boxTopPct}%`,
            transform: 'translateY(-50%)',
            minWidth: '58px',
          }}
        >
          <div
            contentEditable={true}
            suppressContentEditableWarning={true}
            className="whitespace-nowrap word-editable"
          >
            Ref/Bib
          </div>
          <label className="block whitespace-nowrap text-center tabular-nums mt-0.5">
            <span className="sr-only">Ref/Bib Percentage</span>
            <input
              type="number"
              step="any"
              min={0}
              max={100}
              aria-label="Ref/Bib Percentage"
              value={refBibPercent}
              style={{ width: `${refWidthCh}ch` }}
              onChange={(e) => onChangeRefBib(clampDecimalPercent(Number(e.target.value), 0, 100))}
              className="pdf-screen-input text-right bg-transparent border-b border-transparent hover:border-[#1967A3] focus:border-[#1967A3] focus:outline-none tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            />
            <span className="pdf-static-value">{refBibPercent}</span>
            <span>%</span>
          </label>
        </div>
      </div>
    </div>
  );
};
