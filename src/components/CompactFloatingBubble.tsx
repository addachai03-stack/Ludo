/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef } from 'react';
import { DicePacket, LinkStatusInfo } from '../types/connection';
import { DiceFace } from './DiceFace';
import { Move, Maximize2, Radio } from 'lucide-react';

interface CompactFloatingBubbleProps {
  receivedDice: DicePacket | null;
  linkInfo: LinkStatusInfo;
  onExitCompactMode: () => void;
  isPoweredOn: boolean;
}

export const CompactFloatingBubble: React.FC<CompactFloatingBubbleProps> = ({
  receivedDice,
  linkInfo,
  onExitCompactMode,
  isPoweredOn,
}) => {
  const [position, setPosition] = useState<{ x: number; y: number }>({ x: 20, y: 80 });
  const isDraggingRef = useRef(false);
  const dragStartRef = useRef<{ startX: number; startY: number; initialX: number; initialY: number }>({
    startX: 0,
    startY: 0,
    initialX: 0,
    initialY: 0,
  });

  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    isDraggingRef.current = true;
    dragStartRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      initialX: position.x,
      initialY: position.y,
    };
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isDraggingRef.current) return;
    const touch = e.touches[0];
    const deltaX = touch.clientX - dragStartRef.current.startX;
    const deltaY = touch.clientY - dragStartRef.current.startY;

    const nextX = Math.max(8, Math.min(window.innerWidth - 170, dragStartRef.current.initialX + deltaX));
    const nextY = Math.max(8, Math.min(window.innerHeight - 200, dragStartRef.current.initialY + deltaY));

    setPosition({ x: nextX, y: nextY });
  };

  const handleTouchEnd = () => {
    isDraggingRef.current = false;
  };

  return (
    <div
      style={{
        position: 'fixed',
        left: `${position.x}px`,
        top: `${position.y}px`,
        zIndex: 9999,
      }}
      className="touch-none select-none w-40 sm:w-44 rounded-3xl bg-[#141418]/95 border-2 border-[#2BEE34] shadow-[0_10px_35px_rgba(0,0,0,0.8),0_0_20px_rgba(43,238,52,0.35)] backdrop-blur-md overflow-hidden animate-in zoom-in-95 duration-150"
    >
      {/* Drag Bar & Controls */}
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="px-2.5 py-1.5 bg-black/60 border-b border-white/[0.08] flex items-center justify-between cursor-move"
      >
        <div className="flex items-center gap-1.5 text-[9px] font-mono text-neutral-300">
          <Move size={11} className="text-[#2BEE34]" />
          <span>DRAG OVERLAY</span>
        </div>

        <button
          type="button"
          onClick={onExitCompactMode}
          className="p-1 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 transition-colors"
          title="Exit floating bubble mode"
        >
          <Maximize2 size={12} />
        </button>
      </div>

      {/* Main Dice Readout */}
      <div className="p-3 flex flex-col items-center justify-center text-center">
        <div className="flex items-center gap-1 text-[9px] font-mono text-neutral-400 uppercase tracking-wider mb-1">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              linkInfo.peerOnline
                ? 'bg-[#2BEE34] shadow-[0_0_6px_#2BEE34]'
                : 'bg-amber-400 animate-pulse'
            }`}
          />
          <span>{linkInfo.peerOnline ? 'LIVE SYNC' : 'WAITING'}</span>
        </div>

        {/* Dice Face & Number */}
        <div className="my-1 flex items-center justify-center gap-3">
          <DiceFace
            value={receivedDice?.value || null}
            size="md"
            isPoweredOn={isPoweredOn}
            className="border border-[#2BEE34]/50 shadow-[0_0_12px_rgba(43,238,52,0.3)]"
          />

          <div
            className={`font-['Chakra_Petch'] font-bold text-4xl sm:text-5xl tabular-nums ${
              receivedDice
                ? 'text-white drop-shadow-[0_0_12px_#2BEE34]'
                : 'text-neutral-600'
            }`}
          >
            {receivedDice ? receivedDice.value : '—'}
          </div>
        </div>

        {/* Timestamp */}
        <div className="mt-1 text-[9px] font-mono text-neutral-400 flex items-center gap-1">
          <Radio size={10} className="text-[#2BEE34]" />
          <span>
            {receivedDice
              ? new Date(receivedDice.timestamp).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })
              : 'Room: ' + (linkInfo.roomCode || '---')}
          </span>
        </div>
      </div>
    </div>
  );
};
