/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Persistent Multi-Tenant Store, RBAC Authorization, Controller Factory,
 * Four-Colour Management System, Per-Player Permissions & Audit Engine
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { PlayerColor, LudoGameState } from '../engine/ludoEngine.js';

export type PlatformRole =
  | 'JOMY_SUPER_ADMIN'
  | 'STAFF_ADMIN'
  | 'CONTROLLER_CUSTOMER'
  | 'PUBLIC_USER'
  | 'NORMAL_USER';

export function isNormalPublicUserRole(role?: string | null): boolean {
  return role === 'NORMAL_USER' || role === 'PUBLIC_USER';
}
export type LicenseTier = 'FREE_TRIAL' | 'MONTHLY' | 'YEARLY' | 'LIFETIME';
export type AccountStatus = 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED' | 'BLOCKED' | 'ARCHIVED';
export type LicenseStatus = 'ACTIVE' | 'SUSPENDED' | 'EXPIRED' | 'REVOKED';

export type ColorAssignmentPolicy =
  | 'ONE_CONTROLLER_PER_COLOR'
  | 'SEPARATE_CONTROLLER_PER_PLAYER'
  | 'CUSTOMER_MULTI_COLOR'
  | 'ADMIN_MANAGED_REASSIGNMENT';

export type SandboxDicePreference = 'RANDOM' | 1 | 2 | 3 | 4 | 5 | 6;

export interface PerPlayerPermissions {
  canJoinRoom: boolean;
  canLeaveRoom: boolean;
  canSelectColor: boolean;
  canRollDice: boolean;
  canMoveTokens: boolean;
  canConnectController: boolean;
  canReconnectDevice: boolean;
  canViewGameState: boolean;
  canInvitePlayers: boolean;
}

export interface ColorCommandRecord {
  id: string;
  timestamp: number;
  roomCode: string;
  color: PlayerColor;
  controllerId: string;
  deviceId: string;
  diceValue: number;
  applied: boolean;
  reason: string;
}

export interface ColorSlotAssignment {
  color: PlayerColor;
  roomCode: string;
  assignedPlayerName: string | null;
  assignedPlayerSessionId: string | null;
  assignedCustomerId: string | null;
  assignedCustomerEmail: string | null;
  assignedControllerId: string | null;
  authorizedDeviceIds: string[];
  controllerEnabled: boolean;
  diceCommandPermitted: boolean;
  sandboxDicePreference: SandboxDicePreference;
  playerPermissions: PerPlayerPermissions;
  commandHistory: ColorCommandRecord[];
  updatedAt: number;
}

export interface SecurityAlertEntry {
  id: string;
  timestamp: number;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  category: 'AUTH' | 'TENANT_ISOLATION' | 'COLOR_POLICY' | 'CONTROLLER' | 'PERMISSION';
  message: string;
  actorOrDevice: string;
  roomCode?: string;
}

export interface DelegatedPermissions {
  canManageControllers: boolean;
  canManageCustomers: boolean;
  canManageLicenses: boolean;
  canModerateRooms: boolean;
  canManageRooms?: boolean;
  canManageColors?: boolean;
  canViewReports?: boolean;
  canViewAuditLogs?: boolean;
}

export interface PlatformUser {
  id: string;
  username?: string;
  email: string;
  personalEmail?: string;
  name: string;
  role: PlatformRole;
  passwordHash: string;
  salt: string;
  personalPinHash?: string;
  personalPinSalt?: string;
  personalPinEnabled?: boolean;
  personalPasswordCustomized?: boolean;
  status: AccountStatus;
  sessionVersion?: number;
  delegatedPermissions?: DelegatedPermissions;
  assignedRooms?: string[];
  assignedColors?: PlayerColor[];
  maxDevices?: number;
  notes?: string;
  coinsBalance?: number;
  lastDailyClaimAt?: number | null;
  dailyClaimStreak?: number;
  archived?: boolean;
  createdAt: number;
  lastLoginAt: number | null;
}

export function stripSensitiveUserFields<T extends Partial<PlatformUser>>(
  user: T
): Omit<T, 'passwordHash' | 'salt' | 'personalPinHash' | 'personalPinSalt'> {
  const {
    passwordHash: _p,
    salt: _s,
    personalPinHash: _ph,
    personalPinSalt: _ps,
    ...safe
  } = user;
  return safe;
}

export interface LoginActivityRecord {
  id: string;
  timestamp: number;
  userId: string | null;
  email: string;
  role: PlatformRole | 'UNKNOWN';
  eventType: 'LOGIN_SUCCESS' | 'LOGIN_FAILED' | 'REGISTRATION';
  ipAddress: string;
  reason: string;
}

export interface DailyClaimConfig {
  enabled: boolean;
  rewardAmount: number;
  streakBonusAmount: number;
  cooldownHours: number;
  maxClaimsPerDayPerUser: number;
  campaignStartAt: number | null;
  campaignEndAt: number | null;
  eligibleRoles: PlatformRole[];
  updatedAt: number;
}

export interface RewardLedgerEntry {
  id: string;
  timestamp: number;
  userId: string;
  userEmail: string;
  userName: string;
  type: 'DAILY_CLAIM' | 'ADMIN_CREDIT' | 'ADMIN_DEBIT' | 'MATCH_REWARD';
  amount: number;
  balanceAfter: number;
  claimDateKey: string;
  status: 'COMPLETED' | 'ARCHIVED';
  notes: string;
}

export interface PlatformNotification {
  id: string;
  createdAt: number;
  updatedAt: number;
  title: string;
  message: string;
  targetRole: 'ALL' | PlatformRole;
  priority: 'NORMAL' | 'IMPORTANT';
  status: 'ACTIVE' | 'ARCHIVED';
  createdByEmail: string;
}

export interface ModerationBanEntry {
  id: string;
  timestamp: number;
  targetUserId: string;
  targetEmail: string;
  targetName: string;
  action: 'SUSPEND' | 'BLOCK' | 'DEACTIVATE' | 'ACTIVATE' | 'UNBLOCK';
  reason: string;
  status: 'ACTIVE' | 'LIFTED';
  actorEmail: string;
}

export interface DatabaseBackupSnapshot {
  id: string;
  createdAt: number;
  label: string;
  createdByEmail: string;
  reason: 'MANUAL_BACKUP' | 'PRE_CLEANUP_AUTO' | 'SYSTEM_SNAPSHOT';
  recordCounts: {
    users: number;
    controllers: number;
    licenses: number;
    matches: number;
    rewardLedger: number;
    auditLogs: number;
  };
  snapshotData: string; // serialized JSON snapshot
}

export type SafeCleanupCategory =
  | 'USERS'
  | 'INACTIVE_ACCOUNTS'
  | 'COMPLETED_MATCHES'
  | 'EXPIRED_ROOMS'
  | 'OLD_AUDIT_RECORDS'
  | 'TEST_RECORDS'
  | 'NOTIFICATIONS'
  | 'REWARD_HISTORY';

export interface UserGameHistoryEntry {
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

interface PasswordRecoveryRecord {
  email: string;
  userId: string;
  code: string;
  expiresAt: number;
  attempts: number;
}

export interface AuthorizedDevice {
  deviceId: string;
  deviceName: string;
  role: 'controller' | 'receiver';
  pairedAt: number;
  lastSeen: number;
  status: 'AUTHORIZED' | 'REVOKED';
}

export interface ControllerCommandLog {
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

export interface ControllerInstance {
  id: string;
  name: string;
  customerId: string;
  customerEmail: string;
  customerName: string;
  status: AccountStatus;
  licenseId: string;
  licenseTier: LicenseTier;
  licenseExpiresAt: number | null; // null = LIFETIME
  maxDevices: number;
  authorizedDevices: AuthorizedDevice[];
  allowedRooms: string[];
  activeRoomCode: string;
  assignedColors: PlayerColor[];
  colorDicePreferences: Record<PlayerColor, SandboxDicePreference>;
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
  createdAt: number;
  updatedAt: number;
}

export interface CommercialLicense {
  id: string;
  controllerId: string;
  customerId: string;
  customerEmail: string;
  tier: LicenseTier;
  priceUsd: number;
  status: LicenseStatus;
  maxDevices: number;
  issuedAt: number;
  expiresAt: number | null;
  paymentVerified: boolean;
  notes: string;
}

export interface PricingTierConfig {
  tier: LicenseTier;
  label: string;
  priceUsd: number;
  durationDays: number | null; // null = lifetime
  defaultMaxDevices: number;
}

export interface AuditLogEntry {
  id: string;
  timestamp: number;
  actorId: string;
  actorEmail: string;
  actorRole: PlatformRole;
  action: string;
  targetType:
    | 'CONTROLLER'
    | 'CUSTOMER'
    | 'LICENSE'
    | 'DEVICE'
    | 'ROOM'
    | 'COLOR'
    | 'INQUIRY'
    | 'REWARD'
    | 'NOTIFICATION'
    | 'MODERATION'
    | 'DATABASE'
    | 'SYSTEM';
  targetId: string;
  details: string;
}

export interface ProductPlanConfig {
  id: string;
  tier: LicenseTier;
  title: string;
  subtitle: string;
  durationLabel: string;
  maxDevices: number;
  pricingNotice: string;
  features: string[];
  compatibilityScope: string;
  available: boolean;
}

export interface ProductInquiry {
  id: string;
  createdAt: number;
  updatedAt: number;
  buyerName: string;
  buyerEmail: string;
  contactHandle: string;
  organization: string;
  requestedTier: LicenseTier;
  requestedDevices: number;
  useCase: 'LUDO_MASTER_SANDBOX' | 'QA_DEVICE_TESTING' | 'AUTHORIZED_INTEGRATION';
  message: string;
  status: 'PENDING' | 'CONTACTED' | 'APPROVED_PROVISIONED' | 'REJECTED';
  paymentVerified: boolean;
  verificationNotes: string;
  provisionedCustomerId: string | null;
  provisionedControllerId: string | null;
  provisionedRoomCode: string | null;
}

export interface PlatformSettings {
  platformName: string;
  allowPublicMatchmaking: boolean;
  requireReauthForDestructive: boolean;
  enforceStrictDeviceLimits: boolean;
  defaultTurnTimerSeconds: number;
  colorAssignmentPolicy: ColorAssignmentPolicy;
  pricing: Record<LicenseTier, PricingTierConfig>;
}

export interface PersistedMatchRecord {
  roomId: string;
  isPublic: boolean;
  hostSessionId: string;
  gameState: LudoGameState;
  queuedControllerDice: number | null;
  createdAt: number;
  updatedAt: number;
}

interface DatabaseSchema {
  users: PlatformUser[];
  controllers: ControllerInstance[];
  licenses: CommercialLicense[];
  colorAssignments: Record<string, Record<PlayerColor, ColorSlotAssignment>>; // roomCode -> { RED, GREEN, YELLOW, BLUE }
  productPlans?: ProductPlanConfig[];
  inquiries?: ProductInquiry[];
  persistedMatches?: Record<string, PersistedMatchRecord>;
  userGameHistory?: UserGameHistoryEntry[];
  loginActivityLogs?: LoginActivityRecord[];
  dailyClaimConfig?: DailyClaimConfig;
  rewardLedger?: RewardLedgerEntry[];
  notifications?: PlatformNotification[];
  moderationBans?: ModerationBanEntry[];
  backups?: DatabaseBackupSnapshot[];
  securityAlerts: SecurityAlertEntry[];
  auditLogs: AuditLogEntry[];
  settings: PlatformSettings;
}

const ALL_COLORS: PlayerColor[] = ['RED', 'GREEN', 'YELLOW', 'BLUE'];
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'ludo_platform_db.json');
const SESSION_SECRET =
  process.env.PLATFORM_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

export function createDefaultPlayerPermissions(): PerPlayerPermissions {
  return {
    canJoinRoom: true,
    canLeaveRoom: true,
    canSelectColor: true,
    canRollDice: true,
    canMoveTokens: true,
    canConnectController: true,
    canReconnectDevice: true,
    canViewGameState: true,
    canInvitePlayers: true,
  };
}

export function createDefaultColorDicePreferences(): Record<PlayerColor, SandboxDicePreference> {
  return {
    RED: 'RANDOM',
    GREEN: 'RANDOM',
    YELLOW: 'RANDOM',
    BLUE: 'RANDOM',
  };
}

export function createDefaultProductPlans(): ProductPlanConfig[] {
  return [
    {
      id: 'PLAN-FREE-TRIAL',
      tier: 'FREE_TRIAL',
      title: 'Sandbox Evaluation Trial',
      subtitle: '7-Day Authorized QA & Private Sandbox Access',
      durationLabel: '7 Days Validity',
      maxDevices: 2,
      pricingNotice: 'Admin-Approved Evaluation',
      features: [
        'Dedicated Customer Controller Portal (/controller)',
        'Up to 2 Authorized Hardware Devices (iPhone + Android)',
        'Private Sandbox Room Binding & 4-Colour Dice Testing',
        'Real-Time WebSocket P2P Pairing & Verified ACK Telemetry',
      ],
      compatibilityScope:
        'Authorized exclusively for LUDO MASTER Private Sandbox Rooms and developer-authorized test environments.',
      available: true,
    },
    {
      id: 'PLAN-MONTHLY',
      tier: 'MONTHLY',
      title: 'Commercial Monthly License',
      subtitle: '30-Day Isolated Controller Instance & Multi-Colour Control',
      durationLabel: '30 Days Validity',
      maxDevices: 3,
      pricingNotice: 'Contact JOMY for Commercial Quote',
      features: [
        'Unique Provisioned Controller ID & Isolated Buyer Login',
        'Up to 3 Authorized Paired Devices with Instant Reconnection',
        'Independent RED, GREEN, YELLOW, BLUE Sandbox Dice Configuration',
        'Per-Room & Per-Colour Access Management',
      ],
      compatibilityScope:
        'Authorized exclusively for LUDO MASTER Private Sandbox Rooms and developer-authorized test environments.',
      available: true,
    },
    {
      id: 'PLAN-YEARLY',
      tier: 'YEARLY',
      title: 'Studio Annual License',
      subtitle: '365-Day Multi-Device QA & Authorized Integration License',
      durationLabel: '365 Days Validity',
      maxDevices: 6,
      pricingNotice: 'Contact JOMY for Annual Quote',
      features: [
        'Up to 6 Authorized Devices Across Multiple Private Rooms',
        'Full 4-Colour Assignment Matrix & Command Audit History',
        'Priority Room Provisioning & License Renewal Support',
        'Authorized Developer SDK / WebSocket Room Integration',
      ],
      compatibilityScope:
        'Authorized exclusively for LUDO MASTER Private Sandbox Rooms and developer-authorized test environments.',
      available: true,
    },
    {
      id: 'PLAN-LIFETIME',
      tier: 'LIFETIME',
      title: 'Enterprise Lifetime License',
      subtitle: 'Permanent Commercial Controller Instance & Custom Device Quota',
      durationLabel: 'Permanent License',
      maxDevices: 10,
      pricingNotice: 'Contact JOMY for Enterprise Agreement',
      features: [
        'Permanent Controller Instance with Up to 10 Paired Devices',
        'Complete 4-Colour Sandbox Testing & Custom Room Binding',
        'Dedicated Tenant Isolation & Security Audit Logs',
        'Direct JOMY Root Engineering Support',
      ],
      compatibilityScope:
        'Authorized exclusively for LUDO MASTER Private Sandbox Rooms and developer-authorized test environments.',
      available: true,
    },
  ];
}

export function createDefaultRoomColorMap(
  roomCode: string,
  defaultControllerId: string | null = null,
  defaultCustomerId: string | null = null,
  defaultCustomerEmail: string | null = null
): Record<PlayerColor, ColorSlotAssignment> {
  const now = Date.now();
  const cleanRoom = roomCode.trim().toUpperCase();
  const map = {} as Record<PlayerColor, ColorSlotAssignment>;
  for (const color of ALL_COLORS) {
    map[color] = {
      color,
      roomCode: cleanRoom,
      assignedPlayerName: null,
      assignedPlayerSessionId: null,
      assignedCustomerId: defaultCustomerId,
      assignedCustomerEmail: defaultCustomerEmail,
      assignedControllerId: defaultControllerId,
      authorizedDeviceIds: [],
      controllerEnabled: true,
      diceCommandPermitted: true,
      sandboxDicePreference: 'RANDOM',
      playerPermissions: createDefaultPlayerPermissions(),
      commandHistory: [],
      updatedAt: now,
    };
  }
  return map;
}

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const usedSalt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, usedSalt, 10000, 64, 'sha512').toString('hex');
  return { hash, salt: usedSalt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  const computed = hashPassword(password, salt).hash;
  try {
    return crypto.timingSafeEqual(Buffer.from(computed, 'hex'), Buffer.from(hash, 'hex'));
  } catch {
    return false;
  }
}

export interface SessionPayload {
  userId: string;
  email: string;
  role: PlatformRole;
  sessionVersion: number;
  exp: number;
}

export class PlatformStore {
  private data: DatabaseSchema;
  private sessionRevocations: Map<string, number> = new Map();
  private processedCommandIds: Set<string> = new Set();

  constructor() {
    this.data = this.loadOrInitialize();
  }

