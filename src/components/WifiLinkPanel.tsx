/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { Wifi, Radio, RefreshCw, Send, Check, Copy, Activity, ShieldCheck, AlertCircle, Sparkles } from 'lucide-react';
import { p2pLink } from '../utils/p2pLink';
import { DeviceRole, LinkStatusInfo, TestPingResult } from '../types/connection';
import { soundFx } from '../utils/audio';
import { copyTextToClipboard } from '../utils/clipboard';

interface WifiLinkPanelProps {
  isPoweredOn: boolean;
  activeRole: DeviceRole;
  onChangeRole: (role: DeviceRole) => void;
  lastSentDice: { value: number; timestamp: string } | null;
}

export const WifiLinkPanel: React.FC<WifiLinkPanelProps> = ({
  isPoweredOn,
  activeRole,
  onChangeRole,
  lastSentDice,
}) => {
  const [pairingCode, setPairingCode] = useState<string>(() => {
    try {
      return localStorage.getItem('ludo_wifi_pairing_code') || '7429';
    } catch {
      return '7429';
    }
  });

  const [linkInfo, setLinkInfo] = useState<LinkStatusInfo>(p2pLink.getStatus());
  const [isTestingPing, setIsTestingPing] = useState<boolean>(false);
  const [pingResult, setPingResult] = useState<TestPingResult | null>(null);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);

  useEffect(() => {
    const unsub = p2pLink.onStatusChange((status) => {
      setLinkInfo(status);
    });
    return () => unsub();
  }, []);

  // Connect on mount if we have a saved code
  useEffect(() => {
    if (pairingCode && isPoweredOn) {
      p2pLink.connect(pairingCode, activeRole);
    }
  }, [activeRole, isPoweredOn]);

  const handlePair = () => {
    if (!pairingCode.trim()) return;
    soundFx.playClick();
    const cleanCode = pairingCode.trim().toUpperCase();
    try {
      localStorage.setItem('ludo_wifi_pairing_code', cleanCode);
    } catch {
      // Safe
    }
    p2pLink.connect(cleanCode, activeRole);
  };

  const handleGenerateCode = () => {
    soundFx.playClick();
    const newCode = Math.floor(1000 + Math.random() * 9000).toString();
    setPairingCode(newCode);
    try {
      localStorage.setItem('ludo_wifi_pairing_code', newCode);
    } catch {
      // Safe
    }
    if (isPoweredOn) {
      p2pLink.connect(newCode, activeRole);
    }
  };

  const handleCopyCode = async () => {
    soundFx.playClick();
    const success = await copyTextToClipboard(pairingCode);
    if (success) {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  const handleTestConnection = async () => {
    if (!isPoweredOn || isTestingPing) return;
    soundFx.playClick();
    setIsTestingPing(true);
    setPingResult(null);

    const result = await p2pLink.sendTestPing();
    setIsTestingPing(false);
    setPingResult(result);

    if (result.success) {
      soundFx.playLockIn();
    }
  };

  // Determine honest status presentation
  const getStatusBadge = () => {
    if (!isPoweredOn) {
      return {
        label: 'CONTROLLER OFF · STANDBY',
        dotClass: 'bg-neutral-600',
        textColor: 'text-neutral-500',
      };
    }
    if (linkInfo.state === 'CONNECTING') {
      return {
        label: 'JOINING WI-FI ROOM...',
        dotClass: 'bg-amber-400 animate-ping',
        textColor: 'text-amber-400',
      };
    }
    if (linkInfo.state === 'CONNECTED' && linkInfo.peerOnline) {
      return {
        label: `LINKED TO ${linkInfo.peerDeviceName || (activeRole === 'controller' ? 'ONEPLUS ANDROID' : 'IPHONE CONTROLLER')}`,
        dotClass: 'bg-[#2BEE34] shadow-[0_0_8px_#2BEE34]',
        textColor: 'text-[#2BEE34]',
      };
    }
    if (linkInfo.state === 'AWAITING_PEER') {
      return {
        label: activeRole === 'controller' ? 'ROOM READY · WAITING FOR ONEPLUS' : 'ROOM READY · WAITING FOR IPHONE',
        dotClass: 'bg-amber-400/80 animate-pulse',
        textColor: 'text-amber-400',
      };
    }
    return {
      label: 'UNPAIRED · ENTER CODE',
      dotClass: 'bg-neutral-500',
      textColor: 'text-neutral-400',
    };
  };

  const statusBadge = getStatusBadge();

  return (
    <section className="rounded-2xl border border-white/[0.08] bg-gradient-to-b from-[#191922] via-[#141418] to-[#121215] p-3 space-y-2.5 shadow-md shadow-black/40">
      {/* Top Bar: Title & Device Role Switcher */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div
            className={`w-7 h-7 rounded-lg flex items-center justify-center border transition-all ${
              !isPoweredOn
                ? 'bg-neutral-850 border-neutral-800 text-neutral-600'
                : linkInfo.peerOnline
                ? 'bg-[#2BEE34]/15 border-[#2BEE34]/40 text-[#2BEE34]'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-400'
            }`}
          >
            <Wifi size={15} className={linkInfo.state === 'CONNECTING' ? 'animate-pulse' : ''} />
          </div>

          <div>
            <div className="text-xs font-['Chakra_Petch'] font-bold tracking-wider uppercase text-white flex items-center gap-1.5 leading-none">
              <span>Phone-to-Phone Link</span>
              <span className="text-[10px] font-mono text-[#2BEE34]">· Wi-Fi/WebRTC</span>
            </div>
            <div className="text-[10px] font-mono flex items-center gap-1.5 mt-0.5">
              <span className={`w-1.5 h-1.5 rounded-full ${statusBadge.dotClass}`} />
              <span className={`font-semibold ${statusBadge.textColor}`}>
                {statusBadge.label}
              </span>
            </div>
          </div>
        </div>

        {/* Role Switcher (iPhone Controller vs OnePlus Receiver) */}
        <div className="flex items-center p-0.5 rounded-xl bg-black/50 border border-white/[0.06]">
          <button
            type="button"
            onClick={() => {
              soundFx.playClick();
              onChangeRole('controller');
            }}
            className={`px-2 py-1 text-[10px] font-mono font-medium rounded-lg transition-all ${
              activeRole === 'controller'
                ? 'bg-[#1e2e20] text-[#2BEE34] border border-[#2BEE34]/40 shadow-[0_0_8px_rgba(43,238,52,0.25)]'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            iPhone
          </button>
          <button
            type="button"
            onClick={() => {
              soundFx.playClick();
              onChangeRole('receiver');
            }}
            className={`px-2 py-1 text-[10px] font-mono font-medium rounded-lg transition-all ${
              activeRole === 'receiver'
                ? 'bg-[#1e2e20] text-[#2BEE34] border border-[#2BEE34]/40 shadow-[0_0_8px_rgba(43,238,52,0.25)]'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            OnePlus
          </button>
        </div>
      </div>

      {/* Pairing Code & Connection Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
        {/* Pairing Code Input Card */}
        <div className="flex items-center gap-1.5 bg-black/40 border border-white/[0.06] rounded-xl px-2.5 py-1.5">
          <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider shrink-0">
            Pairing Code:
          </span>
          <input
            type="text"
            maxLength={8}
            value={pairingCode}
            onChange={(e) => setPairingCode(e.target.value.toUpperCase())}
            placeholder="e.g. 7429"
            disabled={!isPoweredOn}
            className="w-full bg-transparent text-center font-['Chakra_Petch'] font-bold text-sm tracking-widest text-[#2BEE34] focus:outline-none uppercase"
          />
          <button
            type="button"
            onClick={handleGenerateCode}
            disabled={!isPoweredOn}
            title="Generate random pairing code"
            className="p-1 rounded-lg text-neutral-400 hover:text-white hover:bg-white/5 transition-colors shrink-0"
          >
            <RefreshCw size={12} />
          </button>
          <button
            type="button"
            onClick={handleCopyCode}
            disabled={!isPoweredOn}
            title="Copy pairing code"
            className="p-1 rounded-lg text-neutral-400 hover:text-white hover:bg-white/5 transition-colors shrink-0"
          >
            {copiedCode ? <Check size={12} className="text-[#2BEE34]" /> : <Copy size={12} />}
          </button>
        </div>

        {/* Action Buttons: Connect & Test Connection */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handlePair}
            disabled={!isPoweredOn}
            className={`flex-1 min-h-[34px] px-3 py-1 rounded-xl text-xs font-['Chakra_Petch'] font-semibold tracking-wider uppercase border flex items-center justify-center gap-1.5 transition-all ${
              !isPoweredOn
                ? 'bg-neutral-850 border-neutral-800 text-neutral-600 opacity-60 cursor-not-allowed'
                : 'bg-neutral-800 hover:bg-neutral-750 border-white/10 hover:border-[#2BEE34]/50 text-white active:scale-95'
            }`}
          >
            <Radio size={12} className="text-[#2BEE34]" />
            <span>{linkInfo.state === 'CONNECTED' ? 'Re-Sync' : 'Connect'}</span>
          </button>

          <button
            type="button"
            onClick={handleTestConnection}
            disabled={!isPoweredOn || isTestingPing}
            className={`flex-1 min-h-[34px] px-3 py-1 rounded-xl text-xs font-['Chakra_Petch'] font-semibold tracking-wider uppercase border flex items-center justify-center gap-1.5 transition-all ${
              !isPoweredOn
                ? 'bg-neutral-850 border-neutral-800 text-neutral-600 opacity-60 cursor-not-allowed'
                : isTestingPing
                ? 'bg-amber-950/40 border-amber-500/50 text-amber-400'
                : 'bg-[#18281a] hover:bg-[#1f3322] border-[#2BEE34]/40 hover:border-[#2BEE34] text-[#2BEE34] shadow-[0_0_10px_rgba(43,238,52,0.2)] active:scale-95'
            }`}
          >
            <Activity size={12} className={isTestingPing ? 'animate-spin' : ''} />
            <span>{isTestingPing ? 'Pinging...' : 'Test Ping'}</span>
          </button>
        </div>
      </div>

      {/* Test Ping Result Banner (Truthful Verification) */}
      {pingResult && (
        <div
          className={`p-2 rounded-xl text-[11px] font-mono border flex items-center justify-between ${
            pingResult.success
              ? 'bg-[#162518]/90 border-[#2BEE34]/40 text-[#2BEE34]'
              : 'bg-amber-950/30 border-amber-500/30 text-amber-400'
          }`}
        >
          <div className="flex items-center gap-1.5">
            {pingResult.success ? <Check size={13} /> : <AlertCircle size={13} />}
            <span>{pingResult.message}</span>
          </div>
          {pingResult.success && (
            <span className="font-bold tabular-nums text-xs">
              {pingResult.roundTripMs}ms
            </span>
          )}
        </div>
      )}

      {/* Live Transmit/Receive Feedback Ticker */}
      <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-black/40 border border-white/[0.04] text-[10px] font-mono text-neutral-400">
        <div className="flex items-center gap-1.5">
          <Send size={11} className={linkInfo.peerOnline ? 'text-[#2BEE34]' : 'text-neutral-500'} />
          <span>
            {activeRole === 'controller'
              ? lastSentDice
                ? `Transmitted [${lastSentDice.value}] at ${lastSentDice.timestamp}`
                : 'Ready to transmit numbers 1–6 on tap'
              : 'OnePlus Receiver listening on Wi-Fi room'}
          </span>
        </div>

        <div className="text-neutral-400 font-medium">
          Channel: <span className="text-white">{linkInfo.transport}</span>
        </div>
      </div>
    </section>
  );
};
