/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express, { Request, Response, NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer, WebSocket } from 'ws';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import crypto from 'crypto';
import {
  LudoGameState,
  PlayerColor,
  createInitialGameState,
  applyDiceRoll,
  applyTokenMove,
  chooseBestAIMove,
} from './src/engine/ludoEngine.js';
import {
  platformStore,
  PlatformUser,
  LicenseTier,
  ColorAssignmentPolicy,
  SandboxDicePreference,
  SafeCleanupCategory,
  stripSensitiveUserFields,
} from './src/server/platformStore.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

interface PeerClient {
  ws?: WebSocket;
  role: 'controller' | 'receiver';
  deviceId: string;
  deviceName: string;
  lastSeen: number;
  controllerId?: string;
}

interface DiceBroadcastPayload {
  type: 'DICE_SELECT';
  seq: number;
  msgId: string;
  value: number;
  mode: 'MANUAL' | 'RANDOM';
  cycleId: string;
  timestamp: string;
  sentAt: number;
  senderDeviceId: string;
  sourceDevice: string;
}

interface DiceAckPayload {
  type: 'DICE_ACK';
  seq: number;
  msgId: string;
  receivedAt: number;
  receiverDeviceId: string;
  receiverDeviceName: string;
  appliedToGame?: boolean;
}

interface RoomData {
  code: string;
  created: number;
  controller?: PeerClient;
  receiver?: PeerClient;
  lastMessage?: DiceBroadcastPayload;
  lastAck?: DiceAckPayload;
  queuedControllerDice?: number | null;
}

interface GamePlayerConnection {
  ws: WebSocket;
  sessionId: string;
  playerName: string;
  color: PlayerColor;
  lastSeen: number;
}

interface OnlineMatchRoom {
  roomId: string;
  isPublic: boolean;
  hostSessionId: string;
  gameState: LudoGameState;
  connections: Map<string, GamePlayerConnection>;
  queuedControllerDice: number | null;
  aiTimer?: NodeJS.Timeout;
}

interface PortalSubscriber {
  ws: WebSocket;
  user: PlatformUser;
}

const rooms = new Map<string, RoomData>();
const onlineMatches = new Map<string, OnlineMatchRoom>();
const expiredRoomCodes = new Map<string, number>();
const processedGameActionIds = new Set<string>();
const portalSubscribers = new Set<PortalSubscriber>();

const MATCH_TTL_MS = 6 * 3600 * 1000; // 6 hours

/**
 * Normalize a room code or extract the code if the user pasted a full invite URL or text.
 */
function normalizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // If user pasted a URL containing ?match=CODE or &match=CODE
  const matchParam = trimmed.match(/[?&]match=([A-Za-z0-9]{4,8})/i);
  if (matchParam && matchParam[1]) {
    return matchParam[1].toUpperCase();
  }
  // Strip spaces or hyphens
  return trimmed.replace(/[\s-]+/g, '').toUpperCase();
}

function isValidRoomCode(code: unknown): code is string {
  const norm = normalizeRoomCode(code);
  return norm.length >= 4 && norm.length <= 8 && /^[A-Z0-9]{4,8}$/.test(norm);
}

