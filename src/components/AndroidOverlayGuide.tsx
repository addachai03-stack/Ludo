/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  Layers,
  X,
  Check,
  Download,
  ShieldAlert,
  Sparkles,
  Copy,
  Smartphone,
} from 'lucide-react';
import { copyTextToClipboard } from '../utils/clipboard';

interface AndroidOverlayGuideProps {
  isOpen: boolean;
  onClose: () => void;
  onToggleCompactMode: () => void;
  isCompactMode: boolean;
}

export const AndroidOverlayGuide: React.FC<AndroidOverlayGuideProps> = ({
  isOpen,
  onClose,
  onToggleCompactMode,
  isCompactMode,
}) => {
  const [activeTab, setActiveTab] = useState<'native' | 'flexible'>('native');
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);

  if (!isOpen) return null;

  const apkDownloadUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin.replace(/^https:\/\/ais-dev-/, 'https://ais-pre-')}/download/LudoMasterOverlay.apk`
      : '/download/LudoMasterOverlay.apk';

  const handleCopyApkUrl = async () => {
    const success = await copyTextToClipboard(apkDownloadUrl);
    if (success) {
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-150">
      <div className="relative w-full max-w-lg max-h-[90vh] flex flex-col rounded-3xl bg-[#181820] border-2 border-[#2BEE34]/40 shadow-2xl overflow-hidden text-neutral-200">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-white/[0.08] bg-[#141418]">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#2BEE34]/15 border border-[#2BEE34]/40 flex items-center justify-center text-[#2BEE34]">
              <Layers size={18} />
            </div>
            <div>
              <h2 className="font-['Chakra_Petch'] font-bold text-sm sm:text-base text-white uppercase tracking-wider">
                OnePlus Floating Dice Overlay
              </h2>
              <p className="text-[10px] font-mono text-neutral-400">
                Native Android APK (SYSTEM_ALERT_WINDOW) · Room UXME8K Ready
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl border border-white/10 text-neutral-400 hover:text-white hover:bg-white/5 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Direct APK Download CTA */}
        <div className="p-3.5 bg-gradient-to-r from-[#172b1b] to-[#122015] border-b border-[#2BEE34]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <Smartphone size={18} className="text-[#2BEE34] shrink-0" />
            <div>
              <div className="text-xs font-['Chakra_Petch'] font-bold text-white uppercase">
                Install Native Android Floating Bubble APK
              </div>
              <div className="text-[10px] font-mono text-neutral-300">
                Draws above Ludo King via Foreground Service & SYSTEM_ALERT_WINDOW
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <a
              href="/download/LudoMasterOverlay.apk"
              download="LudoMasterOverlay.apk"
              className="px-3.5 py-2 rounded-xl bg-[#2BEE34] hover:bg-[#34ff3e] text-black font-['Chakra_Petch'] font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-95 shadow-[0_0_12px_rgba(43,238,52,0.4)]"
            >
              <Download size={14} />
              <span>Download APK</span>
            </a>

            <button
              type="button"
              onClick={handleCopyApkUrl}
              className="p-2 rounded-xl border border-white/15 bg-black/40 hover:bg-black/60 text-neutral-200 text-xs font-mono flex items-center gap-1"
              title="Copy APK Download Link"
            >
              {copiedUrl ? <Check size={14} className="text-[#2BEE34]" /> : <Copy size={14} />}
            </button>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="grid grid-cols-2 p-1.5 bg-[#121216] border-b border-white/[0.06] text-xs font-['Chakra_Petch'] font-semibold uppercase">
          <button
            type="button"
            onClick={() => setActiveTab('native')}
            className={`py-2 px-3 rounded-xl transition-all ${
              activeTab === 'native'
                ? 'bg-[#1b2b1d] text-[#2BEE34] border border-[#2BEE34]/40 shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            1. Native APK Setup (Recommended)
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('flexible')}
            className={`py-2 px-3 rounded-xl transition-all ${
              activeTab === 'flexible'
                ? 'bg-[#1b2b1d] text-[#2BEE34] border border-[#2BEE34]/40 shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            2. OxygenOS Floating Window
          </button>
        </div>

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 font-sans text-xs leading-relaxed">
          {activeTab === 'native' ? (
            <div className="space-y-3">
              <div className="p-3 rounded-2xl bg-black/40 border border-white/[0.06] space-y-2">
                <span className="font-['Chakra_Petch'] font-bold uppercase text-xs text-[#2BEE34] block">
                  Step-by-Step Installation on OnePlus Android:
                </span>

                <ol className="list-decimal list-inside space-y-1.5 text-neutral-300">
                  <li>
                    <strong className="text-white">Download APK:</strong> Tap{' '}
                    <strong className="text-[#2BEE34]">Download APK</strong> above on your OnePlus phone to download{' '}
                    <code className="text-white font-mono">LudoMasterOverlay.apk</code>.
                  </li>
                  <li>
                    <strong className="text-white">Install Package:</strong> Tap the downloaded file in Chrome notifications. If prompted by Play Protect or Unknown Sources, tap{' '}
                    <strong className="text-white">&quot;Allow from this source&quot;</strong> and{' '}
                    <strong className="text-[#2BEE34]">&quot;Install anyway&quot;</strong>.
                  </li>
                  <li>
                    <strong className="text-white">Grant Overlay Permission:</strong> Open{' '}
                    <strong className="text-white">Ludo Master Overlay</strong> and tap{' '}
                    <strong className="text-[#2BEE34]">&quot;1. GRANT OVERLAY PERMISSION&quot;</strong>. Enable{' '}
                    <strong className="text-white">&quot;Display over other apps&quot;</strong> for Ludo Master Overlay.
                  </li>
                  <li>
                    <strong className="text-white">Start Floating Bubble:</strong> Room{' '}
                    <code className="text-[#2BEE34] font-mono">UXME8K</code> is pre-filled (or enter your room code) and tap{' '}
                    <strong className="text-[#2BEE34]">&quot;2. LAUNCH FLOATING DICE BUBBLE&quot;</strong>.
                  </li>
                  <li>
                    <strong className="text-white">Open Ludo King:</strong> The floating dice bubble stays visible above Ludo King!
                    <ul className="list-disc list-inside pl-4 pt-1 space-y-0.5 text-neutral-400 text-[11px]">
                      <li>Tap the floating bubble to <strong>Expand</strong> (shows large dice number, pips, room status, Minimize &amp; Close buttons).</li>
                      <li>Tap again (or tap <strong>—</strong>) to <strong>Collapse</strong> into a compact badge.</li>
                      <li>Drag anywhere on the screen to reposition above Ludo King.</li>
                    </ul>
                  </li>
                </ol>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="p-3 rounded-2xl bg-black/40 border border-white/[0.06] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-['Chakra_Petch'] font-bold text-xs uppercase text-[#2BEE34]">
                    Alternative: OnePlus OxygenOS Flexible Window
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onToggleCompactMode();
                      onClose();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[#2BEE34]/20 border border-[#2BEE34]/50 text-[#2BEE34] font-['Chakra_Petch'] font-bold text-[10px] uppercase flex items-center gap-1"
                  >
                    <Sparkles size={11} />
                    <span>{isCompactMode ? 'Exit Web Bubble' : 'Preview Web Bubble'}</span>
                  </button>
                </div>

                <p className="text-neutral-300 text-[11px]">
                  You can also float Chrome itself on OnePlus by opening Recent Apps &gt; tapping the 3 dots on Chrome &gt; selecting <strong>Floating Window</strong>.
                </p>
              </div>

              <div className="p-2.5 rounded-xl bg-amber-950/20 border border-amber-500/20 text-amber-300 text-[11px] flex items-start gap-2">
                <ShieldAlert size={15} className="shrink-0 mt-0.5 text-amber-400" />
                <span>
                  Note: Only the installed Native Android APK (<code className="font-mono">LudoMasterOverlay.apk</code>) has true OS-level <code className="font-mono">SYSTEM_ALERT_WINDOW</code> permission to draw a standalone floating bubble outside Chrome.
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-3 border-t border-white/[0.08] bg-[#141418] flex items-center justify-between">
          <span className="text-[10px] font-mono text-neutral-400">
            Ludo Master Overlay v1.4.0 · Signed Android APK
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl border border-white/10 bg-neutral-800 hover:bg-neutral-700 text-white font-['Chakra_Petch'] text-xs font-semibold uppercase tracking-wider"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
