/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * PUBLIC USER & CUSTOMER CONTROLLER PORTAL (/user, /login, /register, /controller)
 * - Public Users: Self-registration (no admin approval required), login, logout,
 *   forgot password recovery, profile & password management, online/offline Ludo
 *   gameplay launcher, private room creation/joining, and own game history.
 * - Controller Customers: Strictly tenant-isolated controller deck, assigned colours
 *   (RED, GREEN, YELLOW, BLUE), paired devices, permitted rooms, usage history, and
 *   license status with real-time WebSocket sync.
 * - Automatic Role Redirection: Redirects JOMY_SUPER_ADMIN to /?portal=jomy-admin
 *   and STAFF_ADMIN to /?portal=admin upon login.
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { ControllerWorkspace } from './ControllerWorkspace';
import {
  Lock,
  LogOut,
  Smartphone,
  ShieldCheck,
  Key,
  Activity,
  Trash2,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Sliders,
  Palette,
  Wifi,
  UserPlus,
  User,
  Gamepad2,
  History,
  HelpCircle,
  ArrowRight,
} from 'lucide-react';

type PlayerColor = 'RED' | 'GREEN' | 'YELLOW' | 'BLUE';
const ALL_COLORS: PlayerColor[] = ['RED', 'GREEN', 'YELLOW', 'BLUE'];

interface AuthorizedDevice {
  deviceId: string;
  deviceName: string;
  role: 'controller' | 'receiver';
  pairedAt: number;
  lastSeen: number;
  status: 'AUTHORIZED' | 'REVOKED';
}

interface ControllerCommandLog {
  id: string;
  timestamp: number;
  roomCode: string;
  diceValue: number;
  mode: 'MANUAL' | 'RANDOM';
  appliedToBoard: boolean;
  ackConfirmed: boolean;
  statusMessage: string;
  targetColor?: PlayerColor;
}

interface ControllerInstance {
  id: string;
  name: string;
  customerId: string;
  customerEmail: string;
  customerName: string;
  status: 'ACTIVE' | 'SUSPENDED';
  licenseId: string;
  licenseTier: string;
  licenseExpiresAt: number | null;
  maxDevices: number;
  authorizedDevices: AuthorizedDevice[];
  allowedRooms: string[];
  activeRoomCode: string;
  assignedColors?: PlayerColor[];
  settings: {
    allowManualDice: boolean;
    allowDirectBoardInject: boolean;
    strictTurnCheck: boolean;
  };
  usageStats: {
    totalCommandsSent: number;
    totalAcksConfirmed: number;
    lastUsedAt: number | null;
  };
  commandHistory: ControllerCommandLog[];
}

interface RoomColorSlot {
  color: PlayerColor;
  roomCode: string;
  assignedPlayerName: string | null;
  assignedCustomerId: string | null;
  assignedCustomerEmail: string | null;
  assignedControllerId: string | null;
  controllerEnabled: boolean;
  diceCommandPermitted: boolean;
}

interface UserGameHistoryEntry {
  id: string;
  userId?: string;
  sessionId?: string;
  roomId: string;
  mode: 'OFFLINE_AI' | 'OFFLINE_PASS' | 'ONLINE_MULTIPLAYER';
  isPublic: boolean;
  playerCount: 2 | 4;
  assignedColor: PlayerColor;
  turnPhase: string;
  winnerOrder: PlayerColor[];
  myRank: number | null;
  totalMoves: number;
  updatedAt: number;
}

interface AuthenticatedUser {
  id: string;
  username?: string;
  email: string;
  name: string;
  role:
    | 'NORMAL_USER'
    | 'PUBLIC_USER'
    | 'CONTROLLER_CUSTOMER'
    | 'STAFF_ADMIN'
    | 'JOMY_SUPER_ADMIN';
  status: string;
}

const COLOR_PILL_STYLES: Record<PlayerColor, string> = {
  RED: 'bg-red-600 text-white',
  GREEN: 'bg-green-600 text-white',
  YELLOW: 'bg-yellow-400 text-black',
  BLUE: 'bg-blue-600 text-white',
};

const STORAGE_TOKEN_KEY = 'ludo_customer_portal_token';
const ADMIN_TOKEN_KEY = 'ludo_jomy_super_admin_token';

export interface CustomerControllerPortalProps {
  onNavigateToGame?: () => void;
  onNavigateToAdmin?: () => void;
  onNavigateToStaffAdmin?: () => void;
}

