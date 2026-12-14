import React, { useMemo } from 'react';
import QRCode from 'qrcode';
import { WordEditableText } from './InlineEditable';

interface ReportQrCodeProps {
  qrUrl: string;
  fileName: string;
}

/**
 * Official DrillBit Page 1 bottom-right bordered QR code + muted serif caption
 * positioned to match the official DrillBit similarity report layout 1:1.
 * Generates a real ISO/IEC 18004 scannable QR code SVG synchronously so print & PDF exports are razor-sharp.
 */
export const ReportQrCode: React.FC<ReportQrCodeProps> = ({ qrUrl, fileName }) => {
  const qrMatrix = useMemo(() => {
    try {
      const qr = QRCode.create(qrUrl, { errorCorrectionLevel: 'M' });
      const size = qr.modules.size;
      const data = qr.modules.data;
      const rects: string[] = [];

      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          if (data[y * size + x]) {
            rects.push(`M${x},${y}h1v1h-1z`);
          }
        }
      }

      return { size, pathD: rects.join('') };
    } catch {
      return { size: 21, pathD: '' };
    }
  }, [qrUrl]);

  return (
    <div
      className="px-4 mt-1 flex items-center justify-end gap-5"
      data-testid="page1-qr-section"
      data-qr-url={qrUrl}
      data-qr-filename={fileName}
    >
      <p className="text-right whitespace-nowrap">
        <WordEditableText
          className="drillbit-qr-caption inline whitespace-nowrap"
          ariaLabel="QR Code Caption"
        >
          A Unique QR Code use to View/Download/Share Pdf File
        </WordEditableText>
      </p>

      <a
        href={qrUrl}
        download={fileName}
        title={`Scan or click to generate ${fileName}`}
        aria-label={`QR Code to download ${fileName}`}
        className="drillbit-qr-box shrink-0 flex items-center justify-center bg-white"
      >
        <svg
          width="102"
          height="102"
          viewBox={`0 0 ${qrMatrix.size} ${qrMatrix.size}`}
          shapeRendering="crispEdges"
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          aria-label={`Scannable QR code for ${fileName}`}
        >
          <rect width={qrMatrix.size} height={qrMatrix.size} fill="#FFFFFF" />
          <path d={qrMatrix.pathD} fill="#595959" />
        </svg>
      </a>
    </div>
  );
};
