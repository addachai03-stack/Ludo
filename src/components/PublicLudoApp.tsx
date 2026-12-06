/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * PUBLIC LUDO MASTER GAME EXPERIENCE (Classic Ivory & Traditional 4-Colour Ludo Theme)
 * Public homepage shows ONLY Register, Login, Daily Claim, and normal Ludo game features.
 * Zero admin, staff, controller, developer, or dice-control links are exposed here.
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  LudoGameState,
  PlayerColor,
  createInitialGameState,
  applyDiceRoll,
  applyTokenMove,
  chooseBestAIMove,
} from '../engine/ludoEngine';
import { LudoBoardView } from './LudoBoardView';
import { DiceFace } from './DiceFace';
import { DiceValue } from '../types/controller';
import { soundFx } from '../utils/audio';
import { copyTextToClipboard } from '../utils/clipboard';
import {
  Play,
  Users,
  Globe,
  Cpu,
  Volume2,
  VolumeX,
  Trophy,
  Share2,
  Copy,
  Check,
  ArrowLeft,
  RotateCcw,
  UserPlus,
  Wifi,
  RefreshCw,
  AlertCircle,
  Lock,
  Gift,
  Coins,
  User,
  LogOut,
  X,
  Clock,
  CheckCircle2,
  Bell,
} from 'lucide-react';

type Language = 'en' | 'hi';

const TRANSLATIONS: Record<
  Language,
  {
    title: string;
    subtitle: string;
    playVsComputer: string;
    passAndPlay: string;
    onlineMultiplayer: string;
    privateRoom: string;
    players2: string;
    players4: string;
    startGame: string;
    createPrivateRoom: string;
    createPublicRoom: string;
    joinRoom: string;
    yourName: string;
    roomCodePlaceholder: string;
    waitingForPlayers: string;
    yourTurnRoll: string;
    selectTokenMove: string;
    waitingTurn: string;
    rollDice: string;
    rolling: string;
    winnerTitle: string;
    playAgain: string;
    backToLobby: string;
    copyInvite: string;
    copied: string;
    copyCode: string;
    codeCopied: string;
    addBot: string;
    startMatchNow: string;
    publicRooms: string;
  }
> = {
  en: {
    title: 'LUDO MASTER',
    subtitle: 'Classic 4-Color Board Game',
    playVsComputer: 'Vs Computer',
    passAndPlay: 'Pass & Play',
    onlineMultiplayer: 'Online Match',
    privateRoom: 'Private Friends Room',
    players2: '2 Players',
    players4: '4 Players',
    startGame: 'Start Ludo Match',
    createPrivateRoom: 'Create Private Room',
    createPublicRoom: 'Create Public Room',
    joinRoom: 'Join Room',
    yourName: 'Player Name',
    roomCodePlaceholder: 'Enter Room Code',
    waitingForPlayers: 'Waiting for Players to Join...',
    yourTurnRoll: 'Your Turn — Tap Dice to Roll!',
    selectTokenMove: 'Tap a Highlighted Token to Move!',
    waitingTurn: 'Waiting for turn...',
    rollDice: 'Roll Dice',
    rolling: 'Rolling...',
    winnerTitle: 'Match Standings',
    playAgain: 'Play Again',
    backToLobby: 'Back to Lobby',
    copyInvite: 'Invite Link',
    copied: 'Copied!',
    copyCode: 'Copy Code',
    codeCopied: 'Copied!',
    addBot: 'Add Computer',
    startMatchNow: 'Start Now',
    publicRooms: 'Open Matchmaking Rooms',
  },
  hi: {
    title: 'लूडो मास्टर',
    subtitle: 'क्लासिक ४-रंग लूडो बोर्ड गेम',
    playVsComputer: 'कंप्यूटर के साथ',
    passAndPlay: 'पास और प्ले',
    onlineMultiplayer: 'ऑनलाइन खेलें',
    privateRoom: 'प्राइवेट रूम',
    players2: '2 खिलाड़ी',
    players4: '4 खिलाड़ी',
    startGame: 'खेल शुरू करें',
    createPrivateRoom: 'प्राइवेट रूम बनाएं',
    createPublicRoom: 'पब्लिक रूम बनाएं',
    joinRoom: 'रूम से जुड़ें',
    yourName: 'आपका नाम',
    roomCodePlaceholder: 'रूम कोड डालें',
    waitingForPlayers: 'खिलाड़ियों के जुड़ने की प्रतीक्षा...',
    yourTurnRoll: 'पासा फेंकने के लिए टैप करें!',
    selectTokenMove: 'चलने के लिए गोटी चुनें!',
    waitingTurn: 'बारी की प्रतीक्षा...',
    rollDice: 'पासा फेंकें',
    rolling: 'घूम रहा है...',
    winnerTitle: 'विजेता तालिका',
    playAgain: 'फिर से खेलें',
    backToLobby: 'लॉबी में जाएं',
    copyInvite: 'लिंक कॉपी करें',
    copied: 'कॉपी हो गया!',
    copyCode: 'कोड कॉपी करें',
    codeCopied: 'कॉपी हो गया!',
    addBot: 'कंप्यूटर जोड़ें',
    startMatchNow: 'अभी शुरू करें',
    publicRooms: 'खुले ऑनलाइन रूम',
  },
};

const COLOR_BADGE: Record<PlayerColor, string> = {
  RED: 'bg-[#DC2626] text-white border-[#991B1B]',
  GREEN: 'bg-[#16A34A] text-white border-[#166534]',
  YELLOW: 'bg-[#EAB308] text-slate-950 border-[#A16207]',
  BLUE: 'bg-[#2563EB] text-white border-[#1E40AF]',
};

const ACTIVE_ONLINE_ROOM_KEY = 'ludo_active_online_room_id';
const PUBLIC_USER_TOKEN_KEY = 'ludo_customer_portal_token';
const ADMIN_TOKEN_KEY = 'ludo_jomy_super_admin_token';

export interface PublicLudoAppProps {
  onNavigateToAdmin?: () => void;
  onNavigateToStaffAdmin?: () => void;
}

interface PublicUserAccount {
  id: string;
  username?: string;
  name: string;
  email: string;
  role: string;
  status: string;
  coinsBalance?: number;
  dailyClaimStreak?: number;
  createdAt?: number;
  lastLoginAt?: number | null;
}

interface DailyClaimStatusInfo {
  enabled: boolean;
  rewardAmount: number;
  streakBonusAmount: number;
  canClaimNow: boolean;
  claimedToday: boolean;
  lastClaimAt: number | null;
  nextAvailableAt: number | null;
  coinsBalance: number;
  streak: number;
  reason: string;
}

interface UserHistoryItem {
  id: string;
  roomId: string;
  mode: string;
  playerCount: number;
  assignedColor: PlayerColor;
  turnPhase: string;
  myRank: number | null;
  updatedAt: number;
}

