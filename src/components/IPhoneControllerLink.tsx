/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import {
  Wifi,
  Copy,
  Check,
  Activity,
  AlertCircle,
  QrCode,
  Send,
  RotateCw,
  Share2,
  Zap,
  Link2,
} from 'lucide-react';
import {
  p2pLink,
  generateUniqueRoomCode,
  getShareableJoinUrl,
  extractRoomFromUrl,
} from '../utils/p2pLink';
import { LinkStatusInfo, TestPingResult, TransmissionStatus } from '../types/connection';
import { soundFx } from '../utils/audio';
import { copyTextToClipboard } from '../utils/clipboard';
import { QRCodeDisplay } from './QRCodeDisplay';

interface IPhoneControllerLinkProps {
  isPoweredOn: boolean;
  lastSentDice: { value: number; timestamp: string } | null;
}

export const IPhoneControllerLink: React.FC<IPhoneControllerLinkProps> = ({
  isPoweredOn,
  lastSentDice: _lastSentDice,
}) => {
  const [pairingCode, setPairingCode] = useState<string>(() => {
    try {
      const fromUrl = extractRoomFromUrl();
      if (fromUrl) return fromUrl;
      return localStorage.getItem('ludo_iphone_controller_code') || 'UXME8K';
    } catch {
      return 'UXME8K';
    }
  });

  const [linkInfo, setLinkInfo] = useState<LinkStatusInfo>(p2pLink.getStatus());
  const [txStatus, setTxStatus] = useState<TransmissionStatus>(p2pLink.getTransmissionStatus());
  const [isTestingPing, setIsTestingPing] = useState<boolean>(false);
  const [pingResult, setPingResult] = useState<TestPingResult | null>(null);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [showQR, setShowQR] = useState<boolean>(true);

  useEffect(() => {
    const unsubStatus = p2pLink.onStatusChange((status) => {
      setLinkInfo(status);
    });
    const unsubTx = p2pLink.onTransmissionStatus((tx) => {
      setTxStatus(tx);
    });

    return () => {
      unsubStatus();
      unsubTx();
    };
  }, []);

  // Connect automatically if a room code already exists in state
  useEffect(() => {
    if (pairingCode && isPoweredOn) {
      p2pLink.connect(pairingCode, 'controller');
    }
  }, [pairingCode, isPoweredOn]);

  const handleGenerateAndConnect = () => {
    if (!isPoweredOn) return;
    soundFx.playClick();
    soundFx.triggerHaptic(25);

    const newCode = generateUniqueRoomCode();
    setPairingCode(newCode);
    setPingResult(null);
    setShowQR(true);

    try {
      localStorage.setItem('ludo_iphone_controller_code', newCode);
    } catch {
      // Safe fallback
    }

    p2pLink.connect(newCode, 'controller', true);
  };

  const shareableUrl = pairingCode ? getShareableJoinUrl(pairingCode) : '';

  const handleCopyDeepLink = async () => {
    if (!shareableUrl) return;
    soundFx.playClick();
    const success = await copyTextToClipboard(shareableUrl);
    if (success) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const handleShareDeepLink = async () => {
    if (!shareableUrl) return;
    soundFx.playClick();
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: 'Ludo Master Controller Pairing Link',
          text: `Open this link on OnePlus Android to auto-join room ${pairingCode}:`,
          url: shareableUrl,
        });
        return;
      } catch {
        // Fallback to copy if share sheet dismissed
      }
    }
    await handleCopyDeepLink();
  };

  const handleReconnect = () => {
    if (!pairingCode || !isPoweredOn) return;
    soundFx.playClick();
    p2pLink.connect(pairingCode, 'controller', true);
  };

  const handleTestConnection = async () => {
    if (!isPoweredOn || isTestingPing || !pairingCode) return;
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

  // Honest connection status presentation
  const getStatusDisplay = () => {
    if (!isPoweredOn) {
      return {
        label: 'CONTROLLER OFF · STANDBY',
        subtext: 'Turn master SYS ON to enable room generation',
        dotClass: 'bg-neutral-600',
        textColor: 'text-neutral-500',
        isLinked: false,
      };
    }
    if (!pairingCode || linkInfo.state === 'IDLE') {
      return {
        label: 'STANDBY · NO ACTIVE ROOM',
        subtext: 'Tap GENERATE & CONNECT below to create a unique room & QR link',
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
        label: `CONNECTING ROOM ${pairingCode}...`,
        subtext: `Opening signaling channel for room ${pairingCode}`,
        dotClass: 'bg-amber-400 animate-ping',
        textColor: 'text-amber-400',
        isLinked: false,
      };
    }
    if (linkInfo.state === 'CONNECTED' && linkInfo.peerOnline) {
      return {
        label: 'LINKED TO ONEPLUS ANDROID',
        subtext: `Server confirmed ${linkInfo.peerDeviceName || 'Android Receiver'} joined room ${pairingCode}`,
        dotClass: 'bg-[#2BEE34] shadow-[0_0_10px_#2BEE34]',
        textColor: 'text-[#2BEE34]',
        isLinked: true,
      };
    }
    return {
      label: `ROOM ${pairingCode} · WAITING FOR ANDROID`,
      subtext: 'Scan QR or open the pairing link on OnePlus Android to auto-join',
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
            <Wifi size={15} className={linkInfo.state === 'CONNECTING' ? 'animate-pulse' : ''} />
          </div>

          <div className="min-w-0">
            <div className="text-xs font-['Chakra_Petch'] font-bold tracking-wider uppercase text-white flex items-center gap-1.5 leading-none">
              <span>iPhone Controller Link</span>
              <span className="text-[10px] font-mono text-[#2BEE34]">· One-Click</span>
            </div>
            <div className="text-[10px] font-mono flex items-center gap-1.5 mt-0.5">
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${status.dotClass}`} />
              <span className={`font-semibold truncate ${status.textColor}`}>
                {status.label}
              </span>
            </div>
          </div>
        </div>

        {/* Utility Controls */}
        {pairingCode && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                soundFx.playClick();
                setShowQR(!showQR);
              }}
              className={`min-h-[30px] px-2 py-1 rounded-lg text-xs font-mono border flex items-center gap-1 transition-all ${
                showQR
                  ? 'bg-[#18281a] border-[#2BEE34]/50 text-[#2BEE34]'
                  : 'bg-neutral-800 hover:bg-neutral-750 border-white/10 text-neutral-300'
              }`}
              title="Toggle QR Code display"
            >
              <QrCode size={13} />
              <span>{showQR ? 'Hide QR' : 'QR'}</span>
            </button>

            <button
              type="button"
              onClick={handleReconnect}
              disabled={!isPoweredOn}
              className="min-h-[30px] p-1.5 rounded-lg border border-white/10 bg-neutral-800 hover:bg-neutral-750 text-neutral-400 hover:text-white transition-colors"
              title="Force Reconnect"
            >
              <RotateCw size={12} />
            </button>

            <button
              type="button"
              onClick={handleTestConnection}
              disabled={!isPoweredOn || isTestingPing}
              className={`min-h-[30px] px-2.5 py-1 rounded-lg text-xs font-['Chakra_Petch'] font-semibold tracking-wider uppercase border flex items-center justify-center gap-1 transition-all ${
                !isPoweredOn
                  ? 'bg-neutral-850 border-neutral-800 text-neutral-600 opacity-60 cursor-not-allowed'
                  : isTestingPing
                  ? 'bg-amber-950/40 border-amber-500/50 text-amber-400'
                  : status.isLinked
                  ? 'bg-[#18281a] hover:bg-[#1f3322] border-[#2BEE34]/50 hover:border-[#2BEE34] text-[#2BEE34] shadow-[0_0_10px_rgba(43,238,52,0.25)] active:scale-95'
                  : 'bg-neutral-800 hover:bg-neutral-750 border-white/10 text-neutral-300 active:scale-95'
              }`}
              title="Verify two-phone connection round-trip latency"
            >
              <Activity size={12} className={isTestingPing ? 'animate-spin' : ''} />
              <span>{isTestingPing ? 'Pinging...' : 'Ping'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Primary One-Click Action: GENERATE & CONNECT */}
      <button
        type="button"
        onClick={handleGenerateAndConnect}
        disabled={!isPoweredOn}
        data-testid="generate-and-connect-btn"
        className={`w-full min-h-[44px] py-2.5 px-4 rounded-xl font-['Chakra_Petch'] font-bold text-xs sm:text-sm uppercase tracking-wider border-2 flex items-center justify-center gap-2 transition-all select-none ${
          !isPoweredOn
            ? 'bg-neutral-900 border-neutral-800 text-neutral-600 cursor-not-allowed opacity-60'
            : 'bg-gradient-to-r from-[#1c3b20] via-[#17301a] to-[#1c3b20] hover:from-[#234a28] hover:to-[#234a28] border-[#2BEE34] text-[#2BEE34] shadow-[0_0_16px_rgba(43,238,52,0.3)] active:scale-[0.99] cursor-pointer'
        }`}
      >
        <Zap size={16} className="text-[#2BEE34]" />
        <span>
          {pairingCode ? `GENERATE & CONNECT NEW ROOM (ACTIVE: ${pairingCode})` : 'GENERATE & CONNECT'}
        </span>
      </button>

      {/* Shareable QR & Deep Link Card (Visible as soon as room is generated) */}
      {pairingCode && (
        <div className="rounded-xl bg-black/50 border border-white/[0.08] p-2.5 space-y-2">
          {showQR && (
            <div className="flex flex-col items-center justify-center py-1 animate-in fade-in zoom-in-95 duration-150">
              <QRCodeDisplay code={pairingCode} size={148} />
            </div>
          )}

          {/* Shareable Deep Link Row */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-mono text-neutral-400">
              <span className="flex items-center gap-1 uppercase tracking-wider">
                <Link2 size={11} className="text-[#2BEE34]" />
                <span>One-Click Android Receiver Deep Link</span>
              </span>
              <span className="text-[#2BEE34] font-bold">ROOM: {pairingCode}</span>
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                readOnly
                value={shareableUrl}
                data-testid="shareable-deep-link"
                onClick={(e) => (e.target as HTMLInputElement).select()}
                className="flex-1 min-w-0 bg-[#111115] border border-white/10 rounded-lg px-2.5 py-1.5 font-mono text-[11px] text-neutral-200 focus:outline-none focus:border-[#2BEE34]"
              />

              <button
                type="button"
                onClick={handleCopyDeepLink}
                data-testid="copy-deep-link-btn"
                className="min-h-[32px] px-2.5 py-1 rounded-lg border border-[#2BEE34]/40 bg-[#172819] hover:bg-[#1f3622] text-[#2BEE34] text-xs font-mono flex items-center gap-1 transition-all active:scale-95 shrink-0"
              >
                {copiedLink ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
              </button>

              <button
                type="button"
                onClick={handleShareDeepLink}
                className="min-h-[32px] px-2.5 py-1 rounded-lg border border-white/10 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-mono flex items-center gap-1 transition-all active:scale-95 shrink-0"
                title="Share pairing link to OnePlus Android"
              >
                <Share2 size={13} />
                <span>Share</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Connection Error Alert Banner */}
      {linkInfo.errorMessage && (
        <div className="p-2 rounded-xl text-[11px] font-mono bg-red-950/40 border border-red-500/40 text-red-300 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <AlertCircle size={13} className="text-red-400 shrink-0" />
            <span className="truncate">{linkInfo.errorMessage}</span>
          </div>
          {pairingCode && (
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

      {/* Honest Transmission & Delivery Verification Status Bar */}
      <div
        className={`p-2 rounded-xl text-[11px] font-mono border flex items-center justify-between transition-colors ${
          txStatus.state === 'ACKNOWLEDGED'
            ? 'bg-[#152518]/90 border-[#2BEE34]/40 text-[#2BEE34]'
            : txStatus.state === 'TRANSMITTING'
            ? 'bg-amber-950/30 border-amber-500/30 text-amber-400 animate-pulse'
            : txStatus.state === 'FAILED'
            ? 'bg-red-950/30 border-red-500/30 text-red-400'
            : 'bg-black/40 border-white/[0.04] text-neutral-400'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {txStatus.state === 'ACKNOWLEDGED' ? (
            <Check size={13} className="text-[#2BEE34] shrink-0" />
          ) : txStatus.state === 'FAILED' ? (
            <AlertCircle size={13} className="text-red-400 shrink-0" />
          ) : (
            <Send
              size={13}
              className={
                txStatus.state === 'TRANSMITTING'
                  ? 'text-amber-400 animate-spin shrink-0'
                  : 'text-neutral-500 shrink-0'
              }
            />
          )}
          <span className="truncate" data-testid="controller-tx-status">
            {txStatus.message}
          </span>
        </div>

        {txStatus.rttMs !== null && txStatus.state === 'ACKNOWLEDGED' && (
          <span className="font-bold tabular-nums text-xs shrink-0 ml-1">
            {txStatus.rttMs}ms ACK
          </span>
        )}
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
              {pingResult.roundTripMs}ms RTT
            </span>
          )}
        </div>
      )}

      {/* Transport & Status Subtext */}
      <div className="flex items-center justify-between text-[10px] font-mono text-neutral-400 pt-0.5">
        <span className="truncate">{status.subtext}</span>
        <span className="text-[#2BEE34] shrink-0 ml-2 font-medium">{linkInfo.transport}</span>
      </div>
    </section>
  );
};
