/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { DiceValue, CommandType } from '../types/controller';
import { DiceFace } from './DiceFace';
import { Radio, Clock, Smartphone, Zap, Activity } from 'lucide-react';
import { DicePacket } from '../types/connection';

interface ReceivedNumberDisplayProps {
  receivedDice: DicePacket | null;
  receivedHistory: DicePacket[];
  isPoweredOn: boolean;
  onClearHistory: () => void;
}

export const ReceivedNumberDisplay: React.FC<ReceivedNumberDisplayProps> = ({
  receivedDice,
  receivedHistory,
  isPoweredOn,
  onClearHistory,
}) => {
  return (
    <div className="space-y-3">
      {/* Primary Big Display Card */}
      <section className="relative overflow-hidden rounded-3xl border-2 border-[#2BEE34]/40 bg-gradient-to-b from-[#1b251d] via-[#141b15] to-[#101411] p-4 sm:p-5 shadow-[0_0_30px_rgba(43,238,52,0.15)] text-center">
        {/* Glowing Top Moss Accent */}
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-transparent via-[#2BEE34] to-transparent shadow-[0_0_12px_#2BEE34]" />

        <div className="flex items-center justify-between mb-3 text-xs font-mono text-neutral-400 border-b border-white/[0.08] pb-2">
          <div className="flex items-center gap-1.5 text-[#2BEE34]">
            <Radio size={14} className="animate-pulse" />
            <span className="font-semibold uppercase tracking-wider">OnePlus Receiver Display</span>
          </div>

          <div className="flex items-center gap-1 text-[11px]">
            <Smartphone size={12} className="text-neutral-500" />
            <span>Target: OnePlus Android</span>
          </div>
        </div>

        {/* Central Received Number & Dice Face presentation */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-8 my-2">
          {/* Glowing Large Dice Face */}
          <div className="flex flex-col items-center">
            <DiceFace
              value={receivedDice?.value || null}
              size="lg"
              isPoweredOn={isPoweredOn}
              className="border-2 border-[#2BEE34]/50 shadow-[0_0_20px_rgba(43,238,52,0.3)]"
            />
            <span className="mt-2 text-[10px] font-mono tracking-widest text-[#2BEE34] uppercase">
              {receivedDice ? `PIP FACE [${receivedDice.value}]` : 'AWAITING TRANSMISSION'}
            </span>
          </div>

          {/* Huge Number Readout */}
          <div className="flex flex-col items-center">
            <div className="text-[11px] uppercase font-mono text-neutral-400 tracking-wider">
              Received Dice Value
            </div>

            <div
              className={`font-['Chakra_Petch'] font-bold text-6xl sm:text-7xl my-0.5 tracking-tight tabular-nums transition-all ${
                receivedDice
                  ? 'text-white drop-shadow-[0_0_20px_rgba(43,238,52,0.7)] animate-in zoom-in-95 duration-150'
                  : 'text-neutral-600'
              }`}
            >
              {receivedDice ? receivedDice.value : '—'}
            </div>

            <div className="text-xs font-mono text-neutral-300 flex items-center gap-1.5 mt-0.5">
              {receivedDice ? (
                <>
                  <Clock size={12} className="text-[#2BEE34]" />
                  <span>
                    {new Date(receivedDice.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                  <span className="text-neutral-500">·</span>
                  <span className="text-[#2BEE34] font-semibold">{receivedDice.mode}</span>
                </>
              ) : (
                <span className="text-neutral-500">Waiting for iPhone controller selection</span>
              )}
            </div>
          </div>
        </div>

        {/* Signal metadata footer */}
        <div className="mt-3 pt-2.5 border-t border-white/[0.06] flex items-center justify-between text-[11px] font-mono text-neutral-400">
          <div className="flex items-center gap-1">
            <Zap size={13} className="text-[#2BEE34]" />
            <span>Source: <strong className="text-white">{receivedDice?.sourceDevice || 'iPhone Controller'}</strong></span>
          </div>
          <div>
            Cycle: <strong className="text-[#2BEE34]">{receivedDice?.cycleId || 'SYS-IDLE'}</strong>
          </div>
        </div>
      </section>

      {/* Receiver Incoming Log */}
      <section className="rounded-2xl border border-white/[0.08] bg-gradient-to-b from-[#181820] to-[#121215] p-3 space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Activity size={14} className="text-[#2BEE34]" />
            <h3 className="text-xs font-['Chakra_Petch'] font-bold tracking-wider uppercase text-white">
              Incoming Stream Log ({receivedHistory.length})
            </h3>
          </div>

          {receivedHistory.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="text-[10px] font-mono text-red-400 hover:text-red-300 px-2 py-0.5 rounded border border-red-500/20 bg-red-950/20"
            >
              Clear Log
            </button>
          )}
        </div>

        <div className="max-h-[160px] overflow-y-auto space-y-1.5 pr-1 font-mono text-xs">
          {receivedHistory.length === 0 ? (
            <div className="py-4 text-center text-neutral-500 text-xs">
              No numbers received yet. Tap any button (1–6) on the paired iPhone to test!
            </div>
          ) : (
            receivedHistory.map((packet, idx) => (
              <div
                key={`${packet.timestamp}-${idx}`}
                className="flex items-center justify-between p-2 rounded-xl bg-black/40 border border-white/[0.04]"
              >
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-lg bg-[#1a281c] border border-[#2BEE34]/40 text-[#2BEE34] font-['Chakra_Petch'] font-bold text-sm flex items-center justify-center">
                    {packet.value}
                  </span>
                  <div>
                    <div className="text-[10px] text-white font-bold">
                      {packet.mode} SELECTION
                    </div>
                    <div className="text-[9px] text-neutral-500">
                      Via Wi-Fi / WebRTC P2P
                    </div>
                  </div>
                </div>

                <div className="text-right text-[10px] text-neutral-400">
                  {new Date(packet.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
