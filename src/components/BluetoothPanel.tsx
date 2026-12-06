/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { Bluetooth, RefreshCw, ShieldAlert, Cpu, ChevronDown, ChevronUp, Radio } from 'lucide-react';
import { bluetoothService, BluetoothScanResult } from '../utils/bluetooth';
import { BluetoothStatus, BluetoothDeviceInfo } from '../types/controller';

interface BluetoothPanelProps {
  isPoweredOn: boolean;
}

export const BluetoothPanel: React.FC<BluetoothPanelProps> = ({ isPoweredOn }) => {
  const [status, setStatus] = useState<BluetoothStatus>('DISCONNECTED');
  const [device, setDevice] = useState<BluetoothDeviceInfo | null>(null);
  const [envInfo, setEnvInfo] = useState<{ isSupported: boolean; isSafariIOS: boolean; reason: string }>({
    isSupported: false,
    isSafariIOS: false,
    reason: '',
  });
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [isDetailsOpen, setIsDetailsOpen] = useState<boolean>(false);

  useEffect(() => {
    const env = bluetoothService.detectEnvironment();
    setEnvInfo(env);
    setStatus(bluetoothService.getStatus());
    setDevice(bluetoothService.getConnectedDevice());
    setStatusMessage(env.reason);
  }, []);

  const handleScanHardware = async () => {
    if (!isPoweredOn) {
      setStatusMessage('Power on controller (SYS ON) before scanning.');
      return;
    }

    if (!envInfo.isSupported) {
      setStatusMessage(
        envInfo.isSafariIOS
          ? 'Notice: Web Bluetooth API is disabled by Apple in Safari iOS. Controller operates in Standalone Mode.'
          : 'Web Bluetooth API is not supported on this browser.'
      );
      return;
    }

    setIsScanning(true);
    setStatus('SCANNING');
    setStatusMessage('Opening system Bluetooth device dialog...');

    const result: BluetoothScanResult = await bluetoothService.requestDevice();
    setIsScanning(false);
    setStatus(bluetoothService.getStatus());
    setDevice(result.device || null);
    setStatusMessage(result.message);
  };

  const handleDisconnect = () => {
    bluetoothService.disconnect();
    setDevice(null);
    setStatus(envInfo.isSupported ? 'DISCONNECTED' : 'UNSUPPORTED');
    setStatusMessage('Hardware interface disconnected. System idle.');
  };

  // Determine truthful, honest status label and dot color
  const getStatusDisplay = () => {
    if (!isPoweredOn) {
      return {
        label: 'CONTROLLER STANDBY · LINK OFF',
        dotClass: 'bg-neutral-600',
        textColor: 'text-neutral-500',
      };
    }
    if (isScanning) {
      return {
        label: 'SCANNING FOR HARDWARE...',
        dotClass: 'bg-amber-400 animate-ping',
        textColor: 'text-amber-400',
      };
    }
    if (!envInfo.isSupported) {
      return {
        label: envInfo.isSafariIOS ? 'UNSUPPORTED IN SAFARI iOS' : 'API NOT SUPPORTED',
        dotClass: 'bg-neutral-500',
        textColor: 'text-neutral-400',
      };
    }
    if (device?.connected) {
      return {
        label: `CONNECTED: ${device.name || 'PERIPHERAL'}`,
        dotClass: 'bg-[#2BEE34]',
        textColor: 'text-[#2BEE34]',
      };
    }
    return {
      label: 'DISCONNECTED (STANDALONE)',
      dotClass: 'bg-amber-400/70',
      textColor: 'text-neutral-300',
    };
  };

  const statusDisplay = getStatusDisplay();

  return (
    <section className="rounded-2xl border border-white/[0.08] bg-gradient-to-b from-[#181820] to-[#121216] p-3 space-y-2 shadow-md shadow-black/30">
      {/* Header bar */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div
            className={`w-7 h-7 rounded-lg flex items-center justify-center border transition-colors ${
              !isPoweredOn
                ? 'bg-neutral-850 border-neutral-800 text-neutral-600'
                : status === 'SCANNING'
                ? 'bg-amber-500/10 border-amber-500/40 text-amber-400'
                : envInfo.isSupported
                ? 'bg-[#2BEE34]/10 border-[#2BEE34]/30 text-[#2BEE34]'
                : 'bg-neutral-800 border-neutral-700 text-neutral-400'
            }`}
          >
            <Bluetooth size={15} className={isScanning ? 'animate-pulse' : ''} />
          </div>

          <div>
            <div className="text-xs font-['Chakra_Petch'] font-bold tracking-wider uppercase text-white flex items-center gap-1.5">
              <span>Hardware Link</span>
              <span className="text-[10px] font-mono text-neutral-500">· Bluetooth</span>
            </div>

            <div className="text-[10px] font-mono flex items-center gap-1.5">
              <span className={`w-1.5 h-1.5 rounded-full ${statusDisplay.dotClass}`} />
              <span className={`font-semibold ${statusDisplay.textColor}`}>
                {statusDisplay.label}
              </span>
            </div>
          </div>
        </div>

        {/* Scan / Disconnect Button */}
        <div className="flex items-center gap-1.5">
          {device?.connected ? (
            <button
              type="button"
              onClick={handleDisconnect}
              disabled={!isPoweredOn}
              className="px-2.5 py-1 text-[11px] font-mono rounded-lg border border-neutral-700 bg-neutral-850 hover:bg-neutral-800 text-neutral-300 transition-colors"
            >
              Disconnect
            </button>
          ) : (
            <button
              type="button"
              disabled={!isPoweredOn || isScanning}
              onClick={handleScanHardware}
              className={`min-h-[32px] px-2.5 py-1 text-[11px] font-['Chakra_Petch'] font-semibold rounded-xl border flex items-center gap-1 transition-all ${
                !isPoweredOn
                  ? 'bg-neutral-850 border-neutral-800 text-neutral-600 opacity-60 cursor-not-allowed'
                  : isScanning
                  ? 'bg-amber-950/40 border-amber-500/50 text-amber-400'
                  : 'bg-neutral-800 hover:bg-neutral-750 border-white/10 hover:border-[#2BEE34]/40 text-neutral-200 active:scale-95'
              }`}
              title="Query browser Bluetooth interface"
            >
              <RefreshCw size={11} className={isScanning ? 'animate-spin text-amber-400' : ''} />
              <span>{isScanning ? 'Scanning...' : 'Scan Hardware'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsDetailsOpen(!isDetailsOpen)}
            className="p-1 rounded-lg text-neutral-500 hover:text-neutral-300 transition-colors"
            aria-label="Toggle Bluetooth status details"
          >
            {isDetailsOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
        </div>
      </div>

      {/* Honest Status Notice Banner */}
      <div className="text-[11px] font-mono rounded-xl bg-black/40 border border-white/[0.04] p-2 text-neutral-300">
        <div className="flex items-start gap-1.5">
          <Cpu size={13} className="text-[#2BEE34] shrink-0 mt-0.5" />
          <div className="leading-snug">
            <span className="text-neutral-500 text-[10px]">TELEMETRY: </span>
            <span className="text-[10px] text-neutral-300">
              {statusMessage || 'Standalone mode. All dice commands execute 100% locally.'}
            </span>
          </div>
        </div>
      </div>

      {/* Expandable Architecture & Integrity Disclosure */}
      {isDetailsOpen && (
        <div className="pt-1 space-y-1.5 border-t border-white/[0.06] text-[10px] text-neutral-400 font-sans">
          <div className="flex items-start gap-2 bg-[#121216] p-2 rounded-xl border border-white/[0.04]">
            <Radio size={13} className="text-[#2BEE34] shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <strong className="text-neutral-200 uppercase tracking-wider font-['Chakra_Petch']">
                Honest Independent Operation
              </strong>
              <p className="leading-relaxed text-neutral-400">
                This controller does not claim or fabricate any connection to Ludo King. It operates completely independently as a tactical dice roller and keypad.
              </p>
              {envInfo.isSafariIOS && (
                <p className="text-amber-400/90 leading-relaxed pt-0.5">
                  Apple Safari iOS restriction: The Web Bluetooth API is not enabled in WebKit on iOS devices.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