function getOrCreatePlayerSessionId(): string {
  try {
    let sid = localStorage.getItem('ludo_public_player_session_id');
    if (!sid) {
      sid = `plr-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem('ludo_public_player_session_id', sid);
    }
    return sid;
  } catch {
    return `plr-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function normalizeRoomInput(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const urlMatch = trimmed.match(/[?&]match=([A-Za-z0-9]{4,8})/i);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1].toUpperCase();
  }
  return trimmed.replace(/[\s-]+/g, '').toUpperCase().slice(0, 8);
}

function getShareableOrigin(): string {
  if (typeof window === 'undefined') return '';
  return window.location.origin.replace(/^https:\/\/ais-dev-/, 'https://ais-pre-');
}

function formatCountdown(targetTs: number | null): string {
  if (!targetTs) return 'Tomorrow';
  const diff = Math.max(0, targetTs - Date.now());
  if (diff <= 0) return 'Available Now';
  const totalSec = Math.floor(diff / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}

export const PublicLudoApp: React.FC<PublicLudoAppProps> = ({
  onNavigateToAdmin,
  onNavigateToStaffAdmin,
}) => {
  const [lang, setLang] = useState<Language>('en');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const t = TRANSLATIONS[lang];

  // Lobby config state
  const [selectedTab, setSelectedTab] = useState<'AI' | 'PASS' | 'ONLINE'>('AI');
  const [playerCount, setPlayerCount] = useState<2 | 4>(2);
  const [playerName, setPlayerName] = useState<string>(() => {
    try {
      return localStorage.getItem('ludo_public_player_name') || 'Player 1';
    } catch {
      return 'Player 1';
    }
  });
  const [roomInput, setRoomInput] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search);
      const m = p.get('match');
      if (m) return normalizeRoomInput(m);
    }
    return '';
  });
  const [preferredOnlineColor, setPreferredOnlineColor] = useState<'AUTO' | PlayerColor>('AUTO');
  const [publicWaitingRooms, setPublicWaitingRooms] = useState<
    Array<{ roomId: string; playerCount: number; joinedPlayers: number; hostName: string }>
  >([]);

  // Public User Account & Daily Claim state
  const [userToken, setUserToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem(PUBLIC_USER_TOKEN_KEY);
    } catch {
      return null;
    }
  });
  const [currentUser, setCurrentUser] = useState<PublicUserAccount | null>(null);
  const [userHistory, setUserHistory] = useState<UserHistoryItem[]>([]);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [authMode, setAuthMode] = useState<'LOGIN' | 'REGISTER' | 'FORGOT' | 'PROFILE'>('LOGIN');
  const [authEmail, setAuthEmail] = useState<string>('');
  const [authPassword, setAuthPassword] = useState<string>('');
  const [authName, setAuthName] = useState<string>('');
  const [authUsername, setAuthUsername] = useState<string>('');
  const [recoveryCode, setRecoveryCode] = useState<string>('');
  const [newRecoveryPassword, setNewRecoveryPassword] = useState<string>('');
  const [recoveryStep, setRecoveryStep] = useState<'REQUEST' | 'RESET'>('REQUEST');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [sessionVerifying, setSessionVerifying] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem(PUBLIC_USER_TOKEN_KEY));
    } catch {
      return false;
    }
  });

  // Daily Claim state
  const [dailyClaimStatus, setDailyClaimStatus] = useState<DailyClaimStatusInfo | null>(null);
  const [claimingReward, setClaimingReward] = useState<boolean>(false);
  const [claimBanner, setClaimBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [countdownLabel, setCountdownLabel] = useState<string>('');

  // Public Announcements
  const [announcements, setAnnouncements] = useState<
    Array<{ id: string; title: string; message: string; priority: string }>
  >([]);

  // Active Game State
  const [gameState, setGameState] = useState<LudoGameState | null>(null);
  const [localAssignedColor, setLocalAssignedColor] = useState<PlayerColor | null>(null);
  const [roomIsPublic, setRoomIsPublic] = useState<boolean>(false);
  const [roomColorPermissions, setRoomColorPermissions] = useState<
    Record<
      PlayerColor,
      {
        playerPermissions?: {
          canJoinRoom?: boolean;
          canLeaveRoom?: boolean;
          canSelectColor?: boolean;
          canRollDice?: boolean;
          canMoveTokens?: boolean;
          canViewGameState?: boolean;
          canInvitePlayers?: boolean;
        };
      }
    > | null
  >(null);
  const [isDiceRollingAnim, setIsDiceRollingAnim] = useState<boolean>(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [isJoiningOrCreating, setIsJoiningOrCreating] = useState<boolean>(false);
  const [copiedInvite, setCopiedInvite] = useState<boolean>(false);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [wsConnected, setWsConnected] = useState<boolean>(false);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const activeOnlineRoomRef = useRef<string | null>(null);
  const sessionIdRef = useRef<string>(getOrCreatePlayerSessionId());
  const lastUpdatedAtRef = useRef<number>(0);
  const recordedRoomsRef = useRef<Set<string>>(new Set());

  // Fetch Daily Claim status and authenticated user profile
  const fetchUserAndDailyClaim = useCallback(async (tok: string | null = userToken) => {
    try {
      const headers: Record<string, string> = {};
      if (tok) headers.Authorization = `Bearer ${tok}`;
      const [claimRes, notifRes] = await Promise.all([
        fetch('/api/daily-claim/status', { headers }),
        fetch('/api/notifications/public'),
      ]);
      if (claimRes.ok) {
        const data = await claimRes.json();
        if (data.status) setDailyClaimStatus(data.status);
        if (data.user) {
          setCurrentUser((prev) => ({
            ...(prev || {}),
            ...data.user,
          }));
        } else if (!data.authenticated) {
          setCurrentUser(null);
        }
      }
      if (notifRes.ok) {
        const nData = await notifRes.json();
        setAnnouncements(nData.notifications || []);
      }

      if (tok) {
        const meRes = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${tok}` },
        });
        if (meRes.ok) {
          const meData = await meRes.json();
          if (meData.user) {
            if (meData.user.role === 'JOMY_SUPER_ADMIN' || meData.user.role === 'STAFF_ADMIN') {
              try {
                localStorage.setItem(ADMIN_TOKEN_KEY, tok);
                localStorage.removeItem(PUBLIC_USER_TOKEN_KEY);
              } catch {
                // ignore
              }
              setUserToken(null);
              setCurrentUser(null);
              if (meData.user.role === 'JOMY_SUPER_ADMIN' && onNavigateToAdmin) {
                onNavigateToAdmin();
                return;
              }
              if (meData.user.role === 'STAFF_ADMIN' && onNavigateToStaffAdmin) {
                onNavigateToStaffAdmin();
                return;
              }
            }
            setCurrentUser(meData.user);
            setUserHistory(meData.gameHistory || []);
            if (meData.user.name) {
              setPlayerName((prev) => (prev === 'Player 1' ? meData.user.name : prev));
            }
          }
        } else if (meRes.status === 401 || meRes.status === 403) {
          setUserToken(null);
          setCurrentUser(null);
          setGameState(null);
          try {
            localStorage.removeItem(PUBLIC_USER_TOKEN_KEY);
          } catch {
            // ignore
          }
        }
      } else {
        setCurrentUser(null);
      }
    } catch {
      // Ignore network hiccup
    } finally {
      setSessionVerifying(false);
    }
  }, [userToken, onNavigateToAdmin, onNavigateToStaffAdmin]);

  useEffect(() => {
    fetchUserAndDailyClaim(userToken);
  }, [userToken, fetchUserAndDailyClaim]);

  // Live countdown ticker for next Daily Claim
  useEffect(() => {
    if (!dailyClaimStatus?.nextAvailableAt || dailyClaimStatus.canClaimNow) {
      setCountdownLabel('Available Now');
      return;
    }
    const updateTicker = () => {
      setCountdownLabel(formatCountdown(dailyClaimStatus.nextAvailableAt));
    };
    updateTicker();
    const timer = window.setInterval(updateTicker, 1000);
    return () => clearInterval(timer);
  }, [dailyClaimStatus?.nextAvailableAt, dailyClaimStatus?.canClaimNow]);

  // Handle Daily Claim click
  const handleClaimDailyReward = async () => {
    if (!userToken || !currentUser) {
      setAuthMode('LOGIN');
      setAuthError(null);
      setAuthMessage('Sign in or create a free account to claim your daily coins.');
      setAuthModalOpen(true);
      return;
    }
    if (claimingReward) return;
    setClaimingReward(true);
    setClaimBanner(null);
    try {
      const res = await fetch('/api/daily-claim/claim', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userToken}`,
        },
      });
      const data = await res.json();
      if (data.status) setDailyClaimStatus(data.status);
      if (!res.ok || !data.claimed) {
        setClaimBanner({
          type: 'err',
          text: data.error || 'Daily reward already claimed today.',
        });
      } else {
        soundFx.playLockIn();
        setClaimBanner({
          type: 'ok',
          text: `Claimed +${data.entry?.amount || dailyClaimStatus?.rewardAmount || 100} Coins! New Balance: ${data.status?.coinsBalance ?? 0} Coins.`,
        });
        fetchUserAndDailyClaim(userToken);
      }
    } catch {
      setClaimBanner({
        type: 'err',
        text: 'Network error while claiming daily reward. Please try again.',
      });
    } finally {
      setClaimingReward(false);
    }
  };

  // Handle Public Login / Registration / Password Recovery
  const handlePublicAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthMessage(null);
    setAuthLoading(true);
    try {
      if (authMode === 'FORGOT') {
        if (recoveryStep === 'REQUEST') {
          const rRes = await fetch('/api/auth/forgot-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: authEmail.trim() }),
          });
          const rData = await rRes.json().catch(() => ({}));
          if (!rRes.ok) {
            setAuthError(rData.error || 'Could not generate recovery code.');
            setAuthLoading(false);
            return;
          }
          setRecoveryStep('RESET');
          if (rData.recoveryCode) {
            setRecoveryCode(String(rData.recoveryCode));
          }
          setAuthMessage(
            rData.recoveryCode
              ? `Verification Code: ${rData.recoveryCode} — Enter a new password below.`
              : rData.message || 'Enter the 6-digit recovery code and your new password.'
          );
          setAuthLoading(false);
          return;
        } else {
          const resetRes = await fetch('/api/auth/reset-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: authEmail.trim(),
              recoveryCode: recoveryCode.trim(),
              newPassword: newRecoveryPassword,
            }),
          });
          const resetData = await resetRes.json().catch(() => ({}));
          if (!resetRes.ok) {
            setAuthError(resetData.error || 'Password reset failed.');
            setAuthLoading(false);
            return;
          }
          setAuthPassword(newRecoveryPassword);
          setNewRecoveryPassword('');
          setRecoveryCode('');
          setRecoveryStep('REQUEST');
          setAuthMode('LOGIN');
          setAuthMessage('Password updated! Please sign in with your new password.');
          setAuthLoading(false);
          return;
        }
      }

      const endpoint = authMode === 'REGISTER' ? '/api/auth/register' : '/api/auth/login';
      const payload =
        authMode === 'REGISTER'
          ? {
              name: authName.trim(),
              username: authUsername.trim() || undefined,
              email: authEmail.trim(),
              password: authPassword,
            }
          : {
              email: authEmail.trim(),
              password: authPassword,
            };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Authentication failed');
        setAuthLoading(false);
        return;
      }

      // Role-based routing: if an Admin authenticates, route directly into the private Admin Portal
      if (data.user?.role === 'JOMY_SUPER_ADMIN' || data.user?.role === 'STAFF_ADMIN') {
        try {
          localStorage.setItem(ADMIN_TOKEN_KEY, data.token);
          localStorage.removeItem(PUBLIC_USER_TOKEN_KEY);
        } catch {
          // ignore
        }
        setAuthPassword('');
        setAuthModalOpen(false);
        setUserToken(null);
        setCurrentUser(null);
        if (data.user.role === 'JOMY_SUPER_ADMIN' && onNavigateToAdmin) {
          onNavigateToAdmin();
          return;
        }
        if (data.user.role === 'STAFF_ADMIN' && onNavigateToStaffAdmin) {
          onNavigateToStaffAdmin();
          return;
        }
      }

      try {
        localStorage.setItem(PUBLIC_USER_TOKEN_KEY, data.token);
      } catch {
        // ignore
      }
      setUserToken(data.token);
      setCurrentUser(data.user);
      setUserHistory(data.gameHistory || []);
      if (data.user?.name) setPlayerName(data.user.name);
      setAuthPassword('');
      setAuthModalOpen(false);
      setAuthMode('PROFILE');
      setAuthMessage(
        authMode === 'REGISTER'
          ? 'Account registered! Welcome to Ludo Master.'
          : 'Welcome back!'
      );
      fetchUserAndDailyClaim(data.token);
    } catch {
      setAuthError('Network error. Please try again.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handlePublicLogout = async () => {
    if (userToken) {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userToken}`,
        },
        body: JSON.stringify({ revokeAllSessions: true }),
      }).catch(() => {});
    }
    try {
      localStorage.removeItem(PUBLIC_USER_TOKEN_KEY);
      localStorage.removeItem(ACTIVE_ONLINE_ROOM_KEY);
    } catch {
      // ignore
    }
    if (reconnectTimerRef.current) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.close();
      wsRef.current = null;
    }
    activeOnlineRoomRef.current = null;
    setGameState(null);
    setLocalAssignedColor(null);
    setRoomColorPermissions(null);
    setOnlineError(null);
    setUserToken(null);
    setCurrentUser(null);
    setUserHistory([]);
    setAuthMode('LOGIN');
    setAuthModalOpen(false);
    fetchUserAndDailyClaim(null);
  };

  // Record match to user's personal game history when a game starts or finishes
  useEffect(() => {
    if (!gameState || !userToken) return;
    try {
      const stageKey = `${gameState.roomId}:${
        gameState.turnPhase === 'GAME_OVER' ? 'END' : 'START'
      }`;
      if (recordedRoomsRef.current.has(stageKey)) return;
      recordedRoomsRef.current.add(stageKey);

      const mySeat =
        gameState.players.find((p) => p.color === localAssignedColor) || gameState.players[0];
      if (!mySeat) return;

      const winIdx = gameState.winnerOrder.indexOf(mySeat.color);

      fetch('/api/user/game-history', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userToken}`,
        },
        body: JSON.stringify({
          roomId: gameState.roomId,
          sessionId: sessionIdRef.current,
          mode: gameState.mode,
          isPublic: roomIsPublic,
          playerCount: gameState.playerCount,
          assignedColor: mySeat.color,
          turnPhase: gameState.turnPhase,
          winnerOrder: gameState.winnerOrder,
          myRank: winIdx >= 0 ? winIdx + 1 : null,
          totalMoves: gameState.moveLog?.length || 0,
        }),
      }).catch(() => {});
    } catch {
      // Ignore
    }
  }, [
    gameState?.roomId,
    gameState?.turnPhase,
    gameState?.winnerOrder,
    gameState?.mode,
    gameState?.playerCount,
    gameState?.moveLog?.length,
     gameState?.players,
    localAssignedColor,
    roomIsPublic,
    userToken,
  ]);

  useEffect(() => {
    if (
      playerCount === 2 &&
      (preferredOnlineColor === 'GREEN' || preferredOnlineColor === 'BLUE')
    ) {
      setPreferredOnlineColor('AUTO');
    }
  }, [playerCount, preferredOnlineColor]);

  useEffect(() => {
    soundFx.setMuted(!soundEnabled);
  }, [soundEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem('ludo_public_player_name', playerName);
    } catch {
      // Ignore
    }
  }, [playerName]);

  const applyAuthoritativeState = useCallback(
    (
      nextState: LudoGameState,
      assignedColor?: PlayerColor | null,
      colorAssignments?: Record<PlayerColor, unknown> | null,
      isPub?: boolean
    ) => {
      if (!nextState) return;
      lastUpdatedAtRef.current = Math.max(lastUpdatedAtRef.current, nextState.updatedAt || 0);
      setGameState(nextState);
      if (assignedColor) {
        setLocalAssignedColor(assignedColor);
      } else {
        const mySeat = nextState.players.find((p) => p.sessionId === sessionIdRef.current);
        if (mySeat) setLocalAssignedColor(mySeat.color);
      }
      if (colorAssignments) {
        setRoomColorPermissions(colorAssignments as typeof roomColorPermissions);
      }
      if (typeof isPub === 'boolean') {
        setRoomIsPublic(isPub);
      }
    },
    []
  );

  const openRoomWebSocket = useCallback(
    (targetRoomCode: string) => {
      const cleanCode = normalizeRoomInput(targetRoomCode);
      if (!cleanCode || !userToken) return;

      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }

      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(
        `${protocol}//${window.location.host}/ws?token=${encodeURIComponent(userToken)}`
      );
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        ws.send(
          JSON.stringify({
            type: 'GAME_JOIN_ROOM',
            mode: 'JOIN',
            roomId: cleanCode,
            sessionId: sessionIdRef.current,
            playerName: playerName.trim() || currentUser?.name || 'Player',
            token: userToken,
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'GAME_JOINED') {
            setOnlineError(null);
            applyAuthoritativeState(
              data.gameState,
              data.assignedColor,
              data.colorAssignments,
              data.isPublic
            );
          } else if (data.type === 'GAME_STATE_UPDATE') {
            applyAuthoritativeState(
              data.gameState,
              undefined,
              data.colorAssignments,
              data.isPublic
            );
            soundFx.playClick();
          } else if (data.type === 'COLOR_ASSIGNMENT_SYNC') {
            if (data.colorAssignments) setRoomColorPermissions(data.colorAssignments);
          } else if (data.type === 'GAME_ERROR') {
            setOnlineError(data.message || 'Game room error');
          } else if (data.type === 'GAME_ROOM_CLOSED') {
            setOnlineError(data.message || 'Room was closed.');
            activeOnlineRoomRef.current = null;
            try {
              localStorage.removeItem(ACTIVE_ONLINE_ROOM_KEY);
            } catch {
              // Ignore
            }
            setGameState(null);
          }
        } catch {
          // Ignore malformed packet
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (activeOnlineRoomRef.current === cleanCode && userToken) {
          reconnectTimerRef.current = window.setTimeout(() => {
            if (activeOnlineRoomRef.current === cleanCode) {
              openRoomWebSocket(cleanCode);
            }
          }, 2000);
        }
      };
    },
    [playerName, currentUser?.name, userToken, applyAuthoritativeState]
  );

  const handleCreateOnlineRoom = useCallback(
    async (isPublicMatch: boolean, customCode?: string) => {
      if (!userToken || !currentUser) {
        setAuthMode('LOGIN');
        setAuthError('Please register or log in before starting a game.');
        return;
      }
      setOnlineError(null);
      setIsJoiningOrCreating(true);
      try {
        const res = await fetch('/api/game/rooms/create', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${userToken}`,
          },
          body: JSON.stringify({
            roomId: customCode ? normalizeRoomInput(customCode) : undefined,
            sessionId: sessionIdRef.current,
            playerName: playerName.trim() || currentUser.name || 'Player 1',
            playerCount,
            isPublic: isPublicMatch,
            preferredColor: preferredOnlineColor === 'AUTO' ? undefined : preferredOnlineColor,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.gameState) {
          setOnlineError(data.error || 'Could not create room. Please try again.');
          setIsJoiningOrCreating(false);
          return;
        }

        const createdCode = data.roomId as string;
        activeOnlineRoomRef.current = createdCode;
        setRoomInput(createdCode);
        try {
          localStorage.setItem(ACTIVE_ONLINE_ROOM_KEY, createdCode);
        } catch {
          // Ignore
        }

        applyAuthoritativeState(
          data.gameState,
          data.assignedColor,
          data.colorAssignments,
          data.isPublic
        );
        soundFx.playLockIn();
        openRoomWebSocket(createdCode);
      } catch {
        setOnlineError('Network error while creating room. Check your internet connection.');
      } finally {
        setIsJoiningOrCreating(false);
      }
    },
    [
      userToken,
      currentUser,
      playerName,
      playerCount,
      preferredOnlineColor,
      applyAuthoritativeState,
      openRoomWebSocket,
    ]
  );

  const handleJoinOnlineRoom = useCallback(
    async (rawCodeToJoin?: string) => {
      if (!userToken || !currentUser) {
        setAuthMode('LOGIN');
        setAuthError('Please register or log in before joining a room.');
        return;
      }
      const cleanCode = normalizeRoomInput(rawCodeToJoin ?? roomInput);
      if (!/^[A-Z0-9]{4,8}$/.test(cleanCode)) {
        setOnlineError('Please enter a valid 4–8 character Room Code (e.g. K7M9P2).');
        return;
      }

      setOnlineError(null);
      setIsJoiningOrCreating(true);
      try {
        const res = await fetch('/api/game/rooms/join', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${userToken}`,
          },
          body: JSON.stringify({
            roomId: cleanCode,
            sessionId: sessionIdRef.current,
            playerName: playerName.trim() || currentUser.name || 'Player 2',
            preferredColor: preferredOnlineColor === 'AUTO' ? undefined : preferredOnlineColor,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.gameState) {
          setOnlineError(
            data.error ||
              `Unable to join Room ${cleanCode}. Check the code on your friend's phone and try again.`
          );
          if (data.errorCode === 'ROOM_NOT_FOUND' || data.errorCode === 'ROOM_EXPIRED') {
            try {
              localStorage.removeItem(ACTIVE_ONLINE_ROOM_KEY);
            } catch {
              // Ignore
            }
          }
          setIsJoiningOrCreating(false);
          return;
        }

        activeOnlineRoomRef.current = data.roomId;
        setRoomInput(data.roomId);
        try {
          localStorage.setItem(ACTIVE_ONLINE_ROOM_KEY, data.roomId);
        } catch {
          // Ignore
        }

        applyAuthoritativeState(
          data.gameState,
          data.assignedColor,
          data.colorAssignments,
          data.isPublic
        );
        soundFx.playLockIn();
        openRoomWebSocket(data.roomId);
      } catch {
        setOnlineError('Network error while joining room. Check your internet connection.');
      } finally {
        setIsJoiningOrCreating(false);
      }
    },
    [
      userToken,
      currentUser,
      roomInput,
      playerName,
      preferredOnlineColor,
      applyAuthoritativeState,
      openRoomWebSocket,
    ]
  );

  const fetchOpenRooms = useCallback(async () => {
    if (!userToken) return;
    try {
      const res = await fetch('/api/game/rooms', {
        headers: { Authorization: `Bearer ${userToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setPublicWaitingRooms(data.rooms || []);
      }
    } catch {
      // Ignore offline error
    }
  }, [userToken]);

  useEffect(() => {
    if (selectedTab === 'ONLINE' && !gameState && userToken && currentUser) {
      fetchOpenRooms();
      const timer = window.setInterval(fetchOpenRooms, 3500);
      return () => clearInterval(timer);
    }
  }, [selectedTab, gameState, userToken, currentUser, fetchOpenRooms]);

  useEffect(() => {
    if (!userToken || !currentUser || gameState) return;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const matchParam = params.get('match');
      if (matchParam) {
        const code = normalizeRoomInput(matchParam);
        if (/^[A-Z0-9]{4,8}$/.test(code)) {
          setSelectedTab('ONLINE');
          setRoomInput(code);
          handleJoinOnlineRoom(code);
          return;
        }
      }
      try {
        const savedRoom = localStorage.getItem(ACTIVE_ONLINE_ROOM_KEY);
        if (savedRoom && /^[A-Z0-9]{4,8}$/.test(savedRoom)) {
          setSelectedTab('ONLINE');
          setRoomInput(savedRoom);
          handleJoinOnlineRoom(savedRoom);
        }
      } catch {
        // Ignore
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userToken, currentUser?.id]);

  useEffect(() => {
    if (!gameState || gameState.mode !== 'ONLINE_MULTIPLAYER' || !userToken) return;
    const currentRoomId = gameState.roomId;
    activeOnlineRoomRef.current = currentRoomId;

    const syncStateFromServer = async () => {
      try {
        const res = await fetch(
          `/api/game/state/${encodeURIComponent(currentRoomId)}?sessionId=${encodeURIComponent(
            sessionIdRef.current
          )}`,
          {
            headers: { Authorization: `Bearer ${userToken}` },
          }
        );
        if (res.ok) {
          const data = await res.json();
          if (data.gameState) {
            applyAuthoritativeState(
              data.gameState,
              data.assignedColor,
              data.colorAssignments,
              data.isPublic
            );
          }
        }
      } catch {
        // Ignore transient network hiccup
      }
    };

    const pollTimer = window.setInterval(() => {
      syncStateFromServer();
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'HEARTBEAT' }));
      }
    }, 2000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        syncStateFromServer();
        if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
          openRoomWebSocket(currentRoomId);
        }
      }
    };

    window.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('pageshow', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    return () => {
      clearInterval(pollTimer);
      window.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('pageshow', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [gameState?.roomId, gameState?.mode, applyAuthoritativeState, openRoomWebSocket]);

  // Offline AI turn automation
  useEffect(() => {
    if (!gameState || gameState.mode === 'ONLINE_MULTIPLAYER') return;
    if (gameState.turnPhase === 'GAME_OVER' || gameState.turnPhase === 'WAITING_FOR_PLAYERS') {
      return;
    }

    const activePlayer = gameState.players[gameState.activeColorIndex];
    if (!activePlayer?.isAI) return;

    const timer = window.setTimeout(() => {
      if (gameState.turnPhase === 'WAITING_FOR_ROLL') {
        soundFx.playRollTick();
        const diceVal = Math.floor(Math.random() * 6) + 1;
        const res = applyDiceRoll(gameState, diceVal, 'AI');
        if (res.accepted) {
          soundFx.playLockIn();
          setGameState(res.state);
        }
      } else if (gameState.turnPhase === 'WAITING_FOR_MOVE') {
        const bestTokenId = chooseBestAIMove(gameState);
        if (bestTokenId !== null) {
          soundFx.playClick();
          const res = applyTokenMove(gameState, bestTokenId, 'AI');
          if (res.accepted) {
            setGameState(res.state);
          }
        }
      }
    }, 750);

    return () => clearTimeout(timer);
  }, [gameState]);

  useEffect(() => {
    return () => {
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
  }, []);

  const handleStartOfflineGame = (mode: 'OFFLINE_AI' | 'OFFLINE_PASS') => {
    if (!userToken || !currentUser) {
      setAuthMode('LOGIN');
      setAuthError('Please register or log in before starting a game.');
      return;
    }
    soundFx.playLockIn();
    activeOnlineRoomRef.current = null;
    try {
      localStorage.removeItem(ACTIVE_ONLINE_ROOM_KEY);
    } catch {
      // Ignore
    }
    const aiColors: PlayerColor[] =
      mode === 'OFFLINE_AI'
        ? playerCount === 2
          ? ['YELLOW']
          : ['GREEN', 'YELLOW', 'BLUE']
        : [];

    const initial = createInitialGameState({
      roomId: mode === 'OFFLINE_AI' ? 'LOCAL-AI' : 'PASS-PLAY',
      mode,
      playerCount,
      playerNames: {
        RED: playerName.trim() || currentUser.name || 'Player 1',
      },
      aiColors,
      startImmediately: true,
    });

    setLocalAssignedColor(mode === 'OFFLINE_AI' ? 'RED' : null);
    setGameState(initial);
  };

  const handleRollDice = async () => {
    if (!userToken || !currentUser) return;
    if (!gameState || gameState.turnPhase !== 'WAITING_FOR_ROLL' || isDiceRollingAnim) return;
    const activePlayer = gameState.players[gameState.activeColorIndex];
    if (!activePlayer || activePlayer.isAI) return;

    if (gameState.mode === 'ONLINE_MULTIPLAYER') {
      if (localAssignedColor && activePlayer.color !== localAssignedColor) return;
      const actionId = `roll-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      soundFx.playRollTick();

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'GAME_ROLL_DICE',
            roomId: gameState.roomId,
            sessionId: sessionIdRef.current,
            actionId,
            token: userToken,
          })
        );
      }
      try {
        const res = await fetch(`/api/game/rooms/${encodeURIComponent(gameState.roomId)}/roll`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${userToken}`,
          },
          body: JSON.stringify({
            sessionId: sessionIdRef.current,
            actionId,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.gameState) {
            applyAuthoritativeState(data.gameState, undefined, data.colorAssignments);
          }
        } else {
          const errData = await res.json().catch(() => ({}));
          if (errData.error) setOnlineError(errData.error);
        }
      } catch {
        // WebSocket or next poll will reconcile
      }
      return;
    }

    setIsDiceRollingAnim(true);
    soundFx.playRollTick();

    window.setTimeout(() => {
      const rolled = Math.floor(Math.random() * 6) + 1;
      const result = applyDiceRoll(gameState, rolled, 'PLAYER');
      setIsDiceRollingAnim(false);
      if (result.accepted) {
        soundFx.playLockIn();
        setGameState(result.state);
      }
    }, 320);
  };

  const handleSelectToken = async (tokenId: number) => {
    if (!userToken || !currentUser) return;
    if (!gameState || gameState.turnPhase !== 'WAITING_FOR_MOVE') return;
    const activePlayer = gameState.players[gameState.activeColorIndex];
    if (!activePlayer || activePlayer.isAI) return;

    if (gameState.mode === 'ONLINE_MULTIPLAYER') {
      if (localAssignedColor && activePlayer.color !== localAssignedColor) return;
      const actionId = `move-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      soundFx.playClick();

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'GAME_MOVE_TOKEN',
            roomId: gameState.roomId,
            sessionId: sessionIdRef.current,
            tokenId,
            actionId,
            token: userToken,
          })
        );
      }
      try {
        const res = await fetch(`/api/game/rooms/${encodeURIComponent(gameState.roomId)}/move`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${userToken}`,
          },
          body: JSON.stringify({
            sessionId: sessionIdRef.current,
            tokenId,
            actionId,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.gameState) {
            applyAuthoritativeState(data.gameState, undefined, data.colorAssignments);
          }
        } else {
          const errData = await res.json().catch(() => ({}));
          if (errData.error) setOnlineError(errData.error);
        }
      } catch {
        // WebSocket or next poll will reconcile
      }
      return;
    }

    soundFx.playClick();
    const res = applyTokenMove(gameState, tokenId, 'PLAYER');
    if (res.accepted) {
      setGameState(res.state);
    }
  };

  const handleAddBotOnline = async () => {
    if (!gameState || !userToken) return;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'GAME_ADD_BOT',
          roomId: gameState.roomId,
          token: userToken,
        })
      );
    }
    try {
      const res = await fetch(`/api/game/rooms/${encodeURIComponent(gameState.roomId)}/add-bot`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${userToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (data.gameState) applyAuthoritativeState(data.gameState);
      }
    } catch {
      // Ignore
    }
  };

  const handleStartOnlineNow = async () => {
    if (!gameState || !userToken) return;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'GAME_START_MATCH',
          roomId: gameState.roomId,
          token: userToken,
        })
      );
    }
    try {
      const res = await fetch(`/api/game/rooms/${encodeURIComponent(gameState.roomId)}/start`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${userToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (data.gameState) applyAuthoritativeState(data.gameState);
      }
    } catch {
      // Ignore
    }
  };

  const handleLeaveGame = () => {
    if (
      gameState?.mode === 'ONLINE_MULTIPLAYER' &&
      localAssignedColor &&
      roomColorPermissions?.[localAssignedColor]?.playerPermissions?.canLeaveRoom === false
    ) {
      setOnlineError(`Leaving the room is currently restricted for ${localAssignedColor}.`);
      return;
    }
    activeOnlineRoomRef.current = null;
    try {
      localStorage.removeItem(ACTIVE_ONLINE_ROOM_KEY);
    } catch {
      // Ignore
    }
    if (reconnectTimerRef.current) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.close();
      wsRef.current = null;
    }
    setGameState(null);
    setLocalAssignedColor(null);
    setRoomColorPermissions(null);
    setOnlineError(null);
  };

  const handleCopyRoomCodeOnly = async () => {
    if (!gameState) return;
    const ok = await copyTextToClipboard(gameState.roomId);
    if (ok) {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  const handleCopyMatchInvite = async () => {
    if (!gameState) return;
    const url = `${getShareableOrigin()}/?match=${encodeURIComponent(gameState.roomId)}`;
    const ok = await copyTextToClipboard(url);
    if (ok) {
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2000);
    }
  };

  const handleShareMatchInvite = async () => {
    if (!gameState) return;
    const url = `${getShareableOrigin()}/?match=${encodeURIComponent(gameState.roomId)}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Join my Ludo Master Match (${gameState.roomId})`,
          text: `Join my Ludo Master room with code ${gameState.roomId}!`,
          url,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    handleCopyMatchInvite();
  };

  const activePlayer = gameState ? gameState.players[gameState.activeColorIndex] : null;
  const isMyTurn =
    gameState &&
    activePlayer &&
    !activePlayer.isAI &&
    (!localAssignedColor || activePlayer.color === localAssignedColor);

  const selectableColors: PlayerColor[] =
    playerCount === 2 ? ['RED', 'YELLOW'] : ['RED', 'GREEN', 'YELLOW', 'BLUE'];

  return (
    <div className="min-h-screen bg-[#FAF6EE] text-[#1E293B] flex flex-col items-center justify-between p-3 sm:p-5 select-none">
      {/* Top Bar: Classic Ludo Brand + Register/Login & Audio Controls */}
      <header className="w-full max-w-xl flex items-center justify-between py-3 px-4 rounded-2xl bg-white border border-[#E2D9C5] shadow-sm">
        <div className="flex items-center gap-2.5">
          {gameState && (
            <button
              type="button"
              onClick={handleLeaveGame}
              className="p-2 rounded-xl bg-[#F4EFE4] hover:bg-[#EAE2D2] text-slate-700 transition-colors"
              title={t.backToLobby}
            >
              <ArrowLeft size={16} />
            </button>
          )}
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#DC2626] text-white font-bold flex items-center justify-center text-base shadow-sm border border-[#991B1B]">
              ★
            </div>
            <div>
              <h1 className="font-extrabold text-base sm:text-lg tracking-tight text-slate-900 leading-none">
                {t.title}
              </h1>
              <p className="text-[11px] text-slate-500 mt-0.5">{t.subtitle}</p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {currentUser && userToken ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('PROFILE');
                  setAuthError(null);
                  setAuthMessage(null);
                  setAuthModalOpen(true);
                }}
                className="px-3 py-1.5 rounded-xl bg-[#FEF3C7] hover:bg-[#FDE68A] border border-[#F59E0B]/40 text-slate-900 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Coins size={14} className="text-amber-600" />
                <span className="tabular-nums font-bold">
                  {dailyClaimStatus?.coinsBalance ?? currentUser.coinsBalance ?? 0}
                </span>
                <span aria-hidden="true">·</span>
                <span className="truncate max-w-[90px]">{currentUser.name}</span>
              </button>
              <button
                type="button"
                onClick={handlePublicLogout}
                className="p-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 transition-colors"
                title="Sign Out"
              >
                <LogOut size={15} />
              </button>
            </>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('LOGIN');
                  setAuthError(null);
                  setAuthMessage(null);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                  authMode === 'LOGIN'
                    ? 'bg-slate-900 text-white'
                    : 'bg-[#F4EFE4] hover:bg-[#EAE2D2] border border-[#D8CEB8] text-slate-800'
                }`}
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('REGISTER');
                  setAuthError(null);
                  setAuthMessage(null);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold shadow-sm transition-colors whitespace-nowrap ${
                  authMode === 'REGISTER'
                    ? 'bg-[#1D4ED8] text-white'
                    : 'bg-[#F4EFE4] hover:bg-[#EAE2D2] border border-[#D8CEB8] text-slate-800'
                }`}
              >
                Register
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setLang((prev) => (prev === 'en' ? 'hi' : 'en'))}
            className="px-2.5 py-1.5 rounded-xl bg-[#F4EFE4] hover:bg-[#EAE2D2] text-xs font-semibold text-slate-700 border border-[#D8CEB8] transition-colors whitespace-nowrap"
          >
            {lang === 'en' ? 'हिन्दी' : 'EN'}
          </button>

          <button
            type="button"
            onClick={() => setSoundEnabled((prev) => !prev)}
            className="p-2 rounded-xl bg-[#F4EFE4] hover:bg-[#EAE2D2] text-slate-700 border border-[#D8CEB8] transition-colors"
            title="Toggle Sound Effects"
          >
            {soundEnabled ? (
              <Volume2 size={16} className="text-amber-700" />
            ) : (
              <VolumeX size={16} className="text-slate-400" />
            )}
          </button>
        </div>
      </header>

      {/* MAIN CONTENT: MANDATORY REGISTER/LOGIN GATE FOR UNAUTHENTICATED VISITORS OR LOBBY + BOARD FOR AUTHENTICATED PLAYERS */}
      <main className="w-full max-w-xl flex-1 flex flex-col justify-center my-4 space-y-4">
        {sessionVerifying ? (
          <section className="rounded-3xl bg-white border border-[#E2D9C5] p-8 shadow-sm text-center space-y-3">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#FAF6EE] border border-[#E2D9C5] flex items-center justify-center text-[#1D4ED8]">
              <RefreshCw size={22} className="animate-spin" />
            </div>
            <h2 className="text-base font-bold text-slate-900">Verifying Player Session...</h2>
            <p className="text-xs text-slate-500">Connecting to Ludo Master server</p>
          </section>
        ) : !userToken || !currentUser ? (
          <section className="rounded-3xl bg-white border border-[#E2D9C5] p-6 sm:p-7 shadow-sm space-y-5">
            <div className="text-center space-y-1.5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-xl bg-[#FAF6EE] border border-[#E2D9C5] text-xs font-semibold text-slate-700">
                <Lock size={13} className="text-[#1D4ED8]" />
                <span>Player Account Required to Play</span>
              </div>
              <h2 className="text-xl font-extrabold text-slate-900">
                {authMode === 'REGISTER'
                  ? 'Create Your Free Ludo Master Account'
                  : authMode === 'FORGOT'
                  ? 'Reset Your Player Password'
                  : 'Sign In to Play Ludo Master'}
              </h2>
              <p className="text-xs text-slate-600 max-w-md mx-auto">
                Register or log in to unlock Vs Computer, Pass &amp; Play, Online Multiplayer, Private Friends Rooms, and your Daily Coin Rewards.
              </p>
            </div>

            {/* Mode Switcher */}
            <div className="grid grid-cols-2 gap-2 p-1.5 bg-[#F4EFE4] border border-[#E2D9C5] rounded-2xl">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('LOGIN');
                  setAuthError(null);
                  setAuthMessage(null);
                }}
                className={`py-2.5 rounded-xl text-xs font-bold transition-all ${
                  authMode === 'LOGIN' || authMode === 'FORGOT'
                    ? 'bg-white text-[#1D4ED8] shadow-xs border border-[#E2D9C5]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Player Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('REGISTER');
                  setAuthError(null);
                  setAuthMessage(null);
                }}
                className={`py-2.5 rounded-xl text-xs font-bold transition-all ${
                  authMode === 'REGISTER'
                    ? 'bg-white text-[#1D4ED8] shadow-xs border border-[#E2D9C5]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Create Account
              </button>
            </div>

            {authMessage && (
              <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-medium">
                {authMessage}
              </div>
            )}

            {authError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2">
                <AlertCircle size={15} className="shrink-0 mt-0.5 text-red-600" />
                <span>{authError}</span>
              </div>
            )}

            <form onSubmit={handlePublicAuthSubmit} className="space-y-3.5">
              {authMode === 'REGISTER' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Full Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={authName}
                      onChange={(e) => setAuthName(e.target.value)}
                      placeholder="Enter your full name"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF6EE] border border-[#D8CEB8] text-slate-900 text-sm focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Username (Optional)
                    </label>
                    <input
                      type="text"
                      value={authUsername}
                      onChange={(e) => setAuthUsername(e.target.value)}
                      placeholder="Choose a unique player username"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF6EE] border border-[#D8CEB8] text-slate-900 text-sm focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {authMode === 'LOGIN' ? 'Email or Username' : 'Email Address'}{' '}
                  <span className="text-red-500">*</span>
                </label>
                <input
                  type={authMode === 'REGISTER' || authMode === 'FORGOT' ? 'email' : 'text'}
                  required
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder={authMode === 'LOGIN' ? 'you@example.com or username' : 'you@example.com'}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF6EE] border border-[#D8CEB8] text-slate-900 text-sm focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>

              {authMode === 'FORGOT' ? (
                recoveryStep === 'RESET' && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        6-Digit Recovery Code
                      </label>
                      <input
                        type="text"
                        required
                        value={recoveryCode}
                        onChange={(e) => setRecoveryCode(e.target.value)}
                        placeholder="123456"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF6EE] border border-[#D8CEB8] text-slate-900 font-mono text-sm focus:outline-none focus:border-[#1D4ED8]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        New Password (min 6 characters)
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={newRecoveryPassword}
                        onChange={(e) => setNewRecoveryPassword(e.target.value)}
                        placeholder="Enter new password"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF6EE] border border-[#D8CEB8] text-slate-900 text-sm focus:outline-none focus:border-[#1D4ED8]"
                      />
                    </div>
                  </>
                )
              ) : (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Password <span className="text-red-500">*</span>
                    </label>
                    {authMode === 'LOGIN' && (
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode('FORGOT');
                          setRecoveryStep('REQUEST');
                          setAuthError(null);
                          setAuthMessage(null);
                        }}
                        className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF6EE] border border-[#D8CEB8] text-slate-900 text-sm focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-3.5 rounded-2xl bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-50 text-white font-bold text-sm shadow-sm transition-all"
              >
                {authLoading
                  ? 'Please wait...'
                  : authMode === 'REGISTER'
                  ? 'Register & Enter Ludo Master'
                  : authMode === 'FORGOT'
                  ? recoveryStep === 'REQUEST'
                    ? 'Get 6-Digit Recovery Code'
                    : 'Confirm & Reset Password'
                  : 'Sign In & Play Ludo Master'}
              </button>
            </form>
          </section>
        ) : !gameState ? (
          <>
            {/* Public Announcements (if any) */}
            {announcements.length > 0 && (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs text-amber-900 flex items-center gap-2.5">
                <Bell size={15} className="text-amber-600 shrink-0" />
                <div className="truncate">
                  <strong className="font-semibold">{announcements[0].title}:</strong>{' '}
                  {announcements[0].message}
                </div>
              </div>
            )}

            {/* E. DAILY CLAIM CARD ON USER HOMEPAGE */}
            <section className="rounded-2xl bg-white border border-[#E2D9C5] p-4 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-amber-100 border border-amber-300 text-amber-700 flex items-center justify-center shrink-0">
                    <Gift size={22} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-amber-700">Daily Reward</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        +{dailyClaimStatus?.rewardAmount ?? 100} Coins / Day
                      </span>
                      {dailyClaimStatus && dailyClaimStatus.streak > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            Streak: {dailyClaimStatus.streak}d
                          </span>
                        </>
                      )}
                    </div>
                    <h2 className="text-base font-bold text-slate-900 mt-0.5">
                      {dailyClaimStatus?.claimedToday
                        ? 'Daily Coins Claimed Today'
                        : 'Claim Your Free Daily Ludo Coins'}
                    </h2>
                    <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                      <span>
                        Balance:{' '}
                        <strong className="text-slate-900 tabular-nums">
                          {dailyClaimStatus?.coinsBalance ?? currentUser?.coinsBalance ?? 0} Coins
                        </strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="flex items-center gap-1 tabular-nums">
                        <Clock size={12} />
                        <span>
                          Next Claim:{' '}
                          {dailyClaimStatus?.claimedToday
                            ? countdownLabel
                            : dailyClaimStatus?.enabled === false
                            ? 'Paused'
                            : 'Available Now'}
                        </span>
                      </span>
                    </div>
                  </div>
                </div>

                <div>
                  {currentUser ? (
                    <button
                      type="button"
                      disabled={
                        claimingReward ||
                        Boolean(dailyClaimStatus && !dailyClaimStatus.canClaimNow)
                      }
                      onClick={handleClaimDailyReward}
                      className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1.5 ${
                        dailyClaimStatus?.canClaimNow
                          ? 'bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-sm cursor-pointer'
                          : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                      }`}
                    >
                      {dailyClaimStatus?.claimedToday ? (
                        <>
                          <CheckCircle2 size={14} />
                          <span>Claimed Today</span>
                        </>
                      ) : claimingReward ? (
                        <span>Claiming...</span>
                      ) : (
                        <>
                          <Coins size={14} />
                          <span>Claim +{dailyClaimStatus?.rewardAmount ?? 100} Coins</span>
                        </>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleClaimDailyReward}
                      className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold shadow-sm transition-colors whitespace-nowrap"
                    >
                      Login to Claim +{dailyClaimStatus?.rewardAmount ?? 100} Coins
                    </button>
                  )}
                </div>
              </div>

              {claimBanner && (
                <div
                  className={`p-2.5 rounded-xl text-xs flex items-center justify-between gap-2 ${
                    claimBanner.type === 'ok'
                      ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                      : 'bg-red-50 border border-red-200 text-red-700'
                  }`}
                >
                  <span>{claimBanner.text}</span>
                  <button
                    type="button"
                    onClick={() => setClaimBanner(null)}
                    className="text-slate-400 hover:text-slate-700"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}
            </section>

            {/* CLASSIC LUDO LOBBY CARD */}
            <section className="rounded-3xl bg-white border border-[#E2D9C5] p-5 shadow-sm space-y-5">
              {/* Player Name Input */}
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  {t.yourName}
                </label>
                <input
                  type="text"
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  maxLength={20}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF6EE] border border-[#D8CEB8] text-slate-900 font-semibold text-sm focus:outline-none focus:border-[#1D4ED8]"
                  placeholder="Player 1"
                />
              </div>

              {/* Mode Selection Tabs */}
              <div className="grid grid-cols-3 gap-2 p-1.5 rounded-2xl bg-[#F4EFE4] border border-[#E2D9C5]">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTab('AI');
                    setOnlineError(null);
                  }}
                  className={`py-2.5 px-2 rounded-xl text-xs font-bold flex flex-col items-center gap-1 transition-all whitespace-nowrap ${
                    selectedTab === 'AI'
                      ? 'bg-white text-[#1D4ED8] shadow-sm border border-[#E2D9C5]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Cpu size={16} />
                  <span>{t.playVsComputer}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedTab('PASS');
                    setOnlineError(null);
                  }}
                  className={`py-2.5 px-2 rounded-xl text-xs font-bold flex flex-col items-center gap-1 transition-all whitespace-nowrap ${
                    selectedTab === 'PASS'
                      ? 'bg-white text-[#1D4ED8] shadow-sm border border-[#E2D9C5]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Users size={16} />
                  <span>{t.passAndPlay}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedTab('ONLINE');
                    setOnlineError(null);
                  }}
                  className={`py-2.5 px-2 rounded-xl text-xs font-bold flex flex-col items-center gap-1 transition-all whitespace-nowrap ${
                    selectedTab === 'ONLINE'
                      ? 'bg-white text-[#1D4ED8] shadow-sm border border-[#E2D9C5]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Globe size={16} />
                  <span>{t.onlineMultiplayer}</span>
                </button>
              </div>

              {/* 2-Player vs 4-Player Selector */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setPlayerCount(2)}
                  className={`py-2.5 px-4 rounded-xl font-bold text-xs sm:text-sm border transition-all whitespace-nowrap ${
                    playerCount === 2
                      ? 'bg-blue-50 border-[#1D4ED8] text-[#1D4ED8]'
                      : 'bg-[#FAF6EE] border-[#E2D9C5] text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.players2} (Red vs Yellow)
                </button>
                <button
                  type="button"
                  onClick={() => setPlayerCount(4)}
                  className={`py-2.5 px-4 rounded-xl font-bold text-xs sm:text-sm border transition-all whitespace-nowrap ${
                    playerCount === 4
                      ? 'bg-blue-50 border-[#1D4ED8] text-[#1D4ED8]'
                      : 'bg-[#FAF6EE] border-[#E2D9C5] text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.players4} (All 4 Colors)
                </button>
              </div>

              {/* Launch Controls */}
              {selectedTab === 'AI' && (
                <button
                  type="button"
                  onClick={() => handleStartOfflineGame('OFFLINE_AI')}
                  className="w-full py-3.5 px-6 rounded-2xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-bold text-base flex items-center justify-center gap-2 shadow-sm transition-all"
                >
                  <Play size={18} fill="currentColor" />
                  <span>{t.startGame}</span>
                </button>
              )}

              {selectedTab === 'PASS' && (
                <button
                  type="button"
                  onClick={() => handleStartOfflineGame('OFFLINE_PASS')}
                  className="w-full py-3.5 px-6 rounded-2xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-bold text-base flex items-center justify-center gap-2 shadow-sm transition-all"
                >
                  <Users size={18} />
                  <span>{t.startGame}</span>
                </button>
              )}

              {selectedTab === 'ONLINE' && (
                <div className="space-y-4 pt-3 border-t border-[#E2D9C5]">
                  {/* Preferred Colour Selector */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-600 font-semibold">Preferred Colour:</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPreferredOnlineColor('AUTO')}
                        className={`px-2.5 py-1 rounded-lg font-bold border ${
                          preferredOnlineColor === 'AUTO'
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-[#FAF6EE] text-slate-600 border-[#D8CEB8]'
                        }`}
                      >
                        Auto
                      </button>
                      {selectableColors.map((col) => (
                        <button
                          key={col}
                          type="button"
                          onClick={() => setPreferredOnlineColor(col)}
                          className={`px-2.5 py-1 rounded-lg font-bold border ${
                            preferredOnlineColor === col
                              ? COLOR_BADGE[col]
                              : 'bg-[#FAF6EE] text-slate-600 border-[#D8CEB8]'
                          }`}
                        >
                          {col}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Create Private or Public Room */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={isJoiningOrCreating}
                      onClick={() => handleCreateOnlineRoom(false)}
                      className="py-3 px-4 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-50 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm transition-all whitespace-nowrap"
                    >
                      <Lock size={15} />
                      <span>{t.createPrivateRoom}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isJoiningOrCreating}
                      onClick={() => handleCreateOnlineRoom(true)}
                      className="py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm transition-all whitespace-nowrap"
                    >
                      <Globe size={15} />
                      <span>{t.createPublicRoom}</span>
                    </button>
                  </div>

                  {/* Join Existing Room by Code */}
                  <div className="p-3.5 rounded-2xl bg-[#FAF6EE] border border-[#E2D9C5] space-y-2">
                    <label className="block text-xs font-semibold text-slate-600">
                      Join a Friend&apos;s Room by Code
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={roomInput}
                        onChange={(e) => {
                          setOnlineError(null);
                          setRoomInput(normalizeRoomInput(e.target.value));
                        }}
                        placeholder={t.roomCodePlaceholder}
                        className="flex-1 px-3.5 py-2.5 rounded-xl bg-white border border-[#D8CEB8] text-slate-900 font-mono font-bold text-base uppercase tracking-widest focus:outline-none focus:border-[#1D4ED8]"
                      />
                      <button
                        type="button"
                        disabled={isJoiningOrCreating || !roomInput.trim()}
                        onClick={() => handleJoinOnlineRoom(roomInput)}
                        className="px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold text-sm transition-all whitespace-nowrap"
                      >
                        {isJoiningOrCreating ? '...' : t.joinRoom}
                      </button>
                    </div>
                  </div>

                  {onlineError && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2">
                      <AlertCircle size={16} className="text-red-600 shrink-0 mt-0.5" />
                      <span>{onlineError}</span>
                    </div>
                  )}

                  {/* Public Matchmaking List */}
                  <div className="pt-1">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-semibold text-slate-600">
                        {t.publicRooms}
                      </span>
                      <button
                        type="button"
                        onClick={fetchOpenRooms}
                        className="text-xs text-[#1D4ED8] hover:underline flex items-center gap-1"
                      >
                        <RefreshCw size={12} />
                        <span>Refresh</span>
                      </button>
                    </div>
                    {publicWaitingRooms.length === 0 ? (
                      <div className="text-xs text-slate-500 py-3 text-center bg-[#FAF6EE] rounded-xl border border-[#E2D9C5]">
                        No open public rooms waiting right now — create a Private or Public room above.
                      </div>
                    ) : (
                      <div className="space-y-1.5 max-h-36 overflow-y-auto">
                        {publicWaitingRooms.map((r) => (
                          <div
                            key={r.roomId}
                            className="flex items-center justify-between p-2.5 rounded-xl bg-[#FAF6EE] border border-[#E2D9C5]"
                          >
                            <div className="text-xs text-slate-700">
                              <span className="font-mono font-bold text-slate-900 text-sm">
                                {r.roomId}
                              </span>
                              <span className="ml-2">
                                Host: {r.hostName} · {r.joinedPlayers}/{r.playerCount} Players
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleJoinOnlineRoom(r.roomId)}
                              className="px-3.5 py-1 rounded-lg bg-[#1D4ED8] text-white font-bold text-xs"
                            >
                              Join
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>
          </>
        ) : (
          /* ================================================================
             ACTIVE LUDO GAMEPLAY SCREEN (OFFLINE OR ONLINE MULTIPLAYER)
             ================================================================ */
          <div className="space-y-3">
            {gameState.mode === 'ONLINE_MULTIPLAYER' && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-white border border-[#E2D9C5] text-xs shadow-sm">
                <div className="flex items-center gap-2">
                  <Wifi
                    size={14}
                    className={wsConnected ? 'text-emerald-600' : 'text-amber-500 animate-pulse'}
                  />
                  <span className="font-mono font-bold text-slate-900">
                    Room {gameState.roomId}
                  </span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className="text-slate-600">
                    {roomIsPublic ? 'Public Match' : 'Private Match'}
                  </span>
                  {localAssignedColor && (
                    <>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span className="font-bold text-slate-900">
                        You: {localAssignedColor}
                      </span>
                    </>
                  )}
                </div>

                {(!localAssignedColor ||
                  roomColorPermissions?.[localAssignedColor]?.playerPermissions
                    ?.canInvitePlayers !== false) && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleCopyRoomCodeOnly}
                      className="px-2.5 py-1 rounded-lg bg-[#FAF6EE] hover:bg-[#EFE8D8] text-slate-800 flex items-center gap-1 border border-[#D8CEB8]"
                    >
                      {copiedCode ? (
                        <Check size={12} className="text-emerald-600" />
                      ) : (
                        <Copy size={12} />
                      )}
                      <span>{copiedCode ? t.codeCopied : t.copyCode}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyMatchInvite}
                      className="px-2.5 py-1 rounded-lg bg-[#FAF6EE] hover:bg-[#EFE8D8] text-slate-800 flex items-center gap-1 border border-[#D8CEB8]"
                    >
                      {copiedInvite ? (
                        <Check size={12} className="text-emerald-600" />
                      ) : (
                        <Copy size={12} />
                      )}
                      <span>{copiedInvite ? t.copied : t.copyInvite}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleShareMatchInvite}
                      className="p-1.5 rounded-lg bg-blue-50 text-[#1D4ED8] border border-blue-200"
                      title="Share Invite"
                    >
                      <Share2 size={13} />
                    </button>
                  </div>
                )}
              </div>
            )}

            {onlineError && (
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center justify-between gap-2">
                <span>{onlineError}</span>
                <button
                  type="button"
                  onClick={() => setOnlineError(null)}
                  className="text-red-500 hover:text-red-800 font-bold px-1.5"
                >
                  ✕
                </button>
              </div>
            )}

            {/* Waiting for Online Players Banner */}
            {gameState.turnPhase === 'WAITING_FOR_PLAYERS' && (
              <div className="p-4 rounded-2xl bg-white border border-[#E2D9C5] space-y-3 text-center shadow-sm">
                <div className="text-sm font-bold text-slate-900">
                  {t.waitingForPlayers}
                </div>
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-xl bg-[#FAF6EE] border border-[#D8CEB8]">
                  <span className="text-xs text-slate-600">Room Code:</span>
                  <span className="font-mono font-extrabold text-lg text-[#1D4ED8] tracking-widest">
                    {gameState.roomId}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {gameState.players.map((p) => {
                    const hasClaimed = Boolean(p.sessionId) || p.isAI;
                    return (
                      <div
                        key={p.color}
                        className="p-2 rounded-xl bg-[#FAF6EE] border border-[#E2D9C5] flex items-center justify-between text-xs"
                      >
                        <span className="font-bold text-slate-900">{p.color}</span>
                        <span className={hasClaimed ? 'text-emerald-700 font-semibold' : 'text-slate-400'}>
                          {hasClaimed ? p.name : 'Waiting...'}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleAddBotOnline}
                    className="px-3.5 py-2 rounded-xl bg-[#FAF6EE] hover:bg-[#EFE8D8] text-slate-800 text-xs font-bold flex items-center gap-1.5 border border-[#D8CEB8]"
                  >
                    <UserPlus size={14} />
                    <span>{t.addBot}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleStartOnlineNow}
                    className="px-4 py-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-bold flex items-center gap-1.5"
                  >
                    <Play size={14} fill="currentColor" />
                    <span>{t.startMatchNow}</span>
                  </button>
                </div>
              </div>
            )}

            {/* 4-Color Classic Ludo Board */}
            <LudoBoardView
              gameState={gameState}
              localPlayerColor={localAssignedColor}
              onSelectToken={handleSelectToken}
            />

            {/* Bottom Turn & Dice Control Bar */}
            {gameState.turnPhase !== 'GAME_OVER' ? (
              <div className="rounded-2xl bg-white border border-[#E2D9C5] p-3.5 flex items-center justify-between gap-3 shadow-sm">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    {activePlayer && (
                      <span
                        className={`px-2.5 py-0.5 rounded-md font-bold text-xs border ${
                          COLOR_BADGE[activePlayer.color]
                        }`}
                      >
                        {activePlayer.color}
                      </span>
                    )}
                    <span className="font-bold text-sm text-slate-900 truncate">
                      {activePlayer?.name}
                    </span>
                  </div>

                  <div className="text-xs text-[#1D4ED8] font-semibold mt-1 truncate">
                    {gameState.turnPhase === 'WAITING_FOR_ROLL'
                      ? isMyTurn
                        ? t.yourTurnRoll
                        : t.waitingTurn
                      : gameState.turnPhase === 'WAITING_FOR_MOVE'
                      ? isMyTurn
                        ? t.selectTokenMove
                        : `${activePlayer?.name} choosing token...`
                      : t.waitingForPlayers}
                  </div>

                  {gameState.lastEvent && (
                    <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {gameState.lastEvent.playerName}: Rolled {gameState.lastEvent.diceValue} ·{' '}
                      {gameState.lastEvent.reason}
                    </div>
                  )}
                </div>

                {/* Natural Classic Dice Widget + Roll Button */}
                <div className="flex items-center gap-3 shrink-0">
                  <div
                    onClick={handleRollDice}
                    className={
                      gameState.turnPhase === 'WAITING_FOR_ROLL' && isMyTurn
                        ? 'cursor-pointer hover:scale-105 transition-transform'
                        : 'opacity-80'
                    }
                  >
                    <DiceFace
                      value={
                        ((gameState.currentDice ?? gameState.lastEvent?.diceValue ?? 6) as DiceValue)
                      }
                      size="md"
                      isRolling={isDiceRollingAnim}
                      isPoweredOn={true}
                    />
                  </div>

                  <button
                    type="button"
                    disabled={
                      gameState.turnPhase !== 'WAITING_FOR_ROLL' || !isMyTurn || isDiceRollingAnim
                    }
                    onClick={handleRollDice}
                    className={`px-4 py-3 rounded-xl font-bold text-xs sm:text-sm transition-all whitespace-nowrap ${
                      gameState.turnPhase === 'WAITING_FOR_ROLL' && isMyTurn
                        ? 'bg-[#1D4ED8] hover:bg-[#1E40AF] text-white shadow-sm active:scale-95'
                        : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                    }`}
                  >
                    {isDiceRollingAnim ? t.rolling : t.rollDice}
                  </button>
                </div>
              </div>
            ) : (
              /* Victory Results Card */
              <div className="rounded-3xl bg-white border-2 border-amber-400 p-5 text-center space-y-4 shadow-md">
                <div className="flex items-center justify-center gap-2 text-amber-600">
                  <Trophy size={24} />
                  <h2 className="font-extrabold text-xl text-slate-900">{t.winnerTitle}</h2>
                </div>

                <div className="space-y-2">
                  {gameState.winnerOrder.map((color, idx) => {
                    const plr = gameState.players.find((p) => p.color === color);
                    return (
                      <div
                        key={color}
                        className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-[#FAF6EE] border border-[#E2D9C5]"
                      >
                        <span className="font-bold text-sm text-amber-700 tabular-nums">
                          #{idx + 1} Place
                        </span>
                        <span className="font-bold text-slate-900">{plr?.name || color}</span>
                        <span
                          className={`px-2 py-0.5 rounded text-xs font-bold ${COLOR_BADGE[color]}`}
                        >
                          {color}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      gameState.mode === 'ONLINE_MULTIPLAYER'
                        ? handleCreateOnlineRoom(roomIsPublic, gameState.roomId)
                        : handleStartOfflineGame(gameState.mode)
                    }
                    className="px-5 py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-bold text-sm flex items-center gap-1.5"
                  >
                    <RotateCcw size={15} />
                    <span>{t.playAgain}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleLeaveGame}
                    className="px-4 py-2.5 rounded-xl bg-[#FAF6EE] hover:bg-[#EFE8D8] border border-[#D8CEB8] text-slate-800 font-bold text-sm"
                  >
                    {t.backToLobby}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Public User Register / Login / Account Profile Modal */}
      {authModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-white border border-[#E2D9C5] p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <User size={18} className="text-[#1D4ED8]" />
                <h3 className="font-bold text-base text-slate-900">
                  {authMode === 'PROFILE' && currentUser
                    ? 'Player Account & Rewards'
                    : authMode === 'REGISTER'
                    ? 'Create Player Account'
                    : 'Player Sign In'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X size={16} />
              </button>
            </div>

            {authMode === 'PROFILE' && currentUser ? (
              <div className="space-y-4">
                <div className="p-3.5 rounded-2xl bg-[#FAF6EE] border border-[#E2D9C5] space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Player Name</span>
                    <span className="font-bold text-slate-900">{currentUser.name}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Email</span>
                    <span className="font-mono text-slate-800">{currentUser.email}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Coin Wallet</span>
                    <span className="font-bold text-amber-700 tabular-nums">
                      {dailyClaimStatus?.coinsBalance ?? currentUser.coinsBalance ?? 0} Coins
                    </span>
                  </div>
                </div>

                {/* Recent Match History */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-600">
                    Recent Match History ({userHistory.length})
                  </div>
                  {userHistory.length === 0 ? (
                    <div className="text-xs text-slate-400 py-3 text-center bg-slate-50 rounded-xl">
                      No matches recorded yet. Start a match to track your stats!
                    </div>
                  ) : (
                    <div className="max-h-36 overflow-y-auto space-y-1.5">
                      {userHistory.slice(0, 8).map((h) => (
                        <div
                          key={h.id}
                          className="p-2 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between text-xs"
                        >
                          <div>
                            <span className="font-mono font-bold text-slate-800">{h.roomId}</span>
                            <span className="text-slate-500 ml-2">
                              {h.assignedColor} · {h.playerCount}P
                            </span>
                          </div>
                          <span className="text-slate-600 font-medium">
                            {h.myRank ? `#${h.myRank} Place` : h.turnPhase}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={handlePublicLogout}
                    className="px-3.5 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold flex items-center gap-1.5"
                  >
                    <LogOut size={14} />
                    <span>Sign Out</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-[#1D4ED8] text-white text-xs font-bold"
                  >
                    Continue Playing
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handlePublicAuthSubmit} className="space-y-3">
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('LOGIN');
                      setAuthError(null);
                    }}
                    className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                      authMode === 'LOGIN'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Login
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('REGISTER');
                      setAuthError(null);
                    }}
                    className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                      authMode === 'REGISTER'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Register
                  </button>
                </div>

                {authMessage && (
                  <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs">
                    {authMessage}
                  </div>
                )}

                {authError && (
                  <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
                    {authError}
                  </div>
                )}

                {authMode === 'REGISTER' && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        value={authName}
                        onChange={(e) => setAuthName(e.target.value)}
                        placeholder="Enter your name"
                        className="w-full px-3.5 py-2 rounded-xl bg-[#FAF6EE] border border-[#D8CEB8] text-slate-900 text-sm focus:outline-none focus:border-[#1D4ED8]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Username (Optional)
                      </label>
                      <input
                        type="text"
                        value={authUsername}
                        onChange={(e) => setAuthUsername(e.target.value)}
                        placeholder="Choose a player handle"
                        className="w-full px-3.5 py-2 rounded-xl bg-[#FAF6EE] border border-[#D8CEB8] text-slate-900 text-sm focus:outline-none focus:border-[#1D4ED8]"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3.5 py-2 rounded-xl bg-[#FAF6EE] border border-[#D8CEB8] text-slate-900 text-sm focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full px-3.5 py-2 rounded-xl bg-[#FAF6EE] border border-[#D8CEB8] text-slate-900 text-sm focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-bold text-sm transition-colors"
                >
                  {authLoading
                    ? 'Please wait...'
                    : authMode === 'REGISTER'
                    ? 'Create Account'
                    : 'Sign In'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      <footer className="w-full max-w-xl text-center py-2 text-[11px] text-slate-500">
        LUDO MASTER · Classic 4-Color Strategy Board Game
      </footer>
    </div>
  );
};
