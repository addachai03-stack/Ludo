/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { CommandRecord } from '../types/controller';
import { History, Trash2, Copy, Check, Terminal } from 'lucide-react';
import { soundFx } from '../utils/audio';
import { copyTextToClipboard } from '../utils/clipboard';

interface CommandHistoryProps {
  history: CommandRecord[];
  onClearHistory: () => void;
  isPoweredOn: boolean;
}

export const CommandHistory: React.FC<CommandHistoryProps> = ({
  history,
  onClearHistory,
  isPoweredOn,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopyLogs = async () => {
    if (history.length === 0 || !isPoweredOn) return;
    soundFx.playClick();

    const formatted = history
      .map(
        (cmd, index) =>
          `[#${index + 1}] ${cmd.displayTime} | Type: ${cmd.type} | Value: ${cmd.value} | Cycle: ${cmd.cycleId} | Latency: ${cmd.latencyMs}ms`
      )
      .join('\n');

    const success = await copyTextToClipboard(formatted);
    if (success) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleClear = () => {
    if (!isPoweredOn || history.length === 0) return;
    soundFx.playClick();
    onClearHistory();
  };

  return (
    <section className="rounded-2xl border border-white/[0.08] bg-gradient-to-b from-[#18181f] to-[#121215] p-3 space-y-2 shadow-md shadow-black/30">
      {/* Header with counter and actions */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <History size={14} className={isPoweredOn ? 'text-[#2BEE34]' : 'text-neutral-500'} />
          <h2 className="text-xs font-['Chakra_Petch'] font-bold tracking-wider uppercase text-white">
            Command History
          </h2>
          <span className="text-[11px] font-mono text-neutral-400">
            ({history.length})
          </span>
        </div>

        {/* Action buttons */}
        <div className="flex items-center gap-1">
          {history.length > 0 && (
            <>
              <button
                type="button"
                disabled={!isPoweredOn}
                onClick={handleCopyLogs}
                className={`min-h-[28px] px-2 py-0.5 text-[10px] font-mono rounded-lg border flex items-center gap-1 transition-all active:scale-95 ${
                  !isPoweredOn
                    ? 'bg-neutral-850 border-neutral-800 text-neutral-600 opacity-60 cursor-not-allowed'
                    : 'border-white/10 bg-neutral-800 hover:bg-neutral-700 text-neutral-300'
                }`}
                title="Copy log to clipboard"
                aria-label="Copy logs"
              >
                {copied ? (
                  <>
                    <Check size={11} className="text-[#2BEE34]" />
                    <span className="text-[#2BEE34]">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy size={11} />
                    <span>Copy</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={!isPoweredOn}
                onClick={handleClear}
                className={`min-h-[28px] px-2 py-0.5 text-[10px] font-mono rounded-lg border flex items-center gap-1 transition-all active:scale-95 ${
                  !isPoweredOn
                    ? 'bg-neutral-850 border-neutral-800 text-neutral-600 opacity-60 cursor-not-allowed'
                    : 'border-red-500/20 bg-red-950/20 hover:bg-red-950/40 text-red-300'
                }`}
                title="Clear all recorded commands"
                aria-label="Clear history"
              >
                <Trash2 size={11} />
                <span>Clear</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* History Log Container */}
      <div className="max-h-[140px] sm:max-h-[180px] overflow-y-auto space-y-1.5 pr-1 font-mono text-xs overscroll-contain">
        {history.length === 0 ? (
          <div className="py-4 flex flex-col items-center justify-center text-center text-neutral-500 space-y-0.5">
            <Terminal size={18} className="text-neutral-600 mb-0.5" />
            <p className="text-[11px] text-neutral-400">No simulated commands logged yet.</p>
            <p className="text-[10px] text-neutral-600">
              {isPoweredOn ? 'Tap buttons 1–6 or Fire RNG to log commands.' : 'Power on controller (SYS ON) to begin.'}
            </p>
          </div>
        ) : (
          history.map((cmd) => (
            <div
              key={cmd.id}
              className="flex items-center justify-between p-2 rounded-xl bg-black/40 border border-white/[0.04] hover:border-white/[0.08] transition-colors"
            >
              {/* Left: Type and Value */}
              <div className="flex items-center gap-2">
                <span
                  className={`w-6 h-6 rounded-lg flex items-center justify-center font-['Chakra_Petch'] font-bold text-sm border ${
                    cmd.type === 'RANDOM'
                      ? 'bg-[#1b2b1d] border-[#2BEE34]/40 text-[#2BEE34]'
                      : 'bg-[#22222a] border-white/10 text-white'
                  }`}
                >
                  {cmd.value}
                </span>

                <div>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`text-[10px] font-bold tracking-wider uppercase ${
                        cmd.type === 'RANDOM' ? 'text-[#2BEE34]' : 'text-neutral-300'
                      }`}
                    >
                      {cmd.type}
                    </span>
                    <span className="text-[10px] text-neutral-500 font-normal">
                      · {cmd.cycleId}
                    </span>
                  </div>
                  <div className="text-[9px] text-neutral-500">
                    LOCAL SIMULATION
                  </div>
                </div>
              </div>

              {/* Right: Timestamp */}
              <div className="text-right">
                <div className="text-[10px] text-neutral-400 font-mono">
                  {cmd.displayTime}
                </div>
                <div className="text-[9px] text-neutral-600">
                  {cmd.latencyMs}ms
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
};
