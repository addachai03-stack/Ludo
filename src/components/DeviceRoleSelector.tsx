/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Smartphone, Gamepad2 } from 'lucide-react';
import { DeviceRole } from '../types/connection';
import { soundFx } from '../utils/audio';

interface DeviceRoleSelectorProps {
  activeRole: DeviceRole;
  onChangeRole: (role: DeviceRole) => void;
  isPoweredOn: boolean;
}

export const DeviceRoleSelector: React.FC<DeviceRoleSelectorProps> = ({
  activeRole,
  onChangeRole,
  isPoweredOn,
}) => {
  const handleSelectRole = (role: DeviceRole) => {
    if (role === activeRole) return;
    soundFx.playClick();
    onChangeRole(role);
  };

  return (
    <div className="rounded-2xl p-1 bg-[#17171e] border border-white/[0.08] shadow-lg shadow-black/40">
      <div className="flex items-center justify-between px-2 pt-1 pb-1.5 border-b border-white/[0.05] text-[10px] font-mono text-neutral-400">
        <span className="uppercase tracking-wider">Device Mode:</span>
        <span className="text-[#2BEE34] font-semibold">
          {activeRole === 'controller' ? 'SENDER (IPHONE)' : 'LUDO PLAYER (ANDROID)'}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-1.5 pt-1">
        {/* iPhone Controller Option */}
        <button
          type="button"
          onClick={() => handleSelectRole('controller')}
          disabled={!isPoweredOn}
          className={`relative min-h-[46px] rounded-xl flex items-center justify-center gap-2 px-3 py-2 font-['Chakra_Petch'] text-xs font-bold tracking-wider uppercase transition-all duration-150 select-none ${
            !isPoweredOn
              ? 'opacity-50 cursor-not-allowed bg-black/40 text-neutral-600'
              : activeRole === 'controller'
              ? 'bg-gradient-to-r from-[#172b1a] to-[#122214] border-2 border-[#2BEE34] text-[#2BEE34] shadow-[0_0_14px_rgba(43,238,52,0.35)] scale-[0.99]'
              : 'bg-black/40 hover:bg-white/[0.04] border border-white/[0.08] text-neutral-400 hover:text-white'
          }`}
          aria-label="Select iPhone Controller mode"
        >
          <Smartphone
            size={16}
            className={activeRole === 'controller' ? 'text-[#2BEE34]' : 'text-neutral-400'}
          />
          <div className="text-left leading-tight">
            <div>iPhone Controller</div>
            <div className="text-[9px] font-mono text-neutral-500 font-normal">Sender (1–6)</div>
          </div>
        </button>

        {/* Android Receiver Option */}
        <button
          type="button"
          onClick={() => handleSelectRole('receiver')}
          disabled={!isPoweredOn}
          className={`relative min-h-[46px] rounded-xl flex items-center justify-center gap-2 px-3 py-2 font-['Chakra_Petch'] text-xs font-bold tracking-wider uppercase transition-all duration-150 select-none ${
            !isPoweredOn
              ? 'opacity-50 cursor-not-allowed bg-black/40 text-neutral-600'
              : activeRole === 'receiver'
              ? 'bg-gradient-to-r from-[#172b1a] to-[#122214] border-2 border-[#2BEE34] text-[#2BEE34] shadow-[0_0_14px_rgba(43,238,52,0.35)] scale-[0.99]'
              : 'bg-black/40 hover:bg-white/[0.04] border border-white/[0.08] text-neutral-400 hover:text-white'
          }`}
          aria-label="Select Android Receiver mode"
        >
          <Gamepad2
            size={16}
            className={activeRole === 'receiver' ? 'text-[#2BEE34]' : 'text-neutral-400'}
          />
          <div className="text-left leading-tight">
            <div>Android Receiver</div>
            <div className="text-[9px] font-mono text-neutral-500 font-normal">Ludo Player</div>
          </div>
        </button>
      </div>
    </div>
  );
};
