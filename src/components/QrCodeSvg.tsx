import React, {useMemo} from 'react';
import {buildQrMatrix} from '../utils/qrSvg';

interface QrCodeSvgProps {
  value: string;
  size?: number;
}

export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({value, size = 176}) => {
  const matrix = useMemo(() => buildQrMatrix(value), [value]);
  const n = matrix.length;

  return (
    <div className="inline-flex items-center justify-center rounded-xl bg-white p-3">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${n} ${n}`}
        shapeRendering="crispEdges"
        aria-label="Profile QR Code"
      >
        <rect width={n} height={n} fill="#FFFFFF" />
        {matrix.map((row, r) =>
          row.map((cell, c) =>
            cell ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#121318" /> : null
          )
        )}
      </svg>
    </div>
  );
};
