/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import {
  Activity,
  Check,
  AlertCircle,
  ArrowRight,
  Gamepad2,
  Layers,
  RotateCw,
  ShieldCheck,
  QrCode,
} from 'lucide-react';
import { p2pLink, extractRoomFromUrl } from '../utils/p2pLink';
import { LinkStatusInfo, TestPingResult } from '../types/connection';
import { soundFx } from '../utils/audio';

interface AndroidReceiverLinkProps {
  isPoweredOn: boolean;
  onOpenOverlayGuide?: () => void;
}

export const AndroidReceiverLink: React.FC<AndroidReceiverLinkProps> = ({
  isPoweredOn,
  onOpenOverlayGuide,
}) => {
  const [autoRoomCode, setAutoRoomCode] = useState<string>(() => {
    const urlRoom = extractRoomFromUrl();
    if (urlRoom) {
      try {
        localStorage.setItem('ludo_android_joined_code', urlRoom);
      } catch {
        // Safe fallback
      }
      return urlRoom;
    }
    try {
      return (
        localStorage.getItem('ludo_android_joined_code') ||
        localStorage.getItem('ludo_iphone_controller_code') ||
        'UXME8K'
      );
    } catch {
      return 'UXME8K';
    }
  });

  const [linkInfo, setLinkInfo] = useState<LinkStatusInfo>(p2pLink.getStatus());
  const [isTestingPing, setIsTestingPing] = useState<boolean>(false);
  const [pingResult, setPingResult] = useState<TestPingResult | null>(null);

  useEffect(() => {
    const unsub = p2pLink.onStatusChange((status) => {
      setLinkInfo(status);
    });
    return () => unsub();
  }, []);

  // Automatically join the room from the deep link / saved room on mount or power on
  useEffect(() => {
    if (autoRoomCode && isPoweredOn) {
      try {
        localStorage.setItem('ludo_android_joined_code', autoRoomCode);
      } catch {
        // Safe fallback
      }
      p2pLink.connect(autoRoomCode, 'receiver');
    }
  }, [autoRoomCode, isPoweredOn]);

  const handleReconnect = () => {
    if (!autoRoomCode || !isPoweredOn) return;
    soundFx.playClick();
    setPingResult(null);
    p2pLink.connect(autoRoomCode, 'receiver', true);
  };

  const handleTestConnection = async () => {
    if (!isPoweredOn || isTestingPing || !autoRoomCode) return;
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

  // Determine honest connection status
  const getStatusDisplay = () => {
    if (!isPoweredOn) {
      return {
        label: 'RECEIVER OFF · STANDBY',
        subtext: 'Turn master SYS ON to enable automatic receiver link',
        dotClass: 'bg-neutral-600',
        textColor: 'text-neutral-500',
        isLinked: false,
      };
    }
    if (!autoRoomCode) {
      return {
        label: 'WAITING FOR PAIRING LINK',
        subtext:
          'On iPhone Controller, tap GENERATE & CONNECT and scan the QR code or open the shared link on this Android device.',
        dotClass: 'bg-neutral-500',
        textColor: 'text-neutral-400',
        isLinked: false,
      };
    }
    if (linkInfo.state === 'ERROR') {
      return {
        label: 'CONNECTION ERROR',
        subtext: linkInfo.errorMessage || 'Signaling error. Tap Reconnect to retry.',
        dotClass: 'bg-red-500 animate-pulse',
        textColor: 'text-red-400',
        isLinked: false,
      };
    }
    if (linkInfo.state === 'CONNECTING') {
      return {
        label: `AUTO-JOINING ROOM ${autoRoomCode}...`,
        subtext: `Connecting automatically to room ${autoRoomCode} via WebSocket signaling...`,
        dotClass: 'bg-amber-400 animate-ping',
        textColor: 'text-amber-400',
        isLinked: false,
      };
    }
    if (linkInfo.state === 'CONNECTED' && linkInfo.peerOnline) {
      return {
        label: 'LINKED TO IPHONE CONTROLLER',
        subtext: `Auto-joined room ${linkInfo.roomCode}. Real-time dice & ACK stream active.`,
        dotClass: 'bg-[#2BEE34] shadow-[0_0_10px_#2BEE34]',
        textColor: 'text-[#2BEE34]',
        isLinked: true,
      };
    }
    return {
      label: `AUTO-JOINED ROOM ${autoRoomCode} · WAITING FOR IPHONE`,
      subtext: `Connected to room ${autoRoomCode}. Waiting for iPhone Controller to be online in the same room.`,
      dotClass: 'bg-amber-400/90 animate-pulse',
      textColor: 'text-amber-400',
      isLinked: false,
    };
  };

  const status = getStatusDisplay();

  return (
    <section className="rounded-2xl border border-white/[0.08] bg-gradient-to-b from-[#191922] via-[#141418] to-[#121215] p-3 space-y-2.5 shadow-md shadow-black/40">
      {/* Header bar */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`w-7 h-7 rounded-lg flex items-center justify-center border shrink-0 transition-all ${
              !isPoweredOn
                ? 'bg-neutral-850 border-neutral-800 text-neutral-600'
                : status.isLinked
                ? 'bg-[#2BEE34]/15 border-[#2BEE34]/40 text-[#2BEE34]'
                : linkInfo.state === 'ERROR'
                ? 'bg-red-500/15 border-red-500/40 text-red-400'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-400'
            }`}
          >
            <Gamepad2 size={15} />
          </div>

          <div className="min-w-0">
            <div className="text-xs font-['Chakra_Petch'] font-bold tracking-wider uppercase text-white flex items-center gap-1.5 leading-none">
              <span>Android Receiver Link</span>
              <span className="text-[10px] font-mono text-[#2BEE34]">· Auto-Join</span>
            </div>
            <div className="text-[10px] font-mono flex items-center gap-1.5 mt-0.5">
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${status.dotClass}`} />
              <span
                className={`font-semibold truncate ${status.textColor}`}
                data-testid="receiver-status-label"
              >
                {status.label}
              </span>
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1 shrink-0">
          <a
            href="/download/LudoMasterOverlay.apk"
            download="LudoMasterOverlay.apk"
            className="min-h-[30px] px-2.5 py-1 rounded-lg text-xs font-['Chakra_Petch'] font-bold uppercase tracking-wider bg-[#2BEE34] hover:bg-[#34ff3e] text-black flex items-center gap-1 transition-all active:scale-95 shadow-[0_0_10px_rgba(43,238,52,0.3)]"
            title="Download real installable Android Floating Overlay APK"
          >
            <span>APK</span>
          </a>

          {onOpenOverlayGuide && (
            <button
              type="button"
              onClick={onOpenOverlayGuide}
              className="min-h-[30px] px-2 py-1 rounded-lg text-xs font-mono border border-[#2BEE34]/30 bg-[#162518] hover:bg-[#1f3822] text-[#2BEE34] flex items-center gap-1 transition-all active:scale-95"
              title="OnePlus Floating Overlay Instructions & Companion"
            >
              <Layers size={13} />
              <span>Overlay Guide</span>
            </button>
          )}

          {autoRoomCode && (
            <button
              type="button"
              onClick={handleReconnect}
              disabled={!isPoweredOn}
              className="min-h-[30px] p-1.5 rounded-lg border border-white/10 bg-neutral-800 hover:bg-neutral-750 text-neutral-400 hover:text-white transition-colors"
              title="Reconnect to Room"
            >
              <RotateCw size={12} />
            </button>
          )}

          {autoRoomCode && (
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={!isPoweredOn || isTestingPing}
              className={`min-h-[30px] px-2.5 py-1 rounded-lg text-xs font-['Chakra_Petch'] font-semibold tracking-wider uppercase border flex items-center justify-center gap-1 transition-all ${
                !isPoweredOn
                  ? 'bg-neutral-850 border-neutral-800 text-neutral-600 opacity-60 cursor-not-allowed'
                  : isTestingPing
                  ? 'bg-amber-950/40 border-amber-500/50 text-amber-400'
                  : 'bg-neutral-800 hover:bg-neutral-750 border-white/10 text-neutral-300 active:scale-95'
              }`}
            >
              <Activity size={12} className={isTestingPing ? 'animate-spin' : ''} />
              <span>{isTestingPing ? 'Pinging...' : 'Ping'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Automatic Pairing Status Card (No manual code entry or JOIN button) */}
      <div className="rounded-xl bg-black/50 border border-white/[0.08] p-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {status.isLinked ? (
            <ShieldCheck size={18} className="text-[#2BEE34] shrink-0" />
          ) : (
            <QrCode size={18} className="text-amber-400 shrink-0" />
          )}
          <div className="min-w-0">
            <div className="text-[10px] font-mono uppercase text-neutral-400 tracking-wider">
              {autoRoomCode ? 'Automatic Deep-Link Pairing Active' : 'One-Click Pairing Mode'}
            </div>
            <div className="text-xs font-['Chakra_Petch'] font-bold text-white truncate">
              {autoRoomCode
                ? `Auto-Paired Room: ${autoRoomCode}`
                : 'Open iPhone QR / Share Link to Auto-Connect'}
            </div>
          </div>
        </div>

        {autoRoomCode && (
          <span
            data-testid="receiver-room-badge"
            className={`px-2.5 py-1 rounded-lg font-['Chakra_Petch'] font-bold text-xs tracking-wider border shrink-0 ${
              status.isLinked
                ? 'bg-[#172b1a] border-[#2BEE34]/50 text-[#2BEE34]'
                : 'bg-neutral-900 border-white/10 text-amber-400'
            }`}
          >
            {autoRoomCode}
          </span>
        )}
      </div>

      {/* Connection Error Alert Banner */}
      {linkInfo.errorMessage && (
        <div className="p-2 rounded-xl text-[11px] font-mono bg-red-950/40 border border-red-500/40 text-red-300 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <AlertCircle size={13} className="text-red-400 shrink-0" />
            <span className="truncate">{linkInfo.errorMessage}</span>
          </div>
          {autoRoomCode && (
            <button
              type="button"
              onClick={handleReconnect}
              className="px-2 py-0.5 rounded bg-red-500/20 hover:bg-red-500/30 text-red-200 text-[10px] uppercase shrink-0"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Instructions & Status Callout */}
      <div className="text-[10px] font-mono rounded-xl bg-black/30 border border-white/[0.04] p-2 text-neutral-300">
        <div className="flex items-start gap-1.5">
          <ArrowRight size={13} className="text-[#2BEE34] shrink-0 mt-0.5" />
          <div className="leading-snug">
            <span className="text-neutral-400">STATUS: </span>
            <span>{status.subtext}</span>
          </div>
        </div>
      </div>

      {/* Test Ping Result Banner */}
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
    </section>
  );
};
