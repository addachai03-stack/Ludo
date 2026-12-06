/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Natural Classic Ivory 3D Ludo Dice Component
 */

import React from 'react';
import { DiceValue } from '../types/controller';

interface DiceFaceProps {
  value: DiceValue | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  isRolling?: boolean;
  isPoweredOn?: boolean;
  className?: string;
}

export const DiceFace: React.FC<DiceFaceProps> = ({
  value,
  size = 'md',
  isRolling = false,
  isPoweredOn = true,
  className = '',
}) => {
  const sizeClasses = {
    sm: 'w-8 h-8 rounded-lg p-1.5',
    md: 'w-12 h-12 rounded-xl p-2',
    lg: 'w-16 h-16 rounded-2xl p-2.5',
    xl: 'w-20 h-20 rounded-2xl p-3',
  }[size];

  const dotSizes = {
    sm: 'w-1.5 h-1.5',
    md: 'w-2 h-2',
    lg: 'w-2.5 h-2.5',
    xl: 'w-3 h-3',
  }[size];

  // Standard 3x3 dice pip positions
  const getPips = (val: DiceValue): boolean[][] => {
    switch (val) {
      case 1:
        return [
          [false, false, false],
          [false, true, false],
          [false, false, false],
        ];
      case 2:
        return [
          [false, false, true],
          [false, false, false],
          [true, false, false],
        ];
      case 3:
        return [
          [false, false, true],
          [false, true, false],
          [true, false, false],
        ];
      case 4:
        return [
          [true, false, true],
          [false, false, false],
          [true, false, true],
        ];
      case 5:
        return [
          [true, false, true],
          [false, true, false],
          [true, false, true],
        ];
      case 6:
        return [
          [true, false, true],
          [true, false, true],
          [true, false, true],
        ];
      default:
        return [
          [false, false, false],
          [false, false, false],
          [false, false, false],
        ];
    }
  };

  const pips = value ? getPips(value) : null;
  const isCrimsonPip = value === 1 || value === 6;

  return (
    <div
      className={`relative flex items-center justify-center transition-transform duration-150 select-none ${sizeClasses} ${
        isPoweredOn
          ? 'bg-gradient-to-b from-[#FFFFFF] to-[#F3EDE0] border-2 border-[#D6CBB5] shadow-[0_4px_10px_rgba(30,41,59,0.16),inset_0_1px_0_rgba(255,255,255,0.9)]'
          : 'bg-[#E5E0D5] border-2 border-[#CFC6B4] opacity-60'
      } ${isRolling ? 'scale-105 rotate-6 border-amber-500' : ''} ${className}`}
    >
      {pips && isPoweredOn ? (
        <div className="grid grid-cols-3 grid-rows-3 w-full h-full gap-0.5 items-center justify-items-center">
          {pips.map((row, rIdx) =>
            row.map((hasPip, cIdx) => (
              <div
                key={`${rIdx}-${cIdx}`}
                className="flex items-center justify-center w-full h-full"
              >
                {hasPip ? (
                  <span
                    className={`rounded-full transition-transform ${dotSizes} ${
                      isCrimsonPip ? 'bg-[#DC2626]' : 'bg-[#1E293B]'
                    } shadow-inner ${isRolling ? 'scale-90' : 'scale-100'}`}
                  />
                ) : (
                  <span className="w-0.5 h-0.5 rounded-full bg-transparent" />
                )}
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="flex items-center justify-center text-slate-400 font-mono text-[10px] font-semibold uppercase">
          {isPoweredOn ? '—' : 'OFF'}
        </div>
      )}
    </div>
  );
};
