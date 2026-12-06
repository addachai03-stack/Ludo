/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { getShareableJoinUrl } from '../utils/p2pLink';

interface QRCodeDisplayProps {
  code: string;
  size?: number;
}

export const QRCodeDisplay: React.FC<QRCodeDisplayProps> = ({ code, size = 160 }) => {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    if (!code) return;

    const pairUrl = getShareableJoinUrl(code);

    QRCode.toDataURL(pairUrl, {
      width: size,
      margin: 1,
      color: {
        dark: '#2BEE34', // Luminous moss
        light: '#141414', // Silver base
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        setDataUrl(url);
      })
      .catch(() => {
        setDataUrl('');
      });
  }, [code, size]);

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className="flex items-center justify-center rounded-2xl bg-black/40 border border-white/10 text-neutral-500 font-mono text-xs"
      >
        Generating QR...
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center p-2.5 rounded-2xl bg-[#141414] border-2 border-[#2BEE34]/40 shadow-[0_0_20px_rgba(43,238,52,0.2)]">
      <img
        src={dataUrl}
        alt={`Scan to auto-join room ${code}`}
        className="rounded-xl select-none pointer-events-none"
        style={{ width: size, height: size }}
      />
      <div className="mt-1.5 text-[10px] font-mono text-neutral-300 text-center">
        Scan with OnePlus Camera to Auto-Join
      </div>
    </div>
  );
};