function generateUniqueMatchCode(): string {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  for (let attempt = 0; attempt < 25; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[crypto.randomInt(0, chars.length)];
    }
    if (!onlineMatches.has(code) && !rooms.has(code)) {
      return code;
    }
  }
  return `RM${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

function persistMatchToDisk(match: OnlineMatchRoom): void {
  platformStore.savePersistedMatch({
    roomId: match.roomId,
    isPublic: match.isPublic,
    hostSessionId: match.hostSessionId,
    gameState: match.gameState,
    queuedControllerDice: match.queuedControllerDice,
    createdAt: match.gameState.createdAt,
    updatedAt: match.gameState.updatedAt,
  });
}

// Restore persisted active matches on server startup
(function restorePersistedMatchesOnBoot() {
  const now = Date.now();
  const persisted = platformStore.getPersistedMatches();
  for (const [roomId, rec] of Object.entries(persisted)) {
    if (!rec || !rec.gameState) continue;
    if (now - (rec.updatedAt || rec.createdAt || 0) > MATCH_TTL_MS) {
      expiredRoomCodes.set(roomId, rec.updatedAt || now);
      platformStore.deletePersistedMatch(roomId);
      continue;
    }
    onlineMatches.set(roomId, {
      roomId: rec.roomId,
      isPublic: Boolean(rec.isPublic),
      hostSessionId: rec.hostSessionId,
      gameState: rec.gameState,
      connections: new Map(),
      queuedControllerDice: rec.queuedControllerDice ?? null,
    });
  }
})();

// Cleanup stale rooms every 60 seconds
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    const controllerActive = room.controller && now - room.controller.lastSeen < 60000;
    const receiverActive = room.receiver && now - room.receiver.lastSeen < 60000;
    if (!controllerActive && !receiverActive && now - room.created > 3 * 3600000) {
      rooms.delete(code);
    }
  }
  for (const [roomId, match] of onlineMatches.entries()) {
    if (match.connections.size === 0 && now - match.gameState.updatedAt > MATCH_TTL_MS) {
      if (match.aiTimer) clearTimeout(match.aiTimer);
      onlineMatches.delete(roomId);
      expiredRoomCodes.set(roomId, now);
      platformStore.deletePersistedMatch(roomId);
    }
  }
}, 60000);

function getRoom(code: string): RoomData | null {
  if (!isValidRoomCode(code)) return null;
  const upperCode = code.trim().toUpperCase();
  let room = rooms.get(upperCode);
  if (!room) {
    room = {
      code: upperCode,
      created: Date.now(),
      queuedControllerDice: null,
    };
    rooms.set(upperCode, room);
  }
  return room;
}

function isClientActive(client?: PeerClient): boolean {
  if (!client) return false;
  if (client.ws && client.ws.readyState === WebSocket.OPEN) return true;
  return Date.now() - client.lastSeen < 12000;
}

/**
 * Broadcast real-time platform synchronization events to connected Admin & Customer portals.
 */
function broadcastPortalSync(eventType: string, roomCode?: string) {
  const payload = JSON.stringify({
    type: 'PLATFORM_SYNC_EVENT',
    eventType,
    roomCode: roomCode || null,
    timestamp: Date.now(),
  });

  for (const sub of portalSubscribers) {
    if (sub.ws.readyState === WebSocket.OPEN) {
      sub.ws.send(payload);
    }
  }
}

function broadcastRoomStatus(room: RoomData) {
  const match = onlineMatches.get(room.code);
  const matchActive = !!(match && match.connections.size > 0);

  const statusPayload = {
    type: 'PEER_STATUS',
    code: room.code,
    controllerConnected: isClientActive(room.controller),
    receiverConnected: isClientActive(room.receiver) || matchActive,
    controllerDevice: room.controller?.deviceName || null,
    receiverDevice:
      room.receiver?.deviceName ||
      (matchActive ? `Ludo Game Room (${match!.connections.size} players)` : null),
    controllerDeviceId: room.controller?.deviceId || null,
    receiverDeviceId: room.receiver?.deviceId || (matchActive ? `game-${room.code}` : null),
    lastMessage: room.lastMessage || null,
    lastAck: room.lastAck || null,
    colorAssignments: platformStore.getRoomColorAssignments(room.code),
    serverTime: Date.now(),
  };

  const jsonStr = JSON.stringify(statusPayload);

  if (room.controller?.ws && room.controller.ws.readyState === WebSocket.OPEN) {
    room.controller.ws.send(jsonStr);
  }
  if (room.receiver?.ws && room.receiver.ws.readyState === WebSocket.OPEN) {
    room.receiver.ws.send(jsonStr);
  }
  broadcastPortalSync('PEER_STATUS_UPDATED', room.code);
}

// Broadcast authoritative Ludo GameState + Colour Permissions to all players in an online match
function broadcastGameState(match: OnlineMatchRoom) {
  persistMatchToDisk(match);
  const colorAssignments = platformStore.getRoomColorAssignments(match.roomId);
  const payload = JSON.stringify({
    type: 'GAME_STATE_UPDATE',
    roomId: match.roomId,
    isPublic: match.isPublic,
    hostSessionId: match.hostSessionId,
    gameState: match.gameState,
    colorAssignments,
    serverTimestamp: Date.now(),
  });

  for (const conn of match.connections.values()) {
    if (conn.ws.readyState === WebSocket.OPEN) {
      const seatSlot = colorAssignments[conn.color];
      if (!seatSlot || seatSlot.playerPermissions.canViewGameState) {
        conn.ws.send(payload);
      }
    }
  }

  const pairingRoom = rooms.get(match.roomId);
  if (pairingRoom) {
    broadcastRoomStatus(pairingRoom);
  } else {
    broadcastPortalSync('GAME_STATE_UPDATED', match.roomId);
  }

  scheduleAITurnIfNeeded(match);
}

function scheduleAITurnIfNeeded(match: OnlineMatchRoom) {
  if (match.aiTimer) {
    clearTimeout(match.aiTimer);
    match.aiTimer = undefined;
  }

  const state = match.gameState;
  if (state.turnPhase !== 'WAITING_FOR_ROLL' && state.turnPhase !== 'WAITING_FOR_MOVE') {
    return;
  }

  const activePlayer = state.players[state.activeColorIndex];
  if (!activePlayer || !activePlayer.isAI) return;

  match.aiTimer = setTimeout(() => {
    if (match.gameState.turnPhase === 'WAITING_FOR_ROLL') {
      const currentActive = match.gameState.players[match.gameState.activeColorIndex];
      const colorMap = platformStore.getRoomColorAssignments(match.roomId);
      const activeSlot = currentActive ? colorMap[currentActive.color] : undefined;

      // Strictly preserve fair random dice in Public Competitive Multiplayer (match.isPublic === true)
      let sandboxForced: number | null = null;
      if (!match.isPublic) {
        const slotPref =
          activeSlot &&
          activeSlot.controllerEnabled &&
          activeSlot.diceCommandPermitted &&
          typeof activeSlot.sandboxDicePreference === 'number'
            ? activeSlot.sandboxDicePreference
            : null;
        sandboxForced = slotPref || match.queuedControllerDice || null;
      }
      match.queuedControllerDice = null;

      const diceVal =
        sandboxForced && sandboxForced >= 1 && sandboxForced <= 6
          ? sandboxForced
          : crypto.randomInt(1, 7);
      const res = applyDiceRoll(
        match.gameState,
        diceVal,
        sandboxForced ? 'CONTROLLER_INJECT' : 'AI'
      );
      if (res.accepted) {
        match.gameState = res.state;
        broadcastGameState(match);
      }
    } else if (match.gameState.turnPhase === 'WAITING_FOR_MOVE') {
      const bestToken = chooseBestAIMove(match.gameState);
      if (bestToken !== null) {
        const res = applyTokenMove(match.gameState, bestToken, 'AI');
        if (res.accepted) {
          match.gameState = res.state;
          broadcastGameState(match);
        }
      }
    }
  }, 850);
}

/**
 * Validate and apply a JOMY Controller dice command into an active Ludo Game Room,
 * checking the 4-Colour Management assignments and Per-Player permissions.
 */
function applyControllerDiceToGameEngine(params: {
  roomCode: string;
  diceValue: number;
  controllerId?: string | null;
  deviceId?: string | null;
  targetColor?: PlayerColor;
}): {
  allowed: boolean;
  appliedToBoard: boolean;
  activeColor: PlayerColor;
  statusText: string;
} {
  const cleanCode = params.roomCode.trim().toUpperCase();
  const match = onlineMatches.get(cleanCode);
  const resolvedColor: PlayerColor =
    params.targetColor ||
    (match ? match.gameState.players[match.gameState.activeColorIndex]?.color : 'RED') ||
    'RED';

  // Enforce 4-Colour Management & Per-Player Permissions
  const colorCheck = platformStore.validateControllerDiceForColor({
    roomCode: cleanCode,
    color: resolvedColor,
    controllerId: params.controllerId,
    deviceId: params.deviceId,
    diceValue: params.diceValue,
  });

  if (!colorCheck.allowed) {
    broadcastPortalSync('SECURITY_ALERT', cleanCode);
    return {
      allowed: false,
      appliedToBoard: false,
      activeColor: resolvedColor,
      statusText: colorCheck.reason,
    };
  }

  if (!match) {
    const r = getRoom(cleanCode);
    if (r) r.queuedControllerDice = params.diceValue;
    return {
      allowed: true,
      appliedToBoard: false,
      activeColor: resolvedColor,
      statusText: `Delivered to receiver link & queued for Private Sandbox ${resolvedColor} in ${cleanCode}`,
    };
  }

  // Strictly preserve 100% server-authoritative random dice in Public Competitive Multiplayer
  if (match.isPublic) {
    platformStore.recordSecurityAlert(
      'WARNING',
      'COLOR_POLICY',
      `Rejected manual dice override [${params.diceValue}] in Public Competitive Room ${match.roomId}`,
      params.controllerId || params.deviceId || 'controller',
      match.roomId
    );
    broadcastPortalSync('SECURITY_ALERT', cleanCode);
    return {
      allowed: false,
      appliedToBoard: false,
      activeColor: resolvedColor,
      statusText: `REJECTED: Public Competitive Match (${match.roomId}) strictly enforces fair random dice. Manual overrides are forbidden.`,
    };
  }

  const activePlayer = match.gameState.players[match.gameState.activeColorIndex];
  if (
    match.gameState.turnPhase === 'WAITING_FOR_ROLL' &&
    activePlayer &&
    activePlayer.color === resolvedColor
  ) {
    const result = applyDiceRoll(match.gameState, params.diceValue, 'CONTROLLER_INJECT');
    if (result.accepted) {
      match.gameState = result.state;
      broadcastGameState(match);
      return {
        allowed: true,
        appliedToBoard: true,
        activeColor: resolvedColor,
        statusText: `Applied Sandbox Dice [${params.diceValue}] to ${resolvedColor} in Private Room (${match.roomId})`,
      };
    }
  }

  match.queuedControllerDice = params.diceValue;
  broadcastPortalSync('DICE_QUEUED', cleanCode);
  return {
    allowed: true,
    appliedToBoard: true,
    activeColor: resolvedColor,
    statusText: `Locked Sandbox Dice [${params.diceValue}] for ${resolvedColor} in Private Room (${match.roomId})`,
  };
}

// Express Auth Helper
interface AuthedRequest extends Request {
  user?: PlatformUser;
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  const user = platformStore.verifyToken(token);
  if (!user) {
    return res.status(401).json({ error: 'Authentication required. Please log in.' });
  }
  req.user = user;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  const user = platformStore.verifyToken(token);
  if (!user) {
    return res.status(401).json({ error: 'Admin authentication required.' });
  }
  if (user.role !== 'JOMY_SUPER_ADMIN' && user.role !== 'STAFF_ADMIN') {
    platformStore.recordSecurityAlert(
      'CRITICAL',
      'AUTH',
      `Unauthorized user ${user.email} (${user.role}) attempted to access JOMY Admin API ${req.path}`,
      user.email
    );
    broadcastPortalSync('SECURITY_ALERT');
    return res.status(403).json({
      error: 'FORBIDDEN: Only authorized JOMY Admin accounts can access this control center.',
    });
  }
  req.user = user;
  next();
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  app.use(express.json());

  // Cross-device CORS & no-cache API headers for reliable mobile Safari / Chrome communication
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    }
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  });

  // Health & Production Environment Verification Endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'ludo-master-jomy-platform',
      activeOnlineMatches: onlineMatches.size,
      activePairingRooms: rooms.size,
      timestamp: Date.now(),
    });
  });

  // ============================================================================
  // 1. NATIVE ANDROID OVERLAY APK DOWNLOAD ROUTES (PRESERVED)
  // ============================================================================

  app.get('/download/LudoMasterOverlay.apk', (_req, res) => {
    const apkPath = path.resolve(__dirname, 'public', 'LudoMasterOverlay.apk');
    if (!fs.existsSync(apkPath)) {
      return res.status(404).json({ error: 'APK file not found on server' });
    }
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', 'attachment; filename="LudoMasterOverlay.apk"');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.sendFile(apkPath);
  });

  app.get('/api/apk-info', (_req, res) => {
    const apkPath = path.resolve(__dirname, 'public', 'LudoMasterOverlay.apk');
    if (fs.existsSync(apkPath)) {
      const stats = fs.statSync(apkPath);
      res.json({
        available: true,
        filename: 'LudoMasterOverlay.apk',
        downloadUrl: '/download/LudoMasterOverlay.apk',
        sizeBytes: stats.size,
        updatedAt: stats.mtime.toISOString(),
      });
    } else {
      res.json({ available: false });
    }
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      serverTime: Date.now(),
      activeRooms: rooms.size,
      activeGameMatches: onlineMatches.size,
      version: '2.1.0',
    });
  });

  // ============================================================================
  // 2. AUTHENTICATION, RBAC & MULTI-TENANT CONTROLLER FACTORY APIs
  // ============================================================================

  // Sliding-window rate limiter for authentication & password recovery endpoints
  const authRateMap = new Map<string, number[]>();
  const AUTH_WINDOW_MS = 10 * 60 * 1000;
  const AUTH_MAX_FAILURES = 8;

  function getAuthClientKey(req: Request, email?: string): string {
    const ip =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : req.socket.remoteAddress) || 'unknown';
    return `${ip}:${(email || '').trim().toLowerCase()}`;
  }

  function isAuthRateLimited(key: string): boolean {
    const now = Date.now();
    const list = (authRateMap.get(key) || []).filter((ts) => now - ts < AUTH_WINDOW_MS);
    authRateMap.set(key, list);
    return list.length >= AUTH_MAX_FAILURES;
  }

  function recordAuthFailure(key: string) {
    const now = Date.now();
    const list = (authRateMap.get(key) || []).filter((ts) => now - ts < AUTH_WINDOW_MS);
    list.push(now);
    authRateMap.set(key, list);
  }

  function clearAuthFailures(key: string) {
    authRateMap.delete(key);
  }

  function getAuthorizedRedirectTarget(role: PlatformUser['role']): string {
    if (role === 'JOMY_SUPER_ADMIN') return 'SUPER_ADMIN_DASHBOARD';
    if (role === 'STAFF_ADMIN') return 'ADMIN_DASHBOARD';
    return 'USER_DASHBOARD';
  }

  // Public User Self-Registration (no mandatory admin approval required)
  // Supports /api/auth/register and aliases (/api/register, /api/public/register, /api/user/register)
  const handlePublicRegister = (req: Request, res: Response) => {
    const { name, fullName, email, password, username } = req.body || {};
    const resolvedName = String(name || fullName || '').trim();
    const rateKey = getAuthClientKey(req, email);
    if (isAuthRateLimited(rateKey)) {
      return res.status(429).json({
        error: 'Too many authentication attempts. Please wait a few minutes and try again.',
      });
    }

    const regResult = platformStore.registerPublicUser({
      name: resolvedName,
      email: String(email || ''),
      password: String(password || ''),
      username: username ? String(username) : undefined,
    });

    if (regResult.error || !regResult.user || !regResult.token || !regResult.rawUser) {
      recordAuthFailure(rateKey);
      const status =
        regResult.error && regResult.error.toLowerCase().includes('already') ? 409 : 400;
      return res.status(status).json({ error: regResult.error || 'Registration failed' });
    }

    clearAuthFailures(rateKey);
    const safeUser = regResult.user;
    const controllers = platformStore.getControllersForActor(regResult.rawUser);
    const licenses = platformStore.getLicenses(regResult.rawUser);
    const gameHistory = platformStore.getUserGameHistory(regResult.rawUser);
    broadcastPortalSync('USER_REGISTERED');

    res.status(201).json({
      token: regResult.token,
      user: {
        ...safeUser,
        role: 'NORMAL_USER',
        isRootOwner: false,
      },
      redirectTarget: getAuthorizedRedirectTarget(regResult.user.role),
      redirectUrl: '/',
      controllers,
      licenses,
      gameHistory,
    });
  };

  app.post(
    ['/api/auth/register', '/api/register', '/api/public/register', '/api/user/register'],
    handlePublicRegister
  );

  app.post('/api/auth/login', (req, res) => {
    const { email, identifier, password, portal } = req.body || {};
    const loginId = String(identifier || email || '').trim();
    if (!loginId || !password) {
      return res.status(400).json({ error: 'Email/username and password are required' });
    }

    const rateKey = getAuthClientKey(req, loginId);
    if (isAuthRateLimited(rateKey)) {
      platformStore.recordSecurityAlert(
        'WARNING',
        'AUTH',
        `Rate limit triggered after repeated failed logins for ${loginId}`,
        loginId
      );
      return res.status(429).json({
        error: 'Too many failed login attempts. Please wait a few minutes before retrying.',
      });
    }

    const clientIp =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : req.socket.remoteAddress) || 'local';
    const result = platformStore.authenticate(loginId, String(password), clientIp);
    if (result.error || !result.user || !result.token) {
      recordAuthFailure(rateKey);
      broadcastPortalSync('SECURITY_ALERT');
      return res.status(401).json({ error: result.error || 'Authentication failed' });
    }

    clearAuthFailures(rateKey);

    if (
      portal === 'jomy-admin' &&
      result.user.role !== 'JOMY_SUPER_ADMIN' &&
      result.user.role !== 'STAFF_ADMIN'
    ) {
      platformStore.recordSecurityAlert(
        'WARNING',
        'AUTH',
        `User ${result.user.email} (${result.user.role}) blocked from logging into JOMY Admin portal`,
        result.user.email
      );
      broadcastPortalSync('SECURITY_ALERT');
      return res.status(403).json({
        error: 'Access denied: Public and Customer accounts cannot access JOMY Admin.',
      });
    }

    const safeUser = stripSensitiveUserFields(result.user);
    const controllers = platformStore.getControllersForActor(result.user);
    const licenses = platformStore.getLicenses(result.user);
    const gameHistory = platformStore.getUserGameHistory(result.user);

    res.json({
      token: result.token,
      user: {
        ...safeUser,
        isRootOwner: result.user.id === 'USR-JOMY-ROOT' || result.user.role === 'JOMY_SUPER_ADMIN',
      },
      redirectTarget: getAuthorizedRedirectTarget(result.user.role),
      redirectUrl: platformStore.getAuthorizedDashboardPath(result.user),
      controllers,
      licenses,
      gameHistory,
    });
  });

  // ============================================================================
  // DEDICATED PERSONAL ADMIN AUTHENTICATION SYSTEM (/api/admin/auth/*)
  // Strictly isolated from public user & customer login flows
  // ============================================================================

  app.post('/api/admin/auth/login', (req, res) => {
    const { identifier, email, password, securityPin } = req.body || {};
    const loginId = String(identifier || email || '').trim();
    if (!loginId || !password) {
      return res.status(400).json({
        error: 'Admin email or personal username and password are required.',
      });
    }

    const rateKey = getAuthClientKey(req, `admin:${loginId}`);
    if (isAuthRateLimited(rateKey)) {
      platformStore.recordSecurityAlert(
        'WARNING',
        'AUTH',
        `Admin rate limit triggered after repeated failed attempts for ${loginId}`,
        loginId
      );
      return res.status(429).json({
        error: 'Too many failed Admin login attempts. Please wait a few minutes before retrying.',
      });
    }

    const clientIp =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : req.socket.remoteAddress) || 'local';

    const result = platformStore.authenticate(loginId, String(password), clientIp, {
      adminOnly: true,
      securityPin: typeof securityPin === 'string' ? securityPin : undefined,
    });

    if (result.pinRequired) {
      if (result.errorCode === 'INVALID_ADMIN_PIN') {
        recordAuthFailure(rateKey);
        broadcastPortalSync('SECURITY_ALERT');
      }
      return res.status(403).json({
        pinRequired: true,
        errorCode: result.errorCode || 'ADMIN_PIN_REQUIRED',
        error: result.error || 'Personal Security PIN is required.',
      });
    }

    if (result.errorCode === 'ADMIN_ROLE_REQUIRED') {
      recordAuthFailure(rateKey);
      broadcastPortalSync('SECURITY_ALERT');
      return res.status(403).json({
        errorCode: 'ADMIN_ROLE_REQUIRED',
        error: result.error,
      });
    }

    if (result.error || !result.user || !result.token) {
      recordAuthFailure(rateKey);
      broadcastPortalSync('SECURITY_ALERT');
      return res.status(401).json({ error: result.error || 'Admin authentication failed' });
    }

    clearAuthFailures(rateKey);
    const safeUser = stripSensitiveUserFields(result.user);
    const loginHistory = platformStore.getAdminLoginHistory(result.user);

    res.json({
      token: result.token,
      user: {
        ...safeUser,
        isRootOwner: result.user.id === 'USR-JOMY-ROOT' || result.user.role === 'JOMY_SUPER_ADMIN',
      },
      redirectTarget: getAuthorizedRedirectTarget(result.user.role),
      redirectUrl: platformStore.getAuthorizedDashboardPath(result.user),
      loginHistory,
    });
  });

  app.get('/api/admin/auth/me', requireAdmin, (req: AuthedRequest, res) => {
    const user = req.user!;
    const safeUser = stripSensitiveUserFields(user);
    res.json({
      user: {
        ...safeUser,
        isRootOwner: user.id === 'USR-JOMY-ROOT' || user.role === 'JOMY_SUPER_ADMIN',
      },
      redirectTarget: getAuthorizedRedirectTarget(user.role),
      redirectUrl: platformStore.getAuthorizedDashboardPath(user),
      loginHistory: platformStore.getAdminLoginHistory(user),
    });
  });

  app.post('/api/admin/auth/logout', requireAdmin, (req: AuthedRequest, res) => {
    const user = req.user!;
    const revokeAll = req.body?.revokeAllSessions !== false;
    platformStore.logoutUser(user, revokeAll);
    res.json({ ok: true, revoked: revokeAll });
  });

  app.post('/api/admin/auth/update-personal', requireAdmin, (req: AuthedRequest, res) => {
    const actor = req.user!;
    const {
      currentPassword,
      name,
      username,
      personalEmail,
      newPassword,
      enablePin,
      securityPin,
    } = req.body || {};
    const result = platformStore.updatePersonalAdminAccount(actor, {
      currentPassword: String(currentPassword || ''),
      name,
      username,
      personalEmail,
      newPassword,
      enablePin,
      securityPin,
    });
    if (!result.success || !result.user) {
      return res.status(400).json({ error: result.error || 'Could not update personal Admin account' });
    }
    broadcastPortalSync('ADMIN_PERSONAL_UPDATED');
    res.json({
      ok: true,
      user: {
        ...result.user,
        isRootOwner:
          result.user.id === 'USR-JOMY-ROOT' || result.user.role === 'JOMY_SUPER_ADMIN',
      },
      token: result.token,
      loginHistory: platformStore.getAdminLoginHistory(actor),
    });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const revokeAll = req.body?.revokeAllSessions !== false;
    platformStore.logoutUser(user, revokeAll);
    res.json({ ok: true, revoked: revokeAll });
  });

  // Password Recovery: Request 6-digit recovery code
  app.post('/api/auth/forgot-password', (req, res) => {
    const { email } = req.body || {};
    const rateKey = getAuthClientKey(req, email);
    if (isAuthRateLimited(rateKey)) {
      return res.status(429).json({
        error: 'Too many password recovery attempts. Please wait before trying again.',
      });
    }
    const result = platformStore.requestPasswordRecovery(String(email || ''));
    if (!result.success) {
      recordAuthFailure(rateKey);
      const status = result.error?.startsWith('PROTECTED') ? 403 : 400;
      return res.status(status).json({ error: result.error });
    }
    res.json({
      ok: true,
      message: result.message,
      recoveryCode: result.recoveryCode,
      resetCode: result.recoveryCode,
      expiresAt: result.expiresAt,
    });
  });

  // Password Recovery: Confirm 6-digit code & set new password
  app.post('/api/auth/reset-password', (req, res) => {
    const { email, recoveryCode, resetCode, code, newPassword } = req.body || {};
    const rateKey = getAuthClientKey(req, email);
    if (isAuthRateLimited(rateKey)) {
      return res.status(429).json({
        error: 'Too many password reset attempts. Please wait before trying again.',
      });
    }
    const result = platformStore.completePasswordRecovery(
      String(email || ''),
      String(recoveryCode || resetCode || code || ''),
      String(newPassword || '')
    );
    if (!result.success) {
      recordAuthFailure(rateKey);
      return res.status(400).json({ error: result.error });
    }
    clearAuthFailures(rateKey);
    broadcastPortalSync('PASSWORD_RESET');
    res.json({ ok: true, message: 'Password updated. You can now sign in.' });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const safeUser = stripSensitiveUserFields(user);
    const controllers = platformStore.getControllersForActor(user);
    const licenses = platformStore.getLicenses(user);
    const gameHistory = platformStore.getUserGameHistory(user);
    res.json({
      user: {
        ...safeUser,
        isRootOwner: user.id === 'USR-JOMY-ROOT' || user.role === 'JOMY_SUPER_ADMIN',
      },
      redirectTarget: getAuthorizedRedirectTarget(user.role),
      redirectUrl: platformStore.getAuthorizedDashboardPath(user),
      controllers,
      licenses,
      gameHistory,
    });
  });

  // Authenticated User Profile Update
  app.patch('/api/auth/profile', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const { name, username, email } = req.body || {};
    const result = platformStore.updateOwnProfile(user, { name, username, email });
    if (result.error || !result.user) {
      const code = result.error?.startsWith('PROTECTED') ? 403 : 400;
      return res.status(code).json({ error: result.error });
    }
    res.json({ user: result.user });
  });

  // Authenticated User Password Change
  app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const { currentPassword, newPassword } = req.body || {};
    const result = platformStore.changeOwnPassword(
      user,
      String(currentPassword || ''),
      String(newPassword || '')
    );
    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }
    res.json({ ok: true, token: result.token });
  });

  // Own Game History Endpoints (Strict user tenant isolation)
  app.get('/api/user/game-history', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const requestedUserId = typeof req.query.userId === 'string' ? req.query.userId.trim() : '';
    const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId.trim() : undefined;
    if (
      requestedUserId &&
      requestedUserId !== user.id &&
      user.role !== 'JOMY_SUPER_ADMIN' &&
      !(user.role === 'STAFF_ADMIN' && user.delegatedPermissions?.canViewReports)
    ) {
      platformStore.recordSecurityAlert(
        'WARNING',
        'TENANT_ISOLATION',
        `IDOR blocked: User ${user.email} (${user.role}) attempted to view game history of ${requestedUserId}`,
        user.email
      );
      return res.status(403).json({
        error: 'FORBIDDEN: You can only view your own game history.',
      });
    }
    const targetUser = requestedUserId ? platformStore.getUserById(requestedUserId) || user : user;
    res.json({ gameHistory: platformStore.getUserGameHistory(targetUser, sessionId) });
  });

  app.post('/api/user/game-history', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const {
      roomId,
      sessionId,
      mode,
      isPublic,
      playerCount,
      assignedColor,
      turnPhase,
      winnerOrder,
      myRank,
      totalMoves,
    } = req.body || {};
    if (!roomId || !assignedColor) {
      return res.status(400).json({ error: 'roomId and assignedColor are required' });
    }
    const entry = platformStore.recordUserGameHistory({
      userId: user.id,
      sessionId: sessionId ? String(sessionId) : undefined,
      roomId: String(roomId),
      mode:
        mode === 'OFFLINE_PASS' || mode === 'ONLINE_MULTIPLAYER' ? mode : 'OFFLINE_AI',
      isPublic: Boolean(isPublic),
      playerCount: playerCount === 4 ? 4 : 2,
      assignedColor: assignedColor as PlayerColor,
      turnPhase: String(turnPhase || 'GAME_OVER'),
      winnerOrder: Array.isArray(winnerOrder) ? winnerOrder : [],
      myRank: typeof myRank === 'number' ? myRank : null,
      totalMoves: Number(totalMoves) || 0,
    });
    res.status(201).json({ entry });
  });

  app.post('/api/auth/reverify', requireAuth, (req: AuthedRequest, res) => {
    const { password } = req.body || {};
    if (!password) return res.status(400).json({ error: 'Password required for confirmation' });
    const check = platformStore.authenticate(req.user!.email, String(password));
    if (check.error) {
      return res.status(401).json({ error: 'Invalid password confirmation' });
    }
    res.json({ verified: true });
  });

  app.get('/api/controllers', requireAuth, (req: AuthedRequest, res) => {
    const list = platformStore.getControllersForActor(req.user!);
    res.json({ controllers: list });
  });

  app.post('/api/controllers', requireAdmin, (req: AuthedRequest, res) => {
    const actor = req.user!;
    if (actor.role === 'STAFF_ADMIN' && !actor.delegatedPermissions?.canManageControllers) {
      return res.status(403).json({ error: 'Delegated permission canManageControllers required' });
    }

    const {
      name,
      customerEmail,
      customerName,
      customerPassword,
      licenseTier,
      maxDevices,
      activeRoomCode,
      assignedColors,
      allowManualDice,
      allowDirectBoardInject,
      strictTurnCheck,
    } = req.body || {};

    const created = platformStore.createControllerInstance(actor, {
      name: String(name || ''),
      customerEmail: String(customerEmail || ''),
      customerName: String(customerName || ''),
      customerPassword: customerPassword ? String(customerPassword) : undefined,
      licenseTier: (licenseTier as LicenseTier) || 'MONTHLY',
      maxDevices: maxDevices ? Number(maxDevices) : undefined,
      activeRoomCode: activeRoomCode ? String(activeRoomCode) : undefined,
      assignedColors: Array.isArray(assignedColors) ? assignedColors : undefined,
      allowManualDice,
      allowDirectBoardInject,
      strictTurnCheck,
    });

    if (created.error) {
      return res.status(400).json({ error: created.error });
    }
    broadcastPortalSync('CONTROLLER_CREATED', created.controller?.activeRoomCode);
    res.status(201).json(created);
  });

  app.post('/api/controllers/:id/clone', requireAdmin, (req: AuthedRequest, res) => {
    const actor = req.user!;
    if (actor.role === 'STAFF_ADMIN' && !actor.delegatedPermissions?.canManageControllers) {
      return res.status(403).json({ error: 'Delegated permission canManageControllers required' });
    }
    const { newName, targetCustomerEmail } = req.body || {};
    const cloned = platformStore.cloneControllerInstance(
      actor,
      req.params.id,
      newName,
      targetCustomerEmail
    );
    if (cloned.error) {
      return res.status(400).json({ error: cloned.error });
    }
    broadcastPortalSync('CONTROLLER_CLONED', cloned.controller?.activeRoomCode);
    res.status(201).json(cloned);
  });

  app.patch('/api/controllers/:id', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.user!;
    if (actor.role === 'STAFF_ADMIN' && !actor.delegatedPermissions?.canManageControllers) {
      return res.status(403).json({ error: 'Delegated permission canManageControllers required' });
    }
    const updated = platformStore.updateControllerInstance(actor, req.params.id, req.body || {});
    if (updated.error) {
      const code = updated.error.startsWith('FORBIDDEN') ? 403 : 400;
      return res.status(code).json({ error: updated.error });
    }
    broadcastPortalSync('CONTROLLER_UPDATED', updated.controller?.activeRoomCode);
    res.json(updated);
  });

  app.delete('/api/controllers/:id', requireAdmin, (req: AuthedRequest, res) => {
    const actor = req.user!;
    if (actor.role !== 'JOMY_SUPER_ADMIN') {
      return res.status(403).json({
        error: 'Only JOMY Super Admin has authority to permanently delete controller instances',
      });
    }
    const { confirmPassword } = req.body || {};
    if (platformStore.getSettings().requireReauthForDestructive) {
      const check = platformStore.authenticate(actor.email, String(confirmPassword || ''));
      if (check.error) {
        return res.status(401).json({
          error: 'Re-authentication failed: Enter your JOMY Super Admin password to confirm deletion.',
        });
      }
    }

    const del = platformStore.deleteControllerInstance(actor, req.params.id);
    if (!del.success) {
      return res.status(400).json({ error: del.error });
    }
    broadcastPortalSync('CONTROLLER_DELETED');
    res.json({ success: true });
  });

  app.delete('/api/controllers/:id/devices/:deviceId', requireAuth, (req: AuthedRequest, res) => {
    const result = platformStore.revokeOrRemoveDevice(
      req.user!,
      req.params.id,
      req.params.deviceId
    );
    if (!result.success) {
      const status = result.error?.startsWith('FORBIDDEN') ? 403 : 400;
      return res.status(status).json({ error: result.error });
    }
    broadcastPortalSync('DEVICE_REVOKED');
    res.json({ success: true });
  });

  // ============================================================================
  // 3. FOUR-COLOUR MANAGEMENT & PER-PLAYER PERMISSIONS APIs
  // ============================================================================

  // Get 4-Colour assignments & permissions for a room
  app.get('/api/colors/:roomCode', requireAuth, (req: AuthedRequest, res) => {
    const cleanRoom = req.params.roomCode.trim().toUpperCase();
    const colorMap = platformStore.getRoomColorAssignments(cleanRoom);
    const match = onlineMatches.get(cleanRoom);

    res.json({
      roomCode: cleanRoom,
      policy: platformStore.getColorPolicy(),
      colors: colorMap,
      colorAssignments: colorMap,
      colorPreferences: {
        RED: colorMap.RED?.sandboxDicePreference ?? 'RANDOM',
        GREEN: colorMap.GREEN?.sandboxDicePreference ?? 'RANDOM',
        YELLOW: colorMap.YELLOW?.sandboxDicePreference ?? 'RANDOM',
        BLUE: colorMap.BLUE?.sandboxDicePreference ?? 'RANDOM',
      },
      isPublicCompetitive: !!(match && match.isPublic),
      livePlayers: match ? match.gameState.players : [],
      activeTurnColor: match
        ? match.gameState.players[match.gameState.activeColorIndex]?.color || null
        : null,
    });
  });

  // Update Colour-wise Sandbox Dice Preferences (RED, GREEN, YELLOW, BLUE: RANDOM or 1-6)
  app.patch('/api/colors/:roomCode/preferences', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.user!;
    const cleanRoom = req.params.roomCode.trim().toUpperCase();
    const { preferences, controllerId } = req.body || {};

    if (!preferences || typeof preferences !== 'object') {
      return res.status(400).json({ error: 'preferences object required' });
    }

    const match = onlineMatches.get(cleanRoom);
    const hasManualOverride = Object.values(preferences).some(
      (v) => v !== 'RANDOM' && Number(v) >= 1 && Number(v) <= 6
    );
    if (match && match.isPublic && hasManualOverride) {
      platformStore.recordAudit(
        actor,
        'ADMIN_DICE_OVERRIDE_REJECTED_PUBLIC_ROOM',
        'ROOM',
        cleanRoom,
        `Rejected manual dice preference override in public competitive room ${cleanRoom}`
      );
      platformStore.recordSecurityAlert(
        'WARNING',
        'COLOR_POLICY',
        `Rejected manual dice preference override by ${actor.email} in public competitive room ${cleanRoom}`,
        actor.email,
        cleanRoom
      );
      broadcastPortalSync('SECURITY_ALERT', cleanRoom);
      return res.status(403).json({
        error:
          'REJECTED: Public competitive rooms always use fair server-authoritative random dice. Manual dice overrides are forbidden in public rooms.',
        errorCode: 'PUBLIC_ROOM_FAIR_PLAY_ENFORCED',
      });
    }

    const allColors: PlayerColor[] = ['RED', 'GREEN', 'YELLOW', 'BLUE'];
    for (const col of allColors) {
      if (preferences[col] !== undefined) {
        const rawPref = preferences[col];
        const parsedPref: SandboxDicePreference =
          rawPref === 'RANDOM'
            ? 'RANDOM'
            : Number(rawPref) >= 1 && Number(rawPref) <= 6
            ? (Number(rawPref) as SandboxDicePreference)
            : 'RANDOM';

        const upd = platformStore.updateColorSlotAssignment(actor, cleanRoom, col, {
          sandboxDicePreference: parsedPref,
        });
        if (upd.error) {
          const code = upd.error.startsWith('FORBIDDEN') ? 403 : 400;
          return res.status(code).json({ error: upd.error });
        }
      }
    }

    if (controllerId) {
      platformStore.updateControllerInstance(actor, String(controllerId), {
        colorDicePreferences: preferences,
      });
    }

    const updatedMap = platformStore.getRoomColorAssignments(cleanRoom);
    if (match) {
      broadcastGameState(match);
    } else {
      const room = rooms.get(cleanRoom);
      if (room) broadcastRoomStatus(room);
      else broadcastPortalSync('COLOR_DICE_PREFS_UPDATED', cleanRoom);
    }

    res.json({
      roomCode: cleanRoom,
      colors: updatedMap,
      colorAssignments: updatedMap,
      colorPreferences: {
        RED: updatedMap.RED?.sandboxDicePreference ?? 'RANDOM',
        GREEN: updatedMap.GREEN?.sandboxDicePreference ?? 'RANDOM',
        YELLOW: updatedMap.YELLOW?.sandboxDicePreference ?? 'RANDOM',
        BLUE: updatedMap.BLUE?.sandboxDicePreference ?? 'RANDOM',
      },
      isPublicCompetitive: !!(match && match.isPublic),
    });
  });

  // Update a specific colour slot (RED, GREEN, YELLOW, BLUE) in a room
  app.patch('/api/colors/:roomCode/:color', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.user!;
    const cleanRoom = req.params.roomCode.trim().toUpperCase();
    const color = req.params.color.trim().toUpperCase() as PlayerColor;

    if (
      actor.role === 'STAFF_ADMIN' &&
      actor.delegatedPermissions &&
      actor.delegatedPermissions.canManageColors === false
    ) {
      return res.status(403).json({ error: 'Delegated permission canManageColors required' });
    }

    const existingMatch = onlineMatches.get(cleanRoom);
    if (
      existingMatch &&
      existingMatch.isPublic &&
      req.body?.sandboxDicePreference !== undefined &&
      req.body.sandboxDicePreference !== 'RANDOM'
    ) {
      platformStore.recordAudit(
        actor,
        'ADMIN_DICE_OVERRIDE_REJECTED_PUBLIC_ROOM',
        'ROOM',
        cleanRoom,
        `Rejected manual dice override (${color}=${req.body.sandboxDicePreference}) in public competitive room ${cleanRoom}`
      );
      platformStore.recordSecurityAlert(
        'WARNING',
        'COLOR_POLICY',
        `Rejected manual dice override (${color}=${req.body.sandboxDicePreference}) by ${actor.email} in public room ${cleanRoom}`,
        actor.email,
        cleanRoom
      );
      broadcastPortalSync('SECURITY_ALERT', cleanRoom);
      return res.status(403).json({
        error:
          'REJECTED: Public competitive rooms always use fair server-authoritative random dice. Admin overrides are rejected in public rooms.',
        errorCode: 'PUBLIC_ROOM_FAIR_PLAY_ENFORCED',
      });
    }

    const result = platformStore.updateColorSlotAssignment(
      actor,
      cleanRoom,
      color,
      req.body || {}
    );
    if (result.error) {
      const status = result.error.startsWith('FORBIDDEN') ? 403 : 400;
      return res.status(status).json({ error: result.error });
    }

    // Sync player name to live online match if active
    const match = onlineMatches.get(cleanRoom);
    if (match && result.slot) {
      const seat = match.gameState.players.find((p) => p.color === color);
      if (seat && result.slot.assignedPlayerName) {
        seat.name = result.slot.assignedPlayerName;
      }
      broadcastGameState(match);
    } else {
      const room = rooms.get(cleanRoom);
      if (room) broadcastRoomStatus(room);
      else broadcastPortalSync('COLOR_UPDATED', cleanRoom);
    }

    res.json({
      roomCode: cleanRoom,
      color,
      slot: result.slot,
      colors: result.roomMap,
    });
  });

  // Update global colour assignment policy (JOMY Admin)
  app.post('/api/admin/color-policy', requireAdmin, (req: AuthedRequest, res) => {
    const { policy } = req.body || {};
    const validPolicies: ColorAssignmentPolicy[] = [
      'ONE_CONTROLLER_PER_COLOR',
      'SEPARATE_CONTROLLER_PER_PLAYER',
      'CUSTOMER_MULTI_COLOR',
      'ADMIN_MANAGED_REASSIGNMENT',
    ];
    if (!validPolicies.includes(policy)) {
      return res.status(400).json({ error: 'Invalid colour assignment policy' });
    }
    const updatedPolicy = platformStore.setColorPolicy(req.user!, policy);
    broadcastPortalSync('COLOR_POLICY_UPDATED');
    res.json({ policy: updatedPolicy });
  });

  // ============================================================================
  // 3B. SIMPLE JOMY ADMIN DICE & NUMBER CONTROL PANEL API (SERVER-AUTHORITATIVE)
  // ============================================================================

  app.get('/api/admin/dice-control/:roomCode', requireAdmin, (req: AuthedRequest, res) => {
    const actor = req.user!;
    if (
      actor.role === 'STAFF_ADMIN' &&
      !actor.delegatedPermissions?.canManageColors &&
      !actor.delegatedPermissions?.canManageControllers
    ) {
      return res.status(403).json({
        error: 'FORBIDDEN: Super Admin or delegated dice control permission required.',
      });
    }

    const cleanRoom = normalizeRoomCode(req.params.roomCode) || 'UXME8K';
    const match = onlineMatches.get(cleanRoom);
    const colorMap = platformStore.getRoomColorAssignments(cleanRoom);
    const allColors: PlayerColor[] = ['RED', 'GREEN', 'YELLOW', 'BLUE'];

    const controls = Object.fromEntries(
      allColors.map((col) => {
        const slot = colorMap[col];
        const seat = match?.gameState.players.find((p) => p.color === col);
        const enabled = Boolean(slot?.controllerEnabled && slot?.diceCommandPermitted);
        const diceSetting = slot?.sandboxDicePreference ?? 'RANDOM';
        return [
          col,
          {
            color: col,
            playerName: seat?.name || slot?.assignedPlayerName || `Player (${col})`,
            isConnected: Boolean(seat?.isConnected),
            isAI: Boolean(seat?.isAI),
            enabled,
            statusLabel: enabled ? 'ENABLED' : 'DISABLED',
            diceSetting,
          },
        ];
      })
    );

    res.json({
      roomCode: cleanRoom,
      roomExists: Boolean(match),
      isPublicCompetitive: Boolean(match?.isPublic),
      isAuthorizedPrivateRoom: !match || !match.isPublic,
      turnPhase: match?.gameState.turnPhase || 'WAITING_FOR_PLAYERS',
      activeTurnColor: match
        ? match.gameState.players[match.gameState.activeColorIndex]?.color || null
        : null,
      currentDice: match?.gameState.currentDice ?? null,
      lastRolledDice:
        match?.gameState.currentDice ?? match?.gameState.lastEvent?.diceValue ?? null,
      lastEvent: match?.gameState.lastEvent || null,
      validTokenIds: match?.gameState.validTokenIds || [],
      players: match?.gameState.players || [],
      controls,
    });
  });

  app.post('/api/admin/dice-control', requireAdmin, (req: AuthedRequest, res) => {
    const actor = req.user!;
    if (
      actor.role === 'STAFF_ADMIN' &&
      !actor.delegatedPermissions?.canManageColors &&
      !actor.delegatedPermissions?.canManageControllers
    ) {
      platformStore.recordSecurityAlert(
        'WARNING',
        'PERMISSION',
        `Unauthorized Staff Admin ${actor.email} attempted to use JOMY Admin Dice Control Panel`,
        actor.email
      );
      return res.status(403).json({
        error: 'FORBIDDEN: Only Super Admin JOMY (or authorized controller admin) can use Dice Control.',
      });
    }

    const rawRoom = req.body?.roomCode;
    const cleanRoom = normalizeRoomCode(rawRoom);
    if (!isValidRoomCode(cleanRoom)) {
      return res.status(400).json({ error: 'Valid 4-8 character roomCode is required.' });
    }

    const rawColor = String(req.body?.color || 'RED').trim().toUpperCase();
    if (!['RED', 'GREEN', 'YELLOW', 'BLUE'].includes(rawColor)) {
      return res.status(400).json({ error: 'Invalid player colour. Must be RED, GREEN, YELLOW, or BLUE.' });
    }
    const color = rawColor as PlayerColor;

    const match = onlineMatches.get(cleanRoom);
    const rawSetting =
      req.body?.diceSetting !== undefined
        ? req.body.diceSetting
        : req.body?.diceValue !== undefined
        ? req.body.diceValue
        : req.body?.mode === 'RANDOM'
        ? 'RANDOM'
        : undefined;

    let parsedDiceSetting: SandboxDicePreference | undefined = undefined;
    if (rawSetting !== undefined) {
      if (String(rawSetting).toUpperCase() === 'RANDOM') {
        parsedDiceSetting = 'RANDOM';
      } else {
        const num = Number(rawSetting);
        if (!Number.isInteger(num) || num < 1 || num > 6) {
          return res.status(400).json({
            error: 'Invalid dice setting. Choose RANDOM or a number from 1 to 6.',
          });
        }
        parsedDiceSetting = num as 1 | 2 | 3 | 4 | 5 | 6;
      }
    }

    const enabledParam =
      typeof req.body?.enabled === 'boolean' ? req.body.enabled : undefined;
    const executeRollNow = Boolean(req.body?.executeRollNow);

    // STRICT FAIR PLAY GUARD: Reject manual overrides on public competitive rooms
    if (match && match.isPublic) {
      const isAttemptingOverride =
        (parsedDiceSetting !== undefined && parsedDiceSetting !== 'RANDOM') ||
        enabledParam === true ||
        executeRollNow;
      if (isAttemptingOverride) {
        platformStore.recordAudit(
          actor,
          'ADMIN_DICE_OVERRIDE_REJECTED_PUBLIC_ROOM',
          'ROOM',
          cleanRoom,
          `Rejected admin dice override (${color} -> ${parsedDiceSetting ?? 'ROLL'}) in public competitive room ${cleanRoom}`
        );
        platformStore.recordSecurityAlert(
          'CRITICAL',
          'COLOR_POLICY',
          `Rejected admin dice override (${color} -> ${parsedDiceSetting ?? 'ROLL'}) in public competitive room ${cleanRoom}`,
          actor.email,
          cleanRoom
        );
        broadcastPortalSync('SECURITY_ALERT', cleanRoom);
        return res.status(403).json({
          error:
            'REJECTED: Public competitive rooms always use fair server-authoritative random dice. Admin overrides are rejected server-side.',
          errorCode: 'PUBLIC_ROOM_FAIR_PLAY_ENFORCED',
        });
      }
    }

    const currentMap = platformStore.getRoomColorAssignments(cleanRoom);
    const currentSlot = currentMap[color];
    const nextEnabled =
      enabledParam !== undefined
        ? enabledParam
        : Boolean(currentSlot?.controllerEnabled && currentSlot?.diceCommandPermitted);
    const nextPreference: SandboxDicePreference =
      parsedDiceSetting !== undefined
        ? parsedDiceSetting
        : currentSlot?.sandboxDicePreference ?? 'RANDOM';

    const updateRes = platformStore.updateColorSlotAssignment(actor, cleanRoom, color, {
      controllerEnabled: nextEnabled,
      diceCommandPermitted: nextEnabled,
      sandboxDicePreference: nextPreference,
    });

    if (updateRes.error) {
      return res.status(400).json({ error: updateRes.error });
    }

    platformStore.recordAudit(
      actor,
      'ADMIN_DICE_CONTROL_SET',
      'COLOR',
      `${cleanRoom}:${color}`,
      `Admin Dice Control [${cleanRoom} · ${color}]: status=${nextEnabled ? 'ENABLED' : 'DISABLED'}, dice=${nextPreference}`
    );

    let rollExecuted = false;
    let rolledNumber: number | null = null;
    let statusMessage = `Room ${cleanRoom} · ${color} · Control ${
      nextEnabled ? 'ENABLED' : 'DISABLED'
    } · Dice set to ${nextPreference === 'RANDOM' ? 'RANDOM (1-6)' : `MANUAL [${nextPreference}]`}`;

    if (executeRollNow) {
      if (!match) {
        return res.status(404).json({
          error: `Room ${cleanRoom} does not have an active game session yet. Dice setting [${nextPreference}] is saved for when the room starts.`,
          savedPreference: nextPreference,
          enabled: nextEnabled,
        });
      }
      if (!nextEnabled) {
        return res.status(403).json({
          error: `Dice control is currently DISABLED for ${color} in Room ${cleanRoom}. Enable control first.`,
        });
      }

      const activePlayer = match.gameState.players[match.gameState.activeColorIndex];
      if (!activePlayer || activePlayer.color !== color) {
        broadcastGameState(match);
        return res.status(409).json({
          error: `Turn validation: It is currently ${
            activePlayer?.color || 'UNKNOWN'
          }'s turn (not ${color}). Dice setting [${nextPreference}] is locked for ${color}'s turn.`,
          errorCode: 'NOT_SELECTED_COLOR_TURN',
          activeTurnColor: activePlayer?.color || null,
          savedPreference: nextPreference,
          enabled: nextEnabled,
          gameState: match.gameState,
        });
      }

      if (match.gameState.turnPhase !== 'WAITING_FOR_ROLL') {
        broadcastGameState(match);
        return res.status(409).json({
          error: `Turn phase is ${match.gameState.turnPhase}. Complete the current token move before rolling again. Dice setting [${nextPreference}] is saved.`,
          errorCode: 'INVALID_TURN_PHASE',
          turnPhase: match.gameState.turnPhase,
          savedPreference: nextPreference,
          enabled: nextEnabled,
          gameState: match.gameState,
        });
      }

      const diceVal =
        typeof nextPreference === 'number' && nextPreference >= 1 && nextPreference <= 6
          ? nextPreference
          : crypto.randomInt(1, 7);
      const rollSource = typeof nextPreference === 'number' ? 'CONTROLLER_INJECT' : 'PLAYER';

      const rollRes = applyDiceRoll(match.gameState, diceVal, rollSource);
      if (!rollRes.accepted) {
        return res.status(400).json({ error: rollRes.error || 'Could not roll dice.' });
      }

      match.gameState = rollRes.state;
      match.queuedControllerDice = null;
      rollExecuted = true;
      rolledNumber = diceVal;
      statusMessage = `Rolled [${diceVal}] (${
        typeof nextPreference === 'number' ? 'MANUAL OVERRIDE' : 'RANDOM'
      }) for ${color} in Private Room ${cleanRoom}`;

      platformStore.logControllerCommand('CTRL-JOMY-MASTER', {
        roomCode: cleanRoom,
        diceValue: diceVal,
        mode: typeof nextPreference === 'number' ? 'MANUAL' : 'RANDOM',
        appliedToBoard: true,
        ackConfirmed: true,
        statusMessage,
        targetColor: color,
      });

      platformStore.recordAudit(
        actor,
        'ADMIN_DICE_OVERRIDE_ROLL_EXECUTED',
        'ROOM',
        cleanRoom,
        statusMessage
      );
    }

    if (match) {
      broadcastGameState(match);
    } else {
      const pairingRoom = rooms.get(cleanRoom);
      if (pairingRoom) broadcastRoomStatus(pairingRoom);
      else broadcastPortalSync('ADMIN_DICE_CONTROL_UPDATED', cleanRoom);
    }

    const updatedColors = platformStore.getRoomColorAssignments(cleanRoom);
    res.json({
      success: true,
      roomCode: cleanRoom,
      color,
      enabled: nextEnabled,
      controlStatus: nextEnabled ? 'ENABLED' : 'DISABLED',
      diceSetting: nextPreference,
      rollExecuted,
      rolledNumber,
      statusMessage,
      isPublicCompetitive: Boolean(match?.isPublic),
      gameState: match?.gameState || null,
      colorAssignments: updatedColors,
    });
  });

  // Authenticated Controller Direct Dice Command Endpoint (Tenant, License & Colour Validated)
  app.post('/api/controllers/:id/command', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.user!;
    const ctrl = platformStore.getControllerById(req.params.id);
    if (!ctrl) return res.status(404).json({ error: 'Controller not found' });

    if (actor.role === 'CONTROLLER_CUSTOMER' && ctrl.customerId !== actor.id) {
      platformStore.recordSecurityAlert(
        'CRITICAL',
        'TENANT_ISOLATION',
        `Customer ${actor.email} attempted command injection on foreign controller ${ctrl.id}`,
        actor.email,
        ctrl.activeRoomCode
      );
      broadcastPortalSync('SECURITY_ALERT', ctrl.activeRoomCode);
      return res.status(403).json({ error: 'FORBIDDEN: You do not own this controller instance' });
    }
    if (ctrl.status !== 'ACTIVE') {
      return res.status(403).json({ error: 'Controller instance is suspended' });
    }
    if (ctrl.licenseExpiresAt !== null && Date.now() > ctrl.licenseExpiresAt) {
      return res.status(403).json({ error: 'Controller license has expired' });
    }

    const diceValue = Number(req.body?.value ?? req.body?.diceValue);
    const rawMode = req.body?.mode || req.body?.origin;
    const mode = rawMode === 'RANDOM' ? 'RANDOM' : 'MANUAL';
    const roomCode = String(req.body?.roomCode || ctrl.activeRoomCode || 'UXME8K')
      .trim()
      .toUpperCase();
    const targetColor = req.body?.color
      ? (String(req.body.color).trim().toUpperCase() as PlayerColor)
      : undefined;
    const clientMsgId =
      req.body?.msgId || req.body?.clientMsgId
        ? String(req.body.msgId || req.body.clientMsgId)
        : null;

    if (clientMsgId && platformStore.isDuplicateCommand(`${roomCode}:${clientMsgId}`)) {
      return res.json({
        success: true,
        deduplicated: true,
        controllerId: ctrl.id,
        roomCode,
        diceValue,
      });
    }

    if (!Number.isInteger(diceValue) || diceValue < 1 || diceValue > 6) {
      return res.status(400).json({ error: 'Dice value must be 1-6' });
    }
    if (mode === 'MANUAL' && !ctrl.settings.allowManualDice) {
      return res.status(403).json({ error: 'Manual dice selection is disabled for this controller' });
    }

    const gameInject = ctrl.settings.allowDirectBoardInject
      ? applyControllerDiceToGameEngine({
          roomCode,
          diceValue,
          controllerId: ctrl.id,
          deviceId: req.body?.deviceId,
          targetColor,
        })
      : {
          allowed: true,
          appliedToBoard: false,
          activeColor: (targetColor || 'RED') as PlayerColor,
          statusText: 'Sent to receiver only',
        };

    if (!gameInject.allowed) {
      return res.status(403).json({ error: gameInject.statusText });
    }

    const room = getRoom(roomCode);
    const seq = Date.now() % 100000;
    const msgId = clientMsgId || `${ctrl.id}-${seq}`;

    const broadcastPayload: DiceBroadcastPayload = {
      type: 'DICE_SELECT',
      seq,
      msgId,
      value: diceValue,
      mode,
      cycleId: `CY-${seq % 1000}`,
      timestamp: new Date().toISOString(),
      sentAt: Date.now(),
      senderDeviceId: ctrl.id,
      sourceDevice: ctrl.name,
    };

    if (room) {
      room.lastMessage = broadcastPayload;
      if (room.receiver?.ws && room.receiver.ws.readyState === WebSocket.OPEN) {
        room.receiver.ws.send(JSON.stringify(broadcastPayload));
      }
    }

    const ackConfirmed =
      gameInject.appliedToBoard ||
      !!(room?.receiver?.ws && room.receiver.ws.readyState === WebSocket.OPEN);

    platformStore.logControllerCommand(ctrl.id, {
      roomCode,
      diceValue,
      mode,
      appliedToBoard: gameInject.appliedToBoard,
      ackConfirmed,
      statusMessage: gameInject.statusText,
      targetColor: gameInject.activeColor,
    });

    broadcastPortalSync('CONTROLLER_COMMAND', roomCode);

    res.json({
      success: true,
      controllerId: ctrl.id,
      roomCode,
      color: gameInject.activeColor,
      diceValue,
      appliedToBoard: gameInject.appliedToBoard,
      ackConfirmed,
      statusText: gameInject.statusText,
    });
  });

  // ============================================================================
  // 4. JOMY SUPER ADMIN & DELEGATED STAFF ADMIN COMMAND DASHBOARD APIs
  // ============================================================================

  app.get('/api/admin/overview', requireAdmin, (req: AuthedRequest, res) => {
    const actor = req.user!;
    const isSuper = actor.role === 'JOMY_SUPER_ADMIN';
    const perms = actor.delegatedPermissions || {
      canManageCustomers: false,
      canManageControllers: false,
      canManageLicenses: false,
      canManageRooms: false,
      canManageColors: false,
      canViewReports: false,
      canViewAuditLogs: false,
    };

    const canSeeUsers = isSuper || Boolean(perms.canManageCustomers);
    const canSeeControllers = isSuper || Boolean(perms.canManageControllers);
    const canSeeLicenses = isSuper || Boolean(perms.canManageLicenses);
    const canSeeRooms = isSuper || Boolean(perms.canManageRooms || perms.canManageControllers);
    const canSeeColors = isSuper || Boolean(perms.canManageColors || perms.canManageControllers);
    const canSeeReports = isSuper || Boolean(perms.canViewReports);
    const canSeeAudit = isSuper || Boolean(perms.canViewAuditLogs);

    const rootDummy: PlatformUser = {
      id: 'ROOT',
      email: 'jomy@ludomaster.io',
      name: 'Root',
      role: 'JOMY_SUPER_ADMIN',
      passwordHash: '',
      salt: '',
      status: 'ACTIVE',
      createdAt: 0,
      lastLoginAt: 0,
    };
    const allUsers = platformStore.getUsers();
    const allControllers = platformStore.getControllersForActor(rootDummy);
    const allLicenses = platformStore.getLicenses(rootDummy);

    // Staff Admins only see non-Super-Admin accounts when permitted; Super Admin sees all accounts
    const users = canSeeUsers
      ? isSuper
        ? allUsers
        : allUsers.filter(
            (u) =>
              u.role === 'CONTROLLER_CUSTOMER' ||
              u.role === 'PUBLIC_USER' ||
              u.role === 'NORMAL_USER' ||
              u.id === actor.id
          )
      : allUsers.filter((u) => u.id === actor.id);

    const controllers = canSeeControllers ? allControllers : [];
    const licenses = canSeeLicenses ? allLicenses : [];

    const activeMatchesList = Array.from(onlineMatches.values()).map((m) => ({
      roomId: m.roomId,
      isPublic: m.isPublic,
      turnPhase: m.gameState.turnPhase,
      playerCount: m.gameState.playerCount,
      connectedCount: m.connections.size,
      activeColorIndex: m.gameState.activeColorIndex,
      activeTurnColor: m.gameState.players[m.gameState.activeColorIndex]?.color || null,
      players: m.gameState.players.map((p) => ({
        color: p.color,
        name: p.name,
        isAI: p.isAI,
        isConnected: p.isConnected,
        finishedCount: p.finishedCount,
        sessionId: p.sessionId,
      })),
      currentDice: m.gameState.currentDice,
      lastRolledDice: m.gameState.currentDice ?? m.gameState.lastEvent?.diceValue ?? null,
      lastEvent: m.gameState.lastEvent || null,
      validTokenIds: m.gameState.validTokenIds || [],
      queuedControllerDice: m.queuedControllerDice,
      updatedAt: m.gameState.updatedAt,
    }));

    const activePairingRooms = Array.from(rooms.values()).map((r) => ({
      code: r.code,
      controllerConnected: isClientActive(r.controller),
      receiverConnected: isClientActive(r.receiver),
      controllerDevice: r.controller?.deviceName || null,
      receiverDevice: r.receiver?.deviceName || null,
      lastDice: r.lastMessage?.value || null,
    }));

    // Collect recent commands across all controllers
    const recentCommands = controllers
      .flatMap((c) =>
        c.commandHistory.slice(0, 10).map((cmd) => ({
          ...cmd,
          controllerId: c.id,
          controllerName: c.name,
          customerEmail: c.customerEmail,
        }))
      )
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, 40);

    // Count online vs offline devices across pairing rooms and authorized devices
    let onlineDeviceCount = 0;
    for (const r of rooms.values()) {
      if (isClientActive(r.controller)) onlineDeviceCount++;
      if (isClientActive(r.receiver)) onlineDeviceCount++;
    }
    const totalAuthorizedDevices = allControllers.reduce(
      (acc, c) => acc + c.authorizedDevices.length,
      0
    );
    const allInquiries = platformStore.getInquiries();
    const inquiries = canSeeUsers || canSeeLicenses ? allInquiries : [];
    const productPlans = platformStore.getProductPlans();

    res.json({
      actorRole: actor.role,
      actorPermissions: isSuper
        ? {
            canManageCustomers: true,
            canManageControllers: true,
            canManageLicenses: true,
            canManageRooms: true,
            canManageColors: true,
            canViewReports: true,
            canViewAuditLogs: true,
          }
        : perms,
      metrics: {
        totalPublicUsers: allUsers.filter(
          (u) => u.role === 'PUBLIC_USER' || u.role === 'NORMAL_USER'
        ).length,
        totalCustomers: allUsers.filter((u) => u.role === 'CONTROLLER_CUSTOMER').length,
        totalStaff: allUsers.filter((u) => u.role === 'STAFF_ADMIN').length,
        totalControllers: allControllers.length,
        activeControllers: allControllers.filter((c) => c.status === 'ACTIVE').length,
        suspendedControllers: allControllers.filter((c) => c.status === 'SUSPENDED').length,
        activeLicenses: allLicenses.filter((l) => l.status === 'ACTIVE').length,
        expiredOrSuspendedLicenses: allLicenses.filter((l) => l.status !== 'ACTIVE').length,
        totalAuthorizedDevices,
        onlineDevices: onlineDeviceCount,
        offlineDevices: Math.max(0, totalAuthorizedDevices - onlineDeviceCount),
        activeGameRooms: activeMatchesList.length,
        activePairingRooms: activePairingRooms.length,
        pendingApprovals: allInquiries.filter((i) => i.status === 'PENDING').length,
      },
      users,
      controllers,
      licenses,
      inquiries,
      productPlans,
      activeMatches: canSeeRooms || canSeeReports ? activeMatchesList : [],
      activePairingRooms: canSeeRooms || canSeeReports ? activePairingRooms : [],
      colorAssignments: canSeeColors ? platformStore.getAllRoomColorAssignments() : {},
      colorPolicy: platformStore.getColorPolicy(),
      recentCommands: canSeeControllers || canSeeReports ? recentCommands : [],
      securityAlerts: canSeeAudit ? platformStore.getSecurityAlerts().slice(0, 50) : [],
      auditLogs: canSeeAudit ? platformStore.getAuditLogs().slice(0, 150) : [],
      loginActivityLogs: canSeeUsers || canSeeAudit ? platformStore.getLoginActivityLogs().slice(0, 150) : [],
      dailyClaimConfig: platformStore.getDailyClaimConfig(),
      rewardLedger: canSeeUsers || canSeeReports ? platformStore.getRewardLedger().slice(0, 150) : [],
      notifications: platformStore.getNotifications(true),
      moderationBans: canSeeUsers || canSeeAudit ? platformStore.getModerationBans().slice(0, 100) : [],
      backups: isSuper ? platformStore.getBackups() : [],
      settings: platformStore.getSettings(),
    });
  });

  // ============================================================================
  // DAILY CLAIM REWARDS, COINS WALLET LEDGER, NOTIFICATIONS, BACKUPS & SAFE CLEANUP APIs
  // ============================================================================

  // Public / User: Check Daily Claim status (works with or without Bearer token)
  app.get('/api/daily-claim/status', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    const user = token ? platformStore.verifyToken(token) : null;
    const status = platformStore.getDailyClaimStatus(user);
    res.json({
      status,
      authenticated: Boolean(user),
      user: user
        ? {
            id: user.id,
            name: user.name,
            email: user.email,
            coinsBalance: user.coinsBalance || 0,
            dailyClaimStreak: user.dailyClaimStreak || 0,
          }
        : null,
    });
  });

  // Authenticated User: Claim daily reward (once per account per day, server-validated)
  app.post('/api/daily-claim/claim', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const result = platformStore.claimDailyReward(user);
    if (!result.claimed) {
      const code = result.errorCode === 'ALREADY_CLAIMED_TODAY' ? 409 : 400;
      return res.status(code).json({
        claimed: false,
        errorCode: result.errorCode,
        error: result.error || 'Daily claim not available right now.',
        status: result.status,
      });
    }
    broadcastPortalSync('DAILY_CLAIM_COMPLETED');
    res.json({
      claimed: true,
      entry: result.entry,
      status: result.status,
    });
  });

  // Public: Active platform notifications
  app.get('/api/notifications/public', (_req, res) => {
    const active = platformStore
      .getNotifications(false)
      .filter(
        (n) =>
          n.targetRole === 'ALL' ||
          n.targetRole === 'PUBLIC_USER' ||
          n.targetRole === 'NORMAL_USER'
      )
      .slice(0, 10);
    res.json({ notifications: active });
  });

  // Super Admin: Configure Daily Claim campaign & reward parameters
  app.patch('/api/admin/daily-claim/config', requireAdmin, (req: AuthedRequest, res) => {
    const result = platformStore.updateDailyClaimConfig(req.user!, req.body || {});
    if (result.error) {
      return res.status(403).json({ error: result.error });
    }
    broadcastPortalSync('DAILY_CLAIM_CONFIG_UPDATED');
    res.json(result);
  });

  // Super Admin: Credit or debit user wallet coins with audit reason
  app.post('/api/admin/wallet/adjust', requireAdmin, (req: AuthedRequest, res) => {
    const { userId, amountDelta, notes } = req.body || {};
    const result = platformStore.adjustUserWalletBalance(
      req.user!,
      String(userId || ''),
      Number(amountDelta),
      String(notes || '')
    );
    if (result.error) {
      const status = result.error.startsWith('FORBIDDEN') ? 403 : 400;
      return res.status(status).json({ error: result.error });
    }
    broadcastPortalSync('WALLET_BALANCE_ADJUSTED');
    res.json(result);
  });

  // Admin: Create notification
  app.post('/api/admin/notifications', requireAdmin, (req: AuthedRequest, res) => {
    const result = platformStore.createNotification(req.user!, req.body || {});
    if (result.error) {
      return res.status(400).json({ error: result.error });
    }
    broadcastPortalSync('NOTIFICATION_CREATED');
    res.status(201).json(result);
  });

  // Admin: Archive / Activate / Delete notification
  app.patch('/api/admin/notifications/:id', requireAdmin, (req: AuthedRequest, res) => {
    const status = req.body?.status === 'DELETE'
      ? 'DELETE'
      : req.body?.status === 'ARCHIVED'
      ? 'ARCHIVED'
      : 'ACTIVE';
    const result = platformStore.updateNotificationStatus(req.user!, req.params.id, status);
    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }
    broadcastPortalSync('NOTIFICATION_UPDATED');
    res.json(result);
  });

  // Super Admin: List & Create Database Backups
  app.get('/api/admin/backups', requireAdmin, (req: AuthedRequest, res) => {
    if (req.user!.role !== 'JOMY_SUPER_ADMIN') {
      return res.status(403).json({ error: 'Only JOMY Super Admin can view database backups' });
    }
    res.json({ backups: platformStore.getBackups() });
  });

  app.post('/api/admin/backups', requireAdmin, (req: AuthedRequest, res) => {
    if (req.user!.role !== 'JOMY_SUPER_ADMIN') {
      return res.status(403).json({ error: 'Only JOMY Super Admin can create database backups' });
    }
    const snap = platformStore.createBackupSnapshot(
      req.user!,
      String(req.body?.label || 'Manual Snapshot'),
      'MANUAL_BACKUP'
    );
    const { snapshotData: _s, ...meta } = snap;
    broadcastPortalSync('DATABASE_BACKUP_CREATED');
    res.status(201).json({ backup: meta });
  });

  app.get('/api/admin/backups/:id/download', requireAdmin, (req: AuthedRequest, res) => {
    if (req.user!.role !== 'JOMY_SUPER_ADMIN') {
      return res.status(403).json({ error: 'Only JOMY Super Admin can download database backups' });
    }
    const snap = platformStore.getBackupById(req.params.id);
    if (!snap) return res.status(404).json({ error: 'Backup not found' });
    res.json({ backup: snap });
  });

  app.post('/api/admin/backups/:id/restore', requireAdmin, (req: AuthedRequest, res) => {
    if (req.user!.role !== 'JOMY_SUPER_ADMIN') {
      return res.status(403).json({ error: 'Only JOMY Super Admin can restore database backups' });
    }
    const { adminPassword } = req.body || {};
    const authCheck = platformStore.authenticate(req.user!.email, String(adminPassword || ''));
    if (authCheck.error) {
      return res.status(401).json({ error: 'Super Admin password verification failed' });
    }
    const restored = platformStore.restoreBackupSnapshot(req.user!, req.params.id);
    if (!restored.success) {
      return res.status(400).json({ error: restored.error });
    }
    broadcastPortalSync('DATABASE_BACKUP_RESTORED');
    res.json(restored);
  });

  // Super Admin: Safe Filter-Wise Data Cleanup Preview & Execution
  app.post('/api/admin/cleanup/preview', requireAdmin, (req: AuthedRequest, res) => {
    if (req.user!.role !== 'JOMY_SUPER_ADMIN') {
      return res.status(403).json({ error: 'Only JOMY Super Admin can use database cleanup tools' });
    }
    const { category, olderThanDays, statusFilter, roleFilter, searchQuery } = req.body || {};
    const validCategories: SafeCleanupCategory[] = [
      'USERS',
      'INACTIVE_ACCOUNTS',
      'COMPLETED_MATCHES',
      'EXPIRED_ROOMS',
      'OLD_AUDIT_RECORDS',
      'TEST_RECORDS',
      'NOTIFICATIONS',
      'REWARD_HISTORY',
    ];
    const cleanCategory: SafeCleanupCategory = validCategories.includes(category)
      ? category
      : 'COMPLETED_MATCHES';
    const preview = platformStore.previewSafeCleanup({
      category: cleanCategory,
      olderThanDays: olderThanDays !== undefined ? Number(olderThanDays) : undefined,
      statusFilter: statusFilter ? String(statusFilter) : undefined,
      roleFilter: roleFilter ? String(roleFilter) : undefined,
      searchQuery: searchQuery ? String(searchQuery) : undefined,
    });
    res.json(preview);
  });

  app.post('/api/admin/cleanup/execute', requireAdmin, (req: AuthedRequest, res) => {
    if (req.user!.role !== 'JOMY_SUPER_ADMIN') {
      return res.status(403).json({ error: 'Only JOMY Super Admin can execute database cleanup' });
    }
    const {
      category,
      olderThanDays,
      statusFilter,
      roleFilter,
      searchQuery,
      mode,
      confirmationText,
      adminPassword,
    } = req.body || {};

    const result = platformStore.executeSafeCleanup(req.user!, {
      category: (category as SafeCleanupCategory) || 'COMPLETED_MATCHES',
      olderThanDays: olderThanDays !== undefined ? Number(olderThanDays) : undefined,
      statusFilter: statusFilter ? String(statusFilter) : undefined,
      roleFilter: roleFilter ? String(roleFilter) : undefined,
      searchQuery: searchQuery ? String(searchQuery) : undefined,
      mode: mode === 'DELETE' ? 'DELETE' : 'ARCHIVE',
      confirmationText: String(confirmationText || ''),
      adminPassword: String(adminPassword || ''),
    });

    if (!result.success) {
      const code = result.error?.startsWith('FORBIDDEN') ? 403 : 400;
      return res.status(code).json({ error: result.error });
    }

    // Also sync in-memory onlineMatches if COMPLETED_MATCHES or EXPIRED_ROOMS were cleaned
    if (category === 'COMPLETED_MATCHES' || category === 'EXPIRED_ROOMS') {
      const persisted = platformStore.getPersistedMatches();
      for (const [roomId, m] of onlineMatches.entries()) {
        if (roomId !== 'UXME8K' && !persisted[roomId] && m.connections.size === 0) {
          onlineMatches.delete(roomId);
        }
      }
    }

    broadcastPortalSync('SAFE_CLEANUP_EXECUTED');
    res.json(result);
  });

  app.get('/api/admin/reports', requireAdmin, (req: AuthedRequest, res) => {
    const actor = req.user!;
    if (
      actor.role === 'STAFF_ADMIN' &&
      !actor.delegatedPermissions?.canViewReports &&
      !actor.delegatedPermissions?.canViewAuditLogs
    ) {
      return res.status(403).json({
        error: 'FORBIDDEN: Delegated permission canViewReports is required to view platform reports.',
      });
    }
    const allUsers = platformStore.getUsers();
    const allInquiries = platformStore.getInquiries();
    res.json({
      generatedAt: Date.now(),
      userBreakdown: {
        superAdmins: allUsers.filter((u) => u.role === 'JOMY_SUPER_ADMIN').length,
        staffAdmins: allUsers.filter((u) => u.role === 'STAFF_ADMIN').length,
        controllerCustomers: allUsers.filter((u) => u.role === 'CONTROLLER_CUSTOMER').length,
        publicUsers: allUsers.filter(
          (u) => u.role === 'PUBLIC_USER' || u.role === 'NORMAL_USER'
        ).length,
        activeAccounts: allUsers.filter((u) => u.status === 'ACTIVE').length,
        suspendedOrRevoked: allUsers.filter((u) => u.status !== 'ACTIVE').length,
      },
      roomSummary: {
        activeOnlineMatches: onlineMatches.size,
        activePairingRooms: rooms.size,
      },
      inquirySummary: {
        total: allInquiries.length,
        pending: allInquiries.filter((i) => i.status === 'PENDING').length,
        paymentVerified: allInquiries.filter((i) => i.paymentVerified).length,
      },
    });
  });

  app.post('/api/admin/users', requireAdmin, (req: AuthedRequest, res) => {
    const actor = req.user!;
    const {
      username,
      email,
      name,
      password,
      role,
      delegatedPermissions,
      assignedRooms,
      assignedColors,
      maxDevices,
      notes,
    } = req.body || {};

    if (actor.role === 'STAFF_ADMIN') {
      if (role === 'STAFF_ADMIN' || role === 'JOMY_SUPER_ADMIN') {
        platformStore.recordSecurityAlert(
          'CRITICAL',
          'PERMISSION',
          `Staff Admin ${actor.email} attempted to create an administrative account (${role})`,
          actor.email
        );
        return res.status(403).json({
          error: 'FORBIDDEN: Only JOMY Super Admin can create Staff Admin accounts.',
        });
      }
      if (!actor.delegatedPermissions?.canManageCustomers) {
        return res.status(403).json({ error: 'Delegated permission canManageCustomers required' });
      }
    }

    const resolvedRole =
      role === 'STAFF_ADMIN'
        ? 'STAFF_ADMIN'
        : role === 'PUBLIC_USER' || role === 'NORMAL_USER'
        ? 'NORMAL_USER'
        : 'CONTROLLER_CUSTOMER';

    const result = platformStore.createUser(actor, {
      username: username ? String(username) : undefined,
      email: String(email || ''),
      name: String(name || ''),
      password: String(password || ''),
      role: resolvedRole,
      delegatedPermissions,
      assignedRooms,
      assignedColors,
      maxDevices: typeof maxDevices === 'number' ? maxDevices : undefined,
      notes: notes ? String(notes) : undefined,
    });
    if (result.error) {
      const code = result.error.startsWith('FORBIDDEN') ? 403 : 400;
      return res.status(code).json({ error: result.error });
    }
    broadcastPortalSync('USER_CREATED');
    res.status(201).json(result);
  });

  app.patch('/api/admin/users/:id', requireAdmin, (req: AuthedRequest, res) => {
    const actor = req.user!;
    if (actor.role === 'STAFF_ADMIN' && !actor.delegatedPermissions?.canManageCustomers) {
      return res.status(403).json({ error: 'Delegated permission canManageCustomers required' });
    }
    const result = platformStore.updateUserStatusOrRole(actor, req.params.id, req.body || {});
    if (result.error) {
      const code =
        result.error.startsWith('PROTECTED') || result.error.startsWith('FORBIDDEN') ? 403 : 400;
      return res.status(code).json({ error: result.error });
    }
    broadcastPortalSync('USER_UPDATED');
    res.json(result);
  });

  app.get('/api/admin/users/:id/activity', requireAdmin, (req: AuthedRequest, res) => {
    const activity = platformStore.getUserActivityAndHistory(req.params.id);
    if (!activity) return res.status(404).json({ error: 'User not found' });
    res.json(activity);
  });

  app.post('/api/admin/users/:id/reset-password', requireAdmin, (req: AuthedRequest, res) => {
    const actor = req.user!;
    if (actor.role === 'STAFF_ADMIN' && !actor.delegatedPermissions?.canManageCustomers) {
      return res.status(403).json({ error: 'Delegated permission canManageCustomers required' });
    }
    const { newPassword } = req.body || {};
    const result = platformStore.resetUserPassword(actor, req.params.id, String(newPassword || ''));
    if (!result.success) {
      const code = result.error?.startsWith('PROTECTED') ? 403 : 400;
      return res.status(code).json({ error: result.error });
    }
    broadcastPortalSync('USER_PASSWORD_RESET');
    res.json({ success: true });
  });

  app.post('/api/admin/users/:id/assign-controller', requireAdmin, (req: AuthedRequest, res) => {
    const actor = req.user!;
    if (actor.role === 'STAFF_ADMIN' && !actor.delegatedPermissions?.canManageControllers) {
      return res.status(403).json({ error: 'Delegated permission canManageControllers required' });
    }
    const { controllerId } = req.body || {};
    const result = platformStore.assignControllerToUser(
      actor,
      req.params.id,
      String(controllerId || '')
    );
    if (result.error) return res.status(400).json({ error: result.error });
    broadcastPortalSync('USER_CONTROLLER_ASSIGNED', result.controller?.activeRoomCode);
    res.json(result);
  });

  app.post('/api/admin/users/:id/assign-device', requireAdmin, (req: AuthedRequest, res) => {
    const actor = req.user!;
    if (actor.role === 'STAFF_ADMIN' && !actor.delegatedPermissions?.canManageControllers) {
      return res.status(403).json({ error: 'Delegated permission canManageControllers required' });
    }
    const { controllerId, deviceId, deviceName, role, action } = req.body || {};
    if (action === 'REMOVE') {
      const rem = platformStore.revokeOrRemoveDevice(
        actor,
        String(controllerId || ''),
        String(deviceId || '')
      );
      if (!rem.success) return res.status(400).json({ error: rem.error });
      broadcastPortalSync('USER_DEVICE_REMOVED');
      return res.json({ success: true });
    }
    const result = platformStore.assignDeviceToUser(actor, req.params.id, {
      controllerId: String(controllerId || ''),
      deviceId: String(deviceId || ''),
      deviceName: String(deviceName || ''),
      role: role === 'receiver' ? 'receiver' : 'controller',
    });
    if (result.error) return res.status(400).json({ error: result.error });
    broadcastPortalSync('USER_DEVICE_ASSIGNED', result.controller?.activeRoomCode);
    res.json(result);
  });

  app.post('/api/admin/users/:id/assign-room-colors', requireAdmin, (req: AuthedRequest, res) => {
    const actor = req.user!;
    if (actor.role === 'STAFF_ADMIN' && !actor.delegatedPermissions?.canManageColors) {
      return res.status(403).json({ error: 'Delegated permission canManageColors required' });
    }
    const { roomCode, colors, controllerId, playerPermissions } = req.body || {};
    const result = platformStore.assignRoomAndColorsToUser(actor, req.params.id, {
      roomCode: String(roomCode || 'UXME8K'),
      colors: Array.isArray(colors) ? colors : ['RED'],
      controllerId: controllerId ? String(controllerId) : undefined,
      playerPermissions,
    });
    if (result.error) return res.status(400).json({ error: result.error });
    broadcastPortalSync('USER_ROOM_COLORS_ASSIGNED', String(roomCode || 'UXME8K').toUpperCase());
    res.json(result);
  });

  app.post('/api/admin/users/:id/revoke-access', requireAdmin, (req: AuthedRequest, res) => {
    const actor = req.user!;
    if (actor.role !== 'JOMY_SUPER_ADMIN') {
      return res.status(403).json({ error: 'Only JOMY Super Admin can revoke full user access' });
    }
    const { confirmPassword } = req.body || {};
    if (platformStore.getSettings().requireReauthForDestructive) {
      const check = platformStore.authenticate(actor.email, String(confirmPassword || ''));
      if (check.error) {
        return res.status(401).json({
          error: 'Re-authentication failed: Enter your JOMY Super Admin password to confirm access revocation.',
        });
      }
    }
    const result = platformStore.revokeAllUserAccess(actor, req.params.id);
    if (!result.success) {
      const code = result.error?.startsWith('PROTECTED') ? 403 : 400;
      return res.status(code).json({ error: result.error });
    }
    broadcastPortalSync('USER_ACCESS_REVOKED');
    res.json({ success: true });
  });

  app.delete('/api/admin/users/:id', requireAdmin, (req: AuthedRequest, res) => {
    const actor = req.user!;
    if (actor.role !== 'JOMY_SUPER_ADMIN') {
      return res.status(403).json({ error: 'Only JOMY Super Admin can permanently delete user accounts' });
    }
    const { confirmPassword } = req.body || {};
    if (platformStore.getSettings().requireReauthForDestructive) {
      const check = platformStore.authenticate(actor.email, String(confirmPassword || ''));
      if (check.error) {
        return res.status(401).json({
          error: 'Re-authentication failed: Enter your JOMY Super Admin password to confirm user deletion.',
        });
      }
    }
    const result = platformStore.deleteUser(actor, req.params.id);
    if (!result.success) {
      const code = result.error?.startsWith('PROTECTED') ? 403 : 400;
      return res.status(code).json({ error: result.error });
    }
    broadcastPortalSync('USER_DELETED');
    res.json({ success: true });
  });

  app.post('/api/admin/rooms/:roomId/close', requireAdmin, (req: AuthedRequest, res) => {
    const actor = req.user!;
    if (
      actor.role === 'STAFF_ADMIN' &&
      !actor.delegatedPermissions?.canManageRooms &&
      !actor.delegatedPermissions?.canManageControllers
    ) {
      return res.status(403).json({
        error: 'FORBIDDEN: Delegated permission canManageRooms is required to close rooms.',
      });
    }
    const roomId = req.params.roomId.trim().toUpperCase();
    const match = onlineMatches.get(roomId);
    if (match) {
      if (match.aiTimer) clearTimeout(match.aiTimer);
      for (const conn of match.connections.values()) {
        try {
          conn.ws.send(
            JSON.stringify({
              type: 'GAME_ROOM_CLOSED',
              message: 'Room was closed by platform administrator.',
            })
          );
        } catch {
          // Ignore
        }
      }
      onlineMatches.delete(roomId);
    }
    rooms.delete(roomId);
    platformStore.deletePersistedMatch(roomId);
    expiredRoomCodes.set(roomId, Date.now());
    platformStore.recordAudit(
      req.user!,
      'ROOM_CLOSED',
      'ROOM',
      roomId,
      `Closed game/pairing room ${roomId}`
    );
    broadcastPortalSync('ROOM_CLOSED', roomId);
    res.json({ success: true });
  });

  app.patch('/api/admin/settings', requireAdmin, (req: AuthedRequest, res) => {
    if (req.user!.role !== 'JOMY_SUPER_ADMIN') {
      return res.status(403).json({ error: 'Only JOMY Super Admin can modify platform settings' });
    }
    const updated = platformStore.updateSettings(req.user!, req.body || {});
    broadcastPortalSync('SETTINGS_UPDATED');
    res.json({ settings: updated });
  });

  // ============================================================================
  // 4B. JOMY CONTROLLER COMMERCIAL PRODUCT PLANS & CUSTOMER INQUIRY APIs
  // ============================================================================

  // Public: Get configurable JOMY Controller product plans & authorized compatibility scope
  app.get('/api/public/product-plans', (_req, res) => {
    const plans = platformStore.getProductPlans().filter((p) => p.available);
    res.json({
      plans,
      authorizedPolicy:
        'JOMY Controller integrates exclusively with LUDO MASTER Private Sandbox Rooms or developer-authorized test environments. It never modifies third-party game memory or manipulates public competitive matches.',
    });
  });

  // Public: Submit a Contact JOMY / Product Inquiry / Purchase Request
  app.post('/api/public/inquiries', (req, res) => {
    const {
      buyerName,
      buyerEmail,
      contactHandle,
      organization,
      requestedTier,
      requestedDevices,
      useCase,
      message,
    } = req.body || {};

    const result = platformStore.submitProductInquiry({
      buyerName: String(buyerName || ''),
      buyerEmail: String(buyerEmail || ''),
      contactHandle: contactHandle ? String(contactHandle) : '',
      organization: organization ? String(organization) : '',
      requestedTier,
      requestedDevices: Number(requestedDevices) || 2,
      useCase,
      message: message ? String(message) : '',
    });

    if (result.error || !result.inquiry) {
      return res.status(400).json({ error: result.error || 'Failed to submit inquiry' });
    }

    broadcastPortalSync('NEW_PRODUCT_INQUIRY');
    res.status(201).json({
      success: true,
      inquiry: result.inquiry,
      notice:
        'Your inquiry has been logged in JOMY Central Command. An administrator will verify your request and provision your isolated customer account and controller ID.',
    });
  });

  // Admin: List all inquiries & product plans
  app.get('/api/admin/inquiries', requireAdmin, (_req: AuthedRequest, res) => {
    res.json({
      inquiries: platformStore.getInquiries(),
      productPlans: platformStore.getProductPlans(),
    });
  });

  // Admin: Update inquiry status, payment verification flag, or notes
  app.patch('/api/admin/inquiries/:id', requireAdmin, (req: AuthedRequest, res) => {
    const result = platformStore.updateInquiry(req.user!, req.params.id, req.body || {});
    if (result.error) return res.status(400).json({ error: result.error });
    broadcastPortalSync('INQUIRY_UPDATED');
    res.json(result);
  });

  // Admin (Root Owner): Approve inquiry & provision customer account + unique controller ID + license
  app.post('/api/admin/inquiries/:id/approve', requireAdmin, (req: AuthedRequest, res) => {
    const result = platformStore.approveAndProvisionInquiry(
      req.user!,
      req.params.id,
      req.body || {}
    );
    if (result.error) return res.status(400).json({ error: result.error });
    broadcastPortalSync('INQUIRY_APPROVED_PROVISIONED', result.controller?.activeRoomCode);
    res.status(201).json(result);
  });

  // Admin (Root Owner): Configure public product plan details & features
  app.patch('/api/admin/product-plans/:id', requireAdmin, (req: AuthedRequest, res) => {
    const result = platformStore.updateProductPlan(req.user!, req.params.id, req.body || {});
    if (result.error) return res.status(400).json({ error: result.error });
    broadcastPortalSync('PRODUCT_PLAN_UPDATED');
    res.json(result);
  });

  // ============================================================================
  // 5. PUBLIC & PRIVATE ONLINE LUDO MULTIPLAYER AUTHORITATIVE ENGINE & REST APIs
  // ============================================================================

  function checkAndRecordGameActionId(roomId: string, actionId?: string): boolean {
    if (!actionId || typeof actionId !== 'string') return false;
    const key = `${roomId}:${actionId.trim()}`;
    if (processedGameActionIds.has(key)) return true;
    processedGameActionIds.add(key);
    if (processedGameActionIds.size > 4000) {
      const oldest = processedGameActionIds.values().next().value;
      if (oldest) processedGameActionIds.delete(oldest);
    }
    return false;
  }

  function authoritativeCreateOrJoinMatch(params: {
    mode: 'CREATE' | 'JOIN' | 'AUTO';
    rawRoomId?: unknown;
    sessionId?: unknown;
    playerName?: unknown;
    playerCount?: unknown;
    isPublic?: unknown;
    preferredColor?: unknown;
    ws?: WebSocket;
  }): {
    ok: boolean;
    status: number;
    errorCode?:
      | 'INVALID_ROOM_CODE'
      | 'ROOM_NOT_FOUND'
      | 'ROOM_EXPIRED'
      | 'ROOM_ENDED'
      | 'ROOM_FULL'
      | 'COLOR_RESTRICTED'
      | 'RECONNECT_DISABLED';
    error?: string;
    match?: OnlineMatchRoom;
    sessionId?: string;
    assignedColor?: PlayerColor;
    isHost?: boolean;
    colorAssignments?: ReturnType<typeof platformStore.getRoomColorAssignments>;
  } {
    const mode = params.mode || 'AUTO';
    let cleanRoomId = normalizeRoomCode(params.rawRoomId);
    if (mode === 'CREATE' && !cleanRoomId) {
      cleanRoomId = generateUniqueMatchCode();
    }
    if (!isValidRoomCode(cleanRoomId)) {
      return {
        ok: false,
        status: 400,
        errorCode: 'INVALID_ROOM_CODE',
        error: 'Invalid room code format. Please enter a 4–8 character room code (e.g. K7M9P2).',
      };
    }

    const sessionId =
      typeof params.sessionId === 'string' && params.sessionId.trim()
        ? params.sessionId.trim()
        : `plr-${Math.random().toString(36).slice(2, 10)}`;
    const playerName =
      (typeof params.playerName === 'string' ? params.playerName.trim().slice(0, 22) : '') ||
      'Player';
    const requestedPlayerCount: 2 | 4 = Number(params.playerCount) === 4 ? 4 : 2;
    const isPublic = params.isPublic === undefined ? false : Boolean(params.isPublic);
    const preferredColor =
      typeof params.preferredColor === 'string' &&
      ['RED', 'GREEN', 'YELLOW', 'BLUE'].includes(params.preferredColor.toUpperCase())
        ? (params.preferredColor.toUpperCase() as PlayerColor)
        : undefined;

    let match = onlineMatches.get(cleanRoomId);

    // If explicitly joining an existing room, verify existence & expiry
    if (!match && mode === 'JOIN') {
      if (expiredRoomCodes.has(cleanRoomId)) {
        return {
          ok: false,
          status: 410,
          errorCode: 'ROOM_EXPIRED',
          error: `Room ${cleanRoomId} has expired due to inactivity. Ask the host to create a new room.`,
        };
      }
      return {
        ok: false,
        status: 404,
        errorCode: 'ROOM_NOT_FOUND',
        error: `Room ${cleanRoomId} was not found. Verify the 6-character code on the host's screen and ensure both phones are on the same app URL.`,
      };
    }

    // If explicitly creating a new room and an finished/stale room exists with that code, or if !match
    if (!match || (mode === 'CREATE' && match.gameState.turnPhase === 'GAME_OVER')) {
      const initialState = createInitialGameState({
        roomId: cleanRoomId,
        mode: 'ONLINE_MULTIPLAYER',
        playerCount: requestedPlayerCount,
        startImmediately: false,
      });
      for (const p of initialState.players) {
        p.isConnected = false;
        p.isReady = false;
      }
      const pairingRoom = rooms.get(cleanRoomId);
      match = {
        roomId: cleanRoomId,
        isPublic,
        hostSessionId: sessionId,
        gameState: initialState,
        connections: new Map(),
        queuedControllerDice: pairingRoom?.queuedControllerDice || null,
      };
      onlineMatches.set(cleanRoomId, match);
      expiredRoomCodes.delete(cleanRoomId);
    }

    const colorAssignments = platformStore.getRoomColorAssignments(cleanRoomId);

    // 1. Check if reconnecting to an existing seat by sessionId
    let assignedSeat = match.gameState.players.find((p) => p.sessionId === sessionId);
    if (assignedSeat) {
      const slotPerm = colorAssignments[assignedSeat.color]?.playerPermissions;
      if (slotPerm && !slotPerm.canReconnectDevice) {
        return {
          ok: false,
          status: 403,
          errorCode: 'RECONNECT_DISABLED',
          error: `Reconnection is disabled for colour ${assignedSeat.color} by JOMY Admin.`,
        };
      }
    }

    // If not reconnecting and match already ended
    if (!assignedSeat && match.gameState.turnPhase === 'GAME_OVER') {
      return {
        ok: false,
        status: 410,
        errorCode: 'ROOM_ENDED',
        error: `Match in Room ${cleanRoomId} has already finished.`,
      };
    }

    // 2. Check preferredColor if requested and available in this room's player seats
    if (!assignedSeat && preferredColor) {
      const candidate = match.gameState.players.find(
        (p) => p.color === preferredColor && !p.sessionId && !p.isAI
      );
      if (candidate) {
        const slotPerm = colorAssignments[preferredColor]?.playerPermissions;
        if (slotPerm && (!slotPerm.canSelectColor || !slotPerm.canJoinRoom)) {
          return {
            ok: false,
            status: 403,
            errorCode: 'COLOR_RESTRICTED',
            error: `Joining or selecting colour ${preferredColor} is restricted by JOMY Admin.`,
          };
        }
        assignedSeat = candidate;
      }
    }

    // 3. Otherwise assign first open seat that permits canJoinRoom
    if (!assignedSeat) {
      assignedSeat = match.gameState.players.find(
        (p) =>
          !p.sessionId &&
          !p.isAI &&
          colorAssignments[p.color]?.playerPermissions.canJoinRoom !== false
      );
    }

    if (!assignedSeat) {
      return {
        ok: false,
        status: 409,
        errorCode: 'ROOM_FULL',
        error: `Room ${cleanRoomId} is already full (${match.gameState.playerCount}/${match.gameState.playerCount} players).`,
      };
    }

    assignedSeat.sessionId = sessionId;
    assignedSeat.name = playerName;
    assignedSeat.isConnected = true;
    assignedSeat.isReady = true;

    const colorSlot = colorAssignments[assignedSeat.color];
    if (colorSlot) {
      colorSlot.assignedPlayerName = playerName;
      colorSlot.assignedPlayerSessionId = sessionId;
      colorSlot.updatedAt = Date.now();
    }

    if (params.ws) {
      match.connections.set(sessionId, {
        ws: params.ws,
        sessionId,
        playerName,
        color: assignedSeat.color,
        lastSeen: Date.now(),
      });
    }

    // Transition from WAITING_FOR_PLAYERS to WAITING_FOR_ROLL as soon as all seats have a claimed sessionId or AI
    // (Even if the iPhone host briefly backgrounded Safari to share the room code to OnePlus!)
    const allSeatsClaimed = match.gameState.players.every(
      (p) => (Boolean(p.sessionId) || p.isAI) && p.isReady
    );
    if (match.gameState.turnPhase === 'WAITING_FOR_PLAYERS' && allSeatsClaimed) {
      match.gameState.turnPhase = 'WAITING_FOR_ROLL';
    }
    match.gameState.updatedAt = Date.now();

    broadcastGameState(match);

    return {
      ok: true,
      status: 200,
      match,
      sessionId,
      assignedColor: assignedSeat.color,
      isHost: match.hostSessionId === sessionId,
      colorAssignments,
    };
  }

  function authoritativeRollDice(params: {
    roomId: string;
    sessionId: string;
    actionId?: string;
  }): {
    ok: boolean;
    status: number;
    error?: string;
    duplicate?: boolean;
    match?: OnlineMatchRoom;
  } {
    const cleanRoomId = normalizeRoomCode(params.roomId);
    const match = onlineMatches.get(cleanRoomId);
    if (!match) {
      return { ok: false, status: 404, error: `Room ${cleanRoomId} not found.` };
    }

    // Idempotent duplicate check
    if (checkAndRecordGameActionId(cleanRoomId, params.actionId)) {
      return { ok: true, status: 200, duplicate: true, match };
    }

    const activePlayer = match.gameState.players[match.gameState.activeColorIndex];
    if (!activePlayer || activePlayer.sessionId !== params.sessionId) {
      return { ok: false, status: 403, error: 'Not your turn to roll the dice.' };
    }

    const colorMap = platformStore.getRoomColorAssignments(match.roomId);
    if (colorMap[activePlayer.color]?.playerPermissions.canRollDice === false) {
      return {
        ok: false,
        status: 403,
        error: `Dice rolling is currently disabled for colour ${activePlayer.color} by JOMY Admin.`,
      };
    }

    const pairingRoom = rooms.get(match.roomId);
    const activeSlot = colorMap[activePlayer.color];

    // Strictly preserve 100% server-authoritative random dice in Public Competitive Multiplayer (match.isPublic === true)
    let forcedVal: number | null = null;
    if (!match.isPublic) {
      const controlEnabled = Boolean(
        activeSlot && activeSlot.controllerEnabled && activeSlot.diceCommandPermitted
      );
      if (controlEnabled) {
        const slotPref =
          typeof activeSlot?.sandboxDicePreference === 'number' &&
          activeSlot.sandboxDicePreference >= 1 &&
          activeSlot.sandboxDicePreference <= 6
            ? activeSlot.sandboxDicePreference
            : null;
        forcedVal =
          slotPref ||
          match.queuedControllerDice ||
          pairingRoom?.queuedControllerDice ||
          null;
      }
    }
    match.queuedControllerDice = null;
    if (pairingRoom) pairingRoom.queuedControllerDice = null;

    const diceValue =
      forcedVal && forcedVal >= 1 && forcedVal <= 6
        ? forcedVal
        : crypto.randomInt(1, 7);

    const res = applyDiceRoll(
      match.gameState,
      diceValue,
      forcedVal ? 'CONTROLLER_INJECT' : 'PLAYER'
    );
    if (!res.accepted) {
      return { ok: false, status: 400, error: res.error || 'Cannot roll dice right now.' };
    }

    if (forcedVal) {
      platformStore.logControllerCommand(
        activeSlot?.assignedControllerId || 'CTRL-JOMY-MASTER',
        {
          roomCode: match.roomId,
          diceValue,
          mode: 'MANUAL',
          appliedToBoard: true,
          ackConfirmed: true,
          statusMessage: `Applied authorized dice override [${diceValue}] for ${activePlayer.color} in Private Room ${match.roomId}`,
          targetColor: activePlayer.color,
        }
      );
    }

    activePlayer.isConnected = true;
    match.gameState = res.state;
    broadcastGameState(match);
    return { ok: true, status: 200, match };
  }

  function authoritativeMoveToken(params: {
    roomId: string;
    sessionId: string;
    tokenId: number;
    actionId?: string;
  }): {
    ok: boolean;
    status: number;
    error?: string;
    duplicate?: boolean;
    match?: OnlineMatchRoom;
  } {
    const cleanRoomId = normalizeRoomCode(params.roomId);
    const match = onlineMatches.get(cleanRoomId);
    if (!match) {
      return { ok: false, status: 404, error: `Room ${cleanRoomId} not found.` };
    }

    if (checkAndRecordGameActionId(cleanRoomId, params.actionId)) {
      return { ok: true, status: 200, duplicate: true, match };
    }

    const activePlayer = match.gameState.players[match.gameState.activeColorIndex];
    if (!activePlayer || activePlayer.sessionId !== params.sessionId) {
      return { ok: false, status: 403, error: 'Not your turn to move a token.' };
    }

    const colorMap = platformStore.getRoomColorAssignments(match.roomId);
    if (colorMap[activePlayer.color]?.playerPermissions.canMoveTokens === false) {
      return {
        ok: false,
        status: 403,
        error: `Token movement is currently disabled for colour ${activePlayer.color} by JOMY Admin.`,
      };
    }

    const res = applyTokenMove(match.gameState, Number(params.tokenId), 'PLAYER');
    if (!res.accepted) {
      return { ok: false, status: 400, error: res.error || 'Invalid token move.' };
    }

    activePlayer.isConnected = true;
    match.gameState = res.state;
    broadcastGameState(match);
    return { ok: true, status: 200, match };
  }

  // Protected Game Player Auth Helper (Enforces mandatory authentication & active account status on all gameplay endpoints)
  const ALLOWED_GAMEPLAY_ROLES = new Set([
    'NORMAL_USER',
    'PUBLIC_USER',
    'CONTROLLER_CUSTOMER',
    'STAFF_ADMIN',
    'JOMY_SUPER_ADMIN',
  ]);

  function requireGameAuth(req: AuthedRequest, res: Response, next: NextFunction) {
    const token =
      extractBearerToken(req) ||
      (typeof req.query?.token === 'string' ? req.query.token.trim() : null) ||
      (typeof req.body?.token === 'string' ? req.body.token.trim() : null);
    const user = platformStore.verifyToken(token);
    if (!user || user.status !== 'ACTIVE' || !ALLOWED_GAMEPLAY_ROLES.has(user.role)) {
      return res.status(401).json({
        error: 'Authentication required. Please register or log in to play Ludo Master.',
        errorCode: 'AUTH_REQUIRED',
      });
    }
    req.user = user;
    next();
  }

  app.get('/api/game/rooms', requireGameAuth, (_req, res) => {
    const publicWaiting = Array.from(onlineMatches.values())
      .filter((m) => m.isPublic && m.gameState.turnPhase === 'WAITING_FOR_PLAYERS')
      .map((m) => ({
        roomId: m.roomId,
        playerCount: m.gameState.playerCount,
        joinedPlayers: m.gameState.players.filter((p) => Boolean(p.sessionId) && !p.isAI).length,
        hostName: m.gameState.players[0]?.name || 'Player 1',
        createdAt: m.gameState.createdAt,
      }));
    res.json({ rooms: publicWaiting });
  });

  // Explicit HTTP Room Creation (Protected by requireGameAuth)
  app.post('/api/game/rooms/create', requireGameAuth, (req: AuthedRequest, res) => {
    const { roomId, sessionId, playerName, playerCount, isPublic, preferredColor } = req.body || {};
    const result = authoritativeCreateOrJoinMatch({
      mode: 'CREATE',
      rawRoomId: roomId,
      sessionId,
      playerName: playerName || req.user?.name,
      playerCount,
      isPublic: isPublic === undefined ? false : Boolean(isPublic),
      preferredColor,
    });
    if (!result.ok || !result.match) {
      return res.status(result.status).json({
        error: result.error,
        errorCode: result.errorCode,
      });
    }
    res.status(201).json({
      roomId: result.match.roomId,
      sessionId: result.sessionId,
      assignedColor: result.assignedColor,
      isHost: result.isHost,
      isPublic: result.match.isPublic,
      gameState: result.match.gameState,
      colorAssignments: result.colorAssignments,
    });
  });

  // Explicit HTTP Room Join (Protected by requireGameAuth)
  app.post('/api/game/rooms/join', requireGameAuth, (req: AuthedRequest, res) => {
    const { roomId, sessionId, playerName, preferredColor } = req.body || {};
    const result = authoritativeCreateOrJoinMatch({
      mode: 'JOIN',
      rawRoomId: roomId,
      sessionId,
      playerName: playerName || req.user?.name,
      preferredColor,
    });
    if (!result.ok || !result.match) {
      return res.status(result.status).json({
        error: result.error,
        errorCode: result.errorCode,
      });
    }
    res.json({
      roomId: result.match.roomId,
      sessionId: result.sessionId,
      assignedColor: result.assignedColor,
      isHost: result.isHost,
      isPublic: result.match.isPublic,
      gameState: result.match.gameState,
      colorAssignments: result.colorAssignments,
    });
  });

  // Public Matchmaking Endpoint (Protected by requireGameAuth)
  app.post('/api/game/matchmaking/public', requireGameAuth, (req: AuthedRequest, res) => {
    const { sessionId, playerName, playerCount, preferredColor } = req.body || {};
    const targetCount = playerCount === 4 ? 4 : 2;
    const openPublicRoom = Array.from(onlineMatches.values()).find(
      (m) =>
        m.isPublic &&
        m.gameState.turnPhase === 'WAITING_FOR_PLAYERS' &&
        m.gameState.playerCount === targetCount &&
        m.gameState.players.some((p) => !p.sessionId && !p.isAI)
    );
    const result = authoritativeCreateOrJoinMatch({
      mode: openPublicRoom ? 'JOIN' : 'CREATE',
      rawRoomId: openPublicRoom ? openPublicRoom.roomId : undefined,
      sessionId,
      playerName: playerName || req.user?.name,
      playerCount: targetCount,
      isPublic: true,
      preferredColor,
    });
    if (!result.ok || !result.match) {
      return res.status(result.status).json({
        error: result.error,
        errorCode: result.errorCode,
      });
    }
    res.json({
      roomId: result.match.roomId,
      sessionId: result.sessionId,
      assignedColor: result.assignedColor,
      isHost: result.isHost,
      isPublic: result.match.isPublic,
      gameState: result.match.gameState,
      colorAssignments: result.colorAssignments,
    });
  });

  // Get Authoritative Game State & Keep Session Presence Alive (Protected by requireGameAuth)
  app.get(['/api/game/state/:roomId', '/api/game/rooms/:roomId'], requireGameAuth, (req, res) => {
    const roomId = normalizeRoomCode(req.params.roomId);
    if (!isValidRoomCode(roomId)) {
      return res.status(400).json({
        error: 'Invalid room code format.',
        errorCode: 'INVALID_ROOM_CODE',
      });
    }
    const match = onlineMatches.get(roomId);
    if (!match) {
      if (expiredRoomCodes.has(roomId)) {
        return res.status(410).json({
          error: `Room ${roomId} has expired due to inactivity.`,
          errorCode: 'ROOM_EXPIRED',
        });
      }
      return res.status(404).json({
        error: `Room ${roomId} not found.`,
        errorCode: 'ROOM_NOT_FOUND',
      });
    }

    const querySessionId =
      typeof req.query.sessionId === 'string' ? req.query.sessionId.trim() : '';
    let assignedColor: PlayerColor | null = null;
    if (querySessionId) {
      const seat = match.gameState.players.find((p) => p.sessionId === querySessionId);
      if (seat) {
        assignedColor = seat.color;
        if (!seat.isConnected) {
          seat.isConnected = true;
          match.gameState.updatedAt = Date.now();
          persistMatchToDisk(match);
        }
      }
    }

    res.json({
      roomId: match.roomId,
      isPublic: match.isPublic,
      hostSessionId: match.hostSessionId,
      assignedColor,
      gameState: match.gameState,
      colorAssignments: platformStore.getRoomColorAssignments(roomId),
      serverTimestamp: Date.now(),
    });
  });

  // HTTP Fallback / REST Endpoint: Roll Dice (Protected by requireGameAuth)
  app.post('/api/game/rooms/:roomId/roll', requireGameAuth, (req, res) => {
    const { sessionId, actionId } = req.body || {};
    const result = authoritativeRollDice({
      roomId: req.params.roomId,
      sessionId: String(sessionId || ''),
      actionId: actionId ? String(actionId) : undefined,
    });
    if (!result.ok || !result.match) {
      return res.status(result.status).json({ error: result.error });
    }
    res.json({
      roomId: result.match.roomId,
      duplicate: Boolean(result.duplicate),
      gameState: result.match.gameState,
      colorAssignments: platformStore.getRoomColorAssignments(result.match.roomId),
    });
  });

  // HTTP Fallback / REST Endpoint: Move Token (Protected by requireGameAuth)
  app.post('/api/game/rooms/:roomId/move', requireGameAuth, (req, res) => {
    const { sessionId, tokenId, actionId } = req.body || {};
    const result = authoritativeMoveToken({
      roomId: req.params.roomId,
      sessionId: String(sessionId || ''),
      tokenId: Number(tokenId),
      actionId: actionId ? String(actionId) : undefined,
    });
    if (!result.ok || !result.match) {
      return res.status(result.status).json({ error: result.error });
    }
    res.json({
      roomId: result.match.roomId,
      duplicate: Boolean(result.duplicate),
      gameState: result.match.gameState,
      colorAssignments: platformStore.getRoomColorAssignments(result.match.roomId),
    });
  });

  // HTTP Fallback / REST Endpoint: Add AI Bot (Protected by requireGameAuth)
  app.post('/api/game/rooms/:roomId/add-bot', requireGameAuth, (req, res) => {
    const cleanRoomId = normalizeRoomCode(req.params.roomId);
    const match = onlineMatches.get(cleanRoomId);
    if (!match) return res.status(404).json({ error: 'Game room not found' });
    if (match.gameState.turnPhase !== 'WAITING_FOR_PLAYERS') {
      return res.status(400).json({ error: 'Match has already started' });
    }
    const emptySeat = match.gameState.players.find((p) => !p.sessionId && !p.isAI);
    if (!emptySeat) {
      return res.status(409).json({ error: 'No open seats remaining for AI Bot' });
    }
    emptySeat.isAI = true;
    emptySeat.name = `Bot (${emptySeat.color})`;
    emptySeat.isConnected = true;
    emptySeat.isReady = true;

    const allSeatsClaimed = match.gameState.players.every(
      (p) => (Boolean(p.sessionId) || p.isAI) && p.isReady
    );
    if (allSeatsClaimed) {
      match.gameState.turnPhase = 'WAITING_FOR_ROLL';
    }
    match.gameState.updatedAt = Date.now();
    broadcastGameState(match);
    res.json({ roomId: match.roomId, gameState: match.gameState });
  });

  // HTTP Fallback / REST Endpoint: Start Match Now (Protected by requireGameAuth)
  app.post('/api/game/rooms/:roomId/start', requireGameAuth, (req, res) => {
    const cleanRoomId = normalizeRoomCode(req.params.roomId);
    const match = onlineMatches.get(cleanRoomId);
    if (!match) return res.status(404).json({ error: 'Game room not found' });
    if (match.gameState.turnPhase !== 'WAITING_FOR_PLAYERS') {
      return res.status(400).json({ error: 'Match has already started' });
    }
    for (const p of match.gameState.players) {
      if (!p.sessionId && !p.isAI) {
        p.isAI = true;
        p.name = `Bot (${p.color})`;
        p.isConnected = true;
        p.isReady = true;
      }
    }
    match.gameState.turnPhase = 'WAITING_FOR_ROLL';
    match.gameState.updatedAt = Date.now();
    broadcastGameState(match);
    res.json({ roomId: match.roomId, gameState: match.gameState });
  });

  // ============================================================================
  // 6. EXISTING IPHONE-TO-ANDROID PAIRING HTTP APIs (PRESERVED)
  // ============================================================================

  app.get('/api/link/status/:code', (req, res) => {
    const rawCode = req.params.code;
    if (!isValidRoomCode(rawCode)) {
      return res
        .status(400)
        .json({ error: 'Invalid pairing code format. Must be 4-8 alphanumeric characters.' });
    }

    const code = rawCode.trim().toUpperCase();
    const queryRole = req.query.role as string | undefined;
    const queryDeviceName = req.query.deviceName as string | undefined;
    const queryDeviceId = req.query.deviceId as string | undefined;

    let room = rooms.get(code);
    if (!room && (queryRole === 'controller' || queryRole === 'receiver')) {
      room = getRoom(code) || undefined;
    }

    if (!room) {
      return res.json({
        exists: false,
        controllerConnected: false,
        receiverConnected: false,
        lastMessage: null,
        lastAck: null,
      });
    }

    if (queryRole === 'receiver') {
      const wasActive = isClientActive(room.receiver);
      if (!room.receiver) {
        room.receiver = {
          role: 'receiver',
          deviceId: queryDeviceId || 'android-overlay',
          deviceName: queryDeviceName || 'OnePlus Overlay',
          lastSeen: Date.now(),
        };
      } else {
        room.receiver.lastSeen = Date.now();
        if (queryDeviceName) room.receiver.deviceName = queryDeviceName;
      }
      if (!wasActive) {
        broadcastRoomStatus(room);
      }
    } else if (queryRole === 'controller') {
      const wasActive = isClientActive(room.controller);
      if (!room.controller) {
        room.controller = {
          role: 'controller',
          deviceId: queryDeviceId || 'iphone-controller',
          deviceName: queryDeviceName || 'iPhone Controller',
          lastSeen: Date.now(),
        };
      } else {
        room.controller.lastSeen = Date.now();
      }
      if (!wasActive) {
        broadcastRoomStatus(room);
      }
    }

    const match = onlineMatches.get(code);
    const matchActive = !!(match && match.connections.size > 0);
    const controllerConnected = isClientActive(room.controller);
    const receiverConnected = isClientActive(room.receiver) || matchActive;

    res.json({
      exists: true,
      code: room.code,
      controllerConnected,
      receiverConnected,
      controllerDevice: room.controller?.deviceName || null,
      receiverDevice:
        room.receiver?.deviceName ||
        (matchActive ? `Ludo Game Room (${match!.connections.size} players)` : null),
      lastMessage: room.lastMessage || null,
      lastAck: room.lastAck || null,
      colorAssignments: platformStore.getRoomColorAssignments(room.code),
    });
  });

  app.post('/api/link/send', (req, res) => {
    const { code, role, payload } = req.body;
    if (!isValidRoomCode(code) || !payload) {
      return res.status(400).json({ error: 'Missing or invalid room code or payload' });
    }

    const room = getRoom(code);
    if (!room) {
      return res.status(400).json({ error: 'Invalid room' });
    }

    let appliedToGame = false;
    if (payload.type === 'DICE_SELECT') {
      const diceVal = Number(payload.value);
      if (Number.isInteger(diceVal) && diceVal >= 1 && diceVal <= 6) {
        const injectRes = applyControllerDiceToGameEngine({
          roomCode: room.code,
          diceValue: diceVal,
          controllerId: room.controller?.controllerId,
          deviceId: payload.senderDeviceId,
        });
        if (!injectRes.allowed) {
          return res.status(403).json({ error: injectRes.statusText });
        }
        room.lastMessage = payload;
        appliedToGame = injectRes.appliedToBoard;
        if (appliedToGame) {
          room.lastAck = {
            type: 'DICE_ACK',
            seq: Number(payload.seq) || 1,
            msgId: String(payload.msgId || ''),
            receivedAt: Date.now(),
            receiverDeviceId: `game-${room.code}`,
            receiverDeviceName: 'Ludo Master Game Engine',
            appliedToGame: true,
          };
          if (room.controller?.ws && room.controller.ws.readyState === WebSocket.OPEN) {
            room.controller.ws.send(JSON.stringify(room.lastAck));
          }
        }
      }
    }

    const target = role === 'controller' ? room.receiver : room.controller;
    const targetWsOpen = target?.ws && target.ws.readyState === WebSocket.OPEN;

    if (targetWsOpen && target.ws) {
      target.ws.send(JSON.stringify(payload));
    }

    res.json({
      success: true,
      deliveredToTarget: targetWsOpen || appliedToGame,
      targetOnline: !!(targetWsOpen || appliedToGame),
      appliedToGame,
    });
  });

  app.post('/api/link/ack', (req, res) => {
    const { code, ack } = req.body;
    if (!isValidRoomCode(code) || !ack) {
      return res.status(400).json({ error: 'Missing code or ack' });
    }

    const room = getRoom(code);
    if (!room) return res.status(400).json({ error: 'Invalid room' });

    room.lastAck = ack;

    if (room.controller?.ws && room.controller.ws.readyState === WebSocket.OPEN) {
      room.controller.ws.send(JSON.stringify(ack));
    }

    res.json({
      success: true,
      forwardedToController: !!(
        room.controller?.ws && room.controller.ws.readyState === WebSocket.OPEN
      ),
    });
  });

  app.post('/api/link/ping', (req, res) => {
    const { code, clientTimestamp, role } = req.body;
    const now = Date.now();
    const cleanCode = isValidRoomCode(code) ? code.trim().toUpperCase() : null;
    const room = cleanCode ? rooms.get(cleanCode) : null;
    const match = cleanCode ? onlineMatches.get(cleanCode) : null;
    const matchActive = !!(match && match.connections.size > 0);

    const otherPeerOnline =
      role === 'controller'
        ? isClientActive(room?.receiver) || matchActive
        : isClientActive(room?.controller);

    res.json({
      pong: true,
      serverTimestamp: now,
      roundTripMs: clientTimestamp ? now - clientTimestamp : 0,
      otherPeerOnline,
      otherDevice:
        role === 'controller'
          ? room?.receiver?.deviceName || (matchActive ? 'Ludo Master Game Room' : null)
          : room?.controller?.deviceName,
    });
  });

  // ============================================================================
  // 7. UNIFIED WEBSOCKET SERVER (PORTALS, CONTROLLERS, RECEIVERS & LUDO ROOMS)
  // ============================================================================

  wss.on('connection', (ws: WebSocket, req) => {
    let currentRoomCode: string | null = null;
    let currentRole: 'controller' | 'receiver' | null = null;
    let currentDeviceId: string | null = null;

    let joinedMatchRoomId: string | null = null;
    let joinedPlayerSessionId: string | null = null;
    let portalSub: PortalSubscriber | null = null;
    let authenticatedWsToken: string | null = null;

    // Check if token was passed in WebSocket upgrade URL query string (?token=...)
    try {
      if (req.url && req.url.includes('?')) {
        const qStr = req.url.slice(req.url.indexOf('?') + 1);
        const urlParams = new URLSearchParams(qStr);
        const qToken = urlParams.get('token');
        if (qToken) {
          const verified = platformStore.verifyToken(qToken);
          if (verified && verified.status === 'ACTIVE' && ALLOWED_GAMEPLAY_ROLES.has(verified.role)) {
            authenticatedWsToken = qToken.trim();
          }
        }
      }
    } catch {
      // Ignore query parse error
    }

    const resolveWsGameUser = (msgToken?: unknown): PlatformUser | null => {
      const candidateToken =
        typeof msgToken === 'string' && msgToken.trim()
          ? msgToken.trim()
          : authenticatedWsToken;
      if (!candidateToken) return null;
      const verified = platformStore.verifyToken(candidateToken);
      if (verified && verified.status === 'ACTIVE' && ALLOWED_GAMEPLAY_ROLES.has(verified.role)) {
        authenticatedWsToken = candidateToken;
        return verified;
      }
      return null;
    };

    ws.on('message', (messageRaw: string | Buffer) => {
      try {
        const data = JSON.parse(messageRaw.toString());

        switch (data.type) {
          // ------------------------------------------------------------------
          // A. REAL-TIME PORTAL SUBSCRIPTION (JOMY ADMIN & CUSTOMER PORTALS)
          // ------------------------------------------------------------------
          case 'PORTAL_SUBSCRIBE': {
            const user = platformStore.verifyToken(data.token);
            if (!user) {
              ws.send(JSON.stringify({ type: 'ERROR', message: 'Invalid portal auth token' }));
              return;
            }
            if (portalSub) portalSubscribers.delete(portalSub);
            portalSub = { ws, user };
            portalSubscribers.add(portalSub);
            ws.send(
              JSON.stringify({
                type: 'PORTAL_SUBSCRIBED',
                role: user.role,
                timestamp: Date.now(),
              })
            );
            break;
          }

          // ------------------------------------------------------------------
          // B. CONTROLLER <-> RECEIVER PAIRING PROTOCOL (PRESERVED + HARDENED)
          // ------------------------------------------------------------------
          case 'JOIN': {
            const { code, role, deviceName, deviceId, controllerId } = data;
            if (!isValidRoomCode(code) || !role) {
              ws.send(JSON.stringify({ type: 'ERROR', message: 'Invalid pairing code or role' }));
              return;
            }

            const roomCode = String(code).trim().toUpperCase();
            const resolvedDeviceId = String(
              deviceId || `dev-${Math.random().toString(36).substring(2, 8)}`
            );

            if (controllerId) {
              const authCheck = platformStore.authorizeAndRegisterDevice(String(controllerId), {
                deviceId: resolvedDeviceId,
                deviceName:
                  deviceName || (role === 'controller' ? 'iPhone Controller' : 'OnePlus Android'),
                role: role === 'controller' ? 'controller' : 'receiver',
              });
              if (!authCheck.allowed) {
                ws.send(
                  JSON.stringify({
                    type: 'ERROR',
                    message: authCheck.error || 'Controller authorization failed',
                  })
                );
                return;
              }
            }

            currentRoomCode = roomCode;
            currentRole = role;
            currentDeviceId = resolvedDeviceId;

            const room = getRoom(roomCode);
            if (!room) return;

            const client: PeerClient = {
              ws,
              role,
              deviceId: resolvedDeviceId,
              deviceName:
                deviceName || (role === 'controller' ? 'iPhone Controller' : 'OnePlus Android'),
              lastSeen: Date.now(),
              controllerId: controllerId ? String(controllerId) : undefined,
            };

            if (role === 'controller') {
              if (
                room.controller?.ws &&
                room.controller.ws !== ws &&
                room.controller.ws.readyState === WebSocket.OPEN
              ) {
                try {
                  room.controller.ws.close(1000, 'Superseded by new controller session');
                } catch {
                  // Ignore
                }
              }
              room.controller = client;
            } else {
              if (
                room.receiver?.ws &&
                room.receiver.ws !== ws &&
                room.receiver.ws.readyState === WebSocket.OPEN
              ) {
                try {
                  room.receiver.ws.close(1000, 'Superseded by new receiver session');
                } catch {
                  // Ignore
                }
              }
              room.receiver = client;
            }

            broadcastRoomStatus(room);
            break;
          }

          case 'DICE_SELECT': {
            const targetRoomCode =
              currentRoomCode ||
              (isValidRoomCode(data.code) ? String(data.code).trim().toUpperCase() : null);
            if (!targetRoomCode) return;
            const room = getRoom(targetRoomCode);
            if (!room) return;

            const diceVal = Number(data.value);
            if (!Number.isInteger(diceVal) || diceVal < 1 || diceVal > 6) {
              ws.send(
                JSON.stringify({ type: 'ERROR', message: 'Invalid dice value (must be 1-6)' })
              );
              return;
            }

            const msgId = String(data.msgId || `msg-${Date.now()}-${Math.random()}`);
            if (platformStore.isDuplicateCommand(`${targetRoomCode}:${msgId}`)) {
              ws.send(JSON.stringify({ type: 'ERROR', message: 'Duplicate command ignored' }));
              return;
            }

            const ctrlId =
              data.controllerId || room.controller?.controllerId || 'CTRL-JOMY-MASTER';

            const injectResult = applyControllerDiceToGameEngine({
              roomCode: targetRoomCode,
              diceValue: diceVal,
              controllerId: ctrlId,
              deviceId: data.senderDeviceId || currentDeviceId,
              targetColor: data.color,
            });

            if (!injectResult.allowed) {
              ws.send(JSON.stringify({ type: 'ERROR', message: injectResult.statusText }));
              return;
            }

            if (room.controller) {
              room.controller.lastSeen = Date.now();
            }

            room.lastMessage = {
              type: 'DICE_SELECT',
              seq: Number(data.seq) || 1,
              msgId,
              value: diceVal,
              mode: data.mode === 'RANDOM' ? 'RANDOM' : 'MANUAL',
              cycleId: String(data.cycleId || 'CY-00'),
              timestamp: String(data.timestamp || new Date().toISOString()),
              sentAt: Number(data.sentAt) || Date.now(),
              senderDeviceId: String(data.senderDeviceId || currentDeviceId || ''),
              sourceDevice: String(data.sourceDevice || 'iPhone Controller'),
            };

            if (room.receiver?.ws && room.receiver.ws.readyState === WebSocket.OPEN) {
              room.receiver.ws.send(JSON.stringify(room.lastMessage));
            }

            if (injectResult.appliedToBoard) {
              const gameAck: DiceAckPayload = {
                type: 'DICE_ACK',
                seq: room.lastMessage.seq,
                msgId: room.lastMessage.msgId,
                receivedAt: Date.now(),
                receiverDeviceId: `game-${targetRoomCode}`,
                receiverDeviceName: 'Ludo Master Game Engine',
                appliedToGame: true,
              };
              room.lastAck = gameAck;
              ws.send(JSON.stringify(gameAck));
            }

            platformStore.logControllerCommand(ctrlId, {
              roomCode: targetRoomCode,
              diceValue: diceVal,
              mode: room.lastMessage.mode,
              appliedToBoard: injectResult.appliedToBoard,
              ackConfirmed:
                injectResult.appliedToBoard ||
                !!(room.receiver?.ws && room.receiver.ws.readyState === WebSocket.OPEN),
              statusMessage: injectResult.statusText,
              targetColor: injectResult.activeColor,
            });
            broadcastPortalSync('CONTROLLER_COMMAND', targetRoomCode);
            break;
          }

          case 'DICE_ACK': {
            const targetRoom =
              currentRoomCode ||
              (isValidRoomCode(data.code) ? String(data.code).trim().toUpperCase() : null);
            if (!targetRoom) return;
            const room = rooms.get(targetRoom);
            if (!room) return;

            room.lastAck = {
              type: 'DICE_ACK',
              seq: Number(data.seq) || 1,
              msgId: String(data.msgId || ''),
              receivedAt: Number(data.receivedAt) || Date.now(),
              receiverDeviceId: String(data.receiverDeviceId || currentDeviceId || ''),
              receiverDeviceName: String(data.receiverDeviceName || 'OnePlus Android'),
            };

            if (room.controller?.ws && room.controller.ws.readyState === WebSocket.OPEN) {
              room.controller.ws.send(JSON.stringify(room.lastAck));
            }
            break;
          }

          case 'TEST_PING': {
            if (!currentRoomCode) return;
            const room = rooms.get(currentRoomCode);
            if (!room) return;

            const target = currentRole === 'controller' ? room.receiver : room.controller;
            const match = onlineMatches.get(currentRoomCode);
            const matchActive = !!(match && match.connections.size > 0);

            if (target?.ws && target.ws.readyState === WebSocket.OPEN) {
              target.ws.send(
                JSON.stringify({
                  type: 'TEST_PING',
                  fromRole: currentRole,
                  timestamp: data.timestamp || Date.now(),
                })
              );
            } else if (currentRole === 'controller' && matchActive) {
              ws.send(
                JSON.stringify({
                  type: 'TEST_PONG',
                  fromRole: 'receiver',
                  timestamp: data.timestamp || Date.now(),
                  targetOnline: true,
                  roundTripMs: Math.max(1, Date.now() - (data.timestamp || Date.now())),
                  device: `Ludo Game Room (${match!.connections.size} players)`,
                })
              );
            } else {
              ws.send(
                JSON.stringify({
                  type: 'TEST_PONG',
                  fromRole: 'server',
                  timestamp: data.timestamp || Date.now(),
                  targetOnline: false,
                  roundTripMs: Date.now() - (data.timestamp || Date.now()),
                })
              );
            }
            break;
          }

          case 'TEST_PONG': {
            if (!currentRoomCode) return;
            const room = rooms.get(currentRoomCode);
            if (!room) return;

            const target = currentRole === 'controller' ? room.receiver : room.controller;
            if (target?.ws && target.ws.readyState === WebSocket.OPEN) {
              target.ws.send(
                JSON.stringify({
                  type: 'TEST_PONG',
                  fromRole: currentRole,
                  targetOnline: true,
                  roundTripMs: Date.now() - (data.timestamp || Date.now()),
                  device:
                    currentRole === 'receiver'
                      ? room.receiver?.deviceName
                      : room.controller?.deviceName,
                })
              );
            }
            break;
          }

          case 'WEBRTC_SIGNAL': {
            if (!currentRoomCode) return;
            const room = rooms.get(currentRoomCode);
            if (!room) return;

            const target = currentRole === 'controller' ? room.receiver : room.controller;
            if (target?.ws && target.ws.readyState === WebSocket.OPEN) {
              target.ws.send(
                JSON.stringify({
                  type: 'WEBRTC_SIGNAL',
                  signal: data.signal,
                })
              );
            }
            break;
          }

          case 'HEARTBEAT': {
            if (currentRoomCode) {
              const room = rooms.get(currentRoomCode);
              if (room) {
                if (currentRole === 'controller' && room.controller) {
                  room.controller.lastSeen = Date.now();
                } else if (currentRole === 'receiver' && room.receiver) {
                  room.receiver.lastSeen = Date.now();
                }
              }
            }
            if (joinedMatchRoomId && joinedPlayerSessionId) {
              const match = onlineMatches.get(joinedMatchRoomId);
              const conn = match?.connections.get(joinedPlayerSessionId);
              if (conn) conn.lastSeen = Date.now();
            }
            break;
          }

          // ------------------------------------------------------------------
          // C. ONLINE LUDO MULTIPLAYER GAME PROTOCOL (WITH MANDATORY AUTH & PER-PLAYER PERMISSIONS)
          // ------------------------------------------------------------------
          case 'GAME_CREATE_OR_JOIN':
          case 'GAME_CREATE_ROOM':
          case 'GAME_JOIN_ROOM': {
            const wsUser = resolveWsGameUser(data.token);
            if (!wsUser) {
              ws.send(
                JSON.stringify({
                  type: 'GAME_ERROR',
                  errorCode: 'AUTH_REQUIRED',
                  message: 'Authentication required. Please register or log in to join a Ludo room.',
                })
              );
              return;
            }

            const explicitMode: 'CREATE' | 'JOIN' | 'AUTO' =
              data.type === 'GAME_CREATE_ROOM' || data.mode === 'CREATE'
                ? 'CREATE'
                : data.type === 'GAME_JOIN_ROOM' || data.mode === 'JOIN'
                ? 'JOIN'
                : 'AUTO';

            const res = authoritativeCreateOrJoinMatch({
              mode: explicitMode,
              rawRoomId: data.roomId,
              sessionId: data.sessionId,
              playerName: data.playerName || wsUser.name,
              playerCount: data.playerCount,
              isPublic: data.isPublic,
              preferredColor: data.preferredColor,
              ws,
            });

            if (!res.ok || !res.match || !res.sessionId || !res.assignedColor) {
              ws.send(
                JSON.stringify({
                  type: 'GAME_ERROR',
                  errorCode: res.errorCode || 'JOIN_FAILED',
                  message: res.error || 'Unable to join game room.',
                })
              );
              return;
            }

            joinedMatchRoomId = res.match.roomId;
            joinedPlayerSessionId = res.sessionId;

            ws.send(
              JSON.stringify({
                type: 'GAME_JOINED',
                roomId: res.match.roomId,
                sessionId: res.sessionId,
                assignedColor: res.assignedColor,
                isHost: res.isHost,
                isPublic: res.match.isPublic,
                gameState: res.match.gameState,
                colorAssignments: res.colorAssignments,
              })
            );
            break;
          }

          case 'GAME_SYNC_STATE': {
            const wsUser = resolveWsGameUser(data.token);
            if (!wsUser) {
              ws.send(
                JSON.stringify({
                  type: 'GAME_ERROR',
                  errorCode: 'AUTH_REQUIRED',
                  message: 'Authentication required to sync game state.',
                })
              );
              return;
            }
            const targetRoom = normalizeRoomCode(data.roomId || joinedMatchRoomId);
            if (!targetRoom) return;
            const match = onlineMatches.get(targetRoom);
            if (!match) {
              ws.send(
                JSON.stringify({
                  type: 'GAME_ERROR',
                  errorCode: 'ROOM_NOT_FOUND',
                  message: `Room ${targetRoom} not found.`,
                })
              );
              return;
            }
            const sid = String(data.sessionId || joinedPlayerSessionId || '');
            if (sid) {
              const seat = match.gameState.players.find((p) => p.sessionId === sid);
              if (seat) {
                seat.isConnected = true;
                joinedMatchRoomId = match.roomId;
                joinedPlayerSessionId = sid;
                match.connections.set(sid, {
                  ws,
                  sessionId: sid,
                  playerName: seat.name,
                  color: seat.color,
                  lastSeen: Date.now(),
                });
              }
            }
            ws.send(
              JSON.stringify({
                type: 'GAME_STATE_UPDATE',
                roomId: match.roomId,
                isPublic: match.isPublic,
                hostSessionId: match.hostSessionId,
                gameState: match.gameState,
                colorAssignments: platformStore.getRoomColorAssignments(match.roomId),
                serverTimestamp: Date.now(),
              })
            );
            break;
          }

          case 'GAME_ADD_BOT': {
            const wsUser = resolveWsGameUser(data.token);
            if (!wsUser) {
              ws.send(
                JSON.stringify({
                  type: 'GAME_ERROR',
                  errorCode: 'AUTH_REQUIRED',
                  message: 'Authentication required.',
                })
              );
              return;
            }
            const roomId = normalizeRoomCode(data.roomId || joinedMatchRoomId);
            if (!roomId) return;
            const match = onlineMatches.get(roomId);
            if (!match) return;
            if (match.gameState.turnPhase !== 'WAITING_FOR_PLAYERS') return;

            const emptySeat = match.gameState.players.find((p) => !p.sessionId && !p.isAI);
            if (!emptySeat) return;

            emptySeat.isAI = true;
            emptySeat.name = `Bot (${emptySeat.color})`;
            emptySeat.isConnected = true;
            emptySeat.isReady = true;

            const allSeatsClaimed = match.gameState.players.every(
              (p) => (Boolean(p.sessionId) || p.isAI) && p.isReady
            );
            if (allSeatsClaimed) {
              match.gameState.turnPhase = 'WAITING_FOR_ROLL';
            }
            match.gameState.updatedAt = Date.now();

            broadcastGameState(match);
            break;
          }

          case 'GAME_START_MATCH': {
            const wsUser = resolveWsGameUser(data.token);
            if (!wsUser) {
              ws.send(
                JSON.stringify({
                  type: 'GAME_ERROR',
                  errorCode: 'AUTH_REQUIRED',
                  message: 'Authentication required.',
                })
              );
              return;
            }
            const roomId = normalizeRoomCode(data.roomId || joinedMatchRoomId);
            if (!roomId) return;
            const match = onlineMatches.get(roomId);
            if (!match) return;
            if (match.gameState.turnPhase !== 'WAITING_FOR_PLAYERS') return;

            for (const p of match.gameState.players) {
              if (!p.sessionId && !p.isAI) {
                p.isAI = true;
                p.name = `Bot (${p.color})`;
                p.isConnected = true;
                p.isReady = true;
              }
            }
            match.gameState.turnPhase = 'WAITING_FOR_ROLL';
            match.gameState.updatedAt = Date.now();
            broadcastGameState(match);
            break;
          }

          case 'GAME_ROLL_DICE': {
            const wsUser = resolveWsGameUser(data.token);
            if (!wsUser) {
              ws.send(
                JSON.stringify({
                  type: 'GAME_ERROR',
                  errorCode: 'AUTH_REQUIRED',
                  message: 'Authentication required to roll dice.',
                })
              );
              return;
            }
            const roomId = normalizeRoomCode(data.roomId || joinedMatchRoomId);
            const sessionId = String(data.sessionId || joinedPlayerSessionId || '');
            if (!roomId || !sessionId) return;

            const res = authoritativeRollDice({
              roomId,
              sessionId,
              actionId: data.actionId ? String(data.actionId) : undefined,
            });
            if (!res.ok) {
              ws.send(JSON.stringify({ type: 'GAME_ERROR', message: res.error }));
            }
            break;
          }

          case 'GAME_MOVE_TOKEN': {
            const wsUser = resolveWsGameUser(data.token);
            if (!wsUser) {
              ws.send(
                JSON.stringify({
                  type: 'GAME_ERROR',
                  errorCode: 'AUTH_REQUIRED',
                  message: 'Authentication required to move tokens.',
                })
              );
              return;
            }
            const roomId = normalizeRoomCode(data.roomId || joinedMatchRoomId);
            const sessionId = String(data.sessionId || joinedPlayerSessionId || '');
            if (!roomId || !sessionId) return;

            const res = authoritativeMoveToken({
              roomId,
              sessionId,
              tokenId: Number(data.tokenId),
              actionId: data.actionId ? String(data.actionId) : undefined,
            });
            if (!res.ok) {
              ws.send(JSON.stringify({ type: 'GAME_ERROR', message: res.error }));
            }
            break;
          }
        }
      } catch (err) {
        console.error('WebSocket message parse error:', err);
      }
    });

    ws.on('close', () => {
      if (portalSub) {
        portalSubscribers.delete(portalSub);
      }

      if (currentRoomCode && currentRole) {
        const room = rooms.get(currentRoomCode);
        if (room) {
          if (currentRole === 'controller' && room.controller?.ws === ws) {
            room.controller.ws = undefined;
          } else if (currentRole === 'receiver' && room.receiver?.ws === ws) {
            room.receiver.ws = undefined;
          }
          broadcastRoomStatus(room);
        }
      }

      if (joinedMatchRoomId && joinedPlayerSessionId) {
        const match = onlineMatches.get(joinedMatchRoomId);
        if (match) {
          const existingConn = match.connections.get(joinedPlayerSessionId);
          if (existingConn?.ws === ws) {
            match.connections.delete(joinedPlayerSessionId);
            const seat = match.gameState.players.find(
              (p) => p.sessionId === joinedPlayerSessionId
            );
            if (seat) {
              seat.isConnected = false;
            }
            broadcastGameState(match);
          }
        }
      }
    });
  });

  // Server-side WebSocket keepalive ping every 20 seconds so Cloud Run / mobile proxies keep sockets open
  setInterval(() => {
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        try {
          client.ping();
        } catch {
          // Ignore
        }
      }
    }
  }, 20000);

  server.on('upgrade', (request, socket, head) => {
    const pathname = request.url ? request.url.split('?')[0] : '';
    if (pathname === '/ws' || pathname === '/ws-ludo') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  // Ensure unmatched /api/* routes always return JSON 404 and are never caught by SPA fallback
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });

    // HMR is disabled in AI Studio preview; prevent @vite/client from opening a doomed
    // WebSocket connection (which causes "WebSocket closed without opened." at @vite/client:225:39).
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) return next();
        const patchedCode = result.code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          '/* HMR WebSocket connection disabled in AI Studio preview */'
        );
        res
          .status(200)
          .set({ 'Content-Type': 'application/javascript; charset=utf-8' })
          .end(patchedCode);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);

    // Development SPA fallback for direct client routes (/jomy-admin, /admin, /login, /user, etc.)
    app.use(async (req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      if (req.originalUrl.startsWith('/api') || req.originalUrl.startsWith('/ws')) return next();
      try {
        const indexPath = path.join(__dirname, 'index.html');
        const rawHtml = fs.readFileSync(indexPath, 'utf-8');
        const html = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distPath = fs.existsSync(path.resolve(process.cwd(), 'dist', 'index.html'))
      ? path.resolve(process.cwd(), 'dist')
      : path.join(__dirname, 'dist');
    app.use(express.static(distPath));

    const sendSpaIndex = (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    };

    // Explicit direct routes for / and /jomy-admin and all client portals
    app.get(
      [
        '/',
        '/jomy-admin',
        '/jomy-admin/*',
        '/super-admin',
        '/admin-login',
        '/owner-login',
        '/jomy-login',
        '/admin',
        '/admin/*',
        '/staff-admin',
        '/controller',
        '/controller/*',
        '/user',
        '/login',
        '/register',
        '/jomy-product',
        '/product',
      ],
      sendSpaIndex
    );

    // Production SPA fallback (Express 4 & 5 compatible) for /jomy-admin and all client routes
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      if (req.originalUrl.startsWith('/api') || req.originalUrl.startsWith('/ws')) return next();
      sendSpaIndex(req, res);
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Ludo Master Central Command Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
