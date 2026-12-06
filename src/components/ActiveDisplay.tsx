/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { DiceValue, CommandType } from '../types/controller';
import { DiceFace } from './DiceFace';
import { Activity, Clock } from 'lucide-react';

interface ActiveDisplayProps {
  lastValue: DiceValue | null;
  lastCommandType: CommandType | null;
  lastTimestamp: string | null;
  isRolling: boolean;
  isPoweredOn: boolean;
  simulatedCycleId?: string;
}

export const ActiveDisplay: React.FC<ActiveDisplayProps> = ({
  lastValue,
  lastCommandType,
  lastTimestamp,
  isRolling,
  isPoweredOn,
  simulatedCycleId,
}) => {
  return (
    <section className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-gradient-to-b from-[#1c1c22] via-[#16161a] to-[#121215] p-3 sm:p-3.5 shadow-xl shadow-black/40">
      {/* Top neon highlight indicator */}
      <div
        className={`absolute top-0 left-0 right-0 h-[2px] transition-all duration-300 ${
          isPoweredOn
            ? isRolling
              ? 'bg-[#2BEE34] shadow-[0_0_12px_#2BEE34]'
              : 'bg-gradient-to-r from-transparent via-[#2BEE34]/70 to-transparent'
            : 'bg-neutral-800'
        }`}
      />

      {/* Status Bar */}
      <div className="flex items-center justify-between mb-2 pb-1.5 border-b border-white/[0.06]">
        <div className="flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-neutral-400">
          <Activity
            size={13}
            className={
              isPoweredOn
                ? isRolling
                  ? 'text-[#2BEE34] animate-spin'
                  : 'text-[#2BEE34]'
                : 'text-neutral-600'
            }
          />
          <span className="text-[11px]">Active Readout</span>
        </div>

        <div className="text-[10px] font-mono text-neutral-400 flex items-center gap-1">
          {isPoweredOn ? (
            isRolling ? (
              <span className="text-[#2BEE34] animate-pulse font-semibold">GENERATING RNG...</span>
            ) : lastCommandType ? (
              <span className="text-neutral-300">
                SOURCE: <strong className="text-[#2BEE34]">{lastCommandType}</strong>
              </span>
            ) : (
              <span>READY · AWAITING INPUT</span>
            )
          ) : (
            <span className="text-amber-500/90 font-semibold">STANDBY · POWER OFF</span>
          )}
        </div>
      </div>

      {/* Main HUD Presentation */}
      <div className="flex items-center justify-between gap-3">
        {/* Left: Large Dice Pip Face */}
        <div className="flex flex-col items-center">
          <DiceFace
            value={lastValue}
            size="md"
            isRolling={isRolling}
            isPoweredOn={isPoweredOn}
          />
          <span className="mt-1 text-[9px] font-mono tracking-wider text-neutral-500 uppercase">
            {isPoweredOn ? (lastValue ? `FACE : [${lastValue}]` : 'READY') : 'OFFLINE'}
          </span>
        </div>

        {/* Center: Big Value Readout Number */}
        <div className="flex-1 flex flex-col items-center justify-center text-center">
          <div className="text-[10px] uppercase font-mono text-neutral-400 tracking-wider">
            Last Selected Value
          </div>

          <div
            className={`font-['Chakra_Petch'] font-bold text-4xl sm:text-5xl my-0 tracking-tight transition-all duration-100 tabular-nums ${
              !isPoweredOn
                ? 'text-neutral-700'
                : isRolling
                ? 'text-[#2BEE34] animate-pulse scale-105 drop-shadow-[0_0_12px_#2BEE34]'
                : lastValue
                ? 'text-white drop-shadow-[0_0_16px_rgba(43,238,52,0.45)]'
                : 'text-neutral-500'
            }`}
          >
            {isPoweredOn ? (lastValue !== null ? lastValue : '—') : 'OFF'}
          </div>

          <div className="text-[10px] font-mono text-neutral-400 flex items-center gap-1">
            {lastTimestamp && isPoweredOn ? (
              <>
                <Clock size={11} className="text-neutral-500" />
                <span>{lastTimestamp}</span>
              </>
            ) : (
              <span>{isPoweredOn ? 'Ready for command' : 'Controller Disabled'}</span>
            )}
          </div>
        </div>

        {/* Right: Technical Metadata box */}
        <div className="w-20 sm:w-24 flex flex-col justify-between py-0.5 border-l border-white/[0.06] pl-2.5 text-right font-mono">
          <div>
            <div className="text-[9px] uppercase text-neutral-500">Pipeline</div>
            <div className={`text-[10px] font-semibold ${isPoweredOn ? 'text-[#2BEE34]' : 'text-neutral-600'}`}>
              {isPoweredOn ? 'STANDALONE' : 'OFFLINE'}
            </div>
          </div>

          <div className="my-1">
            <div className="text-[9px] uppercase text-neutral-500">Cycle</div>
            <div className="text-[10px] text-neutral-300 truncate">
              {isPoweredOn && simulatedCycleId ? simulatedCycleId : '---'}
            </div>
          </div>

          <div>
            <div className="text-[9px] uppercase text-neutral-500">Engine</div>
            <div className="text-[9px] text-neutral-400">
              {isPoweredOn ? 'Active' : 'Standby'}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
