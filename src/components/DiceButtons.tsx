/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { DiceValue } from '../types/controller';
import { DiceFace } from './DiceFace';

interface DiceButtonsProps {
  onSelectValue: (val: DiceValue) => void;
  selectedValue: DiceValue | null;
  isPoweredOn: boolean;
  disabled?: boolean;
}

export const DiceButtons: React.FC<DiceButtonsProps> = ({
  onSelectValue,
  selectedValue,
  isPoweredOn,
  disabled = false,
}) => {
  const diceValues: DiceValue[] = [1, 2, 3, 4, 5, 6];

  return (
    <section className="space-y-1.5">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-xs font-['Chakra_Petch'] font-semibold tracking-wider uppercase text-neutral-400">
          Manual Number Selection
        </h2>
        <span className="text-[10px] font-mono text-neutral-500">
          {isPoweredOn ? 'TACTILE 6-KEY ARRAY' : 'LOCKED (SYS OFF)'}
        </span>
      </div>

      {/* Grid of 6 large ergonomic buttons */}
      <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
        {diceValues.map((val) => {
          const isSelected = isPoweredOn && selectedValue === val;
          const isDisabled = !isPoweredOn || disabled;

          return (
            <button
              type="button"
              key={val}
              disabled={isDisabled}
              onClick={() => onSelectValue(val)}
              className={`group relative min-h-[58px] sm:min-h-[66px] rounded-2xl flex flex-col items-center justify-center p-2 transition-all duration-150 select-none touch-manipulation cursor-pointer ${
                isDisabled
                  ? 'bg-[#18181c] border border-white/[0.04] text-neutral-600 opacity-50 cursor-not-allowed'
                  : isSelected
                  ? 'bg-gradient-to-b from-[#1e2e20] to-[#121c13] border-2 border-[#2BEE34] shadow-[0_0_16px_rgba(43,238,52,0.4)] scale-[0.98]'
                  : 'bg-gradient-to-b from-[#202026] via-[#18181e] to-[#131317] border border-white/[0.1] hover:border-[#2BEE34]/50 active:scale-[0.94] active:border-[#2BEE34] hover:shadow-[0_0_12px_rgba(43,238,52,0.2)]'
              }`}
              aria-label={`Select dice value ${val}`}
            >
              {/* Inner metallic bevel shine */}
              <div className="absolute inset-0 rounded-[inherit] pointer-events-none border-t border-white/[0.12] group-hover:border-white/[0.2]" />

              {/* Number and Mini Pip Face */}
              <div className="flex items-center justify-between w-full px-1.5">
                {/* Large Number */}
                <span
                  className={`font-['Chakra_Petch'] font-bold text-2xl sm:text-3xl leading-none transition-colors ${
                    isDisabled
                      ? 'text-neutral-600'
                      : isSelected
                      ? 'text-[#2BEE34] drop-shadow-[0_0_8px_#2BEE34]'
                      : 'text-white group-hover:text-[#2BEE34]'
                  }`}
                >
                  {val}
                </span>

                {/* Mini Dice Face indicator */}
                <DiceFace
                  value={val}
                  size="sm"
                  isPoweredOn={isPoweredOn}
                  className={isSelected ? 'border-[#2BEE34]/50' : ''}
                />
              </div>

              {/* Tactical bottom accent bar */}
              <div
                className={`mt-1.5 w-full h-[2.5px] rounded-full transition-all duration-200 ${
                  isDisabled
                    ? 'bg-neutral-800'
                    : isSelected
                    ? 'bg-[#2BEE34] shadow-[0_0_8px_#2BEE34]'
                    : 'bg-neutral-700/50 group-hover:bg-[#2BEE34]/60'
                }`}
              />
            </button>
          );
        })}
      </div>
    </section>
  );
};
