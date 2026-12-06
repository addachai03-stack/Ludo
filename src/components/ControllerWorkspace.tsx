/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * PRIVATE JOMY CONTROLLER WORKSPACE (SILVER #141414 & LUMINOUS MOSS #2BEE34 THEME)
 * Preserves all existing iPhone Controller, OnePlus Android Receiver, P2P Pairing,
 * Bluetooth, and Floating Bubble features, upgraded with Colour-Wise Sandbox Dice
 * Configuration (RED, GREEN, YELLOW, BLUE -> RANDOM or 1..6) and real-time sync.
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { DiceValue, CommandRecord, CommandType } from '../types/controller';
import { DeviceRole, DicePacket, LinkStatusInfo } from '../types/connection';
import { soundFx } from '../utils/audio';
import { p2pLink, extractRoomFromUrl } from '../utils/p2pLink';
import { Header } from './Header';
import { ActiveDisplay } from './ActiveDisplay';
import { DiceButtons } from './DiceButtons';
import { SimulatorControls } from './SimulatorControls';
import { CommandHistory } from './CommandHistory';
import { BluetoothPanel } from './BluetoothPanel';
import { DeviceRoleSelector } from './DeviceRoleSelector';
import { IPhoneControllerLink } from './IPhoneControllerLink';
import { AndroidReceiverLink } from './AndroidReceiverLink';
import { ReceivedNumberDisplay } from './ReceivedNumberDisplay';
import { CompactFloatingBubble } from './CompactFloatingBubble';
import { AndroidOverlayGuide } from './AndroidOverlayGuide';
import {
  ShieldCheck,
  Sliders,
  Dices,
  RefreshCw,
  Lock,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';

const STORAGE_KEY_HISTORY = 'ludo_master_controller_history_v1';
const STORAGE_KEY_RECV_HISTORY = 'ludo_master_received_history_v1';
const STORAGE_KEY_SOUND = 'ludo_master_controller_sound_v1';
const STORAGE_KEY_ROLE = 'ludo_master_device_role_v1';
const STORAGE_KEY_COMPACT = 'ludo_master_compact_overlay_v1';

export type LudoColorKey = 'RED' | 'GREEN' | 'YELLOW' | 'BLUE';
export type SandboxDicePref = 'RANDOM' | 1 | 2 | 3 | 4 | 5 | 6;

const ALL_COLORS: LudoColorKey[] = ['RED', 'GREEN', 'YELLOW', 'BLUE'];

const COLOR_STYLES: Record<
  LudoColorKey,
  {
    label: string;
    bg: string;
    border: string;
    text: string;
    badgeBg: string;
  }
> = {
  RED: {
    label: 'RED',
    bg: 'bg-red-500/10',
    border: 'border-red-500/40',
    text: 'text-red-300',
    badgeBg: 'bg-red-600 text-white',
  },
  GREEN: {
    label: 'GREEN',
    bg: 'bg-[#2BEE34]/10',
    border: 'border-[#2BEE34]/40',
    text: 'text-[#2BEE34]',
    badgeBg: 'bg-[#2BEE34] text-black',
  },
  YELLOW: {
    label: 'YELLOW',
    bg: 'bg-amber-400/10',
    border: 'border-amber-400/40',
    text: 'text-amber-200',
    badgeBg: 'bg-amber-400 text-black',
  },
  BLUE: {
    label: 'BLUE',
    bg: 'bg-blue-500/10',
    border: 'border-blue-500/40',
    text: 'text-blue-300',
    badgeBg: 'bg-blue-600 text-white',
  },
};

function generateCycleId(): string {
  const chars = '0123456789ABCDEF';
  let result = 'CYC-';
  for (let i = 0; i < 4; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

function getFormattedTimes(): { iso: string; display: string } {
  const now = new Date();
  const iso = now.toISOString();
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const seconds = String(now.getSeconds()).padStart(2, '0');
  const ms = String(now.getMilliseconds()).padStart(3, '0').slice(0, 2);
  return {
    iso,
    display: `${hours}:${minutes}:${seconds}.${ms}`,
  };
}

interface ControllerWorkspaceProps {
  defaultRoomCode?: string;
  controllerId?: string;
  authToken?: string | null;
  assignedColors?: LudoColorKey[];
}

export const ControllerWorkspace: React.FC<ControllerWorkspaceProps> = ({
  defaultRoomCode,
  controllerId,
  authToken,
  assignedColors,
}) => {
  const [deviceRole, setDeviceRole] = useState<DeviceRole>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const urlRole = params.get('role');
      if (urlRole === 'receiver' || urlRole === 'controller') {
        return urlRole;
      }
      if (extractRoomFromUrl()) {
        return 'receiver';
      }
      try {
        const saved = localStorage.getItem(STORAGE_KEY_ROLE);
        if (saved === 'controller' || saved === 'receiver') return saved;
      } catch {
        // Safe fallback
      }
    }
    return 'controller';
  });

  // Screen switcher inside the iPhone Controller Panel: 'DECK' vs 'COLOR_CONFIG'
  const [controllerScreen, setControllerScreen] = useState<'DECK' | 'COLOR_CONFIG'>('DECK');

  const [isPoweredOn, setIsPoweredOn] = useState<boolean>(true);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_SOUND);
      return saved !== null ? JSON.parse(saved) : true;
    } catch {
      return true;
    }
  });

  const [isCompactMode, setIsCompactMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_COMPACT);
      return saved !== null ? JSON.parse(saved) : false;
    } catch {
      return false;
    }
  });

  const [isDesktopPreview, setIsDesktopPreview] = useState<boolean>(true);
  const [lastValue, setLastValue] = useState<DiceValue | null>(6);
  const [lastCommandType, setLastCommandType] = useState<CommandType | null>('MANUAL');
  const [lastTimestamp, setLastTimestamp] = useState<string | null>(() => {
    return getFormattedTimes().display;
  });
  const [simulatedCycleId, setSimulatedCycleId] = useState<string>(() => generateCycleId());
  const [isRolling, setIsRolling] = useState<boolean>(false);
  const [showOverlayGuide, setShowOverlayGuide] = useState<boolean>(false);
  const [targetColor, setTargetColor] = useState<'AUTO' | LudoColorKey>('AUTO');

  const [lastSentDice, setLastSentDice] = useState<{ value: number; timestamp: string } | null>(
    null
  );
  const [linkStatus, setLinkStatus] = useState<LinkStatusInfo>(p2pLink.getStatus());

  // Colour-Wise Sandbox Dice Configuration (RED, GREEN, YELLOW, BLUE -> RANDOM or 1..6)
  const [colorDicePrefs, setColorDicePrefs] = useState<Record<LudoColorKey, SandboxDicePref>>({
    RED: 'RANDOM',
    GREEN: 'RANDOM',
    YELLOW: 'RANDOM',
    BLUE: 'RANDOM',
  });
  const [colorSlotMeta, setColorSlotMeta] = useState<
    Record<
      LudoColorKey,
      {
        playerName: string | null;
        controllerEnabled: boolean;
      }
    >
  >({
    RED: { playerName: null, controllerEnabled: true },
    GREEN: { playerName: null, controllerEnabled: true },
    YELLOW: { playerName: null, controllerEnabled: true },
    BLUE: { playerName: null, controllerEnabled: true },
  });
  const [roomIsPublicCompetitive, setRoomIsPublicCompetitive] = useState<boolean>(false);
  const [savingColorPref, setSavingColorPref] = useState<LudoColorKey | 'ALL' | null>(null);
  const [colorSyncToast, setColorSyncToast] = useState<string | null>(null);

  const [history, setHistory] = useState<CommandRecord[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_HISTORY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Safe fallback
    }
    return [];
  });

  const [receivedDice, setReceivedDice] = useState<DicePacket | null>(null);
  const [receivedHistory, setReceivedHistory] = useState<DicePacket[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_RECV_HISTORY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Safe fallback
    }
    return [];
  });

  const rollIntervalRef = useRef<number | null>(null);

  const activeRoomCode = (
    linkStatus.roomCode ||
    defaultRoomCode ||
    localStorage.getItem('ludo_iphone_controller_code') ||
    'UXME8K'
  )
    .trim()
    .toUpperCase();

  const getEffectiveToken = useCallback(() => {
    return (
      authToken ||
      localStorage.getItem('ludo_jomy_super_admin_token') ||
      localStorage.getItem('ludo_customer_portal_token') ||
      null
    );
  }, [authToken]);

  const fetchRoomColorConfig = useCallback(
    async (codeToFetch?: string) => {
      const code = (codeToFetch || activeRoomCode || 'UXME8K').trim().toUpperCase();
      if (code.length < 4) return;
      try {
        const token = getEffectiveToken();
        const headers: Record<string, string> = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        const res = await fetch(`/api/colors/${encodeURIComponent(code)}`, { headers });
        if (!res.ok) return;
        const data = await res.json();
        if (data?.colorPreferences) {
          setColorDicePrefs({
            RED: data.colorPreferences.RED ?? 'RANDOM',
            GREEN: data.colorPreferences.GREEN ?? 'RANDOM',
            YELLOW: data.colorPreferences.YELLOW ?? 'RANDOM',
            BLUE: data.colorPreferences.BLUE ?? 'RANDOM',
          });
        }
        if (data?.colorAssignments) {
          const nextMeta: Record<LudoColorKey, { playerName: string | null; controllerEnabled: boolean }> = {
            RED: { playerName: null, controllerEnabled: true },
            GREEN: { playerName: null, controllerEnabled: true },
            YELLOW: { playerName: null, controllerEnabled: true },
            BLUE: { playerName: null, controllerEnabled: true },
          };
          for (const c of ALL_COLORS) {
            const slot = data.colorAssignments[c];
            if (slot) {
              nextMeta[c] = {
                playerName: slot.assignedPlayerName || null,
                controllerEnabled: slot.controllerEnabled !== false,
              };
            }
          }
          setColorSlotMeta(nextMeta);
        }
        if (typeof data?.isPublicCompetitive === 'boolean') {
          setRoomIsPublicCompetitive(data.isPublicCompetitive);
        }
      } catch {
        // Silent fallback
      }
    },
    [activeRoomCode, getEffectiveToken]
  );

  useEffect(() => {
    fetchRoomColorConfig(activeRoomCode);
  }, [activeRoomCode, fetchRoomColorConfig]);

  // Real-time WebSocket subscription for colour-wise dice preference changes
  useEffect(() => {
    const token = getEffectiveToken();
    if (!token) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'PORTAL_SUBSCRIBE', token }));
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'PLATFORM_SYNC_EVENT' || msg.type === 'PORTAL_SYNC') {
          if (!msg.roomCode || msg.roomCode === activeRoomCode) {
            fetchRoomColorConfig(activeRoomCode);
          }
        }
      } catch {
        // ignore
      }
    };
    return () => {
      ws.close();
    };
  }, [activeRoomCode, getEffectiveToken, fetchRoomColorConfig]);

  const handleUpdateColorDicePref = async (color: LudoColorKey, pref: SandboxDicePref) => {
    const prevPrefs = { ...colorDicePrefs };
    const nextPrefs = { ...colorDicePrefs, [color]: pref };
    setColorDicePrefs(nextPrefs);
    soundFx.playClick();
    soundFx.triggerHaptic(20);

    const token = getEffectiveToken();
    if (!token) {
      setColorSyncToast(
        `Set ${color} → ${pref === 'RANDOM' ? 'RANDOM' : `FIXED ${pref}`} (Sign in to persist)`
      );
      setTimeout(() => setColorSyncToast(null), 2400);
      return;
    }

    setSavingColorPref(color);
    try {
      const res = await fetch(`/api/colors/${encodeURIComponent(activeRoomCode)}/preferences`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          preferences: { [color]: pref },
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setColorDicePrefs(prevPrefs);
        setColorSyncToast(errData.error || `Not authorized to update ${color}`);
      } else {
        const data = await res.json();
        if (data?.colorPreferences) {
          setColorDicePrefs(data.colorPreferences);
        }
        setColorSyncToast(
          `${color} dice preference saved: ${pref === 'RANDOM' ? 'RANDOM (1–6)' : `FIXED ${pref}`}`
        );
      }
    } catch {
      setColorDicePrefs(prevPrefs);
      setColorSyncToast('Network error saving dice preference');
    } finally {
      setSavingColorPref(null);
      setTimeout(() => setColorSyncToast(null), 2400);
    }
  };

  const handleResetAllColorsToRandom = async () => {
    const resetMap: Record<LudoColorKey, SandboxDicePref> = {
      RED: 'RANDOM',
      GREEN: 'RANDOM',
      YELLOW: 'RANDOM',
      BLUE: 'RANDOM',
    };
    setColorDicePrefs(resetMap);
    soundFx.playClick();
    soundFx.triggerHaptic(30);

    const token = getEffectiveToken();
    if (!token) return;

    setSavingColorPref('ALL');
    try {
      const res = await fetch(`/api/colors/${encodeURIComponent(activeRoomCode)}/preferences`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          preferences: resetMap,
        }),
      });
      if (res.ok) {
        setColorSyncToast('All 4 colours reset to server-authoritative RANDOM');
      }
    } catch {
      // ignore
    } finally {
      setSavingColorPref(null);
      setTimeout(() => setColorSyncToast(null), 2400);
    }
  };

  useEffect(() => {
    if (defaultRoomCode) {
      try {
        localStorage.setItem('ludo_iphone_controller_code', defaultRoomCode.toUpperCase());
      } catch {
        // Ignore
      }
    }
  }, [defaultRoomCode]);

  useEffect(() => {
    if (assignedColors && assignedColors.length === 1 && targetColor === 'AUTO') {
      setTargetColor(assignedColors[0]);
    }
  }, [assignedColors, targetColor]);

  useEffect(() => {
    p2pLink.setControllerContext(
      controllerId,
      targetColor === 'AUTO' ? null : targetColor
    );
  }, [controllerId, targetColor]);

  useEffect(() => {
    soundFx.setMuted(!soundEnabled);
    try {
      localStorage.setItem(STORAGE_KEY_SOUND, JSON.stringify(soundEnabled));
    } catch {
      // Safe fallback
    }
  }, [soundEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_ROLE, deviceRole);
    } catch {
      // Safe fallback
    }
  }, [deviceRole]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_COMPACT, JSON.stringify(isCompactMode));
    } catch {
      // Safe fallback
    }
  }, [isCompactMode]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_HISTORY, JSON.stringify(history.slice(0, 40)));
    } catch {
      // Safe fallback
    }
  }, [history]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_RECV_HISTORY, JSON.stringify(receivedHistory.slice(0, 40)));
    } catch {
      // Safe fallback
    }
  }, [receivedHistory]);

  useEffect(() => {
    const unsubStatus = p2pLink.onStatusChange((status) => {
      setLinkStatus(status);
    });

    const unsubDice = p2pLink.onDicePacket((packet) => {
      soundFx.playLockIn();
      soundFx.triggerHaptic([35, 25, 50]);
      setReceivedDice(packet);
      setReceivedHistory((prev) => {
        if (prev.some((e) => e.msgId === packet.msgId)) return prev;
        return [packet, ...prev].slice(0, 40);
      });
    });

    return () => {
      unsubStatus();
      unsubDice();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (rollIntervalRef.current) {
        clearInterval(rollIntervalRef.current);
      }
    };
  }, []);

  const handleTogglePower = () => {
    soundFx.playPowerToggle(!isPoweredOn);
    soundFx.triggerHaptic(40);
    setIsPoweredOn((prev) => !prev);
  };

  const handleToggleSound = () => {
    const nextState = !soundEnabled;
    soundFx.setMuted(!nextState);
    if (nextState) {
      soundFx.playClick();
    }
    setSoundEnabled(nextState);
  };

  const notifyControllerBackendIfAuthenticated = async (
    val: DiceValue,
    origin: CommandType,
    msgId?: string,
    overrideColor?: LudoColorKey | null
  ) => {
    const token = getEffectiveToken();
    if (!controllerId || !token) return;
    try {
      await fetch(`/api/controllers/${encodeURIComponent(controllerId)}/command`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          diceValue: val,
          origin,
          roomCode: activeRoomCode,
          color: overrideColor || (targetColor === 'AUTO' ? undefined : targetColor),
          clientMsgId: msgId || p2pLink.getLastMsgId(),
          deviceId: p2pLink.getDeviceId(),
        }),
      });
    } catch {
      // WebSocket p2pLink already handles primary transmission
    }
  };

  const handleSelectValue = (val: DiceValue) => {
    if (!isPoweredOn || isRolling) return;

    soundFx.playClick();
    soundFx.triggerHaptic(30);

    const { iso, display } = getFormattedTimes();
    const newCycleId = generateCycleId();

    setLastValue(val);
    setLastCommandType('MANUAL');
    setLastTimestamp(display);
    setSimulatedCycleId(newCycleId);

    const newRecord: CommandRecord = {
      id: `${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      value: val,
      type: 'MANUAL',
      timestamp: iso,
      displayTime: display,
      cycleId: newCycleId,
      latencyMs: 2,
    };

    setHistory((prev) => [newRecord, ...prev].slice(0, 40));

    p2pLink.sendDiceNumber(val, 'MANUAL', newCycleId);
    notifyControllerBackendIfAuthenticated(val, 'MANUAL', p2pLink.getLastMsgId());
    setLastSentDice({ value: val, timestamp: display });

    setTimeout(() => {
      soundFx.playLockIn();
    }, 60);
  };

  const handleFireColorConfiguredRoll = (color: LudoColorKey) => {
    if (!isPoweredOn || isRolling) return;
    const pref = colorDicePrefs[color];
    const resolvedVal: DiceValue =
      pref === 'RANDOM' || roomIsPublicCompetitive
        ? ((Math.floor(Math.random() * 6) + 1) as DiceValue)
        : (pref as DiceValue);
    const origin: CommandType = pref === 'RANDOM' || roomIsPublicCompetitive ? 'RANDOM' : 'MANUAL';

    setTargetColor(color);
    p2pLink.setControllerContext(controllerId, color);

    soundFx.playLockIn();
    soundFx.triggerHaptic([30, 20, 40]);

    const { iso, display } = getFormattedTimes();
    const newCycleId = generateCycleId();

    setLastValue(resolvedVal);
    setLastCommandType(origin);
    setLastTimestamp(display);
    setSimulatedCycleId(newCycleId);

    const newRecord: CommandRecord = {
      id: `${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      value: resolvedVal,
      type: origin,
      timestamp: iso,
      displayTime: display,
      cycleId: newCycleId,
      latencyMs: 2,
    };

    setHistory((prev) => [newRecord, ...prev].slice(0, 40));
    p2pLink.sendDiceNumber(resolvedVal, origin, newCycleId);
    notifyControllerBackendIfAuthenticated(resolvedVal, origin, p2pLink.getLastMsgId(), color);
    setLastSentDice({ value: resolvedVal, timestamp: display });
    setColorSyncToast(
      `Sent ${color} → Dice ${resolvedVal} (${pref === 'RANDOM' ? 'RANDOM' : `CONFIG ${pref}`})`
    );
    setTimeout(() => setColorSyncToast(null), 2200);
  };

  const handleRandomRoll = () => {
    if (!isPoweredOn || isRolling) return;

    const activeColorPref =
      targetColor !== 'AUTO' && !roomIsPublicCompetitive ? colorDicePrefs[targetColor] : 'RANDOM';

    setIsRolling(true);
    soundFx.triggerHaptic([20, 30, 20]);

    let ticks = 0;
    const maxTicks = 12;

    rollIntervalRef.current = window.setInterval(() => {
      ticks += 1;
      soundFx.playRollTick();

      const tempFace = (Math.floor(Math.random() * 6) + 1) as DiceValue;
      setLastValue(tempFace);

      if (ticks >= maxTicks) {
        if (rollIntervalRef.current) {
          clearInterval(rollIntervalRef.current);
          rollIntervalRef.current = null;
        }

        const finalVal: DiceValue =
          activeColorPref !== 'RANDOM'
            ? (activeColorPref as DiceValue)
            : ((Math.floor(Math.random() * 6) + 1) as DiceValue);
        const { iso, display } = getFormattedTimes();
        const newCycleId = generateCycleId();

        setLastValue(finalVal);
        setLastCommandType('RANDOM');
        setLastTimestamp(display);
        setSimulatedCycleId(newCycleId);
        setIsRolling(false);

        soundFx.playLockIn();
        soundFx.triggerHaptic([40, 30, 60]);

        const newRecord: CommandRecord = {
          id: `${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          value: finalVal,
          type: 'RANDOM',
          timestamp: iso,
          displayTime: display,
          cycleId: newCycleId,
          latencyMs: 3,
        };

        setHistory((prev) => [newRecord, ...prev].slice(0, 40));

        p2pLink.sendDiceNumber(finalVal, 'RANDOM', newCycleId);
        notifyControllerBackendIfAuthenticated(finalVal, 'RANDOM', p2pLink.getLastMsgId());
        setLastSentDice({ value: finalVal, timestamp: display });
      }
    }, 65);
  };

  const handleClearHistory = () => {
    soundFx.playClick();
    soundFx.triggerHaptic(25);
    setHistory([]);
    try {
      localStorage.removeItem(STORAGE_KEY_HISTORY);
    } catch {
      // Safe fallback
    }
  };

  const handleClearReceivedHistory = () => {
    soundFx.playClick();
    soundFx.triggerHaptic(25);
    setReceivedHistory([]);
    setReceivedDice(null);
    try {
      localStorage.removeItem(STORAGE_KEY_RECV_HISTORY);
    } catch {
      // Safe fallback
    }
  };

  return (
    <div className="min-h-screen bg-[#141414] text-neutral-100 flex flex-col justify-between items-center p-2 sm:p-4 select-none overflow-x-hidden font-sans">
      <div className="fixed inset-0 pointer-events-none bg-[radial-gradient(circle_at_50%_10%,rgba(43,238,52,0.08),transparent_60%)]" />

      {deviceRole === 'receiver' && isCompactMode && (
        <CompactFloatingBubble
          receivedDice={receivedDice}
          linkInfo={linkStatus}
          onExitCompactMode={() => setIsCompactMode(false)}
          isPoweredOn={isPoweredOn}
        />
      )}

      <main
        className={`relative z-10 w-full transition-all duration-300 ${
          isDesktopPreview ? 'max-w-[440px]' : 'max-w-2xl'
        } flex flex-col gap-3 my-auto`}
      >
        <div className="bg-[#141414] rounded-[28px] overflow-hidden border border-[#2BEE34]/30 shadow-[0_24px_60px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.08)] flex flex-col">
          <Header
            isPoweredOn={isPoweredOn}
            onTogglePower={handleTogglePower}
            soundEnabled={soundEnabled}
            onToggleSound={handleToggleSound}
            isDesktopPreview={isDesktopPreview}
            onToggleDesktopPreview={() => setIsDesktopPreview((prev) => !prev)}
          />

          <div className="p-3.5 sm:p-4 flex flex-col gap-3">
            <DeviceRoleSelector
              activeRole={deviceRole}
              onChangeRole={(r) => setDeviceRole(r)}
              isPoweredOn={isPoweredOn}
            />

            {deviceRole === 'controller' ? (
              <>
                <IPhoneControllerLink isPoweredOn={isPoweredOn} lastSentDice={lastSentDice} />

                {/* Top Mode Switcher: Live Dice Deck vs Colour-Wise Dice Configuration Screen */}
                <div className="grid grid-cols-2 gap-1.5 bg-[#0D0D10] p-1 rounded-xl border border-[#2BEE34]/25">
                  <button
                    type="button"
                    onClick={() => {
                      soundFx.playClick();
                      setControllerScreen('DECK');
                    }}
                    className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-[11px] font-['Chakra_Petch'] font-bold uppercase tracking-wider transition-all ${
                      controllerScreen === 'DECK'
                        ? 'bg-[#2BEE34] text-black shadow-[0_0_12px_rgba(43,238,52,0.35)]'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    <Dices size={13} />
                    <span>Live Dice Deck</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundFx.playClick();
                      setControllerScreen('COLOR_CONFIG');
                      fetchRoomColorConfig(activeRoomCode);
                    }}
                    className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-[11px] font-['Chakra_Petch'] font-bold uppercase tracking-wider transition-all ${
                      controllerScreen === 'COLOR_CONFIG'
                        ? 'bg-[#2BEE34] text-black shadow-[0_0_12px_rgba(43,238,52,0.35)]'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    <Sliders size={13} />
                    <span>4-Colour Config</span>
                  </button>
                </div>

                {colorSyncToast && (
                  <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#2BEE34]/15 border border-[#2BEE34]/40 text-[#2BEE34] text-[11px] font-mono">
                    <CheckCircle2 size={13} className="shrink-0" />
                    <span className="truncate">{colorSyncToast}</span>
                  </div>
                )}

                {controllerScreen === 'COLOR_CONFIG' ? (
                  /* ================================================================
                     COLOUR-WISE DICE CONFIGURATION SCREEN (RED, GREEN, YELLOW, BLUE)
                     ================================================================ */
                  <div className="bg-[#18181D] rounded-2xl p-3 border border-[#2BEE34]/30 space-y-3">
                    <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <Sliders size={14} className="text-[#2BEE34]" />
                          <h3 className="text-xs font-['Chakra_Petch'] font-bold uppercase tracking-wider text-white">
                            Colour-Wise Sandbox Dice Config
                          </h3>
                        </div>
                        <p className="text-[10px] text-neutral-400 mt-0.5">
                          Independent <span className="font-mono text-[#2BEE34]">RANDOM</span> or{' '}
                          <span className="font-mono text-[#2BEE34]">1–6</span> preference for Room{' '}
                          <span className="font-mono text-white font-bold">{activeRoomCode}</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => fetchRoomColorConfig(activeRoomCode)}
                          title="Refresh Room Colour Config"
                          className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-neutral-300 border border-white/10"
                        >
                          <RefreshCw size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={handleResetAllColorsToRandom}
                          disabled={savingColorPref === 'ALL'}
                          className="px-2 py-1 rounded-lg bg-[#2BEE34]/15 hover:bg-[#2BEE34]/25 text-[10px] font-mono font-bold uppercase text-[#2BEE34] border border-[#2BEE34]/40"
                        >
                          All Random
                        </button>
                      </div>
                    </div>

                    {/* Fair-Play Sandbox vs Public Competitive Mode Notice */}
                    <div
                      className={`rounded-xl p-2.5 border text-[10px] leading-relaxed flex items-start gap-2 ${
                        roomIsPublicCompetitive
                          ? 'bg-blue-500/10 border-blue-500/30 text-blue-200'
                          : 'bg-[#2BEE34]/10 border-[#2BEE34]/30 text-neutral-200'
                      }`}
                    >
                      {roomIsPublicCompetitive ? (
                        <Lock size={14} className="shrink-0 mt-0.5 text-blue-400" />
                      ) : (
                        <Sparkles size={14} className="shrink-0 mt-0.5 text-[#2BEE34]" />
                      )}
                      <div>
                        {roomIsPublicCompetitive ? (
                          <>
                            <span className="font-bold uppercase text-blue-300">
                              Public Competitive Match:
                            </span>{' '}
                            Server enforces 100% independent random dice outcomes. Sandbox
                            preferences are bypassed to guarantee fair play.
                          </>
                        ) : (
                          <>
                            <span className="font-bold uppercase text-[#2BEE34]">
                              Authorized Private Sandbox Mode:
                            </span>{' '}
                            Each colour’s configured dice preference (<span className="font-mono">RANDOM</span>{' '}
                            or <span className="font-mono">1–6</span>) is persisted on the server
                            and applied on that colour’s turn.
                          </>
                        )}
                      </div>
                    </div>

                    {/* 4 Independent Colour Cards: RED, GREEN, YELLOW, BLUE */}
                    <div className="space-y-2.5">
                      {ALL_COLORS.map((colorKey) => {
                        const style = COLOR_STYLES[colorKey];
                        const currentPref = colorDicePrefs[colorKey] ?? 'RANDOM';
                        const meta = colorSlotMeta[colorKey];
                        const isAllowed =
                          !assignedColors ||
                          assignedColors.length === 0 ||
                          assignedColors.includes(colorKey);

                        return (
                          <div
                            key={colorKey}
                            className={`rounded-xl p-2.5 border transition-all ${style.bg} ${
                              style.border
                            } ${!isAllowed ? 'opacity-50' : ''}`}
                          >
                            <div className="flex items-center justify-between mb-2">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${style.badgeBg}`}
                                >
                                  {style.label}
                                </span>
                                <span className="text-[11px] text-neutral-300 font-medium truncate max-w-[130px]">
                                  {meta?.playerName || 'Authorized Slot'}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-black/50 text-[#2BEE34] border border-white/10">
                                  {currentPref === 'RANDOM'
                                    ? '🎲 RANDOM'
                                    : `🎯 FIXED: ${currentPref}`}
                                </span>
                                <button
                                  type="button"
                                  disabled={!isAllowed}
                                  onClick={() => handleFireColorConfiguredRoll(colorKey)}
                                  className="px-2 py-0.5 rounded bg-[#2BEE34] hover:bg-[#35ff3f] text-black text-[10px] font-mono font-bold uppercase disabled:opacity-40"
                                >
                                  Send
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-7 gap-1">
                              <button
                                type="button"
                                disabled={!isAllowed || savingColorPref === colorKey}
                                onClick={() => handleUpdateColorDicePref(colorKey, 'RANDOM')}
                                className={`py-1.5 rounded-lg text-[10px] font-mono font-bold uppercase transition-all border ${
                                  currentPref === 'RANDOM'
                                    ? 'bg-[#2BEE34] text-black border-[#2BEE34]'
                                    : 'bg-black/50 text-neutral-300 border-white/10 hover:bg-black/70'
                                }`}
                              >
                                RND
                              </button>
                              {([1, 2, 3, 4, 5, 6] as const).map((num) => (
                                <button
                                  key={num}
                                  type="button"
                                  disabled={!isAllowed || savingColorPref === colorKey}
                                  onClick={() => handleUpdateColorDicePref(colorKey, num)}
                                  className={`py-1.5 rounded-lg text-xs font-mono font-bold transition-all border ${
                                    currentPref === num
                                      ? `${style.badgeBg} border-white scale-[1.03]`
                                      : 'bg-black/50 text-neutral-300 border-white/10 hover:bg-black/70'
                                  }`}
                                >
                                  {num}
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  /* ================================================================
                     LIVE DICE CONTROLLER DECK (1-6 + TARGET COLOUR SELECTOR)
                     ================================================================ */
                  <>
                    {/* Target Colour Selector Bar */}
                    <div className="bg-[#18181D] rounded-2xl p-2.5 border border-white/[0.08] flex flex-col gap-2">
                      <div className="flex items-center justify-between px-1">
                        <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-400">
                          Target Colour Slot
                        </span>
                        <button
                          type="button"
                          onClick={() => setControllerScreen('COLOR_CONFIG')}
                          className="text-[10px] font-mono text-[#2BEE34] hover:underline flex items-center gap-1"
                        >
                          <Sliders size={10} />
                          <span>
                            {targetColor === 'AUTO'
                              ? 'Configure 4 Colours (R/G/Y/B)'
                              : `${targetColor}: ${
                                  colorDicePrefs[targetColor] === 'RANDOM'
                                    ? 'RANDOM'
                                    : `FIXED ${colorDicePrefs[targetColor]}`
                                }`}
                          </span>
                        </button>
                      </div>
                      <div className="grid grid-cols-5 gap-1.5">
                        {(['AUTO', 'RED', 'GREEN', 'YELLOW', 'BLUE'] as const).map((col) => {
                          const isAllowed =
                            col === 'AUTO' ||
                            !assignedColors ||
                            assignedColors.length === 0 ||
                            assignedColors.includes(col);
                          const isSelected = targetColor === col;
                          const btnStyles: Record<string, string> = {
                            AUTO: isSelected
                              ? 'bg-[#2BEE34] text-black border-[#2BEE34] font-bold'
                              : 'bg-white/5 text-neutral-300 border-white/10',
                            RED: isSelected
                              ? 'bg-red-600 text-white border-red-400 font-bold'
                              : 'bg-red-500/10 text-red-300 border-red-500/25',
                            GREEN: isSelected
                              ? 'bg-[#2BEE34] text-black border-[#2BEE34] font-bold'
                              : 'bg-[#2BEE34]/10 text-[#2BEE34] border-[#2BEE34]/25',
                            YELLOW: isSelected
                              ? 'bg-amber-400 text-black border-amber-300 font-bold'
                              : 'bg-amber-400/10 text-amber-200 border-amber-400/25',
                            BLUE: isSelected
                              ? 'bg-blue-600 text-white border-blue-400 font-bold'
                              : 'bg-blue-500/10 text-blue-300 border-blue-500/25',
                          };
                          return (
                            <button
                              key={col}
                              type="button"
                              disabled={!isAllowed}
                              onClick={() => {
                                soundFx.playClick();
                                setTargetColor(col);
                              }}
                              className={`py-1.5 rounded-xl text-[10px] font-mono uppercase border transition-all flex flex-col items-center justify-center ${
                                btnStyles[col]
                              } ${!isAllowed ? 'opacity-30 cursor-not-allowed' : ''}`}
                            >
                              <span>{col}</span>
                              {col !== 'AUTO' && (
                                <span className="text-[8px] opacity-80">
                                  {colorDicePrefs[col] === 'RANDOM'
                                    ? 'RND'
                                    : `=${colorDicePrefs[col]}`}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <ActiveDisplay
                      lastValue={lastValue}
                      lastCommandType={lastCommandType}
                      lastTimestamp={lastTimestamp}
                      isRolling={isRolling}
                      isPoweredOn={isPoweredOn}
                      simulatedCycleId={simulatedCycleId}
                    />

                    <DiceButtons
                      onSelectValue={handleSelectValue}
                      selectedValue={lastValue}
                      isPoweredOn={isPoweredOn}
                      disabled={isRolling}
                    />

                    <SimulatorControls
                      onRollRandom={handleRandomRoll}
                      isRolling={isRolling}
                      isPoweredOn={isPoweredOn}
                    />

                    <BluetoothPanel isPoweredOn={isPoweredOn} />

                    <CommandHistory
                      history={history}
                      onClearHistory={handleClearHistory}
                      isPoweredOn={isPoweredOn}
                    />
                  </>
                )}
              </>
            ) : (
              <>
                <AndroidReceiverLink
                  isPoweredOn={isPoweredOn}
                  onOpenOverlayGuide={() => setShowOverlayGuide(true)}
                />

                <ReceivedNumberDisplay
                  receivedDice={receivedDice}
                  receivedHistory={receivedHistory}
                  isPoweredOn={isPoweredOn}
                  onClearHistory={handleClearReceivedHistory}
                />
              </>
            )}

            <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between text-[10px] font-mono text-neutral-500">
              <span className="flex items-center gap-1 text-[#2BEE34]">
                <ShieldCheck size={12} />
                <span>JOMY AUTHORIZED SANDBOX ENGINE</span>
              </span>
              <span>ROOM: {activeRoomCode}</span>
            </div>
          </div>
        </div>
      </main>

      <AndroidOverlayGuide
        isOpen={showOverlayGuide}
        onClose={() => setShowOverlayGuide(false)}
        isCompactMode={isCompactMode}
        onToggleCompactMode={() => setIsCompactMode((prev) => !prev)}
      />
    </div>
  );
};