export const CustomerControllerPortal: React.FC<CustomerControllerPortalProps> = ({
  onNavigateToAdmin,
  onNavigateToStaffAdmin,
}) => {
  const [token, setToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem(STORAGE_TOKEN_KEY);
    } catch {
      return null;
    }
  });
  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [controllers, setControllers] = useState<ControllerInstance[]>([]);
  const [gameHistory, setGameHistory] = useState<UserGameHistoryEntry[]>([]);
  const [selectedCtrlId, setSelectedCtrlId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<
    'PLAY_LUDO' | 'DECK' | 'COLORS' | 'DEVICES' | 'HISTORY' | 'GAME_HISTORY' | 'PROFILE'
  >('DECK');
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [roomColors, setRoomColors] = useState<Record<PlayerColor, RoomColorSlot> | null>(null);

  // Auth screen mode: LOGIN | REGISTER | FORGOT
  const [authMode, setAuthMode] = useState<'LOGIN' | 'REGISTER' | 'FORGOT'>(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search).get('portal');
      if (p === 'register' || window.location.pathname.toLowerCase().startsWith('/register')) {
        return 'REGISTER';
      }
    }
    return 'LOGIN';
  });

  // Login / Register / Forgot Password states
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [regName, setRegName] = useState<string>('');
  const [regUsername, setRegUsername] = useState<string>('');
  const [recoveryCode, setRecoveryCode] = useState<string>('');
  const [generatedRecoveryHint, setGeneratedRecoveryHint] = useState<string | null>(null);
  const [newResetPassword, setNewResetPassword] = useState<string>('');
  const [recoveryStep, setRecoveryStep] = useState<'REQUEST' | 'CONFIRM'>('REQUEST');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSuccess, setAuthSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  // Profile & Password management states
  const [profName, setProfName] = useState<string>('');
  const [profUsername, setProfUsername] = useState<string>('');
  const [profEmail, setProfEmail] = useState<string>('');
  const [profFeedback, setProfFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [curPassword, setCurPassword] = useState<string>('');
  const [nextPassword, setNextPassword] = useState<string>('');
  const [passFeedback, setPassFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Private room quick-create & quick-join states
  const [quickPlayerCount, setQuickPlayerCount] = useState<2 | 4>(2);
  const [quickJoinCode, setQuickJoinCode] = useState<string>('');
  const [quickRoomError, setQuickRoomError] = useState<string | null>(null);
  const [creatingRoom, setCreatingRoom] = useState<boolean>(false);

  // Room binding update
  const [roomCodeInput, setRoomCodeInput] = useState<string>('');
  const [roomUpdateMsg, setRoomUpdateMsg] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);

  const redirectAdminIfNeeded = useCallback(
    (authUser: AuthenticatedUser, activeToken: string) => {
      if (authUser.role === 'JOMY_SUPER_ADMIN') {
        try {
          localStorage.setItem(ADMIN_TOKEN_KEY, activeToken);
          localStorage.removeItem(STORAGE_TOKEN_KEY);
        } catch {
          // Ignore
        }
        if (onNavigateToAdmin) {
          onNavigateToAdmin();
        } else {
          window.location.href = '/jomy-admin';
        }
        return true;
      }
      if (authUser.role === 'STAFF_ADMIN') {
        try {
          localStorage.setItem(ADMIN_TOKEN_KEY, activeToken);
          localStorage.removeItem(STORAGE_TOKEN_KEY);
        } catch {
          // Ignore
        }
        if (onNavigateToStaffAdmin) {
          onNavigateToStaffAdmin();
        } else {
          window.location.href = '/admin';
        }
        return true;
      }
      return false;
    },
    [onNavigateToAdmin, onNavigateToStaffAdmin]
  );

  const fetchRoomColorStatus = useCallback(async (activeToken: string, roomCode: string) => {
    if (!roomCode) return;
    try {
      const res = await fetch(`/api/colors/${encodeURIComponent(roomCode)}`, {
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setRoomColors(data.colorAssignments || data.colors || null);
      }
    } catch {
      // Ignore
    }
  }, []);

  const fetchCustomerSession = useCallback(
    async (activeToken: string) => {
      try {
        const res = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${activeToken}` },
        });
        if (!res.ok) {
          setToken(null);
          setUser(null);
          localStorage.removeItem(STORAGE_TOKEN_KEY);
          return;
        }
        const data = await res.json();
        if (data.user && redirectAdminIfNeeded(data.user, activeToken)) {
          return;
        }
        setUser(data.user);
        setProfName(data.user?.name || '');
        setProfUsername(data.user?.username || '');
        setProfEmail(data.user?.email || '');
        setGameHistory(data.gameHistory || []);

        const list: ControllerInstance[] = data.controllers || [];
        setControllers(list);
        if (list.length > 0) {
          const targetId =
            selectedCtrlId && list.some((c) => c.id === selectedCtrlId)
              ? selectedCtrlId
              : list[0].id;
          setSelectedCtrlId(targetId);
          const targetCtrl = list.find((c) => c.id === targetId) || list[0];
          if (targetCtrl?.activeRoomCode) {
            fetchRoomColorStatus(activeToken, targetCtrl.activeRoomCode);
          }
        } else {
          setActiveTab((prev) =>
            prev === 'DECK' || prev === 'COLORS' || prev === 'DEVICES' || prev === 'HISTORY'
              ? 'PLAY_LUDO'
              : prev
          );
        }
      } catch {
        // Ignore network hiccup
      }
    },
    [selectedCtrlId, fetchRoomColorStatus, redirectAdminIfNeeded]
  );

  // Real-time WebSocket PORTAL_SUBSCRIBE sync with automatic reconnect & iOS Safari foreground recovery
  useEffect(() => {
    if (!token) return;
    fetchCustomerSession(token);

    let disposed = false;
    let reconnectTimer: number | null = null;

    const connectPortalWs = () => {
      if (disposed) return;
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) return;
        setWsConnected(true);
        ws.send(JSON.stringify({ type: 'PORTAL_SUBSCRIBE', token }));
      };

      ws.onmessage = (e) => {
        try {
          const msg = JSON.parse(e.data);
          if (msg.type === 'PORTAL_SYNC' || msg.type === 'PLATFORM_SYNC_EVENT') {
            fetchCustomerSession(token);
          }
        } catch {
          // Ignore
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        setWsConnected(false);
        reconnectTimer = window.setTimeout(connectPortalWs, 2500);
      };
    };

    connectPortalWs();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchCustomerSession(token);
        if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
          connectPortalWs();
        }
      }
    };
    window.addEventListener('visibilitychange', onVisibility);

    return () => {
      disposed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      window.removeEventListener('visibilitychange', onVisibility);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
  }, [token, fetchCustomerSession]);

  const activeController =
    controllers.find((c) => c.id === selectedCtrlId) || controllers[0] || null;

  useEffect(() => {
    if (activeController && token) {
      setRoomCodeInput(activeController.activeRoomCode);
      fetchRoomColorStatus(token, activeController.activeRoomCode);
    }
  }, [activeController, token, fetchRoomColorStatus]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSuccess(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, portal: 'controller' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Login failed');
        setLoading(false);
        return;
      }
      if (data.user && redirectAdminIfNeeded(data.user, data.token)) {
        return;
      }
      localStorage.setItem(STORAGE_TOKEN_KEY, data.token);
      setToken(data.token);
      setUser(data.user);
      setProfName(data.user?.name || '');
      setProfUsername(data.user?.username || '');
      setProfEmail(data.user?.email || '');
      setControllers(data.controllers || []);
      setGameHistory(data.gameHistory || []);
      if (data.controllers?.length > 0) {
        setSelectedCtrlId(data.controllers[0].id);
        setActiveTab('DECK');
      } else {
        setActiveTab('PLAY_LUDO');
      }
    } catch {
      setAuthError('Network error connecting to authentication server');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSuccess(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: regName,
          username: regUsername || undefined,
          email,
          password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Registration failed');
        setLoading(false);
        return;
      }
      localStorage.setItem(STORAGE_TOKEN_KEY, data.token);
      setToken(data.token);
      setUser(data.user);
      setProfName(data.user?.name || '');
      setProfUsername(data.user?.username || '');
      setProfEmail(data.user?.email || '');
      setControllers(data.controllers || []);
      setGameHistory(data.gameHistory || []);
      setActiveTab('PLAY_LUDO');
    } catch {
      setAuthError('Network error during registration');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSuccess(null);
    setGeneratedRecoveryHint(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Password recovery request failed');
        setLoading(false);
        return;
      }
      setRecoveryStep('CONFIRM');
      if (data.recoveryCode) {
        setRecoveryCode(String(data.recoveryCode));
        setGeneratedRecoveryHint(`Verification Code: ${data.recoveryCode}`);
      }
      setAuthSuccess(data.message || 'Recovery code generated. Enter your new password below.');
    } catch {
      setAuthError('Network error requesting recovery code');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSuccess(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          recoveryCode,
          newPassword: newResetPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Password reset failed');
        setLoading(false);
        return;
      }
      setAuthSuccess('Password updated! You can now sign in with your new password.');
      setPassword(newResetPassword);
      setGeneratedRecoveryHint(null);
      setRecoveryStep('REQUEST');
      setAuthMode('LOGIN');
    } catch {
      setAuthError('Network error completing password reset');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    if (token) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // Ignore
      }
    }
    localStorage.removeItem(STORAGE_TOKEN_KEY);
    setToken(null);
    setUser(null);
    setControllers([]);
    setGameHistory([]);
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setProfFeedback(null);
    const res = await fetch('/api/auth/profile', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: profName,
        username: profUsername,
        email: profEmail,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setProfFeedback({ type: 'err', text: data.error || 'Failed to update profile' });
      return;
    }
    setUser((prev) => (prev ? { ...prev, ...data.user } : data.user));
    setProfFeedback({ type: 'ok', text: 'Profile updated.' });
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setPassFeedback(null);
    const res = await fetch('/api/auth/change-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        currentPassword: curPassword,
        newPassword: nextPassword,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setPassFeedback({ type: 'err', text: data.error || 'Failed to change password' });
      return;
    }
    if (data.token) {
      localStorage.setItem(STORAGE_TOKEN_KEY, data.token);
      setToken(data.token);
    }
    setCurPassword('');
    setNextPassword('');
    setPassFeedback({
      type: 'ok',
      text: 'Password updated and other sessions invalidated.',
    });
  };

  const handleQuickCreatePrivateRoom = async () => {
    if (!user) return;
    setQuickRoomError(null);
    setCreatingRoom(true);
    try {
      const sessionId =
        localStorage.getItem('ludo_online_session_id') ||
        `plr-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem('ludo_online_session_id', sessionId);
      localStorage.setItem('ludo_player_name', user.name);

      const res = await fetch('/api/game/rooms/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          sessionId,
          playerName: user.name,
          playerCount: quickPlayerCount,
          isPublic: false,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.roomId) {
        setQuickRoomError(data.error || 'Failed to create private room');
        setCreatingRoom(false);
        return;
      }
      window.location.href = `/?match=${encodeURIComponent(data.roomId)}`;
    } catch {
      setQuickRoomError('Network error creating room');
      setCreatingRoom(false);
    }
  };

  const handleQuickJoinPrivateRoom = (e: React.FormEvent) => {
    e.preventDefault();
    setQuickRoomError(null);
    const clean = quickJoinCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length < 4 || clean.length > 8) {
      setQuickRoomError('Enter a valid 4–8 character room code (e.g. K7M9P2).');
      return;
    }
    if (user?.name) {
      localStorage.setItem('ludo_player_name', user.name);
    }
    window.location.href = `/?match=${encodeURIComponent(clean)}`;
  };

  const handleUpdateRoomCode = async () => {
    if (!token || !activeController) return;
    setRoomUpdateMsg(null);
    const clean = roomCodeInput.trim().toUpperCase();
    if (!/^[A-Z0-9]{4,8}$/.test(clean)) {
      setRoomUpdateMsg('Room code must be 4-8 alphanumeric characters');
      return;
    }
    const res = await fetch(`/api/controllers/${encodeURIComponent(activeController.id)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ activeRoomCode: clean }),
    });
    const data = await res.json();
    if (res.ok && data.controller) {
      setRoomUpdateMsg(`Bound to Game Room ${clean}`);
      fetchCustomerSession(token);
    } else {
      setRoomUpdateMsg(data.error || 'Failed to update room');
    }
  };

  const handleRevokeDevice = async (deviceId: string) => {
    if (!token || !activeController) return;
    const res = await fetch(
      `/api/controllers/${encodeURIComponent(activeController.id)}/devices/${encodeURIComponent(
        deviceId
      )}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    if (res.ok) {
      fetchCustomerSession(token);
    }
  };

  if (!token || !user) {
    return (
      <div className="min-h-screen bg-[#141414] text-neutral-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl bg-[#1A1A22] border border-white/10 p-6 shadow-2xl space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#2BEE34]/15 border border-[#2BEE34]/40 flex items-center justify-center text-[#2BEE34]">
                <Key size={20} />
              </div>
              <div>
                <h1 className="font-['Chakra_Petch'] font-bold text-lg text-white uppercase tracking-wider">
                  LUDO MASTER ACCOUNT PORTAL
                </h1>
                <p className="text-xs text-neutral-400">
                  Public Player Registration, Login &amp; Controller Access
                </p>
              </div>
            </div>
            <a
              href="/"
              className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-mono text-neutral-300"
            >
              ← Game
            </a>
          </div>

          {/* Auth Mode Switcher */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[#121216] border border-white/10">
            <button
              type="button"
              onClick={() => {
                setAuthMode('LOGIN');
                setAuthError(null);
              }}
              className={`py-2 rounded-xl text-xs font-['Chakra_Petch'] font-bold uppercase transition-all ${
                authMode === 'LOGIN'
                  ? 'bg-[#2BEE34] text-black'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('REGISTER');
                setAuthError(null);
                setAuthSuccess(null);
              }}
              className={`py-2 rounded-xl text-xs font-['Chakra_Petch'] font-bold uppercase transition-all ${
                authMode === 'REGISTER'
                  ? 'bg-[#2BEE34] text-black'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Register
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('FORGOT');
                setAuthError(null);
                setAuthSuccess(null);
              }}
              className={`py-2 rounded-xl text-xs font-['Chakra_Petch'] font-bold uppercase transition-all ${
                authMode === 'FORGOT'
                  ? 'bg-[#2BEE34] text-black'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Recovery
            </button>
          </div>

          {authSuccess && (
            <div className="p-3 rounded-xl bg-[#142617] border border-[#2BEE34]/40 text-[#2BEE34] text-xs flex items-center gap-2">
              <CheckCircle2 size={15} className="shrink-0" />
              <span>{authSuccess}</span>
            </div>
          )}

          {authError && (
            <div className="p-3 rounded-xl bg-red-950/50 border border-red-500/40 text-red-300 text-xs flex items-center gap-2">
              <AlertTriangle size={15} className="shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          {authMode === 'LOGIN' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-neutral-400 mb-1">
                  Email or Username
                </label>
                <input
                  type="text"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="player@example.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#121216] border border-white/15 text-white text-sm focus:outline-none focus:border-[#2BEE34]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-neutral-400 mb-1">
                  Password
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#121216] border border-white/15 text-white text-sm focus:outline-none focus:border-[#2BEE34]"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-[#2BEE34] hover:bg-[#35ff3f] text-black font-['Chakra_Petch'] font-extrabold text-sm uppercase tracking-wider transition-all"
              >
                {loading ? 'Authenticating...' : 'Sign In to Account'}
              </button>
            </form>
          )}

          {authMode === 'REGISTER' && (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold uppercase text-neutral-400 mb-1">
                  Full Display Name
                </label>
                <input
                  type="text"
                  required
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="e.g. Rahul Sharma"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#121216] border border-white/15 text-white text-sm focus:outline-none focus:border-[#2BEE34]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold uppercase text-neutral-400 mb-1">
                    Username (Optional)
                  </label>
                  <input
                    type="text"
                    value={regUsername}
                    onChange={(e) => setRegUsername(e.target.value)}
                    placeholder="rahul_ludo"
                    className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-white text-xs font-mono focus:outline-none focus:border-[#2BEE34]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-neutral-400 mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="player@example.com"
                    className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-white text-xs focus:outline-none focus:border-[#2BEE34]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-neutral-400 mb-1">
                  Password (min 6 characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create a strong password"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#121216] border border-white/15 text-white text-sm focus:outline-none focus:border-[#2BEE34]"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-[#2BEE34] hover:bg-[#35ff3f] text-black font-['Chakra_Petch'] font-extrabold text-sm uppercase tracking-wider transition-all flex items-center justify-center gap-2"
              >
                <UserPlus size={16} />
                <span>{loading ? 'Creating Account...' : 'Create Public Player Account'}</span>
              </button>
              <p className="text-[11px] text-neutral-400 text-center">
                Instant access — no mandatory admin approval required for public players.
              </p>
            </form>
          )}

          {authMode === 'FORGOT' && (
            <div className="space-y-4">
              {recoveryStep === 'REQUEST' ? (
                <form onSubmit={handleRequestRecovery} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold uppercase text-neutral-400 mb-1">
                      Account Email Address
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Enter your registered email"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#121216] border border-white/15 text-white text-sm focus:outline-none focus:border-[#2BEE34]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 rounded-xl bg-[#2BEE34] hover:bg-[#35ff3f] text-black font-['Chakra_Petch'] font-extrabold text-sm uppercase tracking-wider"
                  >
                    {loading ? 'Generating Code...' : 'Request 6-Digit Recovery Code'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleConfirmRecovery} className="space-y-3.5">
                  {generatedRecoveryHint && (
                    <div className="p-2.5 rounded-xl bg-[#142617] border border-[#2BEE34]/40 text-xs font-mono text-[#2BEE34]">
                      {generatedRecoveryHint}
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-semibold uppercase text-neutral-400 mb-1">
                      6-Digit Recovery Code
                    </label>
                    <input
                      type="text"
                      required
                      value={recoveryCode}
                      onChange={(e) => setRecoveryCode(e.target.value)}
                      placeholder="123456"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#121216] border border-white/15 text-[#2BEE34] font-mono text-sm focus:outline-none focus:border-[#2BEE34]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase text-neutral-400 mb-1">
                      New Password (min 6 chars)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={newResetPassword}
                      onChange={(e) => setNewResetPassword(e.target.value)}
                      placeholder="Enter new password"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#121216] border border-white/15 text-white text-sm focus:outline-none focus:border-[#2BEE34]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 rounded-xl bg-[#2BEE34] hover:bg-[#35ff3f] text-black font-['Chakra_Petch'] font-extrabold text-sm uppercase tracking-wider"
                  >
                    {loading ? 'Resetting Password...' : 'Confirm & Reset Password'}
                  </button>
                </form>
              )}
            </div>
          )}

          <div className="pt-3 border-t border-white/10 space-y-2 text-center">
            <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-mono">
              <a
                href="/?portal=admin"
                className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-neutral-300 border border-white/10"
              >
                Staff Admin Login
              </a>
              <a
                href="/?portal=jomy-admin"
                className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-[#2BEE34] border border-[#2BEE34]/30"
              >
                Super Admin Portal
              </a>
              <a
                href="/jomy-product"
                className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-neutral-300 border border-white/10"
              >
                Controller Plans
              </a>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const assignedColors = activeController?.assignedColors || ALL_COLORS;

  return (
    <div className="min-h-screen bg-[#141414] text-neutral-100 p-3 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Top User / Customer Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-[#1A1A22] border border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#2BEE34]/15 border border-[#2BEE34]/40 flex items-center justify-center text-[#2BEE34]">
              <ShieldCheck size={18} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-['Chakra_Petch'] font-bold text-base text-white uppercase">
                  {user.name}
                </span>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-[#2BEE34]/15 text-[#2BEE34] border border-[#2BEE34]/30">
                  {user.role}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-mono uppercase flex items-center gap-1 border ${
                    wsConnected
                      ? 'bg-[#132916] border-[#2BEE34]/50 text-[#2BEE34]'
                      : 'bg-neutral-800 border-white/10 text-neutral-400'
                  }`}
                >
                  <Wifi size={10} />
                  <span>{wsConnected ? 'LIVE' : 'SYNC'}</span>
                </span>
              </div>
              <div className="text-xs text-neutral-400 font-mono">
                ID: {user.id} · {user.email}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/"
              className="px-3 py-1.5 rounded-xl bg-[#2BEE34] hover:bg-[#35ff3f] text-black font-['Chakra_Petch'] font-extrabold text-xs uppercase flex items-center gap-1.5"
            >
              <Gamepad2 size={14} />
              <span>Play Ludo Board</span>
            </a>

            {controllers.length > 1 && (
              <select
                value={selectedCtrlId}
                onChange={(e) => setSelectedCtrlId(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-[#121216] border border-white/15 text-xs font-mono text-[#2BEE34]"
              >
                {controllers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.id})
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => token && fetchCustomerSession(token)}
              className="p-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 border border-white/10"
              title="Refresh Status"
            >
              <RefreshCw size={15} />
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="px-3 py-1.5 rounded-xl bg-red-950/40 hover:bg-red-900/50 border border-red-500/30 text-red-300 text-xs font-semibold flex items-center gap-1.5"
            >
              <LogOut size={14} />
              <span>Logout</span>
            </button>
          </div>
        </header>

        {/* Sub-Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-2">
          <button
            type="button"
            onClick={() => setActiveTab('PLAY_LUDO')}
            className={`px-3.5 py-2 rounded-xl text-xs font-['Chakra_Petch'] font-bold uppercase flex items-center gap-1.5 ${
              activeTab === 'PLAY_LUDO'
                ? 'bg-[#2BEE34] text-black'
                : 'bg-[#1A1A22] text-neutral-400 hover:text-white'
            }`}
          >
            <Gamepad2 size={14} />
            <span>Play Ludo &amp; Private Rooms</span>
          </button>

          {activeController && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('DECK')}
                className={`px-3.5 py-2 rounded-xl text-xs font-['Chakra_Petch'] font-bold uppercase flex items-center gap-1.5 ${
                  activeTab === 'DECK'
                    ? 'bg-[#2BEE34] text-black'
                    : 'bg-[#1A1A22] text-neutral-400 hover:text-white'
                }`}
              >
                <Sliders size={14} />
                <span>Live Controller Deck</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('COLORS')}
                className={`px-3.5 py-2 rounded-xl text-xs font-['Chakra_Petch'] font-bold uppercase flex items-center gap-1.5 ${
                  activeTab === 'COLORS'
                    ? 'bg-[#2BEE34] text-black'
                    : 'bg-[#1A1A22] text-neutral-400 hover:text-white'
                }`}
              >
                <Palette size={14} />
                <span>Room 4-Colours</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('DEVICES')}
                className={`px-3.5 py-2 rounded-xl text-xs font-['Chakra_Petch'] font-bold uppercase flex items-center gap-1.5 ${
                  activeTab === 'DEVICES'
                    ? 'bg-[#2BEE34] text-black'
                    : 'bg-[#1A1A22] text-neutral-400 hover:text-white'
                }`}
              >
                <Smartphone size={14} />
                <span>Paired Devices ({activeController.authorizedDevices.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('HISTORY')}
                className={`px-3.5 py-2 rounded-xl text-xs font-['Chakra_Petch'] font-bold uppercase flex items-center gap-1.5 ${
                  activeTab === 'HISTORY'
                    ? 'bg-[#2BEE34] text-black'
                    : 'bg-[#1A1A22] text-neutral-400 hover:text-white'
                }`}
              >
                <Activity size={14} />
                <span>Controller Log ({activeController.commandHistory.length})</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('GAME_HISTORY')}
            className={`px-3.5 py-2 rounded-xl text-xs font-['Chakra_Petch'] font-bold uppercase flex items-center gap-1.5 ${
              activeTab === 'GAME_HISTORY'
                ? 'bg-[#2BEE34] text-black'
                : 'bg-[#1A1A22] text-neutral-400 hover:text-white'
            }`}
          >
            <History size={14} />
            <span>My Game History ({gameHistory.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('PROFILE')}
            className={`px-3.5 py-2 rounded-xl text-xs font-['Chakra_Petch'] font-bold uppercase flex items-center gap-1.5 ${
              activeTab === 'PROFILE'
                ? 'bg-[#2BEE34] text-black'
                : 'bg-[#1A1A22] text-neutral-400 hover:text-white'
            }`}
          >
            <User size={14} />
            <span>Profile &amp; Password</span>
          </button>
        </div>

        {/* ====================================================================
            TAB: PLAY LUDO ONLINE / OFFLINE & CREATE / JOIN PRIVATE ROOMS
           ==================================================================== */}
        {activeTab === 'PLAY_LUDO' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-5 rounded-2xl bg-[#1A1A22] border border-[#2BEE34]/40 space-y-3">
              <div className="font-['Chakra_Petch'] font-extrabold text-sm uppercase text-[#2BEE34]">
                1. Create Private Room
              </div>
              <p className="text-xs text-neutral-400">
                Host an authoritative private room and share your 6-character invite code across
                iPhone and Android devices.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setQuickPlayerCount(2)}
                  className={`py-2 rounded-xl text-xs font-bold uppercase border ${
                    quickPlayerCount === 2
                      ? 'bg-[#2BEE34] text-black border-[#2BEE34]'
                      : 'bg-[#121216] text-neutral-400 border-white/10'
                  }`}
                >
                  2 Players
                </button>
                <button
                  type="button"
                  onClick={() => setQuickPlayerCount(4)}
                  className={`py-2 rounded-xl text-xs font-bold uppercase border ${
                    quickPlayerCount === 4
                      ? 'bg-[#2BEE34] text-black border-[#2BEE34]'
                      : 'bg-[#121216] text-neutral-400 border-white/10'
                  }`}
                >
                  4 Players
                </button>
              </div>
              <button
                type="button"
                disabled={creatingRoom}
                onClick={handleQuickCreatePrivateRoom}
                className="w-full py-2.5 rounded-xl bg-[#2BEE34] hover:bg-[#35ff3f] text-black font-['Chakra_Petch'] font-extrabold text-xs uppercase flex items-center justify-center gap-1.5"
              >
                <span>{creatingRoom ? 'Creating Room...' : 'Create Private Room Now'}</span>
                <ArrowRight size={14} />
              </button>
            </div>

            <form
              onSubmit={handleQuickJoinPrivateRoom}
              className="p-5 rounded-2xl bg-[#1A1A22] border border-white/10 space-y-3"
            >
              <div className="font-['Chakra_Petch'] font-extrabold text-sm uppercase text-white">
                2. Join Private Room by Code
              </div>
              <p className="text-xs text-neutral-400">
                Enter the 6-character room code shared by the room host to join immediately.
              </p>
              <input
                type="text"
                maxLength={8}
                value={quickJoinCode}
                onChange={(e) => setQuickJoinCode(e.target.value.toUpperCase())}
                placeholder="ROOM CODE (e.g. UXME8K)"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#121216] border border-white/15 font-mono font-bold text-sm text-[#2BEE34] uppercase"
              />
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-['Chakra_Petch'] font-extrabold text-xs uppercase border border-white/15"
              >
                Join Private Room →
              </button>
              {quickRoomError && (
                <div className="text-xs text-red-400 font-mono">{quickRoomError}</div>
              )}
            </form>

            <div className="p-5 rounded-2xl bg-[#1A1A22] border border-white/10 space-y-3 flex flex-col justify-between">
              <div className="space-y-2">
                <div className="font-['Chakra_Petch'] font-extrabold text-sm uppercase text-white">
                  3. Online Matchmaking &amp; Offline AI
                </div>
                <p className="text-xs text-neutral-400">
                  Play fair competitive public matchmaking, local Pass &amp; Play, or vs Smart AI
                  Bots on the main Ludo Master arena.
                </p>
              </div>
              <a
                href="/"
                className="w-full py-2.5 rounded-xl bg-[#2BEE34]/15 hover:bg-[#2BEE34]/25 border border-[#2BEE34]/40 text-[#2BEE34] font-['Chakra_Petch'] font-extrabold text-xs uppercase text-center block"
              >
                Launch Ludo Master Arena →
              </a>
            </div>
          </div>
        )}

        {/* ====================================================================
            TAB: MY GAME HISTORY (STRICT USER TENANT ISOLATION)
           ==================================================================== */}
        {activeTab === 'GAME_HISTORY' && (
          <div className="rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white">
                My Ludo Match History ({gameHistory.length})
              </h2>
              <span className="text-xs font-mono text-[#2BEE34]">
                Private to {user.email}
              </span>
            </div>
            {gameHistory.length === 0 ? (
              <p className="text-xs text-neutral-400 py-4">
                No recorded matches yet. Create or join a room to start tracking your match history!
              </p>
            ) : (
              <div className="space-y-2">
                {gameHistory.map((h) => (
                  <div
                    key={h.id}
                    className="p-3 rounded-xl bg-[#121216] border border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`px-2 py-0.5 rounded font-bold text-[10px] uppercase ${
                          COLOR_PILL_STYLES[h.assignedColor] || 'bg-red-600 text-white'
                        }`}
                      >
                        {h.assignedColor}
                      </span>
                      <div>
                        <div className="font-bold text-white font-mono">
                          Room {h.roomId} · {h.mode.replace(/_/g, ' ')} ({h.playerCount}P)
                        </div>
                        <div className="text-[11px] text-neutral-400">
                          Status: {h.turnPhase} · Moves: {h.totalMoves}{' '}
                          {h.myRank ? `· Finished Rank #${h.myRank}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <a
                        href={`/?match=${encodeURIComponent(h.roomId)}`}
                        className="px-2.5 py-1 rounded-lg bg-[#2BEE34]/15 border border-[#2BEE34]/40 text-[#2BEE34] font-mono text-[11px]"
                      >
                        Rejoin Room
                      </a>
                      <span className="text-[11px] font-mono text-neutral-500">
                        {new Date(h.updatedAt).toLocaleString()}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ====================================================================
            TAB: PROFILE & PASSWORD MANAGEMENT
           ==================================================================== */}
        {activeTab === 'PROFILE' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <form
              onSubmit={handleUpdateProfile}
              className="p-5 rounded-2xl bg-[#1A1A22] border border-white/10 space-y-3.5"
            >
              <div className="font-['Chakra_Petch'] font-bold text-sm uppercase text-[#2BEE34]">
                Manage Account Profile
              </div>
              <div>
                <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                  Display Name
                </label>
                <input
                  type="text"
                  required
                  value={profName}
                  onChange={(e) => setProfName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                  Username
                </label>
                <input
                  type="text"
                  value={profUsername}
                  onChange={(e) => setProfUsername(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={profEmail}
                  onChange={(e) => setProfEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                />
              </div>
              {profFeedback && (
                <div
                  className={`p-2.5 rounded-xl text-xs font-mono border ${
                    profFeedback.type === 'ok'
                      ? 'bg-[#142617] border-[#2BEE34]/40 text-[#2BEE34]'
                      : 'bg-red-950/50 border-red-500/40 text-red-300'
                  }`}
                >
                  {profFeedback.text}
                </div>
              )}
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[#2BEE34] text-black font-['Chakra_Petch'] font-extrabold text-xs uppercase"
              >
                Save Profile Changes
              </button>
            </form>

            <form
              onSubmit={handleChangePassword}
              className="p-5 rounded-2xl bg-[#1A1A22] border border-white/10 space-y-3.5"
            >
              <div className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white">
                Change Password &amp; Rotate Session
              </div>
              <div>
                <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                  Current Password
                </label>
                <input
                  type="password"
                  required
                  value={curPassword}
                  onChange={(e) => setCurPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                  New Password (min 6 characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={nextPassword}
                  onChange={(e) => setNextPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                />
              </div>
              {passFeedback && (
                <div
                  className={`p-2.5 rounded-xl text-xs font-mono border ${
                    passFeedback.type === 'ok'
                      ? 'bg-[#142617] border-[#2BEE34]/40 text-[#2BEE34]'
                      : 'bg-red-950/50 border-red-500/40 text-red-300'
                  }`}
                >
                  {passFeedback.text}
                </div>
              )}
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-white font-['Chakra_Petch'] font-extrabold text-xs uppercase"
              >
                Update Password
              </button>
            </form>
          </div>
        )}

        {/* ====================================================================
            CONTROLLER TABS (WHEN AUTHORIZED CONTROLLER IS ASSIGNED)
           ==================================================================== */}
        {(activeTab === 'DECK' ||
          activeTab === 'COLORS' ||
          activeTab === 'DEVICES' ||
          activeTab === 'HISTORY') && (
          <>
            {!activeController ? (
              <div className="p-6 rounded-2xl bg-[#1A1A22] border border-white/10 text-center space-y-3">
                <div className="text-sm font-bold text-white">
                  No Commercial JOMY Controller Assigned to This Account Yet
                </div>
                <p className="text-xs text-neutral-400 max-w-md mx-auto">
                  Public player accounts can play online &amp; offline Ludo and host private rooms
                  freely. To unlock a dedicated JOMY Controller license for private sandbox testing,
                  explore our commercial plans.
                </p>
                <a
                  href="/jomy-product"
                  className="inline-block px-4 py-2 rounded-xl bg-[#2BEE34] text-black font-['Chakra_Petch'] font-bold text-xs uppercase"
                >
                  View JOMY Controller Plans →
                </a>
              </div>
            ) : (
              <>
                {/* License & Controller Summary Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="p-3.5 rounded-2xl bg-[#1A1A22] border border-white/10">
                    <div className="text-[11px] font-mono text-neutral-400 uppercase">
                      Controller &amp; Colours
                    </div>
                    <div className="font-['Chakra_Petch'] font-bold text-base text-white mt-0.5">
                      {activeController.id}
                    </div>
                    <div className="flex flex-wrap items-center gap-1 mt-1">
                      {assignedColors.map((col) => (
                        <span
                          key={col}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${COLOR_PILL_STYLES[col]}`}
                        >
                          {col}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-[#1A1A22] border border-white/10">
                    <div className="text-[11px] font-mono text-neutral-400 uppercase">
                      License Status
                    </div>
                    <div className="font-['Chakra_Petch'] font-bold text-base text-[#2BEE34] mt-0.5">
                      {activeController.licenseTier} · {activeController.status}
                    </div>
                    <div className="text-xs text-neutral-400">
                      {activeController.licenseExpiresAt
                        ? `Expires ${new Date(activeController.licenseExpiresAt).toLocaleDateString()}`
                        : 'Lifetime Commercial Validity'}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-[#1A1A22] border border-white/10">
                    <div className="text-[11px] font-mono text-neutral-400 uppercase">
                      Authorized Devices
                    </div>
                    <div className="font-['Chakra_Petch'] font-bold text-base text-white mt-0.5">
                      {activeController.authorizedDevices.length} / {activeController.maxDevices}{' '}
                      Devices
                    </div>
                    <div className="text-xs text-neutral-400">
                      Commands Sent: {activeController.usageStats.totalCommandsSent}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-[#1A1A22] border border-white/10">
                    <div className="text-[11px] font-mono text-neutral-400 uppercase">
                      Active Game Room Binding
                    </div>
                    <div className="flex items-center gap-1.5 mt-1">
                      <input
                        type="text"
                        value={roomCodeInput}
                        onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                        maxLength={8}
                        className="w-24 px-2 py-1 rounded bg-[#121216] border border-white/15 font-mono font-bold text-xs text-[#2BEE34] uppercase"
                      />
                      <button
                        type="button"
                        onClick={handleUpdateRoomCode}
                        className="px-2.5 py-1 rounded bg-[#2BEE34] text-black font-bold text-xs uppercase"
                      >
                        Bind
                      </button>
                    </div>
                    {roomUpdateMsg && (
                      <div className="text-[10px] text-[#2BEE34] mt-1">{roomUpdateMsg}</div>
                    )}
                  </div>
                </div>

                {activeController.status !== 'ACTIVE' ? (
                  <div className="p-6 rounded-2xl bg-red-950/40 border border-red-500/40 text-red-200 text-center space-y-2">
                    <Lock size={24} className="mx-auto text-red-400" />
                    <div className="font-bold text-base">
                      This Controller Instance is Currently Suspended
                    </div>
                    <p className="text-xs text-red-300">
                      Please contact JOMY Platform Administration to renew or restore your
                      controller license.
                    </p>
                  </div>
                ) : activeTab === 'DECK' ? (
                  <ControllerWorkspace
                    defaultRoomCode={activeController.activeRoomCode}
                    controllerId={activeController.id}
                    authToken={token}
                    assignedColors={assignedColors}
                  />
                ) : activeTab === 'COLORS' ? (
                  <div className="rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white">
                        Room {activeController.activeRoomCode} · Four-Colour Ownership Status
                      </h2>
                      <span className="text-xs font-mono text-[#2BEE34]">
                        Your Authorized Colours: {assignedColors.join(', ')}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {ALL_COLORS.map((col) => {
                        const slot = roomColors?.[col];
                        const isMine = assignedColors.includes(col);
                        return (
                          <div
                            key={col}
                            className={`p-3.5 rounded-xl bg-[#121216] border space-y-1.5 ${
                              isMine ? 'border-[#2BEE34]/40' : 'border-white/10 opacity-60'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span
                                className={`px-2.5 py-0.5 rounded font-['Chakra_Petch'] font-bold text-xs uppercase ${COLOR_PILL_STYLES[col]}`}
                              >
                                {col}
                              </span>
                              <span className="text-[11px] font-mono text-[#2BEE34]">
                                {isMine ? 'AUTHORIZED FOR YOUR CONTROLLER' : 'RESTRICTED'}
                              </span>
                            </div>
                            <div className="text-xs text-neutral-300">
                              Active Player:{' '}
                              <strong>{slot?.assignedPlayerName || 'Open Seat'}</strong>
                            </div>
                            <div className="text-[11px] font-mono text-neutral-400">
                              Dice Commands:{' '}
                              {slot?.controllerEnabled !== false &&
                              slot?.diceCommandPermitted !== false
                                ? 'ENABLED'
                                : 'DISABLED BY ADMIN'}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : activeTab === 'DEVICES' ? (
                  <div className="rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3">
                    <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white">
                      Authorized Devices ({activeController.authorizedDevices.length} /{' '}
                      {activeController.maxDevices})
                    </h2>
                    {activeController.authorizedDevices.length === 0 ? (
                      <p className="text-xs text-neutral-400 py-4">
                        No devices paired yet. Open the Live Controller Deck to connect your iPhone
                        and Android devices.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {activeController.authorizedDevices.map((dev) => (
                          <div
                            key={dev.deviceId}
                            className="flex items-center justify-between p-3 rounded-xl bg-[#121216] border border-white/10"
                          >
                            <div>
                              <div className="font-bold text-xs text-white">
                                {dev.deviceName} ({dev.role.toUpperCase()})
                              </div>
                              <div className="text-[11px] font-mono text-neutral-400">
                                ID: {dev.deviceId} · Last seen{' '}
                                {new Date(dev.lastSeen).toLocaleTimeString()}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRevokeDevice(dev.deviceId)}
                              className="px-2.5 py-1.5 rounded-lg bg-red-950/50 hover:bg-red-900/60 text-red-300 border border-red-500/30 text-xs flex items-center gap-1"
                            >
                              <Trash2 size={12} />
                              <span>Revoke</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3">
                    <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white">
                      Controller Command &amp; Board ACK Log
                    </h2>
                    {activeController.commandHistory.length === 0 ? (
                      <p className="text-xs text-neutral-400 py-4">
                        No dice commands recorded yet on this controller.
                      </p>
                    ) : (
                      <div className="space-y-1.5 max-h-96 overflow-y-auto">
                        {activeController.commandHistory.map((cmd) => (
                          <div
                            key={cmd.id}
                            className="flex items-center justify-between p-2.5 rounded-xl bg-[#121216] border border-white/10 text-xs"
                          >
                            <div className="flex items-center gap-2.5">
                              <span className="w-7 h-7 rounded-lg bg-[#2BEE34]/20 border border-[#2BEE34]/50 text-[#2BEE34] font-bold flex items-center justify-center">
                                {cmd.diceValue}
                              </span>
                              <div>
                                <div className="font-semibold text-white flex items-center gap-1.5">
                                  <span>
                                    Room {cmd.roomCode} · {cmd.mode}
                                  </span>
                                  {cmd.targetColor && (
                                    <span
                                      className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                                        COLOR_PILL_STYLES[cmd.targetColor]
                                      }`}
                                    >
                                      {cmd.targetColor}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-neutral-400">
                                  {cmd.statusMessage}
                                </div>
                              </div>
                            </div>
                            <div className="text-right font-mono text-[11px]">
                              <div className="text-[#2BEE34] flex items-center justify-end gap-1">
                                {cmd.ackConfirmed && <CheckCircle2 size={12} />}
                                <span>{cmd.ackConfirmed ? 'ACK CONFIRMED' : 'SENT'}</span>
                              </div>
                              <div className="text-neutral-500">
                                {new Date(cmd.timestamp).toLocaleTimeString()}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
};
