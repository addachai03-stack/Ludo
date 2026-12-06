/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Dices, Sparkles } from 'lucide-react';

interface SimulatorControlsProps {
  onRollRandom: () => void;
  isRolling: boolean;
  isPoweredOn: boolean;
}

export const SimulatorControls: React.FC<SimulatorControlsProps> = ({
  onRollRandom,
  isRolling,
  isPoweredOn,
}) => {
  const isDisabled = !isPoweredOn || isRolling;

  return (
    <section className="space-y-1.5">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-xs font-['Chakra_Petch'] font-semibold tracking-wider uppercase text-neutral-400">
          RNG Simulation Generator
        </h2>
        <span className="text-[10px] font-mono text-neutral-500">
          {isPoweredOn ? 'CRYPTO UNIFORM (1-6)' : 'LOCKED (SYS OFF)'}
        </span>
      </div>

      <div className="grid grid-cols-1">
        <button
          type="button"
          disabled={isDisabled}
          onClick={onRollRandom}
          className={`group relative min-h-[50px] sm:min-h-[54px] w-full rounded-2xl flex items-center justify-between px-4 py-2 transition-all duration-150 select-none touch-manipulation cursor-pointer ${
            isDisabled
              ? 'bg-[#18181c] border border-white/[0.04] text-neutral-600 opacity-50 cursor-not-allowed'
              : 'bg-gradient-to-r from-[#172518] via-[#1b2b1d] to-[#121c13] border border-[#2BEE34]/40 hover:border-[#2BEE34] shadow-[0_0_16px_rgba(43,238,52,0.25)] hover:shadow-[0_0_24px_rgba(43,238,52,0.4)] active:scale-[0.98]'
          }`}
          aria-label="Roll Random Dice Simulator"
        >
          {/* Subtle metallic top highlight */}
          <div className="absolute inset-0 rounded-[inherit] pointer-events-none border-t border-white/20" />

          {/* Left Icon and Label */}
          <div className="flex items-center gap-3">
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center border transition-all ${
                isDisabled
                  ? 'bg-neutral-800 border-neutral-700/50 text-neutral-600'
                  : 'bg-[#2BEE34]/15 border-[#2BEE34]/40 text-[#2BEE34]'
              }`}
            >
              <Dices
                size={18}
                className={isRolling ? 'animate-spin text-[#2BEE34]' : ''}
              />
            </div>

            <div className="text-left">
              <div
                className={`font-['Chakra_Petch'] font-bold text-xs sm:text-sm tracking-wider uppercase ${
                  isDisabled
                    ? 'text-neutral-500'
                    : 'text-white group-hover:text-[#2BEE34] transition-colors'
                }`}
              >
                {isRolling ? 'Generating Random Roll...' : 'Roll Random Dice (1–6)'}
              </div>
              <div className="text-[10px] font-mono text-neutral-400">
                {isPoweredOn ? 'Uniform distribution · Instant cycle' : 'Enable power switch (SYS ON) to roll'}
              </div>
            </div>
          </div>

          {/* Right Action Chip / Indicator */}
          <div
            className={`flex items-center gap-1.5 px-3 py-1 rounded-xl border text-xs font-mono font-semibold uppercase tracking-wider transition-all ${
              isDisabled
                ? 'bg-neutral-800/60 border-neutral-700 text-neutral-600'
                : 'bg-[#2BEE34] text-black border-[#2BEE34] shadow-[0_0_10px_#2BEE34]'
            }`}
          >
            <Sparkles size={11} className={isRolling ? 'animate-pulse' : ''} />
            <span>{isRolling ? 'ROLLING' : 'FIRE RNG'}</span>
          </div>
        </button>
      </div>
    </section>
  );
};
