/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Power, Volume2, VolumeX, Smartphone, Monitor } from 'lucide-react';
import { soundFx } from '../utils/audio';

interface HeaderProps {
  isPoweredOn: boolean;
  onTogglePower: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  isDesktopPreview: boolean;
  onToggleDesktopPreview: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  isPoweredOn,
  onTogglePower,
  soundEnabled,
  onToggleSound,
  isDesktopPreview,
  onToggleDesktopPreview,
}) => {
  return (
    <header className="relative z-20 flex items-center justify-between px-3.5 py-2.5 border-b border-white/[0.08] bg-[#141414]/95 backdrop-blur-md shrink-0">
      {/* Brand title */}
      <div className="flex items-center gap-2">
        <div
          className={`w-2.5 h-2.5 rounded-full transition-all duration-300 ${
            isPoweredOn
              ? 'bg-[#2BEE34] shadow-[0_0_8px_#2BEE34,0_0_16px_rgba(43,238,52,0.8)]'
              : 'bg-neutral-600'
          }`}
          aria-hidden="true"
        />
        <div>
          <h1 className="font-['Chakra_Petch'] text-sm sm:text-base font-bold tracking-wider text-white uppercase flex items-center gap-1.5 leading-none">
            <span>Ludo Master</span>
            <span className="text-[#2BEE34] font-semibold">Controller</span>
          </h1>
          <p className="text-[9px] text-neutral-400 font-mono tracking-tight mt-0.5">
            {isPoweredOn ? 'TACTICAL SIMULATOR · ONLINE' : 'SYSTEM STANDBY · OFFLINE'}
          </p>
        </div>
      </div>

      {/* Control Actions */}
      <div className="flex items-center gap-1.5">
        {/* Desktop / Mobile frame toggle for desktop view */}
        <button
          type="button"
          onClick={onToggleDesktopPreview}
          className="hidden md:flex min-w-[34px] min-h-[34px] items-center justify-center rounded-lg bg-neutral-800/80 border border-white/10 text-neutral-400 hover:text-neutral-200 transition-colors"
          title={isDesktopPreview ? 'Switch to Fluid Width View' : 'Switch to iPhone 13 Frame View'}
          aria-label="Toggle layout mode"
        >
          {isDesktopPreview ? <Monitor size={15} /> : <Smartphone size={15} />}
        </button>

        {/* Audio Mute/Unmute */}
        <button
          type="button"
          onClick={() => {
            soundFx.playClick();
            onToggleSound();
          }}
          className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl border transition-all active:scale-95 ${
            soundEnabled
              ? 'bg-neutral-800/90 border-white/10 text-[#2BEE34]'
              : 'bg-neutral-900 border-white/5 text-neutral-500'
          }`}
          title={soundEnabled ? 'Mute sound effects' : 'Unmute sound effects'}
          aria-label={soundEnabled ? 'Mute audio' : 'Unmute audio'}
        >
          {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
        </button>

        {/* Master Power Toggle Button */}
        <button
          type="button"
          onClick={onTogglePower}
          className={`min-h-[36px] px-2.5 py-1 rounded-xl flex items-center gap-1.5 border font-['Chakra_Petch'] text-xs font-semibold uppercase tracking-wider transition-all duration-200 active:scale-95 ${
            isPoweredOn
              ? 'bg-[#18281a] border-[#2BEE34]/60 text-[#2BEE34] shadow-[0_0_12px_rgba(43,238,52,0.3)]'
              : 'bg-neutral-850 border-neutral-700/60 text-neutral-400 hover:border-neutral-500'
          }`}
          aria-label={`Turn controller ${isPoweredOn ? 'OFF' : 'ON'}`}
        >
          <Power
            size={14}
            className={`transition-colors ${
              isPoweredOn ? 'text-[#2BEE34]' : 'text-neutral-500'
            }`}
          />
          <span>{isPoweredOn ? 'SYS ON' : 'SYS OFF'}</span>
        </button>
      </div>
    </header>
  );
};