  private loadOrInitialize(): DatabaseSchema {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as DatabaseSchema;
        if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.controllers)) {
          // Ensure newly added fields exist on upgraded store
          if (!parsed.colorAssignments) {
            parsed.colorAssignments = {
              UXME8K: createDefaultRoomColorMap(
                'UXME8K',
                'CTRL-JOMY-MASTER',
                'USR-JOMY-ROOT',
                'jomy@ludomaster.io'
              ),
            };
          }
          if (!parsed.securityAlerts) parsed.securityAlerts = [];
          if (!parsed.settings.colorAssignmentPolicy) {
            parsed.settings.colorAssignmentPolicy = 'CUSTOMER_MULTI_COLOR';
          }
          for (const c of parsed.controllers) {
            if (!Array.isArray(c.assignedColors)) {
              c.assignedColors = c.id === 'CTRL-JOMY-MASTER' ? ['RED', 'GREEN', 'YELLOW', 'BLUE'] : ['RED'];
            }
            if (!c.colorDicePreferences) {
              c.colorDicePreferences = createDefaultColorDicePreferences();
            }
          }
          for (const rMap of Object.values(parsed.colorAssignments)) {
            for (const col of ALL_COLORS) {
              if (rMap[col] && !rMap[col].sandboxDicePreference) {
                rMap[col].sandboxDicePreference = 'RANDOM';
              }
            }
          }
          if (!Array.isArray(parsed.productPlans) || parsed.productPlans.length === 0) {
            parsed.productPlans = createDefaultProductPlans();
          }
          if (!Array.isArray(parsed.inquiries)) {
            parsed.inquiries = [];
          }
          if (!parsed.persistedMatches || typeof parsed.persistedMatches !== 'object') {
            parsed.persistedMatches = {};
          }
          if (!Array.isArray(parsed.loginActivityLogs)) {
            parsed.loginActivityLogs = [];
          }
          if (!parsed.dailyClaimConfig) {
            parsed.dailyClaimConfig = {
              enabled: true,
              rewardAmount: 100,
              streakBonusAmount: 25,
              cooldownHours: 24,
              maxClaimsPerDayPerUser: 1,
              campaignStartAt: null,
              campaignEndAt: null,
              eligibleRoles: [
                'NORMAL_USER',
                'PUBLIC_USER',
                'CONTROLLER_CUSTOMER',
                'STAFF_ADMIN',
                'JOMY_SUPER_ADMIN',
              ],
              updatedAt: Date.now(),
            };
          } else if (
            Array.isArray(parsed.dailyClaimConfig.eligibleRoles) &&
            !parsed.dailyClaimConfig.eligibleRoles.includes('NORMAL_USER')
          ) {
            parsed.dailyClaimConfig.eligibleRoles.push('NORMAL_USER');
          }
          if (!Array.isArray(parsed.rewardLedger)) {
            parsed.rewardLedger = [];
          }
          if (!Array.isArray(parsed.notifications)) {
            parsed.notifications = [];
          }
          if (!Array.isArray(parsed.moderationBans)) {
            parsed.moderationBans = [];
          }
          if (!Array.isArray(parsed.backups)) {
            parsed.backups = [];
          }
          // Remove the publicly documented bootstrap password from any legacy database.
          const rootUser = parsed.users.find((u) => u.id === 'USR-JOMY-ROOT');
          if (rootUser && !rootUser.personalPasswordCustomized) {
            const usedKnownBootstrapPassword =
              verifyPassword('JomyRoot#2026', rootUser.passwordHash, rootUser.salt) ||
              verifyPassword('JomyMaster#2026', rootUser.passwordHash, rootUser.salt);
            if (usedKnownBootstrapPassword) {
              const replacementPassword = process.env.JOMY_ADMIN_PASSWORD;
              if (!replacementPassword || replacementPassword.length < 12) {
                throw new Error(
                  'Set JOMY_ADMIN_PASSWORD to a new value of at least 12 characters to secure the legacy root account.'
                );
              }
              const replacement = hashPassword(replacementPassword);
              rootUser.passwordHash = replacement.hash;
              rootUser.salt = replacement.salt;
              rootUser.personalPasswordCustomized = true;
              fs.writeFileSync(DB_FILE, JSON.stringify(parsed, null, 2), 'utf8');
            }
          }

          for (const u of parsed.users) {
            if (typeof u.coinsBalance !== 'number') {
              u.coinsBalance = 0;
            }
            if (u.lastDailyClaimAt === undefined) {
              u.lastDailyClaimAt = null;
            }
            if (typeof u.dailyClaimStreak !== 'number') {
              u.dailyClaimStreak = 0;
            }
          }
          return parsed;
        }
      }
    } catch {
      // Fallback to fresh initialization if corrupted
    }

    const now = Date.now();
    const rootPass = process.env.JOMY_ADMIN_PASSWORD;
    if (!rootPass || rootPass.length < 12) {
      throw new Error(
        'JOMY_ADMIN_PASSWORD must be configured with at least 12 characters before first startup.'
      );
    }
    const rootCreds = hashPassword(rootPass);

    const rootAdmin: PlatformUser = {
      id: 'USR-JOMY-ROOT',
      email: 'jomy@ludomaster.io',
      name: 'JOMY Super Admin (Root Owner)',
      role: 'JOMY_SUPER_ADMIN',
      passwordHash: rootCreds.hash,
      salt: rootCreds.salt,
      status: 'ACTIVE',
      delegatedPermissions: {
        canManageControllers: true,
        canManageCustomers: true,
        canManageLicenses: true,
        canModerateRooms: true,
        canManageColors: true,
      },
      createdAt: now,
      lastLoginAt: null,
    };

    const masterLicenseId = 'LIC-JOMY-MASTER';
    const masterController: ControllerInstance = {
      id: 'CTRL-JOMY-MASTER',
      name: 'JOMY Master Primary Controller',
      customerId: rootAdmin.id,
      customerEmail: rootAdmin.email,
      customerName: rootAdmin.name,
      status: 'ACTIVE',
      licenseId: masterLicenseId,
      licenseTier: 'LIFETIME',
      licenseExpiresAt: null,
      maxDevices: 10,
      authorizedDevices: [],
      allowedRooms: ['UXME8K', '*'],
      activeRoomCode: 'UXME8K',
      assignedColors: ['RED', 'GREEN', 'YELLOW', 'BLUE'],
      colorDicePreferences: createDefaultColorDicePreferences(),
      settings: {
        allowManualDice: true,
        allowDirectBoardInject: true,
        strictTurnCheck: false,
      },
      usageStats: {
        totalCommandsSent: 0,
        totalAcksConfirmed: 0,
        lastUsedAt: null,
      },
      commandHistory: [],
      createdAt: now,
      updatedAt: now,
    };

    const masterLicense: CommercialLicense = {
      id: masterLicenseId,
      controllerId: masterController.id,
      customerId: rootAdmin.id,
      customerEmail: rootAdmin.email,
      tier: 'LIFETIME',
      priceUsd: 0,
      status: 'ACTIVE',
      maxDevices: 10,
      issuedAt: now,
      expiresAt: null,
      paymentVerified: true,
      notes: 'Root Owner Master License',
    };

    const initialData: DatabaseSchema = {
      users: [rootAdmin],
      controllers: [masterController],
      licenses: [masterLicense],
      colorAssignments: {
        UXME8K: createDefaultRoomColorMap(
          'UXME8K',
          masterController.id,
          rootAdmin.id,
          rootAdmin.email
        ),
      },
      productPlans: createDefaultProductPlans(),
      inquiries: [],
      securityAlerts: [],
      auditLogs: [
        {
          id: `AUD-${now}`,
          timestamp: now,
          actorId: rootAdmin.id,
          actorEmail: rootAdmin.email,
          actorRole: 'JOMY_SUPER_ADMIN',
          action: 'PLATFORM_INITIALIZED',
          targetType: 'SYSTEM',
          targetId: 'ROOT',
          details: 'Initialized JOMY Central Command, 4-Colour Manager & Master Controller (Room UXME8K)',
        },
      ],
      settings: {
        platformName: 'LUDO MASTER — JOMY CENTRAL COMMAND',
        allowPublicMatchmaking: true,
        requireReauthForDestructive: true,
        enforceStrictDeviceLimits: true,
        defaultTurnTimerSeconds: 30,
        colorAssignmentPolicy: 'CUSTOMER_MULTI_COLOR',
        pricing: {
          FREE_TRIAL: {
            tier: 'FREE_TRIAL',
            label: '7-Day Free Trial',
            priceUsd: 0,
            durationDays: 7,
            defaultMaxDevices: 2,
          },
          MONTHLY: {
            tier: 'MONTHLY',
            label: 'Pro Monthly License',
            priceUsd: 29,
            durationDays: 30,
            defaultMaxDevices: 2,
          },
          YEARLY: {
            tier: 'YEARLY',
            label: 'Enterprise Yearly License',
            priceUsd: 249,
            durationDays: 365,
            defaultMaxDevices: 5,
          },
          LIFETIME: {
            tier: 'LIFETIME',
            label: 'Lifetime Commercial License',
            priceUsd: 599,
            durationDays: null,
            defaultMaxDevices: 10,
          },
        },
      },
    };

    this.saveToDisk(initialData);
    return initialData;
  }

  private saveToDisk(dataToSave: DatabaseSchema = this.data): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(DB_FILE, JSON.stringify(dataToSave, null, 2), 'utf-8');
    } catch {
      // Safe fallback
    }
  }

  public recordAudit(
    actor: { id: string; email: string; role: PlatformRole },
    action: string,
    targetType: AuditLogEntry['targetType'],
    targetId: string,
    details: string
  ): AuditLogEntry {
    const entry: AuditLogEntry = {
      id: `AUD-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      timestamp: Date.now(),
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action,
      targetType,
      targetId,
      details,
    };
    this.data.auditLogs.unshift(entry);
    if (this.data.auditLogs.length > 500) {
      this.data.auditLogs.length = 500;
    }
    this.saveToDisk();
    return entry;
  }

  public recordSecurityAlert(
    severity: SecurityAlertEntry['severity'],
    category: SecurityAlertEntry['category'],
    message: string,
    actorOrDevice: string,
    roomCode?: string
  ): SecurityAlertEntry {
    const alert: SecurityAlertEntry = {
      id: `ALT-${Date.now()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
      timestamp: Date.now(),
      severity,
      category,
      message,
      actorOrDevice,
      roomCode,
    };
    this.data.securityAlerts.unshift(alert);
    if (this.data.securityAlerts.length > 200) {
      this.data.securityAlerts.length = 200;
    }
    this.saveToDisk();
    return alert;
  }

  public getSecurityAlerts(): SecurityAlertEntry[] {
    return this.data.securityAlerts;
  }

  // ============================================================================
  // DUPLICATE COMMAND PROTECTION
  // ============================================================================

  public isDuplicateCommand(uniqueKey: string): boolean {
    if (!uniqueKey) return false;
    if (this.processedCommandIds.has(uniqueKey)) {
      return true;
    }
    this.processedCommandIds.add(uniqueKey);
    if (this.processedCommandIds.size > 5000) {
      const first = this.processedCommandIds.values().next().value;
      if (first) this.processedCommandIds.delete(first);
    }
    return false;
  }

  // ============================================================================
  // FOUR-COLOUR MANAGEMENT SYSTEM & PER-PLAYER PERMISSIONS
  // ============================================================================

  public getRoomColorAssignments(roomCode: string): Record<PlayerColor, ColorSlotAssignment> {
    const clean = (roomCode || 'UXME8K').trim().toUpperCase();
    if (!this.data.colorAssignments[clean]) {
      this.data.colorAssignments[clean] = createDefaultRoomColorMap(clean);
      this.saveToDisk();
    }
    return this.data.colorAssignments[clean];
  }

  public getAllRoomColorAssignments(): Record<string, Record<PlayerColor, ColorSlotAssignment>> {
    return this.data.colorAssignments;
  }

  public getColorPolicy(): ColorAssignmentPolicy {
    return this.data.settings.colorAssignmentPolicy || 'CUSTOMER_MULTI_COLOR';
  }

  public setColorPolicy(actor: PlatformUser, policy: ColorAssignmentPolicy): ColorAssignmentPolicy {
    this.data.settings.colorAssignmentPolicy = policy;
    this.recordAudit(
      actor,
      'COLOR_POLICY_UPDATED',
      'COLOR',
      policy,
      `Set colour assignment policy to ${policy}`
    );
    return policy;
  }

  public updateColorSlotAssignment(
    actor: PlatformUser,
    roomCode: string,
    color: PlayerColor,
    updates: {
      assignedPlayerName?: string | null;
      assignedPlayerSessionId?: string | null;
      assignedCustomerId?: string | null;
      assignedControllerId?: string | null;
      authorizedDeviceIds?: string[];
      controllerEnabled?: boolean;
      diceCommandPermitted?: boolean;
      sandboxDicePreference?: SandboxDicePreference;
      playerPermissions?: Partial<PerPlayerPermissions>;
      clearAssignment?: boolean;
    }
  ): { slot?: ColorSlotAssignment; roomMap?: Record<PlayerColor, ColorSlotAssignment>; error?: string } {
    if (!ALL_COLORS.includes(color)) {
      return { error: 'Invalid color. Must be RED, GREEN, YELLOW, or BLUE.' };
    }
    const cleanRoom = (roomCode || 'UXME8K').trim().toUpperCase();
    const roomMap = this.getRoomColorAssignments(cleanRoom);
    const slot = roomMap[color];
    const policy = this.getColorPolicy();

    // If customer or public user is updating, verify they own the target controller/slot
    if (
      actor.role === 'CONTROLLER_CUSTOMER' ||
      actor.role === 'PUBLIC_USER' ||
      actor.role === 'NORMAL_USER'
    ) {
      if (updates.assignedControllerId) {
        const ctrl = this.getControllerById(updates.assignedControllerId);
        if (!ctrl || ctrl.customerId !== actor.id) {
          this.recordSecurityAlert(
            'WARNING',
            'TENANT_ISOLATION',
            `User ${actor.email} attempted to assign foreign controller ${updates.assignedControllerId} to ${color}`,
            actor.email,
            cleanRoom
          );
          return { error: 'FORBIDDEN: You can only assign your own controller instance.' };
        }
      }
      if (slot.assignedCustomerId && slot.assignedCustomerId !== actor.id) {
        return { error: `FORBIDDEN: Colour ${color} is assigned to another customer.` };
      }
    }

    if (updates.clearAssignment) {
      slot.assignedPlayerName = null;
      slot.assignedPlayerSessionId = null;
      slot.assignedCustomerId = null;
      slot.assignedCustomerEmail = null;
      slot.assignedControllerId = null;
      slot.authorizedDeviceIds = [];
      slot.updatedAt = Date.now();
      this.recordAudit(
        actor,
        'COLOR_ASSIGNMENT_CLEARED',
        'COLOR',
        `${cleanRoom}:${color}`,
        `Cleared assignments for ${color} in room ${cleanRoom}`
      );
      return { slot, roomMap };
    }

    // Enforce Configurable Assignment Policies when assigning a Controller or Customer
    const nextControllerId =
      updates.assignedControllerId !== undefined
        ? updates.assignedControllerId
        : slot.assignedControllerId;
    const nextCustomerId =
      updates.assignedCustomerId !== undefined
        ? updates.assignedCustomerId
        : slot.assignedCustomerId;

    if (nextControllerId && policy === 'ONE_CONTROLLER_PER_COLOR') {
      for (const otherColor of ALL_COLORS) {
        if (otherColor === color) continue;
        if (roomMap[otherColor].assignedControllerId === nextControllerId) {
          return {
            error: `POLICY CONFLICT (ONE_CONTROLLER_PER_COLOR): Controller ${nextControllerId} is already assigned to ${otherColor} in room ${cleanRoom}.`,
          };
        }
      }
    }

    if (policy === 'SEPARATE_CONTROLLER_PER_PLAYER') {
      for (const otherColor of ALL_COLORS) {
        if (otherColor === color) continue;
        if (nextControllerId && roomMap[otherColor].assignedControllerId === nextControllerId) {
          return {
            error: `POLICY CONFLICT (SEPARATE_CONTROLLER_PER_PLAYER): Controller ${nextControllerId} is already assigned to ${otherColor}. Each player/colour must have a separate controller.`,
          };
        }
        if (nextCustomerId && roomMap[otherColor].assignedCustomerId === nextCustomerId) {
          return {
            error: `POLICY CONFLICT (SEPARATE_CONTROLLER_PER_PLAYER): Customer ${nextCustomerId} is already assigned to ${otherColor}.`,
          };
        }
      }
    }

    if (updates.assignedControllerId !== undefined) {
      if (updates.assignedControllerId === null || updates.assignedControllerId === '') {
        slot.assignedControllerId = null;
      } else {
        const ctrl = this.getControllerById(updates.assignedControllerId);
        if (!ctrl) return { error: `Controller ${updates.assignedControllerId} not found` };
        slot.assignedControllerId = ctrl.id;
        slot.assignedCustomerId = ctrl.customerId;
        slot.assignedCustomerEmail = ctrl.customerEmail;
        if (!ctrl.assignedColors.includes(color)) {
          ctrl.assignedColors.push(color);
        }
        if (!ctrl.allowedRooms.includes(cleanRoom)) {
          ctrl.allowedRooms.push(cleanRoom);
        }
      }
    }

    if (updates.assignedCustomerId !== undefined) {
      if (!updates.assignedCustomerId) {
        slot.assignedCustomerId = null;
        slot.assignedCustomerEmail = null;
      } else {
        const cust = this.getUserById(updates.assignedCustomerId);
        if (!cust) return { error: `Customer ${updates.assignedCustomerId} not found` };
        slot.assignedCustomerId = cust.id;
        slot.assignedCustomerEmail = cust.email;
      }
    }

    if (updates.assignedPlayerName !== undefined) {
      slot.assignedPlayerName = updates.assignedPlayerName;
    }
    if (updates.assignedPlayerSessionId !== undefined) {
      slot.assignedPlayerSessionId = updates.assignedPlayerSessionId;
    }
    if (Array.isArray(updates.authorizedDeviceIds)) {
      slot.authorizedDeviceIds = updates.authorizedDeviceIds;
    }
    if (typeof updates.controllerEnabled === 'boolean') {
      slot.controllerEnabled = updates.controllerEnabled;
    }
    if (typeof updates.diceCommandPermitted === 'boolean') {
      slot.diceCommandPermitted = updates.diceCommandPermitted;
    }
    if (
      updates.sandboxDicePreference === 'RANDOM' ||
      (typeof updates.sandboxDicePreference === 'number' &&
        Number.isInteger(updates.sandboxDicePreference) &&
        updates.sandboxDicePreference >= 1 &&
        updates.sandboxDicePreference <= 6)
    ) {
      slot.sandboxDicePreference = updates.sandboxDicePreference as SandboxDicePreference;
      if (slot.assignedControllerId) {
        const boundCtrl = this.getControllerById(slot.assignedControllerId);
        if (boundCtrl) {
          if (!boundCtrl.colorDicePreferences) {
            boundCtrl.colorDicePreferences = createDefaultColorDicePreferences();
          }
          boundCtrl.colorDicePreferences[color] = slot.sandboxDicePreference;
        }
      }
    }
    if (updates.playerPermissions) {
      slot.playerPermissions = {
        ...slot.playerPermissions,
        ...updates.playerPermissions,
      };
    }

    slot.updatedAt = Date.now();
    this.saveToDisk();
    this.recordAudit(
      actor,
      'COLOR_SLOT_UPDATED',
      'COLOR',
      `${cleanRoom}:${color}`,
      `Updated ${color} in room ${cleanRoom} (Controller=${slot.assignedControllerId || 'None'}, Enabled=${slot.controllerEnabled}, DicePerm=${slot.diceCommandPermitted}, SandboxPref=${slot.sandboxDicePreference})`
    );
    return { slot, roomMap };
  }

  /**
   * Validate whether a controller is permitted to send a dice command for a specific colour in a room.
   */
  public validateControllerDiceForColor(params: {
    roomCode: string;
    color: PlayerColor;
    controllerId?: string | null;
    deviceId?: string | null;
    diceValue: number;
  }): { allowed: boolean; reason: string; resolvedControllerId: string } {
    const cleanRoom = params.roomCode.trim().toUpperCase();
    const roomMap = this.getRoomColorAssignments(cleanRoom);
    const slot = roomMap[params.color];

    if (!slot.controllerEnabled) {
      this.recordSecurityAlert(
        'WARNING',
        'COLOR_POLICY',
        `Rejected controller dice for ${params.color} in ${cleanRoom}: Controller access is disabled for ${params.color}`,
        params.controllerId || params.deviceId || 'unknown',
        cleanRoom
      );
      return {
        allowed: false,
        reason: `Controller access is disabled for colour ${params.color} in room ${cleanRoom}`,
        resolvedControllerId: params.controllerId || 'NONE',
      };
    }

    if (!slot.diceCommandPermitted) {
      this.recordSecurityAlert(
        'WARNING',
        'PERMISSION',
        `Rejected controller dice for ${params.color} in ${cleanRoom}: Dice command permission disabled`,
        params.controllerId || params.deviceId || 'unknown',
        cleanRoom
      );
      return {
        allowed: false,
        reason: `Dice command permission is disabled for colour ${params.color}`,
        resolvedControllerId: params.controllerId || 'NONE',
      };
    }

    if (!slot.playerPermissions.canRollDice || !slot.playerPermissions.canConnectController) {
      return {
        allowed: false,
        reason: `Per-player permission (canRollDice / canConnectController) is disabled for ${params.color}`,
        resolvedControllerId: params.controllerId || 'NONE',
      };
    }

    const effectiveCtrlId =
      params.controllerId || slot.assignedControllerId || 'CTRL-JOMY-MASTER';
    const ctrl = this.getControllerById(effectiveCtrlId);

    if (!ctrl) {
      return {
        allowed: false,
        reason: `Controller instance ${effectiveCtrlId} does not exist`,
        resolvedControllerId: effectiveCtrlId,
      };
    }

    if (ctrl.status !== 'ACTIVE') {
      this.recordSecurityAlert(
        'CRITICAL',
        'CONTROLLER',
        `Suspended controller ${ctrl.id} attempted dice injection on ${params.color} in ${cleanRoom}`,
        ctrl.id,
        cleanRoom
      );
      return {
        allowed: false,
        reason: `Controller ${ctrl.id} is suspended`,
        resolvedControllerId: ctrl.id,
      };
    }

    if (ctrl.licenseExpiresAt !== null && Date.now() > ctrl.licenseExpiresAt) {
      return {
        allowed: false,
        reason: `Controller ${ctrl.id} license has expired`,
        resolvedControllerId: ctrl.id,
      };
    }

    // If this colour slot is explicitly assigned to a specific controller, reject other customer controllers!
    if (
      slot.assignedControllerId &&
      params.controllerId &&
      slot.assignedControllerId !== params.controllerId
    ) {
      this.recordSecurityAlert(
        'CRITICAL',
        'TENANT_ISOLATION',
        `Controller ${params.controllerId} attempted to control colour ${params.color} assigned to ${slot.assignedControllerId} in room ${cleanRoom}`,
        params.controllerId,
        cleanRoom
      );
      return {
        allowed: false,
        reason: `Colour ${params.color} in room ${cleanRoom} is exclusively assigned to controller ${slot.assignedControllerId}`,
        resolvedControllerId: params.controllerId,
      };
    }

    // If authorizedDeviceIds are restricted on this colour slot, verify deviceId
    if (
      slot.authorizedDeviceIds.length > 0 &&
      params.deviceId &&
      !slot.authorizedDeviceIds.includes(params.deviceId)
    ) {
      return {
        allowed: false,
        reason: `Device ${params.deviceId} is not in the authorized device list for colour ${params.color}`,
        resolvedControllerId: ctrl.id,
      };
    }

    // Log on the colour slot's command history
    const record: ColorCommandRecord = {
      id: `CCMD-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      timestamp: Date.now(),
      roomCode: cleanRoom,
      color: params.color,
      controllerId: ctrl.id,
      deviceId: params.deviceId || 'direct',
      diceValue: params.diceValue,
      applied: true,
      reason: `Validated dice [${params.diceValue}] for ${params.color}`,
    };
    slot.commandHistory.unshift(record);
    if (slot.commandHistory.length > 30) {
      slot.commandHistory.length = 30;
    }
    this.saveToDisk();

    return {
      allowed: true,
      reason: `Authorized for ${params.color}`,
      resolvedControllerId: ctrl.id,
    };
  }

  // ============================================================================
  // AUTHENTICATION, REGISTRATION, PASSWORD RECOVERY & TOKEN SIGNING
  // ============================================================================

  private recoveryTokens: Map<string, PasswordRecoveryRecord> = new Map();

  public getAuthorizedDashboardPath(user: Pick<PlatformUser, 'role'>): string {
    if (user.role === 'JOMY_SUPER_ADMIN') return '/jomy-admin';
    if (user.role === 'STAFF_ADMIN') return '/admin';
    return '/user';
  }

  private getEffectiveSessionVersion(user: PlatformUser): number {
    const inMem = this.sessionRevocations.get(user.id);
    const persisted = typeof user.sessionVersion === 'number' ? user.sessionVersion : 1;
    return Math.max(inMem || 1, persisted);
  }

  public issueToken(user: PlatformUser): string {
    const rev = this.getEffectiveSessionVersion(user);
    const payload: SessionPayload = {
      userId: user.id,
      email: user.email,
      role: user.role,
      sessionVersion: rev,
      exp: Date.now() + 24 * 3600 * 1000,
    };
    const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
    return `${encoded}.${sig}`;
  }

  public verifyToken(token?: string | null): PlatformUser | null {
    if (!token || !token.includes('.')) return null;
    const [encoded, sig] = token.split('.');
    if (!encoded || !sig) return null;

    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(encoded)
      .digest('base64url');

    try {
      if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) {
        return null;
      }
      const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as SessionPayload;
      if (Date.now() > payload.exp) return null;

      const user = this.data.users.find((u) => u.id === payload.userId);
      if (!user || user.status !== 'ACTIVE') return null;

      const currentRev = this.getEffectiveSessionVersion(user);
      if (payload.sessionVersion !== currentRev) return null;

      return user;
    } catch {
      return null;
    }
  }

  public revokeUserSessions(userId: string): void {
    const user = this.data.users.find((u) => u.id === userId);
    const nextRev = (user ? this.getEffectiveSessionVersion(user) : this.sessionRevocations.get(userId) || 1) + 1;
    this.sessionRevocations.set(userId, nextRev);
    if (user) {
      user.sessionVersion = nextRev;
      this.saveToDisk();
    }
  }

  public authenticate(
    emailOrUsername: string,
    password: string,
    ipAddress: string = 'local',
    options?: {
      adminOnly?: boolean;
      securityPin?: string;
    }
  ): {
    user?: PlatformUser;
    token?: string;
    redirectUrl?: string;
    error?: string;
    errorCode?: string;
    pinRequired?: boolean;
  } {
    const cleanInput = (emailOrUsername || '').trim().toLowerCase();
    const user = this.data.users.find(
      (u) =>
        u.email.toLowerCase() === cleanInput ||
        (u.username && u.username.toLowerCase() === cleanInput) ||
        (u.personalEmail && u.personalEmail.toLowerCase() === cleanInput)
    );
    if (!user) {
      this.recordLoginActivity({
        userId: null,
        email: cleanInput || 'unknown',
        role: 'UNKNOWN',
        eventType: 'LOGIN_FAILED',
        ipAddress,
        reason: options?.adminOnly ? 'Admin account not found' : 'Account not found',
      });
      return {
        error: options?.adminOnly
          ? 'Invalid Admin email/username or password'
          : 'Invalid email/username or password',
      };
    }
    if (
      options?.adminOnly &&
      user.role !== 'JOMY_SUPER_ADMIN' &&
      user.role !== 'STAFF_ADMIN'
    ) {
      this.recordLoginActivity({
        userId: user.id,
        email: user.email,
        role: user.role,
        eventType: 'LOGIN_FAILED',
        ipAddress,
        reason: 'Non-admin user attempted login on Personal Admin portal',
      });
      this.recordSecurityAlert(
        'WARNING',
        'AUTH',
        `Non-admin account ${user.email} (${user.role}) blocked from Personal Admin Login`,
        user.email
      );
      return {
        error:
          'Access denied: This is the private Personal Admin Login system. Normal player or customer accounts cannot sign in here.',
        errorCode: 'ADMIN_ROLE_REQUIRED',
      };
    }
    if (user.status !== 'ACTIVE') {
      this.recordLoginActivity({
        userId: user.id,
        email: user.email,
        role: user.role,
        eventType: 'LOGIN_FAILED',
        ipAddress,
        reason: `Account status is ${user.status}`,
      });
      return { error: `Account is currently ${user.status.toLowerCase()} by JOMY Super Admin` };
    }
    if (!verifyPassword(password, user.passwordHash, user.salt)) {
      this.recordLoginActivity({
        userId: user.id,
        email: user.email,
        role: user.role,
        eventType: 'LOGIN_FAILED',
        ipAddress,
        reason: 'Invalid password',
      });
      return {
        error: options?.adminOnly
          ? 'Invalid Admin email/username or password'
          : 'Invalid email/username or password',
      };
    }
    if (
      options?.adminOnly &&
      user.personalPinEnabled &&
      user.personalPinHash &&
      user.personalPinSalt
    ) {
      const providedPin = (options.securityPin || '').trim();
      if (!providedPin) {
        return {
          pinRequired: true,
          error: 'Enter your Personal Security PIN to unlock the Admin Portal.',
          errorCode: 'ADMIN_PIN_REQUIRED',
        };
      }
      if (!verifyPassword(providedPin, user.personalPinHash, user.personalPinSalt)) {
        this.recordLoginActivity({
          userId: user.id,
          email: user.email,
          role: user.role,
          eventType: 'LOGIN_FAILED',
          ipAddress,
          reason: 'Invalid Personal Admin Security PIN',
        });
        return {
          pinRequired: true,
          error: 'Invalid Personal Security PIN.',
          errorCode: 'INVALID_ADMIN_PIN',
        };
      }
    }
    user.lastLoginAt = Date.now();
    this.recordLoginActivity({
      userId: user.id,
      email: user.email,
      role: user.role,
      eventType: 'LOGIN_SUCCESS',
      ipAddress,
      reason: options?.adminOnly
        ? 'Authenticated via Personal Admin Login'
        : 'Authenticated successfully',
    });
    this.saveToDisk();
    const token = this.issueToken(user);
    return {
      user,
      token,
      redirectUrl: this.getAuthorizedDashboardPath(user),
    };
  }

  public registerPublicUser(params: {
    name: string;
    email: string;
    username?: string;
    password: string;
  }): {
    user?: Omit<PlatformUser, 'passwordHash' | 'salt'>;
    rawUser?: PlatformUser;
    token?: string;
    redirectUrl?: string;
    error?: string;
  } {
    const cleanEmail = (params.email || '').trim().toLowerCase();
    const cleanName = (params.name || '').trim();
    const cleanUsername = (params.username || '').trim();

    if (!cleanName || cleanName.length < 2) {
      return { error: 'Please provide your Full Name (at least 2 characters).' };
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { error: 'Please provide a valid email address.' };
    }
    if (!params.password || params.password.length < 6) {
      return { error: 'Password must be at least 6 characters long.' };
    }
    if (this.data.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      return { error: 'An account with this email address already exists.' };
    }
    if (
      cleanUsername &&
      this.data.users.some(
        (u) =>
          (u.username && u.username.toLowerCase() === cleanUsername.toLowerCase()) ||
          u.email.toLowerCase() === cleanUsername.toLowerCase()
      )
    ) {
      return { error: 'This username is already taken. Please choose another.' };
    }

    const effectiveUsername = cleanUsername || cleanEmail.split('@')[0];
    const creds = hashPassword(params.password);
    const now = Date.now();
    // Strictly assign NORMAL_USER role only for public registrations. Never allow Admin or Super Admin.
    const newUser: PlatformUser = {
      id: `USR-${now.toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
      username: effectiveUsername,
      email: cleanEmail,
      name: cleanName,
      role: 'NORMAL_USER',
      passwordHash: creds.hash,
      salt: creds.salt,
      status: 'ACTIVE',
      sessionVersion: 1,
      assignedRooms: [],
      assignedColors: ['RED', 'GREEN', 'YELLOW', 'BLUE'],
      maxDevices: 2,
      coinsBalance: 0,
      lastDailyClaimAt: null,
      dailyClaimStreak: 0,
      createdAt: now,
      lastLoginAt: now,
    };

    this.data.users.push(newUser);
    this.recordLoginActivity({
      userId: newUser.id,
      email: newUser.email,
      role: newUser.role,
      eventType: 'REGISTRATION',
      ipAddress: 'client',
      reason: 'Public self-registration',
    });
    this.recordAudit(
      newUser,
      'USER_SELF_REGISTERED',
      'CUSTOMER',
      newUser.id,
      `Public user self-registered: ${newUser.email} (${newUser.name})`
    );
    const token = this.issueToken(newUser);
    const { passwordHash: _p, salt: _s, ...safeUser } = newUser;
    return {
      user: safeUser,
      rawUser: newUser,
      token,
      redirectUrl: this.getAuthorizedDashboardPath(newUser),
    };
  }

  public logoutUser(user: PlatformUser, revokeAllSessions: boolean = false): void {
    if (revokeAllSessions) {
      this.revokeUserSessions(user.id);
    }
    this.recordAudit(
      user,
      'USER_LOGOUT',
      'CUSTOMER',
      user.id,
      `User ${user.email} logged out${revokeAllSessions ? ' (revoked all active sessions)' : ''}`
    );
  }

  public requestPasswordRecovery(email: string): {
    success: boolean;
    recoveryCode?: string;
    expiresAt?: number;
    message?: string;
    error?: string;
  } {
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail) {
      return { success: false, error: 'Email address is required.' };
    }
    const user = this.data.users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (!user) {
      return { success: false, error: 'No account found with that email address.' };
    }
    if (user.role === 'JOMY_SUPER_ADMIN' || user.id === 'USR-JOMY-ROOT') {
      this.recordSecurityAlert(
        'WARNING',
        'AUTH',
        `Blocked public password recovery attempt on protected Root Owner account (${user.email})`,
        cleanEmail
      );
      return {
        success: false,
        error: 'PROTECTED: Root Super Admin password cannot be reset via public recovery.',
      };
    }
    if (user.status !== 'ACTIVE') {
      return {
        success: false,
        error: 'Account is suspended. Contact JOMY Platform Administration.',
      };
    }

    const code = String(crypto.randomInt(100000, 999999));
    const expiresAt = Date.now() + 15 * 60 * 1000; // 15 minutes
    this.recoveryTokens.set(cleanEmail, {
      email: cleanEmail,
      userId: user.id,
      code,
      expiresAt,
      attempts: 0,
    });

    this.recordAudit(
      user,
      'PASSWORD_RECOVERY_REQUESTED',
      'CUSTOMER',
      user.id,
      `Issued 15-minute password recovery code for ${user.email}`
    );

    return {
      success: true,
      recoveryCode: code,
      expiresAt,
      message: `Verification code generated for ${cleanEmail} (valid for 15 minutes).`,
    };
  }

  public completePasswordRecovery(
    email: string,
    recoveryCode: string,
    newPassword: string
  ): { success: boolean; error?: string } {
    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanCode = (recoveryCode || '').trim();
    if (!cleanEmail || !cleanCode) {
      return { success: false, error: 'Email and 6-digit recovery code are required.' };
    }
    if (!newPassword || newPassword.length < 6) {
      return { success: false, error: 'New password must be at least 6 characters.' };
    }

    const record = this.recoveryTokens.get(cleanEmail);
    if (!record) {
      return {
        success: false,
        error: 'No active password recovery request found for this email. Request a new code.',
      };
    }
    if (Date.now() > record.expiresAt) {
      this.recoveryTokens.delete(cleanEmail);
      return { success: false, error: 'Recovery code has expired. Please request a new code.' };
    }
    record.attempts += 1;
    if (record.attempts > 5) {
      this.recoveryTokens.delete(cleanEmail);
      return {
        success: false,
        error: 'Too many invalid recovery attempts. Please request a new code.',
      };
    }
    if (record.code !== cleanCode) {
      return { success: false, error: 'Invalid 6-digit recovery code.' };
    }

    const user = this.data.users.find((u) => u.id === record.userId);
    if (!user || user.role === 'JOMY_SUPER_ADMIN') {
      this.recoveryTokens.delete(cleanEmail);
      return { success: false, error: 'Account cannot be recovered via this flow.' };
    }

    const creds = hashPassword(newPassword);
    user.passwordHash = creds.hash;
    user.salt = creds.salt;
    this.recoveryTokens.delete(cleanEmail);
    this.revokeUserSessions(user.id);
    this.saveToDisk();

    this.recordAudit(
      user,
      'PASSWORD_RECOVERY_COMPLETED',
      'CUSTOMER',
      user.id,
      `Completed password recovery and rotated session token version for ${user.email}`
    );

    return { success: true };
  }

  public updateOwnProfile(
    actor: PlatformUser,
    updates: { name?: string; username?: string; email?: string }
  ): { user?: Omit<PlatformUser, 'passwordHash' | 'salt'>; error?: string } {
    const target = this.data.users.find((u) => u.id === actor.id);
    if (!target) return { error: 'User not found' };

    if (typeof updates.name === 'string' && updates.name.trim()) {
      target.name = updates.name.trim().slice(0, 60);
      for (const c of this.data.controllers) {
        if (c.customerId === target.id) c.customerName = target.name;
      }
    }
    if (typeof updates.username === 'string' && updates.username.trim()) {
      const cleanUser = updates.username.trim().slice(0, 40);
      if (
        this.data.users.some(
          (u) =>
            u.id !== target.id &&
            u.username &&
            u.username.toLowerCase() === cleanUser.toLowerCase()
        )
      ) {
        return { error: 'Username is already taken by another user.' };
      }
      target.username = cleanUser;
    }
    if (typeof updates.email === 'string' && updates.email.trim()) {
      const cleanEmail = updates.email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return { error: 'Invalid email address format.' };
      }
      if (this.data.users.some((u) => u.id !== target.id && u.email.toLowerCase() === cleanEmail)) {
        return { error: 'Email address is already in use by another account.' };
      }
      if (target.id === 'USR-JOMY-ROOT' && cleanEmail !== target.email) {
        return { error: 'PROTECTED: Root Owner primary email identifier cannot be changed.' };
      }
      target.email = cleanEmail;
      for (const c of this.data.controllers) {
        if (c.customerId === target.id) c.customerEmail = cleanEmail;
      }
      for (const l of this.data.licenses) {
        if (l.customerId === target.id) l.customerEmail = cleanEmail;
      }
    }

    this.saveToDisk();
    this.recordAudit(
      target,
      'USER_PROFILE_UPDATED',
      'CUSTOMER',
      target.id,
      `User ${target.email} updated their own profile`
    );
    const { passwordHash: _p, salt: _s, ...safeUser } = target;
    return { user: safeUser };
  }

  public changeOwnPassword(
    actor: PlatformUser,
    currentPassword: string,
    newPassword: string
  ): { success: boolean; token?: string; error?: string } {
    if (!currentPassword || !newPassword || newPassword.length < 6) {
      return {
        success: false,
        error: 'Current password and new password (min 6 chars) are required.',
      };
    }
    const target = this.data.users.find((u) => u.id === actor.id);
    if (!target) return { success: false, error: 'User not found' };

    if (!verifyPassword(currentPassword, target.passwordHash, target.salt)) {
      return { success: false, error: 'Current password is incorrect.' };
    }

    const creds = hashPassword(newPassword);
    target.passwordHash = creds.hash;
    target.salt = creds.salt;
    if (target.id === 'USR-JOMY-ROOT') {
      target.personalPasswordCustomized = true;
    }
    this.revokeUserSessions(target.id);
    this.saveToDisk();

    this.recordAudit(
      target,
      'USER_CHANGED_OWN_PASSWORD',
      'CUSTOMER',
      target.id,
      `User ${target.email} changed their own password and rotated session version`
    );
    const freshToken = this.issueToken(target);
    return { success: true, token: freshToken };
  }

  public updatePersonalAdminAccount(
    actor: PlatformUser,
    params: {
      currentPassword: string;
      name?: string;
      username?: string;
      personalEmail?: string;
      newPassword?: string;
      enablePin?: boolean;
      securityPin?: string;
    }
  ): {
    success: boolean;
    user?: Omit<PlatformUser, 'passwordHash' | 'salt' | 'personalPinHash' | 'personalPinSalt'>;
    token?: string;
    error?: string;
  } {
    if (actor.role !== 'JOMY_SUPER_ADMIN' && actor.role !== 'STAFF_ADMIN') {
      return { success: false, error: 'FORBIDDEN: Only Admin accounts can update Admin credentials.' };
    }
    const target = this.data.users.find((u) => u.id === actor.id);
    if (!target) return { success: false, error: 'Admin account not found.' };

    if (
      !params.currentPassword ||
      !verifyPassword(params.currentPassword, target.passwordHash, target.salt)
    ) {
      return { success: false, error: 'Current Admin password verification failed.' };
    }

    if (typeof params.name === 'string' && params.name.trim()) {
      target.name = params.name.trim().slice(0, 60);
    }

    if (typeof params.username === 'string') {
      const cleanUsername = params.username.trim();
      if (cleanUsername) {
        if (cleanUsername.length < 3 || cleanUsername.length > 40 || /\s/.test(cleanUsername)) {
          return {
            success: false,
            error: 'Personal Admin username must be 3–40 characters with no spaces.',
          };
        }
        const conflict = this.data.users.some(
          (u) =>
            u.id !== target.id &&
            ((u.username && u.username.toLowerCase() === cleanUsername.toLowerCase()) ||
              u.email.toLowerCase() === cleanUsername.toLowerCase() ||
              (u.personalEmail && u.personalEmail.toLowerCase() === cleanUsername.toLowerCase()))
        );
        if (conflict) {
          return { success: false, error: 'This Admin username is already in use.' };
        }
        target.username = cleanUsername;
      }
    }

    if (typeof params.personalEmail === 'string') {
      const cleanPersonalEmail = params.personalEmail.trim().toLowerCase();
      if (!cleanPersonalEmail) {
        target.personalEmail = undefined;
      } else {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanPersonalEmail)) {
          return { success: false, error: 'Please enter a valid personal Admin email address.' };
        }
        const conflict = this.data.users.some(
          (u) =>
            u.id !== target.id &&
            (u.email.toLowerCase() === cleanPersonalEmail ||
              (u.personalEmail && u.personalEmail.toLowerCase() === cleanPersonalEmail))
        );
        if (conflict) {
          return {
            success: false,
            error: 'This personal email is already assigned to another account.',
          };
        }
        target.personalEmail = cleanPersonalEmail;
      }
    }

    let rotatedSession = false;
    if (typeof params.newPassword === 'string' && params.newPassword.trim()) {
      if (params.newPassword.length < 6) {
        return { success: false, error: 'New Admin password must be at least 6 characters.' };
      }
      const creds = hashPassword(params.newPassword);
      target.passwordHash = creds.hash;
      target.salt = creds.salt;
      target.personalPasswordCustomized = true;
      rotatedSession = true;
    }

    if (params.enablePin === false) {
      target.personalPinEnabled = false;
      target.personalPinHash = undefined;
      target.personalPinSalt = undefined;
    } else if (typeof params.securityPin === 'string' && params.securityPin.trim()) {
      const cleanPin = params.securityPin.trim();
      if (!/^\d{4,8}$/.test(cleanPin)) {
        return {
          success: false,
          error: 'Personal Security PIN must be 4 to 8 numeric digits.',
        };
      }
      const pinCreds = hashPassword(cleanPin);
      target.personalPinHash = pinCreds.hash;
      target.personalPinSalt = pinCreds.salt;
      target.personalPinEnabled = true;
    } else if (params.enablePin === true && !target.personalPinHash) {
      return {
        success: false,
        error: 'Enter a 4 to 8 digit Security PIN to enable PIN protection.',
      };
    }

    if (rotatedSession) {
      this.revokeUserSessions(target.id);
    }
    this.saveToDisk();

    this.recordAudit(
      target,
      'ADMIN_PERSONAL_CREDENTIALS_UPDATED',
      'SYSTEM',
      target.id,
      `Admin ${target.email} updated personal Admin login credentials (username=${target.username || '-'}, personalEmail=${target.personalEmail || '-'}, pinEnabled=${Boolean(target.personalPinEnabled)})`
    );

    const freshToken = rotatedSession ? this.issueToken(target) : undefined;
    return {
      success: true,
      user: stripSensitiveUserFields(target),
      token: freshToken,
    };
  }

  public getAdminLoginHistory(actor: PlatformUser): LoginActivityRecord[] {
    const logs = Array.isArray(this.data.loginActivityLogs) ? this.data.loginActivityLogs : [];
    return logs
      .filter(
        (l) =>
          l.userId === actor.id ||
          l.email.toLowerCase() === actor.email.toLowerCase() ||
          (actor.personalEmail && l.email.toLowerCase() === actor.personalEmail.toLowerCase()) ||
          (actor.username && l.email.toLowerCase() === actor.username.toLowerCase())
      )
      .slice(0, 40);
  }

  public recordUserGameHistory(entry: Omit<UserGameHistoryEntry, 'id' | 'updatedAt'>): UserGameHistoryEntry {
    if (!Array.isArray(this.data.userGameHistory)) {
      this.data.userGameHistory = [];
    }
    const now = Date.now();
    const existingIdx = this.data.userGameHistory.findIndex(
      (h) =>
        h.roomId === entry.roomId &&
        ((entry.userId && h.userId === entry.userId) ||
          (entry.sessionId && h.sessionId === entry.sessionId))
    );
    const record: UserGameHistoryEntry = {
      id:
        existingIdx >= 0
          ? this.data.userGameHistory[existingIdx].id
          : `GH-${now}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      ...entry,
      updatedAt: now,
    };
    if (existingIdx >= 0) {
      this.data.userGameHistory[existingIdx] = record;
    } else {
      this.data.userGameHistory.unshift(record);
      if (this.data.userGameHistory.length > 300) {
        this.data.userGameHistory.length = 300;
      }
    }
    this.saveToDisk();
    return record;
  }

  public getUserGameHistory(user: PlatformUser, sessionId?: string): UserGameHistoryEntry[] {
    if (!Array.isArray(this.data.userGameHistory)) {
      this.data.userGameHistory = [];
    }
    const byId = new Map<string, UserGameHistoryEntry>();
    for (const h of this.data.userGameHistory) {
      if (
        h.userId === user.id ||
        (sessionId && h.sessionId === sessionId)
      ) {
        byId.set(`${h.roomId}:${h.assignedColor}`, h);
      }
    }
    // Also inspect persistedMatches for any rooms where this user/sessionId played
    if (this.data.persistedMatches) {
      for (const m of Object.values(this.data.persistedMatches)) {
        const seat = m.gameState.players.find(
          (p) =>
            (sessionId && p.sessionId === sessionId) ||
            p.sessionId === user.id ||
            p.name.toLowerCase() === user.name.toLowerCase()
        );
        if (seat) {
          const key = `${m.roomId}:${seat.color}`;
          if (!byId.has(key)) {
            const winIdx = m.gameState.winnerOrder.indexOf(seat.color);
            byId.set(key, {
              id: `GH-${m.roomId}-${seat.color}`,
              userId: user.id,
              sessionId: seat.sessionId || sessionId,
              roomId: m.roomId,
              mode: m.gameState.mode,
              isPublic: m.isPublic,
              playerCount: m.gameState.playerCount,
              assignedColor: seat.color,
              turnPhase: m.gameState.turnPhase,
              winnerOrder: m.gameState.winnerOrder,
              myRank: winIdx >= 0 ? winIdx + 1 : null,
              totalMoves: m.gameState.moveLog?.length || 0,
              updatedAt: m.updatedAt,
            });
          }
        }
      }
    }
    return Array.from(byId.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  // ============================================================================
  // USER & CUSTOMER MANAGEMENT (PROTECTING ROOT OWNER)
  // ============================================================================

  public getUsers(): Omit<
    PlatformUser,
    'passwordHash' | 'salt' | 'personalPinHash' | 'personalPinSalt'
  >[] {
    return this.data.users.map((u) => stripSensitiveUserFields(u));
  }

  public getUserById(id: string): PlatformUser | undefined {
    return this.data.users.find((u) => u.id === id);
  }

  public createUser(
    actor: PlatformUser,
    params: {
      username?: string;
      email: string;
      name: string;
      password: string;
      role: 'CONTROLLER_CUSTOMER' | 'STAFF_ADMIN' | 'PUBLIC_USER' | 'NORMAL_USER';
      delegatedPermissions?: DelegatedPermissions;
      assignedRooms?: string[];
      assignedColors?: PlayerColor[];
      maxDevices?: number;
      notes?: string;
    }
  ): { user?: Omit<PlatformUser, 'passwordHash' | 'salt'>; error?: string } {
    const cleanEmail = params.email.trim().toLowerCase();
    if (!cleanEmail || !params.password || params.password.length < 6) {
      return { error: 'Valid email and password (min 6 chars) required' };
    }
    if (this.data.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      return { error: 'A user with this email already exists' };
    }
    if (params.role === 'STAFF_ADMIN' && actor.role !== 'JOMY_SUPER_ADMIN') {
      return { error: 'Only JOMY Super Admin can create Staff Admin accounts' };
    }

    const creds = hashPassword(params.password);
    const newUser: PlatformUser = {
      id: `USR-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
      username: params.username?.trim() || cleanEmail.split('@')[0],
      email: cleanEmail,
      name: params.name.trim() || cleanEmail.split('@')[0],
      role: params.role,
      passwordHash: creds.hash,
      salt: creds.salt,
      status: 'ACTIVE',
      sessionVersion: 1,
      delegatedPermissions:
        params.role === 'STAFF_ADMIN'
          ? params.delegatedPermissions || {
              canManageControllers: true,
              canManageCustomers: true,
              canManageLicenses: false,
              canModerateRooms: true,
              canManageColors: true,
              canViewReports: true,
            }
          : undefined,
      assignedRooms: Array.isArray(params.assignedRooms) ? params.assignedRooms : ['UXME8K'],
      assignedColors: Array.isArray(params.assignedColors)
        ? params.assignedColors
        : ['RED', 'GREEN', 'YELLOW', 'BLUE'],
      maxDevices: typeof params.maxDevices === 'number' ? params.maxDevices : 2,
      notes: params.notes?.trim() || '',
      createdAt: Date.now(),
      lastLoginAt: null,
    };

    this.data.users.push(newUser);
    this.recordAudit(
      actor,
      'USER_CREATED',
      'CUSTOMER',
      newUser.id,
      `Created ${newUser.role} account for ${newUser.email}`
    );
    const { passwordHash: _p, salt: _s, ...safeUser } = newUser;
    return { user: safeUser };
  }

  public updateUserStatusOrRole(
    actor: PlatformUser,
    targetUserId: string,
    updates: {
      status?: AccountStatus;
      username?: string;
      name?: string;
      email?: string;
      password?: string;
      role?: 'CONTROLLER_CUSTOMER' | 'STAFF_ADMIN' | 'PUBLIC_USER' | 'NORMAL_USER';
      delegatedPermissions?: DelegatedPermissions;
      assignedRooms?: string[];
      assignedColors?: PlayerColor[];
      maxDevices?: number;
      notes?: string;
    }
  ): { user?: Omit<PlatformUser, 'passwordHash' | 'salt'>; error?: string } {
    const target = this.data.users.find((u) => u.id === targetUserId);
    if (!target) return { error: 'User not found' };

    if (target.role === 'JOMY_SUPER_ADMIN' || target.id === 'USR-JOMY-ROOT') {
      if (
        (updates.status && updates.status !== 'ACTIVE') ||
        updates.role
      ) {
        return { error: 'PROTECTED: Root JOMY Super Admin account cannot be suspended or downgraded' };
      }
      if (actor.id !== target.id) {
        return { error: 'PROTECTED: Only JOMY Super Admin can modify the root owner account' };
      }
    }

    // Prevent Staff Admin from modifying other Staff Admins, changing roles, or granting permissions to themselves
    if (actor.role === 'STAFF_ADMIN') {
      if (target.role === 'STAFF_ADMIN' && target.id !== actor.id) {
        return {
          error: 'PROTECTED: Staff Admins cannot modify or suspend other Staff Admin accounts',
        };
      }
      if (updates.role !== undefined || updates.delegatedPermissions !== undefined) {
        this.recordSecurityAlert(
          'CRITICAL',
          'PERMISSION',
          `Staff Admin ${actor.email} attempted unauthorized role/permission modification on ${target.email}`,
          actor.email
        );
        return {
          error: 'PROTECTED: Only JOMY Super Admin can assign roles or edit Staff Admin permissions',
        };
      }
    }

    if (updates.status && target.role !== 'JOMY_SUPER_ADMIN') {
      target.status = updates.status;
      if (updates.status !== 'ACTIVE') {
        this.revokeUserSessions(target.id);
      }
      if (!Array.isArray(this.data.moderationBans)) {
        this.data.moderationBans = [];
      }
      this.data.moderationBans.unshift({
        id: `MOD-${Date.now()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
        timestamp: Date.now(),
        targetUserId: target.id,
        targetEmail: target.email,
        targetName: target.name,
        action:
          updates.status === 'ACTIVE'
            ? 'ACTIVATE'
            : updates.status === 'BLOCKED'
            ? 'BLOCK'
            : updates.status === 'DEACTIVATED'
            ? 'DEACTIVATE'
            : 'SUSPEND',
        reason: updates.notes || `Account status changed to ${updates.status}`,
        status: updates.status === 'ACTIVE' ? 'LIFTED' : 'ACTIVE',
        actorEmail: actor.email,
      });
    }
    if (typeof updates.username === 'string' && updates.username.trim()) {
      target.username = updates.username.trim();
    }
    if (typeof updates.maxDevices === 'number' && updates.maxDevices >= 1) {
      target.maxDevices = updates.maxDevices;
    }
    if (typeof updates.notes === 'string') {
      target.notes = updates.notes.trim();
    }
    if (updates.name) {
      target.name = updates.name.trim();
      for (const c of this.data.controllers) {
        if (c.customerId === target.id) c.customerName = target.name;
      }
    }
    if (updates.email && updates.email.trim()) {
      const cleanEmail = updates.email.trim().toLowerCase();
      if (
        this.data.users.some((u) => u.id !== target.id && u.email.toLowerCase() === cleanEmail)
      ) {
        return { error: 'Another user with this email already exists' };
      }
      target.email = cleanEmail;
      for (const c of this.data.controllers) {
        if (c.customerId === target.id) c.customerEmail = cleanEmail;
      }
      for (const l of this.data.licenses) {
        if (l.customerId === target.id) l.customerEmail = cleanEmail;
      }
    }
    if (updates.password && updates.password.length >= 6) {
      const creds = hashPassword(updates.password);
      target.passwordHash = creds.hash;
      target.salt = creds.salt;
      this.revokeUserSessions(target.id);
    }
    if (updates.role && actor.role === 'JOMY_SUPER_ADMIN' && target.role !== 'JOMY_SUPER_ADMIN') {
      target.role = updates.role;
    }
    if (updates.delegatedPermissions && actor.role === 'JOMY_SUPER_ADMIN') {
      target.delegatedPermissions = updates.delegatedPermissions;
    }
    if (Array.isArray(updates.assignedRooms)) {
      target.assignedRooms = updates.assignedRooms.map((r) => r.trim().toUpperCase()).filter(Boolean);
    }
    if (Array.isArray(updates.assignedColors)) {
      target.assignedColors = updates.assignedColors.filter((c) => ALL_COLORS.includes(c));
    }

    this.saveToDisk();
    this.recordAudit(
      actor,
      'USER_UPDATED',
      'CUSTOMER',
      target.id,
      `Updated user ${target.email} (status=${target.status}, role=${target.role})`
    );
    const { passwordHash: _p, salt: _s, ...safeUser } = target;
    return { user: safeUser };
  }

  public resetUserPassword(
    actor: PlatformUser,
    targetUserId: string,
    newPassword: string
  ): { success: boolean; error?: string } {
    if (!newPassword || newPassword.length < 6) {
      return { success: false, error: 'New password must be at least 6 characters' };
    }
    const target = this.data.users.find((u) => u.id === targetUserId);
    if (!target) return { success: false, error: 'User not found' };
    if (target.role === 'JOMY_SUPER_ADMIN' && actor.id !== target.id) {
      return {
        success: false,
        error: 'PROTECTED: Only JOMY Super Admin can reset the root owner password',
      };
    }
    if (actor.role === 'STAFF_ADMIN' && target.role === 'STAFF_ADMIN' && actor.id !== target.id) {
      return {
        success: false,
        error: 'PROTECTED: Staff Admins cannot reset another Staff Admin password',
      };
    }

    const creds = hashPassword(newPassword);
    target.passwordHash = creds.hash;
    target.salt = creds.salt;
    this.revokeUserSessions(target.id);
    this.saveToDisk();

    this.recordAudit(
      actor,
      'USER_PASSWORD_RESET',
      'CUSTOMER',
      target.id,
      `Reset password and invalidated active sessions for ${target.email}`
    );
    return { success: true };
  }

  public assignControllerToUser(
    actor: PlatformUser,
    targetUserId: string,
    controllerId: string
  ): { controller?: ControllerInstance; error?: string } {
    const target = this.data.users.find((u) => u.id === targetUserId);
    if (!target) return { error: 'Target user not found' };
    const ctrl = this.data.controllers.find((c) => c.id === controllerId);
    if (!ctrl) return { error: 'Controller instance not found' };

    ctrl.customerId = target.id;
    ctrl.customerEmail = target.email;
    ctrl.customerName = target.name;
    ctrl.updatedAt = Date.now();

    const lic = this.data.licenses.find((l) => l.id === ctrl.licenseId);
    if (lic) {
      lic.customerId = target.id;
      lic.customerEmail = target.email;
    }

    this.saveToDisk();
    this.recordAudit(
      actor,
      'USER_CONTROLLER_ASSIGNED',
      'CONTROLLER',
      ctrl.id,
      `Assigned controller ${ctrl.id} to user ${target.email}`
    );
    return { controller: ctrl };
  }

  public assignDeviceToUser(
    actor: PlatformUser,
    targetUserId: string,
    params: {
      controllerId: string;
      deviceId: string;
      deviceName: string;
      role: 'controller' | 'receiver';
    }
  ): { controller?: ControllerInstance; error?: string } {
    const target = this.data.users.find((u) => u.id === targetUserId);
    if (!target) return { error: 'Target user not found' };
    const ctrl = this.data.controllers.find((c) => c.id === params.controllerId);
    if (!ctrl) return { error: 'Controller not found' };

    const cleanDevId = params.deviceId.trim() || `dev-${Math.random().toString(36).slice(2, 8)}`;
    const cleanDevName =
      params.deviceName.trim() ||
      (params.role === 'controller' ? 'iPhone Controller' : 'OnePlus Android');

    const existing = ctrl.authorizedDevices.find((d) => d.deviceId === cleanDevId);
    if (existing) {
      existing.deviceName = cleanDevName;
      existing.role = params.role;
      existing.status = 'AUTHORIZED';
      existing.lastSeen = Date.now();
    } else {
      ctrl.authorizedDevices.push({
        deviceId: cleanDevId,
        deviceName: cleanDevName,
        role: params.role,
        pairedAt: Date.now(),
        lastSeen: Date.now(),
        status: 'AUTHORIZED',
      });
    }

    this.saveToDisk();
    this.recordAudit(
      actor,
      'USER_DEVICE_ASSIGNED',
      'DEVICE',
      cleanDevId,
      `Assigned device ${cleanDevName} (${cleanDevId}) to ${target.email} on controller ${ctrl.id}`
    );
    return { controller: ctrl };
  }

  public assignRoomAndColorsToUser(
    actor: PlatformUser,
    targetUserId: string,
    params: {
      roomCode: string;
      colors: PlayerColor[];
      controllerId?: string;
      playerPermissions?: Partial<PerPlayerPermissions>;
    }
  ): { roomMap?: Record<PlayerColor, ColorSlotAssignment>; error?: string } {
    const target = this.data.users.find((u) => u.id === targetUserId);
    if (!target) return { error: 'Target user not found' };
    const cleanRoom = (params.roomCode || 'UXME8K').trim().toUpperCase();
    const validColors = (params.colors || []).filter((c) => ALL_COLORS.includes(c));
    if (validColors.length === 0) {
      return { error: 'Select at least one colour (RED, GREEN, YELLOW, BLUE)' };
    }

    const userCtrl =
      (params.controllerId ? this.getControllerById(params.controllerId) : undefined) ||
      this.data.controllers.find((c) => c.customerId === target.id);

    if (userCtrl) {
      userCtrl.activeRoomCode = cleanRoom;
      if (!userCtrl.allowedRooms.includes(cleanRoom)) {
        userCtrl.allowedRooms.push(cleanRoom);
      }
      userCtrl.assignedColors = validColors;
    }

    target.assignedRooms = Array.from(new Set([...(target.assignedRooms || []), cleanRoom]));
    target.assignedColors = validColors;

    const roomMap = this.getRoomColorAssignments(cleanRoom);
    for (const col of validColors) {
      roomMap[col].assignedCustomerId = target.id;
      roomMap[col].assignedCustomerEmail = target.email;
      if (userCtrl) {
        roomMap[col].assignedControllerId = userCtrl.id;
      }
      if (params.playerPermissions) {
        roomMap[col].playerPermissions = {
          ...roomMap[col].playerPermissions,
          ...params.playerPermissions,
        };
      }
      roomMap[col].updatedAt = Date.now();
    }

    this.saveToDisk();
    this.recordAudit(
      actor,
      'USER_ROOM_COLORS_ASSIGNED',
      'COLOR',
      `${cleanRoom}:${validColors.join(',')}`,
      `Assigned ${target.email} to Room ${cleanRoom} colours [${validColors.join(', ')}]`
    );
    return { roomMap };
  }

  public revokeAllUserAccess(
    actor: PlatformUser,
    targetUserId: string
  ): { success: boolean; error?: string } {
    const target = this.data.users.find((u) => u.id === targetUserId);
    if (!target) return { success: false, error: 'User not found' };
    if (target.role === 'JOMY_SUPER_ADMIN') {
      return {
        success: false,
        error: 'PROTECTED: Cannot revoke Root JOMY Super Admin authority',
      };
    }

    // 1. Suspend account & invalidate sessions
    target.status = 'SUSPENDED';
    this.revokeUserSessions(target.id);

    // 2. Suspend user's controllers and revoke paired devices
    for (const ctrl of this.data.controllers) {
      if (ctrl.customerId === target.id && ctrl.id !== 'CTRL-JOMY-MASTER') {
        ctrl.status = 'SUSPENDED';
        ctrl.authorizedDevices = [];
        const lic = this.data.licenses.find((l) => l.id === ctrl.licenseId);
        if (lic) lic.status = 'SUSPENDED';
      }
    }

    // 3. Unassign from all room colour slots
    for (const rMap of Object.values(this.data.colorAssignments)) {
      for (const col of ALL_COLORS) {
        if (rMap[col].assignedCustomerId === target.id) {
          rMap[col].assignedCustomerId = null;
          rMap[col].assignedCustomerEmail = null;
          rMap[col].assignedControllerId = null;
          rMap[col].authorizedDeviceIds = [];
        }
      }
    }

    this.saveToDisk();
    this.recordAudit(
      actor,
      'USER_ACCESS_REVOKED',
      'CUSTOMER',
      target.id,
      `Revoked all sessions, controllers, paired devices, and colour assignments for ${target.email}`
    );
    return { success: true };
  }

  public deleteUser(
    actor: PlatformUser,
    targetUserId: string
  ): { success: boolean; error?: string } {
    const idx = this.data.users.findIndex((u) => u.id === targetUserId);
    if (idx === -1) return { success: false, error: 'User not found' };
    const target = this.data.users[idx];
    if (target.role === 'JOMY_SUPER_ADMIN') {
      return { success: false, error: 'PROTECTED: Cannot delete Root JOMY Super Admin' };
    }

    this.revokeAllUserAccess(actor, targetUserId);
    this.data.users.splice(idx, 1);
    this.saveToDisk();

    this.recordAudit(
      actor,
      'USER_DELETED',
      'CUSTOMER',
      target.id,
      `Permanently deleted user account ${target.email}`
    );
    return { success: true };
  }

  public getUserActivityAndHistory(targetUserId: string) {
    const target = this.data.users.find((u) => u.id === targetUserId);
    if (!target) return null;

    const { passwordHash: _p, salt: _s, ...safeUser } = target;
    const controllers = this.data.controllers.filter((c) => c.customerId === target.id);
    const devices = controllers.flatMap((c) =>
      c.authorizedDevices.map((d) => ({ ...d, controllerId: c.id, controllerName: c.name }))
    );
    const commandHistory = controllers
      .flatMap((c) =>
        c.commandHistory.map((cmd) => ({ ...cmd, controllerId: c.id, controllerName: c.name }))
      )
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, 50);

    const assignedColorSlots: Array<{
      roomCode: string;
      color: PlayerColor;
      controllerId: string | null;
      sandboxDicePreference: SandboxDicePreference;
    }> = [];
    for (const [roomCode, rMap] of Object.entries(this.data.colorAssignments)) {
      for (const col of ALL_COLORS) {
        if (rMap[col].assignedCustomerId === target.id) {
          assignedColorSlots.push({
            roomCode,
            color: col,
            controllerId: rMap[col].assignedControllerId,
            sandboxDicePreference: rMap[col].sandboxDicePreference || 'RANDOM',
          });
        }
      }
    }

    const auditActivity = this.data.auditLogs
      .filter((a) => a.actorId === target.id || a.targetId === target.id)
      .slice(0, 50);

    return {
      user: safeUser,
      controllers,
      ownedControllers: controllers,
      devices,
      pairedDevices: devices,
      assignedColorSlots,
      colorSlots: assignedColorSlots,
      commandHistory,
      auditActivity,
      auditTrail: auditActivity,
    };
  }

  // ============================================================================
  // MULTI-CONTROLLER FACTORY (CREATE, CLONE, EDIT, SUSPEND, RESTORE, DELETE)
  // ============================================================================

  public getControllersForActor(actor: PlatformUser): ControllerInstance[] {
    this.refreshLicenseExpirations();
    if (actor.role === 'JOMY_SUPER_ADMIN' || actor.role === 'STAFF_ADMIN') {
      return this.data.controllers;
    }
    return this.data.controllers.filter((c) => c.customerId === actor.id);
  }

  public getControllerById(id: string): ControllerInstance | undefined {
    this.refreshLicenseExpirations();
    return this.data.controllers.find((c) => c.id === id);
  }

  public generateRoomCode(): string {
    const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }

  public createControllerInstance(
    actor: PlatformUser,
    params: {
      name: string;
      customerEmail: string;
      customerName: string;
      customerPassword?: string;
      licenseTier: LicenseTier;
      maxDevices?: number;
      activeRoomCode?: string;
      assignedColors?: PlayerColor[];
      allowManualDice?: boolean;
      allowDirectBoardInject?: boolean;
      strictTurnCheck?: boolean;
    }
  ): { controller?: ControllerInstance; customer?: Omit<PlatformUser, 'passwordHash' | 'salt'>; error?: string } {
    const cleanEmail = params.customerEmail.trim().toLowerCase();
    if (!cleanEmail || !params.name.trim()) {
      return { error: 'Controller name and customer email are required' };
    }

    let customer = this.data.users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (!customer) {
      const password = params.customerPassword && params.customerPassword.length >= 6
        ? params.customerPassword
        : 'Buyer#2026';
      const creds = hashPassword(password);
      customer = {
        id: `USR-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
        email: cleanEmail,
        name: params.customerName.trim() || cleanEmail.split('@')[0],
        role: 'CONTROLLER_CUSTOMER',
        passwordHash: creds.hash,
        salt: creds.salt,
        status: 'ACTIVE',
        createdAt: Date.now(),
        lastLoginAt: null,
      };
      this.data.users.push(customer);
    }

    const now = Date.now();
    const tierCfg = this.data.settings.pricing[params.licenseTier] || this.data.settings.pricing.MONTHLY;
    const expiresAt = tierCfg.durationDays ? now + tierCfg.durationDays * 86400000 : null;
    const maxDevices = params.maxDevices || tierCfg.defaultMaxDevices || 2;
    const roomCode = (params.activeRoomCode || this.generateRoomCode()).trim().toUpperCase();
    const initialColors: PlayerColor[] =
      Array.isArray(params.assignedColors) && params.assignedColors.length > 0
        ? params.assignedColors
        : ['RED', 'GREEN', 'YELLOW', 'BLUE'];

    const controllerId = `CTRL-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    const licenseId = `LIC-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

    const newController: ControllerInstance = {
      id: controllerId,
      name: params.name.trim(),
      customerId: customer.id,
      customerEmail: customer.email,
      customerName: customer.name,
      status: 'ACTIVE',
      licenseId,
      licenseTier: params.licenseTier,
      licenseExpiresAt: expiresAt,
      maxDevices,
      authorizedDevices: [],
      allowedRooms: [roomCode],
      activeRoomCode: roomCode,
      assignedColors: initialColors,
      colorDicePreferences: createDefaultColorDicePreferences(),
      settings: {
        allowManualDice: params.allowManualDice ?? true,
        allowDirectBoardInject: params.allowDirectBoardInject ?? true,
        strictTurnCheck: params.strictTurnCheck ?? false,
      },
      usageStats: {
        totalCommandsSent: 0,
        totalAcksConfirmed: 0,
        lastUsedAt: null,
      },
      commandHistory: [],
      createdAt: now,
      updatedAt: now,
    };

    const newLicense: CommercialLicense = {
      id: licenseId,
      controllerId,
      customerId: customer.id,
      customerEmail: customer.email,
      tier: params.licenseTier,
      priceUsd: tierCfg.priceUsd,
      status: 'ACTIVE',
      maxDevices,
      issuedAt: now,
      expiresAt,
      paymentVerified: true,
      notes: `Issued with controller ${controllerId}`,
    };

    // Initialize colour map for this controller's room
    const roomMap = this.getRoomColorAssignments(roomCode);
    for (const col of initialColors) {
      if (!roomMap[col].assignedControllerId) {
        roomMap[col].assignedControllerId = controllerId;
        roomMap[col].assignedCustomerId = customer.id;
        roomMap[col].assignedCustomerEmail = customer.email;
      }
    }

    this.data.controllers.unshift(newController);
    this.data.licenses.unshift(newLicense);
    this.recordAudit(
      actor,
      'CONTROLLER_CREATED',
      'CONTROLLER',
      newController.id,
      `Created controller "${newController.name}" for ${customer.email} (Tier: ${params.licenseTier}, Room: ${roomCode}, Colors: ${initialColors.join(',')})`
    );

    const { passwordHash: _p, salt: _s, ...safeCustomer } = customer;
    return { controller: newController, customer: safeCustomer };
  }

  public cloneControllerInstance(
    actor: PlatformUser,
    sourceControllerId: string,
    newName?: string,
    targetCustomerEmail?: string
  ): { controller?: ControllerInstance; error?: string } {
    const source = this.data.controllers.find((c) => c.id === sourceControllerId);
    if (!source) return { error: 'Source controller not found' };

    const res = this.createControllerInstance(actor, {
      name: newName?.trim() || `${source.name} (Clone)`,
      customerEmail: targetCustomerEmail?.trim() || source.customerEmail,
      customerName: source.customerName,
      licenseTier: source.licenseTier,
      maxDevices: source.maxDevices,
      assignedColors: [...source.assignedColors],
      allowManualDice: source.settings.allowManualDice,
      allowDirectBoardInject: source.settings.allowDirectBoardInject,
      strictTurnCheck: source.settings.strictTurnCheck,
    });

    if (res.controller) {
      this.recordAudit(
        actor,
        'CONTROLLER_CLONED',
        'CONTROLLER',
        res.controller.id,
        `Cloned from ${source.id} -> ${res.controller.id}`
      );
    }
    return { controller: res.controller, error: res.error };
  }

  public updateControllerInstance(
    actor: PlatformUser,
    controllerId: string,
    updates: {
      name?: string;
      status?: AccountStatus;
      maxDevices?: number;
      licenseTier?: LicenseTier;
      extendDays?: number;
      activeRoomCode?: string;
      assignedColors?: PlayerColor[];
      colorDicePreferences?: Partial<Record<PlayerColor, SandboxDicePreference>>;
      customerId?: string;
      settings?: Partial<ControllerInstance['settings']>;
    }
  ): { controller?: ControllerInstance; error?: string } {
    const ctrl = this.data.controllers.find((c) => c.id === controllerId);
    if (!ctrl) return { error: 'Controller not found' };

    if (ctrl.id === 'CTRL-JOMY-MASTER' && updates.status === 'SUSPENDED') {
      return { error: 'PROTECTED: Primary JOMY Master Controller cannot be suspended' };
    }

    if (actor.role === 'CONTROLLER_CUSTOMER' || actor.role === 'PUBLIC_USER') {
      if (ctrl.customerId !== actor.id) {
        this.recordSecurityAlert(
          'CRITICAL',
          'TENANT_ISOLATION',
          `User ${actor.email} attempted unauthorized modification of controller ${ctrl.id}`,
          actor.email,
          ctrl.activeRoomCode
        );
        return { error: 'FORBIDDEN: Cross-tenant access denied' };
      }
      if (updates.activeRoomCode && /^[A-Z0-9]{4,8}$/.test(updates.activeRoomCode.trim().toUpperCase())) {
        const cleanRoom = updates.activeRoomCode.trim().toUpperCase();
        ctrl.activeRoomCode = cleanRoom;
        if (!ctrl.allowedRooms.includes(cleanRoom)) {
          ctrl.allowedRooms.push(cleanRoom);
        }
      }
      if (updates.colorDicePreferences) {
        if (!ctrl.colorDicePreferences) {
          ctrl.colorDicePreferences = createDefaultColorDicePreferences();
        }
        const roomMap = this.getRoomColorAssignments(ctrl.activeRoomCode);
        for (const col of ALL_COLORS) {
          const pref = updates.colorDicePreferences[col];
          if (
            ctrl.assignedColors.includes(col) &&
            (pref === 'RANDOM' || (typeof pref === 'number' && pref >= 1 && pref <= 6))
          ) {
            ctrl.colorDicePreferences[col] = pref;
            roomMap[col].sandboxDicePreference = pref;
          }
        }
      }
      ctrl.updatedAt = Date.now();
      this.saveToDisk();
      return { controller: ctrl };
    }

    if (updates.name) ctrl.name = updates.name.trim();
    if (updates.status) {
      ctrl.status = updates.status;
      const lic = this.data.licenses.find((l) => l.id === ctrl.licenseId);
      if (lic) {
        lic.status = updates.status === 'ACTIVE' ? 'ACTIVE' : 'SUSPENDED';
      }
    }
    if (typeof updates.maxDevices === 'number' && updates.maxDevices >= 1) {
      ctrl.maxDevices = updates.maxDevices;
      const lic = this.data.licenses.find((l) => l.id === ctrl.licenseId);
      if (lic) lic.maxDevices = updates.maxDevices;
    }
    if (updates.licenseTier) {
      ctrl.licenseTier = updates.licenseTier;
      const tierCfg = this.data.settings.pricing[updates.licenseTier];
      ctrl.licenseExpiresAt = tierCfg.durationDays ? Date.now() + tierCfg.durationDays * 86400000 : null;
      const lic = this.data.licenses.find((l) => l.id === ctrl.licenseId);
      if (lic) {
        lic.tier = updates.licenseTier;
        lic.expiresAt = ctrl.licenseExpiresAt;
        lic.status = 'ACTIVE';
      }
    }
    if (typeof updates.extendDays === 'number' && updates.extendDays > 0) {
      const base = ctrl.licenseExpiresAt && ctrl.licenseExpiresAt > Date.now() ? ctrl.licenseExpiresAt : Date.now();
      ctrl.licenseExpiresAt = base + updates.extendDays * 86400000;
      const lic = this.data.licenses.find((l) => l.id === ctrl.licenseId);
      if (lic) {
        lic.expiresAt = ctrl.licenseExpiresAt;
        lic.status = 'ACTIVE';
      }
    }
    if (updates.activeRoomCode && /^[A-Z0-9]{4,8}$/.test(updates.activeRoomCode.trim().toUpperCase())) {
      const cleanRoom = updates.activeRoomCode.trim().toUpperCase();
      ctrl.activeRoomCode = cleanRoom;
      if (!ctrl.allowedRooms.includes(cleanRoom)) {
        ctrl.allowedRooms.push(cleanRoom);
      }
    }
    if (Array.isArray(updates.assignedColors)) {
      ctrl.assignedColors = updates.assignedColors;
    }
    if (updates.colorDicePreferences) {
      if (!ctrl.colorDicePreferences) {
        ctrl.colorDicePreferences = createDefaultColorDicePreferences();
      }
      const roomMap = this.getRoomColorAssignments(ctrl.activeRoomCode);
      for (const col of ALL_COLORS) {
        const pref = updates.colorDicePreferences[col];
        if (pref === 'RANDOM' || (typeof pref === 'number' && pref >= 1 && pref <= 6)) {
          ctrl.colorDicePreferences[col] = pref;
          roomMap[col].sandboxDicePreference = pref;
        }
      }
    }
    if (updates.customerId) {
      const newOwner = this.data.users.find((u) => u.id === updates.customerId);
      if (newOwner) {
        ctrl.customerId = newOwner.id;
        ctrl.customerEmail = newOwner.email;
        ctrl.customerName = newOwner.name;
      }
    }
    if (updates.settings) {
      ctrl.settings = { ...ctrl.settings, ...updates.settings };
    }

    ctrl.updatedAt = Date.now();
    this.recordAudit(
      actor,
      'CONTROLLER_UPDATED',
      'CONTROLLER',
      ctrl.id,
      `Updated controller ${ctrl.id} (status=${ctrl.status}, tier=${ctrl.licenseTier}, room=${ctrl.activeRoomCode})`
    );
    return { controller: ctrl };
  }

  public deleteControllerInstance(
    actor: PlatformUser,
    controllerId: string
  ): { success: boolean; error?: string } {
    if (controllerId === 'CTRL-JOMY-MASTER') {
      return { success: false, error: 'PROTECTED: Cannot delete Root Master Controller' };
    }
    const idx = this.data.controllers.findIndex((c) => c.id === controllerId);
    if (idx === -1) return { success: false, error: 'Controller not found' };

    const removed = this.data.controllers[idx];
    this.data.controllers.splice(idx, 1);
    this.data.licenses = this.data.licenses.filter((l) => l.controllerId !== controllerId);

    // Unbind from any colour slots
    for (const roomMap of Object.values(this.data.colorAssignments)) {
      for (const col of ALL_COLORS) {
        if (roomMap[col].assignedControllerId === controllerId) {
          roomMap[col].assignedControllerId = null;
        }
      }
    }

    this.recordAudit(
      actor,
      'CONTROLLER_DELETED',
      'CONTROLLER',
      controllerId,
      `Deleted controller "${removed.name}" (${removed.customerEmail})`
    );
    return { success: true };
  }

  // ============================================================================
  // DEVICE PAIRING & AUTHORIZATION PER CONTROLLER
  // ============================================================================

  public authorizeAndRegisterDevice(
    controllerId: string,
    device: { deviceId: string; deviceName: string; role: 'controller' | 'receiver' }
  ): { allowed: boolean; error?: string; controller?: ControllerInstance } {
    this.refreshLicenseExpirations();
    const ctrl = this.data.controllers.find((c) => c.id === controllerId);
    if (!ctrl) return { allowed: false, error: 'Controller instance not found' };
    if (ctrl.status !== 'ACTIVE') {
      return { allowed: false, error: `Controller ${ctrl.id} is suspended` };
    }
    if (ctrl.licenseExpiresAt !== null && Date.now() > ctrl.licenseExpiresAt) {
      return { allowed: false, error: `License for controller ${ctrl.id} has expired` };
    }

    const existing = ctrl.authorizedDevices.find((d) => d.deviceId === device.deviceId);
    if (existing) {
      if (existing.status === 'REVOKED') {
        return { allowed: false, error: 'This device has been revoked by the administrator' };
      }
      existing.lastSeen = Date.now();
      existing.deviceName = device.deviceName || existing.deviceName;
      this.saveToDisk();
      return { allowed: true, controller: ctrl };
    }

    const activeDevices = ctrl.authorizedDevices.filter((d) => d.status === 'AUTHORIZED');
    if (this.data.settings.enforceStrictDeviceLimits && activeDevices.length >= ctrl.maxDevices) {
      return {
        allowed: false,
        error: `Device limit reached (${ctrl.maxDevices} devices max on ${ctrl.licenseTier} license)`,
      };
    }

    ctrl.authorizedDevices.push({
      deviceId: device.deviceId,
      deviceName: device.deviceName,
      role: device.role,
      pairedAt: Date.now(),
      lastSeen: Date.now(),
      status: 'AUTHORIZED',
    });
    this.saveToDisk();
    return { allowed: true, controller: ctrl };
  }

  public revokeOrRemoveDevice(
    actor: PlatformUser,
    controllerId: string,
    deviceId: string
  ): { success: boolean; error?: string } {
    const ctrl = this.data.controllers.find((c) => c.id === controllerId);
    if (!ctrl) return { success: false, error: 'Controller not found' };
    if (
      (actor.role === 'CONTROLLER_CUSTOMER' || actor.role === 'PUBLIC_USER') &&
      ctrl.customerId !== actor.id
    ) {
      return { success: false, error: 'FORBIDDEN: Cross-tenant access denied' };
    }

    ctrl.authorizedDevices = ctrl.authorizedDevices.filter((d) => d.deviceId !== deviceId);
    this.recordAudit(
      actor,
      'DEVICE_REVOKED',
      'DEVICE',
      deviceId,
      `Removed device ${deviceId} from controller ${controllerId}`
    );
    return { success: true };
  }

  public logControllerCommand(
    controllerId: string,
    entry: Omit<ControllerCommandLog, 'id' | 'timestamp'>
  ): void {
    const ctrl = this.data.controllers.find((c) => c.id === controllerId);
    if (!ctrl) return;
    const now = Date.now();
    ctrl.usageStats.totalCommandsSent += 1;
    if (entry.ackConfirmed) {
      ctrl.usageStats.totalAcksConfirmed += 1;
    }
    ctrl.usageStats.lastUsedAt = now;
    ctrl.commandHistory.unshift({
      id: `CMD-${now}-${Math.random().toString(36).slice(2, 5)}`,
      timestamp: now,
      ...entry,
    });
    if (ctrl.commandHistory.length > 50) {
      ctrl.commandHistory.length = 50;
    }
    this.saveToDisk();
  }

  // ============================================================================
  // LICENSES, SETTINGS & AUDIT LOGS
  // ============================================================================

  public refreshLicenseExpirations(): void {
    const now = Date.now();
    let changed = false;
    for (const lic of this.data.licenses) {
      if (lic.status === 'ACTIVE' && lic.expiresAt !== null && now > lic.expiresAt) {
        lic.status = 'EXPIRED';
        changed = true;
      }
    }
    if (changed) this.saveToDisk();
  }

  public getLicenses(actor: PlatformUser): CommercialLicense[] {
    this.refreshLicenseExpirations();
    if (actor.role === 'JOMY_SUPER_ADMIN' || actor.role === 'STAFF_ADMIN') {
      return this.data.licenses;
    }
    return this.data.licenses.filter((l) => l.customerId === actor.id);
  }

  public getAuditLogs(): AuditLogEntry[] {
    return this.data.auditLogs;
  }

  public getSettings(): PlatformSettings {
    return this.data.settings;
  }

  public updateSettings(actor: PlatformUser, partial: Partial<PlatformSettings>): PlatformSettings {
    this.data.settings = { ...this.data.settings, ...partial };
    this.recordAudit(actor, 'SETTINGS_UPDATED', 'SYSTEM', 'SETTINGS', 'Updated global platform settings');
    return this.data.settings;
  }

  // ============================================================================
  // JOMY CONTROLLER COMMERCIAL PRODUCT PLANS & CUSTOMER INQUIRIES
  // ============================================================================

  public getProductPlans(): ProductPlanConfig[] {
    if (!Array.isArray(this.data.productPlans) || this.data.productPlans.length === 0) {
      this.data.productPlans = createDefaultProductPlans();
      this.saveToDisk();
    }
    return this.data.productPlans;
  }

  public updateProductPlan(
    actor: PlatformUser,
    planId: string,
    updates: Partial<
      Pick<
        ProductPlanConfig,
        | 'title'
        | 'subtitle'
        | 'durationLabel'
        | 'maxDevices'
        | 'pricingNotice'
        | 'features'
        | 'compatibilityScope'
        | 'available'
      >
    >
  ): { plan?: ProductPlanConfig; error?: string } {
    if (actor.role !== 'JOMY_SUPER_ADMIN') {
      return { error: 'Only JOMY Root Owner can modify commercial product plans' };
    }
    const plans = this.getProductPlans();
    const plan = plans.find((p) => p.id === planId);
    if (!plan) return { error: 'Product plan not found' };

    if (typeof updates.title === 'string' && updates.title.trim()) {
      plan.title = updates.title.trim();
    }
    if (typeof updates.subtitle === 'string') {
      plan.subtitle = updates.subtitle.trim();
    }
    if (typeof updates.durationLabel === 'string' && updates.durationLabel.trim()) {
      plan.durationLabel = updates.durationLabel.trim();
    }
    if (typeof updates.maxDevices === 'number' && updates.maxDevices >= 1 && updates.maxDevices <= 100) {
      plan.maxDevices = updates.maxDevices;
    }
    if (typeof updates.pricingNotice === 'string' && updates.pricingNotice.trim()) {
      plan.pricingNotice = updates.pricingNotice.trim();
    }
    if (Array.isArray(updates.features)) {
      plan.features = updates.features.map((f) => String(f).trim()).filter(Boolean);
    }
    if (typeof updates.compatibilityScope === 'string' && updates.compatibilityScope.trim()) {
      plan.compatibilityScope = updates.compatibilityScope.trim();
    }
    if (typeof updates.available === 'boolean') {
      plan.available = updates.available;
    }

    this.recordAudit(
      actor,
      'PRODUCT_PLAN_UPDATED',
      'SYSTEM',
      plan.id,
      `Updated commercial product plan "${plan.title}" (${plan.tier})`
    );
    return { plan };
  }

  public getInquiries(): ProductInquiry[] {
    if (!Array.isArray(this.data.inquiries)) {
      this.data.inquiries = [];
    }
    return this.data.inquiries;
  }

  public submitProductInquiry(input: {
    buyerName: string;
    buyerEmail: string;
    contactHandle?: string;
    organization?: string;
    requestedTier?: LicenseTier;
    requestedDevices?: number;
    useCase?: 'LUDO_MASTER_SANDBOX' | 'QA_DEVICE_TESTING' | 'AUTHORIZED_INTEGRATION';
    message?: string;
  }): { inquiry?: ProductInquiry; error?: string } {
    const cleanName = (input.buyerName || '').trim();
    const cleanEmail = (input.buyerEmail || '').trim().toLowerCase();
    if (!cleanName || !cleanEmail || !cleanEmail.includes('@')) {
      return { error: 'Valid buyer name and email address are required' };
    }

    const validTiers: LicenseTier[] = ['FREE_TRIAL', 'MONTHLY', 'YEARLY', 'LIFETIME'];
    const tier: LicenseTier =
      input.requestedTier && validTiers.includes(input.requestedTier)
        ? input.requestedTier
        : 'MONTHLY';

    const now = Date.now();
    const inquiry: ProductInquiry = {
      id: `INQ-${Math.random().toString(36).substring(2, 7).toUpperCase()}`,
      createdAt: now,
      updatedAt: now,
      buyerName: cleanName,
      buyerEmail: cleanEmail,
      contactHandle: (input.contactHandle || '').trim(),
      organization: (input.organization || '').trim(),
      requestedTier: tier,
      requestedDevices: Math.max(1, Math.min(50, Number(input.requestedDevices) || 2)),
      useCase: input.useCase || 'LUDO_MASTER_SANDBOX',
      message: (input.message || '').trim(),
      status: 'PENDING',
      paymentVerified: false,
      verificationNotes: '',
      provisionedCustomerId: null,
      provisionedControllerId: null,
      provisionedRoomCode: null,
    };

    if (!Array.isArray(this.data.inquiries)) {
      this.data.inquiries = [];
    }
    this.data.inquiries.unshift(inquiry);
    this.saveToDisk();
    return { inquiry };
  }

  public updateInquiry(
    actor: PlatformUser,
    inquiryId: string,
    updates: {
      status?: 'PENDING' | 'CONTACTED' | 'APPROVED_PROVISIONED' | 'REJECTED';
      paymentVerified?: boolean;
      verificationNotes?: string;
    }
  ): { inquiry?: ProductInquiry; error?: string } {
    const inq = this.getInquiries().find((i) => i.id === inquiryId);
    if (!inq) return { error: 'Inquiry not found' };

    if (updates.status) {
      inq.status = updates.status;
    }
    if (typeof updates.paymentVerified === 'boolean') {
      inq.paymentVerified = updates.paymentVerified;
    }
    if (typeof updates.verificationNotes === 'string') {
      inq.verificationNotes = updates.verificationNotes.trim();
    }
    inq.updatedAt = Date.now();

    this.recordAudit(
      actor,
      'INQUIRY_UPDATED',
      'INQUIRY',
      inq.id,
      `Updated inquiry ${inq.id} (${inq.buyerEmail}): status=${inq.status}, paymentVerified=${inq.paymentVerified}`
    );
    return { inquiry: inq };
  }

  public approveAndProvisionInquiry(
    actor: PlatformUser,
    inquiryId: string,
    options: {
      customerPassword?: string;
      initialPassword?: string;
      controllerName?: string;
      licenseTier?: LicenseTier;
      maxDevices?: number;
      activeRoomCode?: string;
      assignedColors?: PlayerColor[];
      paymentVerified?: boolean;
      verificationNotes?: string;
    }
  ): {
    inquiry?: ProductInquiry;
    controller?: ControllerInstance;
    customer?: Omit<PlatformUser, 'passwordHash' | 'salt'>;
    initialPassword?: string;
    error?: string;
  } {
    if (actor.role !== 'JOMY_SUPER_ADMIN') {
      return { error: 'Only JOMY Root Owner can approve inquiries and provision commercial licenses' };
    }

    const inq = this.getInquiries().find((i) => i.id === inquiryId);
    if (!inq) return { error: 'Product inquiry not found' };

    const tier: LicenseTier = options.licenseTier || inq.requestedTier || 'MONTHLY';
    const isPaidTier = tier !== 'FREE_TRIAL';
    const verified =
      typeof options.paymentVerified === 'boolean' ? options.paymentVerified : inq.paymentVerified;

    // Never allow automatic paid activation without verified payment confirmation by Root Owner
    if (isPaidTier && !verified) {
      return {
        error: `Paid license tier (${tier}) requires explicit Payment / Agreement Verification before provisioning. Check "Payment / Agreement Verified" or select FREE_TRIAL.`,
      };
    }

    const rawPass = options.customerPassword || options.initialPassword;
    const generatedPassword =
      rawPass && rawPass.trim().length >= 6
        ? rawPass.trim()
        : `Jomy#${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

    const ctrlName =
      options.controllerName && options.controllerName.trim()
        ? options.controllerName.trim()
        : `${inq.buyerName} Controller (${tier})`;

    const created = this.createControllerInstance(actor, {
      name: ctrlName,
      customerEmail: inq.buyerEmail,
      customerName: inq.buyerName,
      customerPassword: generatedPassword,
      licenseTier: tier,
      maxDevices: options.maxDevices || inq.requestedDevices || 2,
      activeRoomCode: options.activeRoomCode,
      assignedColors: options.assignedColors || ['RED', 'GREEN', 'YELLOW', 'BLUE'],
    });

    if (created.error || !created.controller || !created.customer) {
      return { error: created.error || 'Failed to provision controller from inquiry' };
    }

    // Update license paymentVerified flag accurately
    const lic = this.data.licenses.find((l) => l.id === created.controller!.licenseId);
    if (lic) {
      lic.paymentVerified = verified;
      lic.notes = options.verificationNotes || inq.verificationNotes || `Approved from Inquiry ${inq.id}`;
    }

    inq.status = 'APPROVED_PROVISIONED';
    inq.paymentVerified = verified;
    if (options.verificationNotes) {
      inq.verificationNotes = options.verificationNotes.trim();
    }
    inq.provisionedCustomerId = created.customer.id;
    inq.provisionedControllerId = created.controller.id;
    inq.provisionedRoomCode = created.controller.activeRoomCode;
    inq.updatedAt = Date.now();

    this.recordAudit(
      actor,
      'INQUIRY_APPROVED_PROVISIONED',
      'INQUIRY',
      inq.id,
      `Approved inquiry ${inq.id} for ${inq.buyerEmail} -> Provisioned Controller ${created.controller.id} (Room ${created.controller.activeRoomCode}, Tier ${tier}, PaymentVerified=${verified})`
    );

    return {
      inquiry: inq,
      controller: created.controller,
      customer: created.customer,
      initialPassword: generatedPassword,
    };
  }

  // ============================================================================
  // PERSISTENT ONLINE MULTIPLAYER MATCH STORAGE (RECONNECT & RESTART RECOVERY)
  // ============================================================================

  public getPersistedMatches(): Record<string, PersistedMatchRecord> {
    if (!this.data.persistedMatches) {
      this.data.persistedMatches = {};
    }
    return this.data.persistedMatches;
  }

  public savePersistedMatch(record: PersistedMatchRecord): void {
    if (!this.data.persistedMatches) {
      this.data.persistedMatches = {};
    }
    const cleanId = record.roomId.trim().toUpperCase();
    this.data.persistedMatches[cleanId] = {
      ...record,
      roomId: cleanId,
      updatedAt: Date.now(),
    };
    this.saveToDisk();
  }

  public deletePersistedMatch(roomId: string): void {
    if (!this.data.persistedMatches) return;
    const cleanId = roomId.trim().toUpperCase();
    if (this.data.persistedMatches[cleanId]) {
      delete this.data.persistedMatches[cleanId];
      this.saveToDisk();
    }
  }

  // ============================================================================
  // LOGIN & REGISTRATION ACTIVITY MONITORING
  // ============================================================================

  public recordLoginActivity(params: Omit<LoginActivityRecord, 'id' | 'timestamp'>): LoginActivityRecord {
    if (!Array.isArray(this.data.loginActivityLogs)) {
      this.data.loginActivityLogs = [];
    }
    const entry: LoginActivityRecord = {
      id: `LGN-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      timestamp: Date.now(),
      ...params,
    };
    this.data.loginActivityLogs.unshift(entry);
    if (this.data.loginActivityLogs.length > 500) {
      this.data.loginActivityLogs.length = 500;
    }
    this.saveToDisk();
    return entry;
  }

  public getLoginActivityLogs(): LoginActivityRecord[] {
    if (!Array.isArray(this.data.loginActivityLogs)) {
      this.data.loginActivityLogs = [];
    }
    return this.data.loginActivityLogs;
  }

  // ============================================================================
  // DAILY CLAIM REWARDS & COINS / WALLET LEDGER ENGINE
  // ============================================================================

  private activeClaimLocks: Set<string> = new Set();

  public getDailyClaimConfig(): DailyClaimConfig {
    if (!this.data.dailyClaimConfig) {
      this.data.dailyClaimConfig = {
        enabled: true,
        rewardAmount: 100,
        streakBonusAmount: 25,
        cooldownHours: 24,
        maxClaimsPerDayPerUser: 1,
        campaignStartAt: null,
        campaignEndAt: null,
        eligibleRoles: ['PUBLIC_USER', 'CONTROLLER_CUSTOMER', 'STAFF_ADMIN', 'JOMY_SUPER_ADMIN'],
        updatedAt: Date.now(),
      };
      this.saveToDisk();
    }
    return this.data.dailyClaimConfig;
  }

  public updateDailyClaimConfig(
    actor: PlatformUser,
    updates: Partial<DailyClaimConfig>
  ): { config?: DailyClaimConfig; error?: string } {
    if (actor.role !== 'JOMY_SUPER_ADMIN') {
      return { error: 'FORBIDDEN: Only JOMY Super Admin can update Daily Claim configuration' };
    }
    const cfg = this.getDailyClaimConfig();
    if (typeof updates.enabled === 'boolean') cfg.enabled = updates.enabled;
    if (typeof updates.rewardAmount === 'number' && updates.rewardAmount >= 1 && updates.rewardAmount <= 100000) {
      cfg.rewardAmount = Math.floor(updates.rewardAmount);
    }
    if (typeof updates.streakBonusAmount === 'number' && updates.streakBonusAmount >= 0 && updates.streakBonusAmount <= 50000) {
      cfg.streakBonusAmount = Math.floor(updates.streakBonusAmount);
    }
    if (typeof updates.cooldownHours === 'number' && updates.cooldownHours >= 1 && updates.cooldownHours <= 168) {
      cfg.cooldownHours = Math.floor(updates.cooldownHours);
    }
    if (updates.campaignStartAt !== undefined) cfg.campaignStartAt = updates.campaignStartAt;
    if (updates.campaignEndAt !== undefined) cfg.campaignEndAt = updates.campaignEndAt;
    if (Array.isArray(updates.eligibleRoles)) cfg.eligibleRoles = updates.eligibleRoles;
    cfg.updatedAt = Date.now();
    this.saveToDisk();
    this.recordAudit(
      actor,
      'DAILY_CLAIM_CONFIG_UPDATED',
      'REWARD',
      'DAILY_CLAIM_CONFIG',
      `Updated Daily Claim config (enabled=${cfg.enabled}, reward=${cfg.rewardAmount}, bonus=${cfg.streakBonusAmount})`
    );
    return { config: cfg };
  }

  private getUtcDateKey(ts: number = Date.now()): string {
    return new Date(ts).toISOString().slice(0, 10);
  }

  public getDailyClaimStatus(user: PlatformUser | null): {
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
  } {
    const cfg = this.getDailyClaimConfig();
    const now = Date.now();

    if (!cfg.enabled) {
      return {
        enabled: false,
        rewardAmount: cfg.rewardAmount,
        streakBonusAmount: cfg.streakBonusAmount,
        canClaimNow: false,
        claimedToday: false,
        lastClaimAt: user?.lastDailyClaimAt || null,
        nextAvailableAt: null,
        coinsBalance: user?.coinsBalance || 0,
        streak: user?.dailyClaimStreak || 0,
        reason: 'Daily Claim campaign is currently paused by administration.',
      };
    }

    if (cfg.campaignStartAt && now < cfg.campaignStartAt) {
      return {
        enabled: true,
        rewardAmount: cfg.rewardAmount,
        streakBonusAmount: cfg.streakBonusAmount,
        canClaimNow: false,
        claimedToday: false,
        lastClaimAt: user?.lastDailyClaimAt || null,
        nextAvailableAt: cfg.campaignStartAt,
        coinsBalance: user?.coinsBalance || 0,
        streak: user?.dailyClaimStreak || 0,
        reason: 'Daily Claim campaign has not started yet.',
      };
    }

    if (cfg.campaignEndAt && now > cfg.campaignEndAt) {
      return {
        enabled: true,
        rewardAmount: cfg.rewardAmount,
        streakBonusAmount: cfg.streakBonusAmount,
        canClaimNow: false,
        claimedToday: false,
        lastClaimAt: user?.lastDailyClaimAt || null,
        nextAvailableAt: null,
        coinsBalance: user?.coinsBalance || 0,
        streak: user?.dailyClaimStreak || 0,
        reason: 'Daily Claim campaign has ended.',
      };
    }

    if (!user) {
      return {
        enabled: true,
        rewardAmount: cfg.rewardAmount,
        streakBonusAmount: cfg.streakBonusAmount,
        canClaimNow: false,
        claimedToday: false,
        lastClaimAt: null,
        nextAvailableAt: null,
        coinsBalance: 0,
        streak: 0,
        reason: 'Sign in or register an account to claim your daily reward.',
      };
    }

    if (user.status !== 'ACTIVE') {
      return {
        enabled: true,
        rewardAmount: cfg.rewardAmount,
        streakBonusAmount: cfg.streakBonusAmount,
        canClaimNow: false,
        claimedToday: false,
        lastClaimAt: user.lastDailyClaimAt || null,
        nextAvailableAt: null,
        coinsBalance: user.coinsBalance || 0,
        streak: user.dailyClaimStreak || 0,
        reason: 'Only active accounts are eligible for daily claims.',
      };
    }

    const todayKey = this.getUtcDateKey(now);
    const ledger = this.getRewardLedger();
    const existingClaimToday = ledger.find(
      (entry) =>
        entry.userId === user.id &&
        entry.type === 'DAILY_CLAIM' &&
        entry.claimDateKey === todayKey &&
        entry.status === 'COMPLETED'
    );

    const cooldownMs = (cfg.cooldownHours || 24) * 3600 * 1000;
    const lastTs = user.lastDailyClaimAt || existingClaimToday?.timestamp || null;
    const withinCooldown = Boolean(lastTs && now - lastTs < cooldownMs);

    if (existingClaimToday || withinCooldown) {
      const nextUtcMidnight = new Date(`${todayKey}T00:00:00.000Z`).getTime() + 24 * 3600 * 1000;
      const nextCooldownEnd = lastTs ? lastTs + cooldownMs : nextUtcMidnight;
      const nextAvailableAt = Math.max(nextUtcMidnight, nextCooldownEnd);
      return {
        enabled: true,
        rewardAmount: cfg.rewardAmount,
        streakBonusAmount: cfg.streakBonusAmount,
        canClaimNow: false,
        claimedToday: true,
        lastClaimAt: lastTs,
        nextAvailableAt,
        coinsBalance: user.coinsBalance || 0,
        streak: user.dailyClaimStreak || 1,
        reason: 'Daily reward already claimed today. Come back tomorrow!',
      };
    }

    return {
      enabled: true,
      rewardAmount: cfg.rewardAmount,
      streakBonusAmount: cfg.streakBonusAmount,
      canClaimNow: true,
      claimedToday: false,
      lastClaimAt: lastTs,
      nextAvailableAt: now,
      coinsBalance: user.coinsBalance || 0,
      streak: user.dailyClaimStreak || 0,
      reason: 'Daily reward is ready to claim!',
    };
  }

  public claimDailyReward(actor: PlatformUser): {
    claimed: boolean;
    errorCode?: string;
    error?: string;
    entry?: RewardLedgerEntry;
    status: ReturnType<PlatformStore['getDailyClaimStatus']>;
  } {
    const targetUser = this.data.users.find((u) => u.id === actor.id);
    if (!targetUser) {
      return {
        claimed: false,
        errorCode: 'USER_NOT_FOUND',
        error: 'Account not found.',
        status: this.getDailyClaimStatus(null),
      };
    }

    if (this.activeClaimLocks.has(targetUser.id)) {
      return {
        claimed: false,
        errorCode: 'CLAIM_IN_PROGRESS',
        error: 'A daily claim request is already being processed for your account.',
        status: this.getDailyClaimStatus(targetUser),
      };
    }

    this.activeClaimLocks.add(targetUser.id);
    try {
      const statusCheck = this.getDailyClaimStatus(targetUser);
      if (!statusCheck.canClaimNow) {
        return {
          claimed: false,
          errorCode: statusCheck.claimedToday ? 'ALREADY_CLAIMED_TODAY' : 'NOT_ELIGIBLE',
          error: statusCheck.reason,
          status: statusCheck,
        };
      }

      const cfg = this.getDailyClaimConfig();
      const now = Date.now();
      const todayKey = this.getUtcDateKey(now);
      const yesterdayKey = this.getUtcDateKey(now - 24 * 3600 * 1000);
      const wasClaimedYesterday =
        targetUser.lastDailyClaimAt &&
        this.getUtcDateKey(targetUser.lastDailyClaimAt) === yesterdayKey;

      const nextStreak = wasClaimedYesterday ? (targetUser.dailyClaimStreak || 0) + 1 : 1;
      const bonus = nextStreak > 1 ? cfg.streakBonusAmount : 0;
      const totalReward = cfg.rewardAmount + bonus;
      const nextBalance = (targetUser.coinsBalance || 0) + totalReward;

      targetUser.coinsBalance = nextBalance;
      targetUser.lastDailyClaimAt = now;
      targetUser.dailyClaimStreak = nextStreak;

      const entry: RewardLedgerEntry = {
        id: `RWD-${now}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
        timestamp: now,
        userId: targetUser.id,
        userEmail: targetUser.email,
        userName: targetUser.name,
        type: 'DAILY_CLAIM',
        amount: totalReward,
        balanceAfter: nextBalance,
        claimDateKey: todayKey,
        status: 'COMPLETED',
        notes:
          bonus > 0
            ? `Daily Claim (${cfg.rewardAmount} + ${bonus} streak bonus, day ${nextStreak})`
            : `Daily Claim (${cfg.rewardAmount} coins, day ${nextStreak})`,
      };

      if (!Array.isArray(this.data.rewardLedger)) {
        this.data.rewardLedger = [];
      }
      this.data.rewardLedger.unshift(entry);
      this.saveToDisk();

      this.recordAudit(
        targetUser,
        'DAILY_REWARD_CLAIMED',
        'REWARD',
        entry.id,
        `User ${targetUser.email} claimed daily reward (+${totalReward} coins, balance=${nextBalance}, date=${todayKey})`
      );

      return {
        claimed: true,
        entry,
        status: this.getDailyClaimStatus(targetUser),
      };
    } finally {
      this.activeClaimLocks.delete(targetUser.id);
    }
  }

  public getRewardLedger(user?: PlatformUser): RewardLedgerEntry[] {
    if (!Array.isArray(this.data.rewardLedger)) {
      this.data.rewardLedger = [];
    }
    if (!user || user.role === 'JOMY_SUPER_ADMIN' || user.role === 'STAFF_ADMIN') {
      return this.data.rewardLedger;
    }
    return this.data.rewardLedger.filter((r) => r.userId === user.id);
  }

  public adjustUserWalletBalance(
    actor: PlatformUser,
    targetUserId: string,
    amountDelta: number,
    notes: string
  ): { entry?: RewardLedgerEntry; newBalance?: number; error?: string } {
    if (actor.role !== 'JOMY_SUPER_ADMIN') {
      return { error: 'FORBIDDEN: Only JOMY Super Admin can adjust user wallet balances' };
    }
    if (!Number.isFinite(amountDelta) || amountDelta === 0) {
      return { error: 'Adjustment amount must be a non-zero number' };
    }
    const target = this.data.users.find((u) => u.id === targetUserId);
    if (!target) return { error: 'Target user not found' };

    const delta = Math.trunc(amountDelta);
    const nextBalance = Math.max(0, (target.coinsBalance || 0) + delta);
    target.coinsBalance = nextBalance;
    const now = Date.now();
    const entry: RewardLedgerEntry = {
      id: `RWD-${now}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      timestamp: now,
      userId: target.id,
      userEmail: target.email,
      userName: target.name,
      type: delta > 0 ? 'ADMIN_CREDIT' : 'ADMIN_DEBIT',
      amount: delta,
      balanceAfter: nextBalance,
      claimDateKey: this.getUtcDateKey(now),
      status: 'COMPLETED',
      notes: (notes || '').trim() || `Admin wallet adjustment (${delta > 0 ? '+' : ''}${delta})`,
    };
    if (!Array.isArray(this.data.rewardLedger)) {
      this.data.rewardLedger = [];
    }
    this.data.rewardLedger.unshift(entry);
    this.saveToDisk();
    this.recordAudit(
      actor,
      'WALLET_BALANCE_ADJUSTED',
      'REWARD',
      target.id,
      `Adjusted wallet balance for ${target.email} by ${delta > 0 ? '+' : ''}${delta} (new balance: ${nextBalance})`
    );
    return { entry, newBalance: nextBalance };
  }

  // ============================================================================
  // NOTIFICATIONS & MODERATION BANS
  // ============================================================================

  public getNotifications(includeArchived: boolean = true): PlatformNotification[] {
    if (!Array.isArray(this.data.notifications)) {
      this.data.notifications = [];
    }
    if (includeArchived) return this.data.notifications;
    return this.data.notifications.filter((n) => n.status === 'ACTIVE');
  }

  public createNotification(
    actor: PlatformUser,
    params: {
      title: string;
      message: string;
      targetRole?: 'ALL' | PlatformRole;
      priority?: 'NORMAL' | 'IMPORTANT';
    }
  ): { notification?: PlatformNotification; error?: string } {
    if (actor.role !== 'JOMY_SUPER_ADMIN' && actor.role !== 'STAFF_ADMIN') {
      return { error: 'FORBIDDEN: Admin authority required' };
    }
    const title = (params.title || '').trim();
    const message = (params.message || '').trim();
    if (!title || !message) {
      return { error: 'Notification title and message are required' };
    }
    const now = Date.now();
    const notif: PlatformNotification = {
      id: `NTF-${now}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
      createdAt: now,
      updatedAt: now,
      title,
      message,
      targetRole: params.targetRole || 'ALL',
      priority: params.priority === 'IMPORTANT' ? 'IMPORTANT' : 'NORMAL',
      status: 'ACTIVE',
      createdByEmail: actor.email,
    };
    if (!Array.isArray(this.data.notifications)) {
      this.data.notifications = [];
    }
    this.data.notifications.unshift(notif);
    this.saveToDisk();
    this.recordAudit(
      actor,
      'NOTIFICATION_CREATED',
      'NOTIFICATION',
      notif.id,
      `Published notification "${notif.title}" for ${notif.targetRole}`
    );
    return { notification: notif };
  }

  public updateNotificationStatus(
    actor: PlatformUser,
    notificationId: string,
    status: 'ACTIVE' | 'ARCHIVED' | 'DELETE'
  ): { success: boolean; error?: string } {
    if (actor.role !== 'JOMY_SUPER_ADMIN' && actor.role !== 'STAFF_ADMIN') {
      return { success: false, error: 'FORBIDDEN: Admin authority required' };
    }
    if (!Array.isArray(this.data.notifications)) {
      this.data.notifications = [];
    }
    const idx = this.data.notifications.findIndex((n) => n.id === notificationId);
    if (idx === -1) return { success: false, error: 'Notification not found' };
    if (status === 'DELETE') {
      if (actor.role !== 'JOMY_SUPER_ADMIN') {
        return { success: false, error: 'Only JOMY Super Admin can permanently remove notifications' };
      }
      const [removed] = this.data.notifications.splice(idx, 1);
      this.saveToDisk();
      this.recordAudit(
        actor,
        'NOTIFICATION_DELETED',
        'NOTIFICATION',
        notificationId,
        `Deleted notification "${removed.title}"`
      );
      return { success: true };
    }
    this.data.notifications[idx].status = status;
    this.data.notifications[idx].updatedAt = Date.now();
    this.saveToDisk();
    this.recordAudit(
      actor,
      'NOTIFICATION_UPDATED',
      'NOTIFICATION',
      notificationId,
      `Set notification ${notificationId} status to ${status}`
    );
    return { success: true };
  }

  public getModerationBans(): ModerationBanEntry[] {
    if (!Array.isArray(this.data.moderationBans)) {
      this.data.moderationBans = [];
    }
    return this.data.moderationBans;
  }

  // ============================================================================
  // DATABASE BACKUP SNAPSHOTS & SAFE RESTORE
  // ============================================================================

  public getBackups(): Omit<DatabaseBackupSnapshot, 'snapshotData'>[] {
    if (!Array.isArray(this.data.backups)) {
      this.data.backups = [];
    }
    return this.data.backups.map(({ snapshotData: _s, ...meta }) => meta);
  }

  public getBackupById(backupId: string): DatabaseBackupSnapshot | undefined {
    if (!Array.isArray(this.data.backups)) return undefined;
    return this.data.backups.find((b) => b.id === backupId);
  }

  public createBackupSnapshot(
    actor: PlatformUser,
    label: string = 'Manual Snapshot',
    reason: DatabaseBackupSnapshot['reason'] = 'MANUAL_BACKUP'
  ): DatabaseBackupSnapshot {
    if (!Array.isArray(this.data.backups)) {
      this.data.backups = [];
    }
    const now = Date.now();
    const { backups: _existingBackups, ...dataWithoutBackups } = this.data;
    const snapshot: DatabaseBackupSnapshot = {
      id: `BKP-${now}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      createdAt: now,
      label: label.trim() || `Backup ${new Date(now).toISOString()}`,
      createdByEmail: actor.email,
      reason,
      recordCounts: {
        users: this.data.users.length,
        controllers: this.data.controllers.length,
        licenses: this.data.licenses.length,
        matches: Object.keys(this.data.persistedMatches || {}).length,
        rewardLedger: (this.data.rewardLedger || []).length,
        auditLogs: this.data.auditLogs.length,
      },
      snapshotData: JSON.stringify(dataWithoutBackups),
    };
    this.data.backups.unshift(snapshot);
    if (this.data.backups.length > 20) {
      this.data.backups.length = 20;
    }
    this.saveToDisk();
    this.recordAudit(
      actor,
      'DATABASE_BACKUP_CREATED',
      'DATABASE',
      snapshot.id,
      `Created database backup snapshot "${snapshot.label}" (${snapshot.reason})`
    );
    return snapshot;
  }

  public restoreBackupSnapshot(
    actor: PlatformUser,
    backupId: string
  ): { success: boolean; error?: string; restoredBackupId?: string } {
    if (actor.role !== 'JOMY_SUPER_ADMIN') {
      return { success: false, error: 'FORBIDDEN: Only JOMY Super Admin can restore database backups' };
    }
    const snap = this.getBackupById(backupId);
    if (!snap) {
      return { success: false, error: 'Backup snapshot not found' };
    }
    try {
      const parsed = JSON.parse(snap.snapshotData) as Partial<DatabaseSchema>;
      if (!parsed || !Array.isArray(parsed.users)) {
        return { success: false, error: 'Invalid backup snapshot payload' };
      }
      // Always preserve Root Owner account integrity
      const currentRoot = this.data.users.find((u) => u.id === 'USR-JOMY-ROOT');
      const existingBackups = this.data.backups || [];

      this.data = {
        ...this.data,
        ...parsed,
        backups: existingBackups,
      };

      if (currentRoot && !this.data.users.some((u) => u.id === 'USR-JOMY-ROOT')) {
        this.data.users.unshift(currentRoot);
      }

      this.saveToDisk();
      this.recordAudit(
        actor,
        'DATABASE_BACKUP_RESTORED',
        'DATABASE',
        backupId,
        `Restored database from snapshot ${backupId} ("${snap.label}")`
      );
      return { success: true, restoredBackupId: backupId };
    } catch {
      return { success: false, error: 'Failed to parse backup snapshot' };
    }
  }

  // ============================================================================
  // SAFE FILTER-WISE DATA CLEANUP ENGINE (PREVIEW, EXPORT, RE-AUTH & ARCHIVE/DELETE)
  // ============================================================================

  public previewSafeCleanup(params: {
    category: SafeCleanupCategory;
    olderThanDays?: number;
    statusFilter?: string;
    roleFilter?: string;
    searchQuery?: string;
  }): {
    category: SafeCleanupCategory;
    eligibleCount: number;
    protectedSkippedCount: number;
    sampleRecords: Array<{ id: string; label: string; detail: string; timestamp: number }>;
    exportPayload: unknown[];
    retentionNotice: string;
  } {
    const now = Date.now();
    const days = typeof params.olderThanDays === 'number' && params.olderThanDays >= 0 ? params.olderThanDays : 0;
    const cutoffTs = days > 0 ? now - days * 24 * 3600 * 1000 : now + 1000;
    const q = (params.searchQuery || '').trim().toLowerCase();
    const statusFilter = (params.statusFilter || 'ALL').toUpperCase();
    const roleFilter = (params.roleFilter || 'ALL').toUpperCase();

    const matched: Array<{ id: string; label: string; detail: string; timestamp: number; raw: unknown }> = [];
    let protectedCount = 0;

    switch (params.category) {
      case 'USERS': {
        for (const u of this.data.users) {
          if (u.id === 'USR-JOMY-ROOT' || u.role === 'JOMY_SUPER_ADMIN') {
            protectedCount++;
            continue;
          }
          // Never match ACTIVE accounts in general user cleanup unless statusFilter explicitly targets non-ACTIVE or archived/suspended
          if (statusFilter === 'ALL' && u.status === 'ACTIVE' && !u.archived) {
            protectedCount++;
            continue;
          }
          if (statusFilter !== 'ALL' && u.status !== statusFilter) continue;
          if (roleFilter !== 'ALL' && u.role !== roleFilter) continue;
          if (u.createdAt > cutoffTs) continue;
          if (q && !u.email.toLowerCase().includes(q) && !u.name.toLowerCase().includes(q) && !u.id.toLowerCase().includes(q)) {
            continue;
          }
          const { passwordHash: _p, salt: _s, ...safe } = u;
          matched.push({
            id: u.id,
            label: `${u.name} (${u.email})`,
            detail: `Role: ${u.role} · Status: ${u.status}`,
            timestamp: u.createdAt,
            raw: safe,
          });
        }
        break;
      }

      case 'INACTIVE_ACCOUNTS': {
        const inactiveCutoff = days > 0 ? cutoffTs : now - 30 * 24 * 3600 * 1000;
        for (const u of this.data.users) {
          if (u.id === 'USR-JOMY-ROOT' || u.role === 'JOMY_SUPER_ADMIN') {
            protectedCount++;
            continue;
          }
          const lastActive = u.lastLoginAt || u.createdAt;
          const isInactive = lastActive <= inactiveCutoff || u.status !== 'ACTIVE';
          if (!isInactive) {
            protectedCount++;
            continue;
          }
          if (q && !u.email.toLowerCase().includes(q) && !u.name.toLowerCase().includes(q)) continue;
          const { passwordHash: _p, salt: _s, ...safe } = u;
          matched.push({
            id: u.id,
            label: `${u.name} (${u.email})`,
            detail: `Status: ${u.status} · Last Login: ${u.lastLoginAt ? new Date(u.lastLoginAt).toISOString().slice(0, 10) : 'Never'}`,
            timestamp: lastActive,
            raw: safe,
          });
        }
        break;
      }

      case 'COMPLETED_MATCHES': {
        const matches = Object.values(this.data.persistedMatches || {});
        for (const m of matches) {
          if (m.roomId === 'UXME8K' || m.gameState.turnPhase !== 'GAME_OVER') {
            protectedCount++;
            continue;
          }
          if (m.updatedAt > cutoffTs) continue;
          if (q && !m.roomId.toLowerCase().includes(q)) continue;
          matched.push({
            id: m.roomId,
            label: `Match Room ${m.roomId}`,
            detail: `Phase: ${m.gameState.turnPhase} · Winner: ${m.gameState.winnerOrder[0] || 'N/A'}`,
            timestamp: m.updatedAt,
            raw: m,
          });
        }
        break;
      }

      case 'EXPIRED_ROOMS': {
        const matches = Object.values(this.data.persistedMatches || {});
        const staleCutoff = days > 0 ? cutoffTs : now - 24 * 3600 * 1000;
        for (const m of matches) {
          if (m.roomId === 'UXME8K') {
            protectedCount++;
            continue;
          }
          const isStaleWaiting = m.gameState.turnPhase === 'WAITING_FOR_PLAYERS' && m.updatedAt <= staleCutoff;
          if (!isStaleWaiting) {
            protectedCount++;
            continue;
          }
          if (q && !m.roomId.toLowerCase().includes(q)) continue;
          matched.push({
            id: m.roomId,
            label: `Expired Waiting Room ${m.roomId}`,
            detail: `Phase: ${m.gameState.turnPhase} · Created: ${new Date(m.createdAt).toISOString().slice(0, 10)}`,
            timestamp: m.updatedAt,
            raw: m,
          });
        }
        break;
      }

      case 'OLD_AUDIT_RECORDS': {
        // Retain financial, security, and legally required audit records under retention policy
        const PROTECTED_AUDIT_ACTIONS = new Set([
          'PLATFORM_INITIALIZED',
          'INQUIRY_APPROVED_PROVISIONED',
          'WALLET_BALANCE_ADJUSTED',
          'DAILY_REWARD_CLAIMED',
          'DATABASE_BACKUP_RESTORED',
          'SAFE_CLEANUP_EXECUTED',
        ]);
        for (const a of this.data.auditLogs) {
          if (
            PROTECTED_AUDIT_ACTIONS.has(a.action) ||
            a.targetType === 'LICENSE' ||
            a.targetType === 'REWARD' ||
            a.targetType === 'DATABASE'
          ) {
            protectedCount++;
            continue;
          }
          if (a.timestamp > cutoffTs) continue;
          if (q && !a.action.toLowerCase().includes(q) && !a.details.toLowerCase().includes(q)) continue;
          matched.push({
            id: a.id,
            label: `${a.action} (${a.targetType})`,
            detail: a.details,
            timestamp: a.timestamp,
            raw: a,
          });
        }
        break;
      }

      case 'TEST_RECORDS': {
        for (const u of this.data.users) {
          if (u.id === 'USR-JOMY-ROOT' || u.role === 'JOMY_SUPER_ADMIN') {
            protectedCount++;
            continue;
          }
          const isTestUser =
            u.email.includes('@test.io') ||
            u.email.includes('qa.') ||
            u.email.includes('temp.') ||
            u.email.includes('player.') ||
            (q && (u.email.toLowerCase().includes(q) || u.name.toLowerCase().includes(q)));
          if (!isTestUser) continue;
          if (u.createdAt > cutoffTs) continue;
          const { passwordHash: _p, salt: _s, ...safe } = u;
          matched.push({
            id: u.id,
            label: `Test User: ${u.name} (${u.email})`,
            detail: `Role: ${u.role} · Status: ${u.status}`,
            timestamp: u.createdAt,
            raw: safe,
          });
        }
        break;
      }

      case 'NOTIFICATIONS': {
        for (const n of this.data.notifications || []) {
          if (statusFilter !== 'ALL' && n.status !== statusFilter) continue;
          if (n.createdAt > cutoffTs) continue;
          if (q && !n.title.toLowerCase().includes(q) && !n.message.toLowerCase().includes(q)) continue;
          matched.push({
            id: n.id,
            label: n.title,
            detail: `Target: ${n.targetRole} · Status: ${n.status}`,
            timestamp: n.createdAt,
            raw: n,
          });
        }
        break;
      }

      case 'REWARD_HISTORY': {
        // Financial ledger retention: only archived or explicitly filtered old reward history records
        for (const r of this.data.rewardLedger || []) {
          if (r.type === 'ADMIN_CREDIT' || r.type === 'ADMIN_DEBIT') {
            protectedCount++;
            continue;
          }
          if (statusFilter !== 'ALL' && r.status !== statusFilter) continue;
          if (r.timestamp > cutoffTs) continue;
          if (q && !r.userEmail.toLowerCase().includes(q) && !r.notes.toLowerCase().includes(q)) continue;
          matched.push({
            id: r.id,
            label: `${r.userEmail} (+${r.amount} coins)`,
            detail: `${r.notes} · Status: ${r.status}`,
            timestamp: r.timestamp,
            raw: r,
          });
        }
        break;
      }
    }

    return {
      category: params.category,
      eligibleCount: matched.length,
      protectedSkippedCount: protectedCount,
      sampleRecords: matched.slice(0, 15).map(({ raw: _r, ...meta }) => meta),
      exportPayload: matched.map((m) => m.raw),
      retentionNotice:
        'Root Owner (USR-JOMY-ROOT), active live matches, and legally/financially required security & license audit records are permanently protected from accidental deletion.',
    };
  }

  public executeSafeCleanup(
    actor: PlatformUser,
    params: {
      category: SafeCleanupCategory;
      olderThanDays?: number;
      statusFilter?: string;
      roleFilter?: string;
      searchQuery?: string;
      mode: 'ARCHIVE' | 'DELETE';
      confirmationText: string;
      adminPassword: string;
    }
  ): {
    success: boolean;
    error?: string;
    affectedCount?: number;
    mode?: 'ARCHIVE' | 'DELETE';
    backupId?: string;
  } {
    if (actor.role !== 'JOMY_SUPER_ADMIN') {
      return {
        success: false,
        error: 'FORBIDDEN: Only JOMY Super Admin can execute database cleanup operations.',
      };
    }

    if ((params.confirmationText || '').trim().toUpperCase() !== 'CONFIRM CLEANUP') {
      return {
        success: false,
        error: 'Typed confirmation "CONFIRM CLEANUP" is required before executing cleanup.',
      };
    }

    const authCheck = this.authenticate(actor.email, params.adminPassword || '');
    if (authCheck.error) {
      return {
        success: false,
        error: 'Super Admin password re-authentication failed.',
      };
    }

    const preview = this.previewSafeCleanup(params);
    if (preview.eligibleCount === 0) {
      return {
        success: true,
        affectedCount: 0,
        mode: params.mode,
      };
    }

    // Automatically create a pre-cleanup backup snapshot before touching any record
    const preBackup = this.createBackupSnapshot(
      actor,
      `Pre-Cleanup Auto Snapshot (${params.category} · ${params.mode})`,
      'PRE_CLEANUP_AUTO'
    );

    const targetIds = new Set(
      (preview.exportPayload as Array<{ id?: string; roomId?: string }>).map(
        (item) => item.id || item.roomId || ''
      )
    );

    let affectedCount = 0;

    switch (params.category) {
      case 'USERS':
      case 'INACTIVE_ACCOUNTS':
      case 'TEST_RECORDS': {
        if (params.mode === 'ARCHIVE') {
          for (const u of this.data.users) {
            if (u.id === 'USR-JOMY-ROOT' || u.role === 'JOMY_SUPER_ADMIN') continue;
            if (targetIds.has(u.id)) {
              u.status = 'ARCHIVED';
              u.archived = true;
              this.revokeUserSessions(u.id);
              affectedCount++;
            }
          }
        } else {
          const before = this.data.users.length;
          this.data.users = this.data.users.filter(
            (u) => u.id === 'USR-JOMY-ROOT' || u.role === 'JOMY_SUPER_ADMIN' || !targetIds.has(u.id)
          );
          affectedCount = before - this.data.users.length;
        }
        break;
      }

      case 'COMPLETED_MATCHES':
      case 'EXPIRED_ROOMS': {
        if (this.data.persistedMatches) {
          for (const roomId of Object.keys(this.data.persistedMatches)) {
            if (roomId === 'UXME8K') continue;
            if (targetIds.has(roomId)) {
              delete this.data.persistedMatches[roomId];
              affectedCount++;
            }
          }
        }
        break;
      }

      case 'OLD_AUDIT_RECORDS': {
        const before = this.data.auditLogs.length;
        this.data.auditLogs = this.data.auditLogs.filter((a) => !targetIds.has(a.id));
        affectedCount = before - this.data.auditLogs.length;
        break;
      }

      case 'NOTIFICATIONS': {
        if (!Array.isArray(this.data.notifications)) this.data.notifications = [];
        if (params.mode === 'ARCHIVE') {
          for (const n of this.data.notifications) {
            if (targetIds.has(n.id)) {
              n.status = 'ARCHIVED';
              affectedCount++;
            }
          }
        } else {
          const before = this.data.notifications.length;
          this.data.notifications = this.data.notifications.filter((n) => !targetIds.has(n.id));
          affectedCount = before - this.data.notifications.length;
        }
        break;
      }

      case 'REWARD_HISTORY': {
        if (!Array.isArray(this.data.rewardLedger)) this.data.rewardLedger = [];
        // Always archive reward history to preserve financial audit trail
        for (const r of this.data.rewardLedger) {
          if (targetIds.has(r.id)) {
            r.status = 'ARCHIVED';
            affectedCount++;
          }
        }
        break;
      }
    }

    this.saveToDisk();
    this.recordAudit(
      actor,
      'SAFE_CLEANUP_EXECUTED',
      'DATABASE',
      params.category,
      `Executed safe ${params.mode} cleanup on ${params.category}: ${affectedCount} records processed (Backup: ${preBackup.id})`
    );

    return {
      success: true,
      affectedCount,
      mode: params.mode,
      backupId: preBackup.id,
    };
  }
}

export const platformStore = new PlatformStore();
