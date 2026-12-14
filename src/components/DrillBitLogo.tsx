import React from 'react';

interface DrillBitLogoProps {
  className?: string;
}

/**
 * Official DrillBit centered logo & wordmark using the exact official DrillBit image asset
 * for identical icon geometry, wordmark typography, and spacing on Pages 1 and 2.
 */
export const DrillBitLogo: React.FC<DrillBitLogoProps> = ({ className = '' }) => {
  return (
    <div
      className={`inline-flex items-center justify-center select-none ${className}`}
      aria-label="DrillBit"
    >
      <img
        src="/assets/aistudio/image_4118fb1f.png"
        alt="DrillBit"
        width={142}
        height={48}
        className="block h-[48px] w-auto object-contain"
        draggable={false}
      />
    </div>
  );
};
