/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * JOMY SUPER ADMIN — CENTRAL COMMAND, FOUR-COLOUR MANAGEMENT & MULTI-CONTROLLER FACTORY (/jomy-admin)
 * Server-enforced RBAC. Manages all customers, staff, controller instances, licenses,
 * 4-colour assignments (RED, GREEN, YELLOW, BLUE), per-player permissions, devices,
 * live Ludo rooms, security alerts, and immutable audit logs.
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { ControllerWorkspace } from './ControllerWorkspace';
import { DiceFace } from './DiceFace';
import { DiceValue } from '../types/controller';
import {
  ShieldAlert,
  ShieldCheck,
  Plus,
  Copy,
  Trash2,
  Power,
  Users,
  Cpu,
  Activity,
  RefreshCw,
  LogOut,
  Search,
  Lock,
  Sliders,
  Gamepad2,
  FileText,
  Palette,
  AlertTriangle,
  CheckCircle2,
  Wifi,
  Settings,
  Dices,
  Eye,
  EyeOff,
  KeyRound,
  UserCheck,
} from 'lucide-react';

const ADMIN_TOKEN_KEY = 'ludo_jomy_super_admin_token';

type PlayerColor = 'RED' | 'GREEN' | 'YELLOW' | 'BLUE';
const ALL_COLORS: PlayerColor[] = ['RED', 'GREEN', 'YELLOW', 'BLUE'];

type ColorAssignmentPolicy =
  | 'ONE_CONTROLLER_PER_COLOR'
  | 'SEPARATE_CONTROLLER_PER_PLAYER'
  | 'CUSTOMER_MULTI_COLOR'
  | 'ADMIN_MANAGED_REASSIGNMENT';

interface PerPlayerPermissions {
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

interface ColorCommandRecord {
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

interface ColorSlotAssignment {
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
  sandboxDicePreference?: 'RANDOM' | 1 | 2 | 3 | 4 | 5 | 6;
  playerPermissions: PerPlayerPermissions;
  commandHistory: ColorCommandRecord[];
  updatedAt: number;
}

interface SecurityAlertEntry {
  id: string;
  timestamp: number;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  category: string;
  message: string;
  actorOrDevice: string;
  roomCode?: string;
}

interface DelegatedPermissions {
  canManageCustomers: boolean;
  canManageControllers: boolean;
  canManageLicenses: boolean;
  canManageRooms?: boolean;
  canManageColors?: boolean;
  canViewReports?: boolean;
  canViewAuditLogs: boolean;
}

interface AdminOverviewData {
  actorRole?: 'JOMY_SUPER_ADMIN' | 'STAFF_ADMIN';
  actorPermissions?: DelegatedPermissions;
  metrics: {
    totalPublicUsers?: number;
    totalCustomers: number;
    totalStaff: number;
    totalControllers: number;
    activeControllers: number;
    suspendedControllers: number;
    activeLicenses: number;
    expiredOrSuspendedLicenses: number;
    totalAuthorizedDevices: number;
    onlineDevices: number;
    offlineDevices: number;
    activeGameRooms: number;
    activePairingRooms: number;
    pendingApprovals: number;
  };
  users: Array<{
    id: string;
    username?: string;
    displayName?: string;
    email: string;
    name: string;
    role: 'JOMY_SUPER_ADMIN' | 'STAFF_ADMIN' | 'CONTROLLER_CUSTOMER' | 'PUBLIC_USER' | 'NORMAL_USER';
    status: 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED' | 'BLOCKED' | 'ARCHIVED';
    coinsBalance?: number;
    dailyClaimStreak?: number;
    lastDailyClaimAt?: number | null;
    delegatedPermissions?: DelegatedPermissions;
    maxDevices?: number;
    licenseExpiryAt?: number | null;
    notes?: string;
    assignedRooms?: string[];
    assignedColors?: Record<string, PlayerColor[]>;
    createdAt: number;
    lastLoginAt: number | null;
  }>;
  controllers: Array<{
    id: string;
    name: string;
    customerId: string;
    customerEmail: string;
    customerName: string;
    status: 'ACTIVE' | 'SUSPENDED';
    licenseId: string;
    licenseTier: 'FREE_TRIAL' | 'MONTHLY' | 'YEARLY' | 'LIFETIME';
    licenseExpiresAt: number | null;
    maxDevices: number;
    authorizedDevices: Array<{
      deviceId: string;
      deviceName: string;
      role: string;
      lastSeen: number;
    }>;
    activeRoomCode: string;
    assignedColors: PlayerColor[];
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
  }>;
  activeMatches: Array<{
    roomId: string;
    isPublic: boolean;
    turnPhase: string;
    playerCount: number;
    connectedCount: number;
    players: Array<{
      color: PlayerColor;
      name: string;
      isAI: boolean;
      isConnected: boolean;
      finishedCount: number;
      sessionId: string | null;
    }>;
    activeColorIndex?: number;
    activeTurnColor?: PlayerColor | null;
    currentDice: number | null;
    lastRolledDice?: number | null;
    lastEvent?: {
      id: string;
      timestamp: number;
      playerColor: PlayerColor;
      playerName: string;
      diceValue: number;
      description: string;
    } | null;
    validTokenIds?: number[];
    queuedControllerDice: number | null;
  }>;
  activePairingRooms: Array<{
    code: string;
    controllerConnected: boolean;
    receiverConnected: boolean;
    controllerDevice: string | null;
    receiverDevice: string | null;
    lastDice: number | null;
  }>;
  colorAssignments: Record<string, Record<PlayerColor, ColorSlotAssignment>>;
  colorPolicy: ColorAssignmentPolicy;
  recentCommands: Array<{
    id: string;
    timestamp: number;
    roomCode: string;
    diceValue: number;
    mode: 'MANUAL' | 'RANDOM';
    appliedToBoard: boolean;
    ackConfirmed: boolean;
    statusMessage: string;
    targetColor?: PlayerColor;
    controllerId: string;
    controllerName: string;
    customerEmail: string;
  }>;
  inquiries?: Array<{
    id: string;
    createdAt: number;
    updatedAt: number;
    buyerName: string;
    buyerEmail: string;
    contactHandle: string;
    organization: string;
    requestedTier: 'FREE_TRIAL' | 'MONTHLY' | 'YEARLY' | 'LIFETIME';
    requestedDevices: number;
    useCase: string;
    message: string;
    status: 'PENDING' | 'CONTACTED' | 'APPROVED_PROVISIONED' | 'REJECTED';
    paymentVerified: boolean;
    verificationNotes: string;
    provisionedCustomerId: string | null;
    provisionedControllerId: string | null;
    provisionedRoomCode: string | null;
  }>;
  productPlans?: Array<{
    id: string;
    tier: 'FREE_TRIAL' | 'MONTHLY' | 'YEARLY' | 'LIFETIME';
    title: string;
    subtitle: string;
    durationLabel: string;
    maxDevices: number;
    pricingNotice: string;
    features: string[];
    compatibilityScope: string;
    available: boolean;
  }>;
  securityAlerts: SecurityAlertEntry[];
  auditLogs: Array<{
    id: string;
    timestamp: number;
    actorEmail: string;
    actorRole: string;
    action: string;
    targetType: string;
    targetId: string;
    details: string;
  }>;
  loginActivityLogs?: Array<{
    id: string;
    timestamp: number;
    userId: string | null;
    email: string;
    role: string;
    eventType: 'LOGIN_SUCCESS' | 'LOGIN_FAILED' | 'REGISTRATION';
    ipAddress: string;
    reason: string;
  }>;
  dailyClaimConfig?: {
    enabled: boolean;
    rewardAmount: number;
    streakBonusAmount: number;
    cooldownHours: number;
    maxClaimsPerDayPerUser: number;
    campaignStartAt: number | null;
    campaignEndAt: number | null;
    eligibleRoles: string[];
    updatedAt: number;
  };
  rewardLedger?: Array<{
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
  }>;
  notifications?: Array<{
    id: string;
    createdAt: number;
    updatedAt: number;
    title: string;
    message: string;
    targetRole: string;
    priority: 'NORMAL' | 'IMPORTANT';
    status: 'ACTIVE' | 'ARCHIVED';
    createdByEmail: string;
  }>;
  moderationBans?: Array<{
    id: string;
    timestamp: number;
    targetUserId: string;
    targetEmail: string;
    targetName: string;
    action: 'SUSPEND' | 'BLOCK' | 'DEACTIVATE' | 'ACTIVATE' | 'UNBLOCK';
    reason: string;
    status: 'ACTIVE' | 'LIFTED';
    actorEmail: string;
  }>;
  backups?: Array<{
    id: string;
    createdAt: number;
    label: string;
    createdByEmail: string;
    reason: string;
    recordCounts: {
      users: number;
      controllers: number;
      licenses: number;
      matches: number;
      rewardLedger: number;
      auditLogs: number;
    };
  }>;
  settings?: {
    allowPublicRegistration: boolean;
    defaultTrialDays: number;
    maintenanceMode: boolean;
    requireReauthForDestructive: boolean;
    colorAssignmentPolicy: ColorAssignmentPolicy;
  };
}

type AdminSidebarTab =
  | 'PERSONAL_ACCOUNT'
  | 'COMMAND'
  | 'CUSTOMERS'
  | 'LOGIN_ACTIVITY'
  | 'ROLES_PERMISSIONS'
  | 'STAFF_MANAGEMENT'
  | 'GAME_MANAGEMENT'
  | 'ROOMS'
  | 'PRIVATE_ROOMS'
  | 'PUBLIC_MATCHMAKING'
  | 'DICE_CONTROL'
  | 'DAILY_CLAIMS'
  | 'WALLET_LEDGER'
  | 'REPORTS_ANALYTICS'
  | 'NOTIFICATIONS'
  | 'MODERATION_BANS'
  | 'AUDIT'
  | 'DATABASE_MANAGEMENT'
  | 'BACKUP_RESTORE'
  | 'SYSTEM_SETTINGS'
  | 'COLORS'
  | 'FACTORY'
  | 'MASTER_DECK'
  | 'INQUIRIES';

const COLOR_HEADER_STYLES: Record<PlayerColor, string> = {
  RED: 'bg-red-600/20 border-red-500/50 text-red-300',
  GREEN: 'bg-green-600/20 border-green-500/50 text-green-300',
  YELLOW: 'bg-yellow-500/20 border-yellow-400/50 text-yellow-200',
  BLUE: 'bg-blue-600/20 border-blue-500/50 text-blue-300',
};

const COLOR_PILL_STYLES: Record<PlayerColor, string> = {
  RED: 'bg-red-600 text-white',
  GREEN: 'bg-green-600 text-white',
  YELLOW: 'bg-yellow-400 text-black',
  BLUE: 'bg-blue-600 text-white',
};

const PERMISSION_LABELS: Array<{ key: keyof PerPlayerPermissions; label: string }> = [
  { key: 'canJoinRoom', label: 'Join Room' },
  { key: 'canLeaveRoom', label: 'Leave Room' },
  { key: 'canSelectColor', label: 'Select Colour' },
  { key: 'canRollDice', label: 'Roll Dice' },
  { key: 'canMoveTokens', label: 'Move Tokens' },
  { key: 'canConnectController', label: 'Connect Controller' },
  { key: 'canReconnectDevice', label: 'Reconnect Device' },
  { key: 'canViewGameState', label: 'View Game State' },
  { key: 'canInvitePlayers', label: 'Invite Players' },
];

export interface JomySuperAdminPortalProps {
  portalMode?: 'SUPER_ADMIN' | 'STAFF_ADMIN';
  onNavigateToUserPortal?: () => void;
  onNavigateToSuperAdmin?: () => void;
  onNavigateToStaffAdmin?: () => void;
}

export const JomySuperAdminPortal: React.FC<JomySuperAdminPortalProps> = ({
  portalMode = 'SUPER_ADMIN',
  onNavigateToUserPortal,
  onNavigateToSuperAdmin,
  onNavigateToStaffAdmin,
}) => {
  const [token, setToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem(ADMIN_TOKEN_KEY);
    } catch {
      return null;
    }
  });
  const [adminUser, setAdminUser] = useState<{
    id: string;
    email: string;
    personalEmail?: string;
    username?: string;
    name: string;
    role: string;
    personalPinEnabled?: boolean;
  } | null>(null);
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [wsLiveConnected, setWsLiveConnected] = useState<boolean>(false);

  const [activeTab, setActiveTab] = useState<AdminSidebarTab>('DICE_CONTROL');
  const [sidebarSearch, setSidebarSearch] = useState<string>('');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState<boolean>(false);
  const [userRoleFilter, setUserRoleFilter] = useState<string>('ALL');
  const [userStatusFilter, setUserStatusFilter] = useState<string>('ALL');
  const [loginEventFilter, setLoginEventFilter] = useState<string>('ALL');
  const [auditSearchFilter, setAuditSearchFilter] = useState<string>('');

  // Daily Claims & Wallet state
  const [dcEnabled, setDcEnabled] = useState<boolean>(true);
  const [dcRewardAmount, setDcRewardAmount] = useState<number>(100);
  const [dcStreakBonus, setDcStreakBonus] = useState<number>(25);
  const [dcCooldownHours, setDcCooldownHours] = useState<number>(24);
  const [dcCampaignStart, setDcCampaignStart] = useState<string>('');
  const [dcCampaignEnd, setDcCampaignEnd] = useState<string>('');
  const [dcFeedback, setDcFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [walletUserId, setWalletUserId] = useState<string>('');
  const [walletAmountDelta, setWalletAmountDelta] = useState<number>(100);
  const [walletNotes, setWalletNotes] = useState<string>('Admin reward credit');
  const [walletFeedback, setWalletFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Notifications state
  const [notifTitle, setNotifTitle] = useState<string>('');
  const [notifMessage, setNotifMessage] = useState<string>('');
  const [notifTargetRole, setNotifTargetRole] = useState<string>('ALL');
  const [notifPriority, setNotifPriority] = useState<'NORMAL' | 'IMPORTANT'>('NORMAL');
  const [notifFeedback, setNotifFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Safe Filter-Wise Database Cleanup state
  const [cleanupCategory, setCleanupCategory] = useState<
    | 'USERS'
    | 'INACTIVE_ACCOUNTS'
    | 'COMPLETED_MATCHES'
    | 'EXPIRED_ROOMS'
    | 'OLD_AUDIT_RECORDS'
    | 'TEST_RECORDS'
    | 'NOTIFICATIONS'
    | 'REWARD_HISTORY'
  >('COMPLETED_MATCHES');
  const [cleanupOlderDays, setCleanupOlderDays] = useState<number>(0);
  const [cleanupStatusFilter, setCleanupStatusFilter] = useState<string>('ALL');
  const [cleanupRoleFilter, setCleanupRoleFilter] = useState<string>('ALL');
  const [cleanupSearch, setCleanupSearch] = useState<string>('');
  const [cleanupMode, setCleanupMode] = useState<'ARCHIVE' | 'DELETE'>('ARCHIVE');
  const [cleanupPreviewData, setCleanupPreviewData] = useState<{
    category: string;
    matchedCount: number;
    protectedSkippedCount: number;
    sampleRecords: Array<{ id: string; label: string; sublabel: string; createdAt: number }>;
    retentionNotice: string;
  } | null>(null);
  const [cleanupConfirmText, setCleanupConfirmText] = useState<string>('');
  const [cleanupAdminPass, setCleanupAdminPass] = useState<string>('');
  const [cleanupFeedback, setCleanupFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Backup & Restore state
  const [backupLabel, setBackupLabel] = useState<string>('Pre-Release Snapshot');
  const [restoreBackupId, setRestoreBackupId] = useState<string | null>(null);
  const [restoreAdminPass, setRestoreAdminPass] = useState<string>('');
  const [backupFeedback, setBackupFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // System Settings feedback
  const [settingsFeedback, setSettingsFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [selectedDiceColor, setSelectedDiceColor] = useState<PlayerColor>('RED');
  const [diceControlFeedback, setDiceControlFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [diceControlBusy, setDiceControlBusy] = useState<boolean>(false);
  const [inquiryFeedback, setInquiryFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Personal Admin Login states (never hardcode admin credentials in client bundle)
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showAdminPass, setShowAdminPass] = useState<boolean>(false);
  const [pinStepRequired, setPinStepRequired] = useState<boolean>(false);
  const [adminSecurityPin, setAdminSecurityPin] = useState<string>('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  // Personal Admin Account & Credentials Settings state
  const [personalName, setPersonalName] = useState<string>('');
  const [personalUsername, setPersonalUsername] = useState<string>('');
  const [personalEmailInput, setPersonalEmailInput] = useState<string>('');
  const [personalCurrentPass, setPersonalCurrentPass] = useState<string>('');
  const [personalNewPass, setPersonalNewPass] = useState<string>('');
  const [personalEnablePin, setPersonalEnablePin] = useState<boolean>(false);
  const [personalNewPin, setPersonalNewPin] = useState<string>('');
  const [personalBusy, setPersonalBusy] = useState<boolean>(false);
  const [personalFeedback, setPersonalFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [adminLoginHistory, setAdminLoginHistory] = useState<
    Array<{
      id: string;
      timestamp: number;
      email: string;
      eventType: string;
      ipAddress: string;
      reason: string;
    }>
  >([]);

  // Central Command unified search & colour filter
  const [globalSearch, setGlobalSearch] = useState<string>('');
  const [colorFilter, setColorFilter] = useState<'ALL' | PlayerColor>('ALL');

  // 4-Colour Management Room Selector & Feedback
  const [selectedColorRoom, setSelectedColorRoom] = useState<string>('UXME8K');
  const [customRoomInput, setCustomRoomInput] = useState<string>('');
  const [colorStatusBanner, setColorStatusBanner] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Factory Search & Create Controller Form
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [newCtrlName, setNewCtrlName] = useState<string>('');
  const [newCustEmail, setNewCustEmail] = useState<string>('');
  const [newCustName, setNewCustName] = useState<string>('');
  const [newCustPass, setNewCustPass] = useState<string>('');
  const [newLicenseTier, setNewLicenseTier] = useState<
    'FREE_TRIAL' | 'MONTHLY' | 'YEARLY' | 'LIFETIME'
  >('MONTHLY');
  const [newMaxDevices, setNewMaxDevices] = useState<number>(2);
  const [newRoomCode, setNewRoomCode] = useState<string>('');
  const [newAssignedColors, setNewAssignedColors] = useState<PlayerColor[]>([
    'RED',
    'GREEN',
    'YELLOW',
    'BLUE',
  ]);
  const [factoryFeedback, setFactoryFeedback] = useState<string | null>(null);

  // Destructive delete re-auth modal state
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [confirmPassInput, setConfirmPassInput] = useState<string>('');
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // New Customer/Staff/Public User form state & Complete JOMY Owner User Management state
  const [usrUsername, setUsrUsername] = useState<string>('');
  const [usrEmail, setUsrEmail] = useState<string>('');
  const [usrName, setUsrName] = useState<string>('');
  const [usrPassword, setUsrPassword] = useState<string>('');
  const [usrRole, setUsrRole] = useState<'CONTROLLER_CUSTOMER' | 'STAFF_ADMIN' | 'PUBLIC_USER'>(
    'CONTROLLER_CUSTOMER'
  );
  const [usrDelegatedPerms, setUsrDelegatedPerms] = useState<DelegatedPermissions>({
    canManageCustomers: true,
    canManageControllers: true,
    canManageLicenses: false,
    canManageRooms: true,
    canManageColors: false,
    canViewReports: true,
    canViewAuditLogs: true,
  });
  const [usrMaxDevices, setUsrMaxDevices] = useState<number>(2);
  const [usrNotes, setUsrNotes] = useState<string>('');
  const [usrFeedback, setUsrFeedback] = useState<string | null>(null);
  const [userSearchQuery, setUserSearchQuery] = useState<string>('');

  // Selected user for Complete JOMY Owner User Management modal/drawer
  const [managedUserId, setManagedUserId] = useState<string | null>(null);
  const [userActivityData, setUserActivityData] = useState<{
    ownedControllers: Array<{ id: string; name: string; activeRoomCode: string; status: string; assignedColors: PlayerColor[] }>;
    pairedDevices: Array<{ controllerId: string; deviceId: string; deviceName: string; role: string; lastSeen: number }>;
    colorSlots: Array<{ roomCode: string; color: PlayerColor; controllerId: string | null; sandboxDicePreference?: string | number }>;
    commandHistory: Array<{ id: string; timestamp: number; roomCode: string; diceValue: number; targetColor?: string; statusMessage: string }>;
    auditTrail: Array<{ id: string; timestamp: number; action: string; details: string; actorEmail: string }>;
    loginHistory?: Array<{ id: string; timestamp: number; eventType: string; ipAddress: string; reason: string }>;
    matchHistory?: Array<{ id: string; roomId: string; mode: string; assignedColor: string; turnPhase: string; myRank: number | null; updatedAt: number }>;
    rewardHistory?: Array<{ id: string; timestamp: number; type: string; amount: number; balanceAfter: number; notes: string }>;
  } | null>(null);

  // User Management sub-form states inside the JOMY Owner User Management drawer
  const [editUsrName, setEditUsrName] = useState<string>('');
  const [editUsrUsername, setEditUsrUsername] = useState<string>('');
  const [editUsrEmail, setEditUsrEmail] = useState<string>('');
  const [editUsrRole, setEditUsrRole] = useState<
    'CONTROLLER_CUSTOMER' | 'STAFF_ADMIN' | 'PUBLIC_USER'
  >('CONTROLLER_CUSTOMER');
  const [editUsrDelegatedPerms, setEditUsrDelegatedPerms] = useState<DelegatedPermissions>({
    canManageCustomers: true,
    canManageControllers: true,
    canManageLicenses: false,
    canManageRooms: true,
    canManageColors: false,
    canViewReports: true,
    canViewAuditLogs: true,
  });
  const [editUsrMaxDevices, setEditUsrMaxDevices] = useState<number>(2);
  const [editUsrNotes, setEditUsrNotes] = useState<string>('');
  const [resetPassNew, setResetPassNew] = useState<string>('');
  const [resetPassRootConfirm, setResetPassRootConfirm] = useState<string>('');
  const [assignCtrlId, setAssignCtrlId] = useState<string>('');
  const [assignDevCtrlId, setAssignDevCtrlId] = useState<string>('');
  const [assignDevId, setAssignDevId] = useState<string>('');
  const [assignDevName, setAssignDevName] = useState<string>('OnePlus Android Receiver');
  const [assignDevRole, setAssignDevRole] = useState<'controller' | 'receiver'>('receiver');
  const [assignRoomCode, setAssignRoomCode] = useState<string>('UXME8K');
  const [assignRoomColors, setAssignRoomColors] = useState<PlayerColor[]>(['RED']);
  const [assignRoomCtrlId, setAssignRoomCtrlId] = useState<string>('');
  const [destructiveRootPass, setDestructiveRootPass] = useState<string>('');
  const [userDrawerFeedback, setUserDrawerFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const portalWsRef = useRef<WebSocket | null>(null);

  const fetchOverview = useCallback(async (activeToken: string) => {
    try {
      const meRes = await fetch('/api/admin/auth/me', {
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      if (!meRes.ok) {
        setToken(null);
        setAdminUser(null);
        localStorage.removeItem(ADMIN_TOKEN_KEY);
        return;
      }
      const meData = await meRes.json();
      if (
        meData.user?.role !== 'JOMY_SUPER_ADMIN' &&
        meData.user?.role !== 'STAFF_ADMIN'
      ) {
        setToken(null);
        setAdminUser(null);
        localStorage.removeItem(ADMIN_TOKEN_KEY);
        return;
      }
      setAdminUser(meData.user);
      setPersonalName((prev) => prev || meData.user.name || '');
      setPersonalUsername((prev) => prev || meData.user.username || '');
      setPersonalEmailInput((prev) => prev || meData.user.personalEmail || '');
      setPersonalEnablePin(Boolean(meData.user.personalPinEnabled));
      if (Array.isArray(meData.loginHistory)) {
        setAdminLoginHistory(meData.loginHistory);
      }

      const ovRes = await fetch('/api/admin/overview', {
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      if (ovRes.ok) {
        const ovData = await ovRes.json();
        setOverview(ovData);
        if (ovData.dailyClaimConfig) {
          setDcEnabled(Boolean(ovData.dailyClaimConfig.enabled));
          setDcRewardAmount(Number(ovData.dailyClaimConfig.rewardAmount) || 100);
          setDcStreakBonus(Number(ovData.dailyClaimConfig.streakBonusAmount) || 25);
          setDcCooldownHours(Number(ovData.dailyClaimConfig.cooldownHours) || 24);
        }
      }
    } catch {
      // Ignore transient network hiccup
    }
  }, []);

  // Ensure selectedColorRoom exists on server if inspected
  const ensureColorRoomLoaded = useCallback(
    async (roomCode: string) => {
      if (!token) return;
      const clean = roomCode.trim().toUpperCase();
      if (!/^[A-Z0-9]{4,8}$/.test(clean)) return;
      try {
        await fetch(`/api/colors/${encodeURIComponent(clean)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        fetchOverview(token);
      } catch {
        // Ignore
      }
    },
    [token, fetchOverview]
  );

  // Real-time WebSocket subscription (PORTAL_SUBSCRIBE) + auto-reconnect + periodic refresh fallback
  useEffect(() => {
    if (!token) return;
    fetchOverview(token);

    let disposed = false;
    let reconnectTimer: number | null = null;

    const connectAdminWs = () => {
      if (disposed) return;
      if (portalWsRef.current) {
        portalWsRef.current.onclose = null;
        portalWsRef.current.close();
      }
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      portalWsRef.current = ws;

      ws.onopen = () => {
        if (disposed) return;
        setWsLiveConnected(true);
        ws.send(JSON.stringify({ type: 'PORTAL_SUBSCRIBE', token }));
      };

      ws.onmessage = (e) => {
        try {
          const msg = JSON.parse(e.data);
          if (msg.type === 'PORTAL_SYNC' || msg.type === 'PLATFORM_SYNC_EVENT') {
            fetchOverview(token);
          }
        } catch {
          // Ignore
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        setWsLiveConnected(false);
        reconnectTimer = window.setTimeout(connectAdminWs, 2500);
      };
    };

    connectAdminWs();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchOverview(token);
        if (!portalWsRef.current || portalWsRef.current.readyState !== WebSocket.OPEN) {
          connectAdminWs();
        }
      }
    };
    window.addEventListener('visibilitychange', onVisibility);

    const timer = window.setInterval(() => fetchOverview(token), 6000);
    return () => {
      disposed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      window.removeEventListener('visibilitychange', onVisibility);
      clearInterval(timer);
      if (portalWsRef.current) {
        portalWsRef.current.onclose = null;
        portalWsRef.current.close();
      }
    };
  }, [token, fetchOverview]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/admin/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: email.trim(),
          password,
          securityPin: pinStepRequired ? adminSecurityPin.trim() : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.pinRequired) {
          setPinStepRequired(true);
        }
        setAuthError(data.error || 'Admin login failed');
        setLoading(false);
        return;
      }

      if (
        data.user?.role !== 'JOMY_SUPER_ADMIN' &&
        data.user?.role !== 'STAFF_ADMIN'
      ) {
        setAuthError(
          'Access denied: This is the Personal Admin Login portal. Normal user accounts cannot sign in here.'
        );
        setLoading(false);
        return;
      }

      localStorage.setItem(ADMIN_TOKEN_KEY, data.token);
      setToken(data.token);
      setAdminUser(data.user);
      setPersonalName(data.user.name || '');
      setPersonalUsername(data.user.username || '');
      setPersonalEmailInput(data.user.personalEmail || '');
      setPersonalEnablePin(Boolean(data.user.personalPinEnabled));
      if (Array.isArray(data.loginHistory)) {
        setAdminLoginHistory(data.loginHistory);
      }
      setPassword('');
      setAdminSecurityPin('');
      setPinStepRequired(false);
      if (data.user.role === 'JOMY_SUPER_ADMIN' && portalMode === 'STAFF_ADMIN' && onNavigateToSuperAdmin) {
        onNavigateToSuperAdmin();
      } else if (data.user.role === 'STAFF_ADMIN' && portalMode === 'SUPER_ADMIN' && onNavigateToStaffAdmin) {
        onNavigateToStaffAdmin();
      }
      fetchOverview(data.token);
    } catch {
      setAuthError('Network error connecting to JOMY Admin server');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    if (token) {
      fetch('/api/admin/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    localStorage.removeItem(ADMIN_TOKEN_KEY);
    setToken(null);
    setAdminUser(null);
    setOverview(null);
    setPassword('');
    setAdminSecurityPin('');
    setPinStepRequired(false);
    setAuthError(null);
  };

  const handleUpdatePersonalAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setPersonalBusy(true);
    setPersonalFeedback(null);
    try {
      const res = await fetch('/api/admin/auth/update-personal', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          currentPassword: personalCurrentPass,
          name: personalName,
          username: personalUsername,
          personalEmail: personalEmailInput,
          newPassword: personalNewPass.trim() ? personalNewPass : undefined,
          enablePin: personalEnablePin,
          securityPin: personalNewPin.trim() ? personalNewPin.trim() : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPersonalFeedback({
          type: 'err',
          text: data.error || 'Could not update personal Admin login settings.',
        });
        return;
      }
      let nextTok = token;
      if (data.token) {
        nextTok = data.token;
        localStorage.setItem(ADMIN_TOKEN_KEY, data.token);
        setToken(data.token);
      }
      if (data.user) {
        setAdminUser(data.user);
        setPersonalName(data.user.name || '');
        setPersonalUsername(data.user.username || '');
        setPersonalEmailInput(data.user.personalEmail || '');
        setPersonalEnablePin(Boolean(data.user.personalPinEnabled));
      }
      if (Array.isArray(data.loginHistory)) {
        setAdminLoginHistory(data.loginHistory);
      }
      setPersonalCurrentPass('');
      setPersonalNewPass('');
      setPersonalNewPin('');
      setPersonalFeedback({
        type: 'ok',
        text: 'Personal Admin Login credentials updated and saved securely.',
      });
      fetchOverview(nextTok);
    } catch {
      setPersonalFeedback({
        type: 'err',
        text: 'Network error saving personal Admin settings.',
      });
    } finally {
      setPersonalBusy(false);
    }
  };

  // ==========================================================================
  // FOUR-COLOUR MANAGEMENT & PER-PLAYER PERMISSIONS HANDLERS
  // ==========================================================================

  const handleUpdateColorPolicy = async (policy: ColorAssignmentPolicy) => {
    if (!token) return;
    setColorStatusBanner(null);
    const res = await fetch('/api/admin/color-policy', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ policy }),
    });
    const data = await res.json();
    if (res.ok) {
      setColorStatusBanner({
        type: 'ok',
        text: `Global 4-Colour Assignment Policy updated to ${data.policy}`,
      });
      fetchOverview(token);
    } else {
      setColorStatusBanner({
        type: 'err',
        text: data.error || 'Failed to update colour policy',
      });
    }
  };

  const handleUpdateColorSlot = async (
    roomCode: string,
    color: PlayerColor,
    updates: Record<string, unknown>
  ) => {
    if (!token) return;
    setColorStatusBanner(null);
    const res = await fetch(
      `/api/colors/${encodeURIComponent(roomCode)}/${encodeURIComponent(color)}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(updates),
      }
    );
    const data = await res.json();
    if (res.ok) {
      setColorStatusBanner({
        type: 'ok',
        text: `Updated ${color} in Room ${roomCode}`,
      });
      fetchOverview(token);
    } else {
      setColorStatusBanner({
        type: 'err',
        text: data.error || `Failed to update ${color}`,
      });
    }
  };

  // ==========================================================================
  // SIMPLE JOMY ADMIN DICE & NUMBER CONTROL PANEL HANDLERS
  // ==========================================================================

  const handleAdminDiceControlAction = async (params: {
    roomCode?: string;
    color?: PlayerColor;
    enabled?: boolean;
    diceSetting?: 'RANDOM' | 1 | 2 | 3 | 4 | 5 | 6;
    executeRollNow?: boolean;
  }) => {
    if (!token) return;
    const targetRoom = (params.roomCode || selectedColorRoom || 'UXME8K').trim().toUpperCase();
    const targetCol = params.color || selectedDiceColor;
    setDiceControlBusy(true);
    setDiceControlFeedback(null);
    try {
      const res = await fetch('/api/admin/dice-control', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          roomCode: targetRoom,
          color: targetCol,
          enabled: params.enabled,
          diceSetting: params.diceSetting,
          executeRollNow: params.executeRollNow,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDiceControlFeedback({
          type: 'err',
          text: data.error || 'Failed to update dice control',
        });
      } else {
        setDiceControlFeedback({
          type: 'ok',
          text:
            data.statusMessage ||
            `Updated ${targetCol} in Room ${targetRoom} (${data.controlStatus} · ${data.diceSetting})`,
        });
      }
      fetchOverview(token);
    } catch {
      setDiceControlFeedback({
        type: 'err',
        text: 'Network error communicating with Ludo Master server',
      });
    } finally {
      setDiceControlBusy(false);
    }
  };

  const handleCreatePrivateTestRoomFromAdmin = async (playerCount: 2 | 4 = 2) => {
    setDiceControlBusy(true);
    setDiceControlFeedback(null);
    try {
      const res = await fetch('/api/game/rooms/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          sessionId: `jomy-admin-host-${Date.now()}`,
          playerName: 'Player 1 (Red)',
          playerCount,
          isPublic: false,
        }),
      });
      const data = await res.json();
      if (res.ok && data.roomId) {
        setSelectedColorRoom(data.roomId);
        setSelectedDiceColor('RED');
        setDiceControlFeedback({
          type: 'ok',
          text: `Created Authorized Private Test Room ${data.roomId} (${playerCount}P). Join this code on players' devices!`,
        });
        if (token) fetchOverview(token);
      } else {
        setDiceControlFeedback({
          type: 'err',
          text: data.error || 'Could not create private test room',
        });
      }
    } catch {
      setDiceControlFeedback({
        type: 'err',
        text: 'Network error creating private test room',
      });
    } finally {
      setDiceControlBusy(false);
    }
  };

  // ==========================================================================
  // MULTI-CONTROLLER FACTORY HANDLERS
  // ==========================================================================

  const toggleNewControllerColor = (color: PlayerColor) => {
    setNewAssignedColors((prev) =>
      prev.includes(color)
        ? prev.length > 1
          ? prev.filter((c) => c !== color)
          : prev
        : [...prev, color]
    );
  };

  const handleCreateController = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setFactoryFeedback(null);
    const res = await fetch('/api/controllers', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: newCtrlName,
        customerEmail: newCustEmail,
        customerName: newCustName,
        customerPassword: newCustPass,
        licenseTier: newLicenseTier,
        maxDevices: newMaxDevices,
        activeRoomCode: newRoomCode || undefined,
        assignedColors: newAssignedColors,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFactoryFeedback(`Error: ${data.error || 'Failed to create controller'}`);
      return;
    }
    setFactoryFeedback(
      `Created Controller ${data.controller.id} (Room: ${data.controller.activeRoomCode} · Colours: ${data.controller.assignedColors.join(', ')}) for ${data.controller.customerEmail}`
    );
    setNewCtrlName('');
    setNewCustEmail('');
    setNewCustName('');
    setNewRoomCode('');
    fetchOverview(token);
  };

  const handleCloneController = async (ctrlId: string) => {
    if (!token) return;
    const res = await fetch(`/api/controllers/${encodeURIComponent(ctrlId)}/clone`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({}),
    });
    const data = await res.json();
    if (res.ok && data.controller) {
      setFactoryFeedback(
        `Cloned ${ctrlId} -> New Controller ${data.controller.id} (Room: ${data.controller.activeRoomCode})`
      );
      fetchOverview(token);
    } else {
      setFactoryFeedback(`Error: ${data.error || 'Clone failed'}`);
    }
  };

  const handleToggleControllerColor = async (
    ctrlId: string,
    currentColors: PlayerColor[],
    color: PlayerColor
  ) => {
    if (!token) return;
    const exists = currentColors.includes(color);
    const nextColors = exists
      ? currentColors.filter((c) => c !== color)
      : [...currentColors, color];
    if (nextColors.length === 0) return;

    const res = await fetch(`/api/controllers/${encodeURIComponent(ctrlId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ assignedColors: nextColors }),
    });
    if (res.ok) {
      fetchOverview(token);
    }
  };

  const handleToggleControllerStatus = async (
    ctrlId: string,
    currentStatus: 'ACTIVE' | 'SUSPENDED'
  ) => {
    if (!token) return;
    const nextStatus = currentStatus === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    const res = await fetch(`/api/controllers/${encodeURIComponent(ctrlId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status: nextStatus }),
    });
    const data = await res.json();
    if (res.ok) {
      setFactoryFeedback(`Controller ${ctrlId} status updated to ${nextStatus}`);
      fetchOverview(token);
    } else {
      setFactoryFeedback(`Error: ${data.error}`);
    }
  };

  const handleExtendControllerLicense = async (ctrlId: string, days: number) => {
    if (!token) return;
    const res = await fetch(`/api/controllers/${encodeURIComponent(ctrlId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ extendDays: days, status: 'ACTIVE' }),
    });
    if (res.ok) {
      setFactoryFeedback(`Extended license for ${ctrlId} by +${days} days`);
      fetchOverview(token);
    }
  };

  const handleConfirmDeleteController = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !deleteTargetId) return;
    setDeleteError(null);
    const res = await fetch(`/api/controllers/${encodeURIComponent(deleteTargetId)}`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ confirmPassword: confirmPassInput }),
    });
    const data = await res.json();
    if (!res.ok) {
      setDeleteError(data.error || 'Deletion failed');
      return;
    }
    setFactoryFeedback(`Deleted controller ${deleteTargetId}`);
    setDeleteTargetId(null);
    setConfirmPassInput('');
    fetchOverview(token);
  };

  const handleCreateUserAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setUsrFeedback(null);
    const res = await fetch('/api/admin/users', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        username: usrUsername || undefined,
        displayName: usrName,
        email: usrEmail,
        name: usrName,
        password: usrPassword,
        role: usrRole,
        delegatedPermissions: usrRole === 'STAFF_ADMIN' ? usrDelegatedPerms : undefined,
        maxDevices: usrMaxDevices,
        notes: usrNotes,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setUsrFeedback(`Error: ${data.error}`);
      return;
    }
    setUsrFeedback(`Created ${data.user.role} account for ${data.user.email}`);
    setUsrUsername('');
    setUsrEmail('');
    setUsrName('');
    setUsrPassword('');
    setUsrNotes('');
    fetchOverview(token);
  };

  const openManageUserDrawer = async (u: AdminOverviewData['users'][number]) => {
    setManagedUserId(u.id);
    setEditUsrName(u.displayName || u.name);
    setEditUsrUsername(u.username || u.email.split('@')[0]);
    setEditUsrEmail(u.email);
    setEditUsrRole(
      u.role === 'STAFF_ADMIN'
        ? 'STAFF_ADMIN'
        : u.role === 'PUBLIC_USER'
        ? 'PUBLIC_USER'
        : 'CONTROLLER_CUSTOMER'
    );
    setEditUsrDelegatedPerms(
      u.delegatedPermissions || {
        canManageCustomers: true,
        canManageControllers: true,
        canManageLicenses: false,
        canManageRooms: true,
        canManageColors: false,
        canViewReports: true,
        canViewAuditLogs: true,
      }
    );
    setEditUsrMaxDevices(u.maxDevices ?? 2);
    setEditUsrNotes(u.notes || '');
    setUserDrawerFeedback(null);
    setResetPassNew('');
    setResetPassRootConfirm('');
    setDestructiveRootPass('');

    if (!token) return;
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(u.id)}/activity`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const act = await res.json();
        setUserActivityData(act);
        if (act.ownedControllers?.[0]?.id) {
          setAssignDevCtrlId(act.ownedControllers[0].id);
          setAssignRoomCtrlId(act.ownedControllers[0].id);
        }
      }
    } catch {
      // ignore
    }
  };

  const handleSaveUserProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !managedUserId) return;
    setUserDrawerFeedback(null);
    const res = await fetch(`/api/admin/users/${encodeURIComponent(managedUserId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: editUsrName,
        displayName: editUsrName,
        username: editUsrUsername,
        email: editUsrEmail,
        role: editUsrRole,
        delegatedPermissions:
          editUsrRole === 'STAFF_ADMIN' && adminUser?.role === 'JOMY_SUPER_ADMIN'
            ? editUsrDelegatedPerms
            : undefined,
        maxDevices: editUsrMaxDevices,
        notes: editUsrNotes,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setUserDrawerFeedback({ type: 'err', text: data.error || 'Failed to update user profile' });
      return;
    }
    setUserDrawerFeedback({ type: 'ok', text: `Saved profile & permissions for ${data.user.email}` });
    fetchOverview(token);
  };

  const handleResetUserPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !managedUserId) return;
    setUserDrawerFeedback(null);
    const res = await fetch(`/api/admin/users/${encodeURIComponent(managedUserId)}/reset-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        newPassword: resetPassNew,
        confirmPassword: resetPassRootConfirm,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setUserDrawerFeedback({ type: 'err', text: data.error || 'Password reset failed' });
      return;
    }
    setResetPassNew('');
    setResetPassRootConfirm('');
    setUserDrawerFeedback({
      type: 'ok',
      text: 'Password reset succeeded and active sessions invalidated.',
    });
    fetchOverview(token);
  };

  const handleAssignControllerToUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !managedUserId || !assignCtrlId) return;
    setUserDrawerFeedback(null);
    const res = await fetch(
      `/api/admin/users/${encodeURIComponent(managedUserId)}/assign-controller`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ controllerId: assignCtrlId }),
      }
    );
    const data = await res.json();
    if (!res.ok) {
      setUserDrawerFeedback({ type: 'err', text: data.error || 'Controller assignment failed' });
      return;
    }
    setUserDrawerFeedback({
      type: 'ok',
      text: `Assigned controller ${assignCtrlId} to user.`,
    });
    fetchOverview(token);
    const targetUser = overview?.users.find((u) => u.id === managedUserId);
    if (targetUser) openManageUserDrawer(targetUser);
  };

  const handleAssignDeviceToUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !managedUserId || !assignDevCtrlId || !assignDevId) return;
    setUserDrawerFeedback(null);
    const res = await fetch(`/api/admin/users/${encodeURIComponent(managedUserId)}/assign-device`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        controllerId: assignDevCtrlId,
        deviceId: assignDevId,
        deviceName: assignDevName,
        role: assignDevRole,
        action: 'ADD',
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setUserDrawerFeedback({ type: 'err', text: data.error || 'Device assignment failed' });
      return;
    }
    setAssignDevId('');
    setUserDrawerFeedback({
      type: 'ok',
      text: `Authorized device ${assignDevName} (${assignDevId}) on ${assignDevCtrlId}.`,
    });
    fetchOverview(token);
    const targetUser = overview?.users.find((u) => u.id === managedUserId);
    if (targetUser) openManageUserDrawer(targetUser);
  };

  const handleRemoveUserDevice = async (controllerId: string, deviceId: string) => {
    if (!token || !managedUserId) return;
    const res = await fetch(`/api/admin/users/${encodeURIComponent(managedUserId)}/assign-device`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        controllerId,
        deviceId,
        action: 'REMOVE',
      }),
    });
    if (res.ok) {
      setUserDrawerFeedback({ type: 'ok', text: `Removed device ${deviceId} from ${controllerId}` });
      fetchOverview(token);
      const targetUser = overview?.users.find((u) => u.id === managedUserId);
      if (targetUser) openManageUserDrawer(targetUser);
    }
  };

  const handleAssignUserRoomAndColors = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !managedUserId || !assignRoomCode) return;
    setUserDrawerFeedback(null);
    const res = await fetch(
      `/api/admin/users/${encodeURIComponent(managedUserId)}/assign-room-colors`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          roomCode: assignRoomCode.trim().toUpperCase(),
          colors: assignRoomColors,
          controllerId: assignRoomCtrlId || undefined,
        }),
      }
    );
    const data = await res.json();
    if (!res.ok) {
      setUserDrawerFeedback({ type: 'err', text: data.error || 'Room & colour assignment failed' });
      return;
    }
    setUserDrawerFeedback({
      type: 'ok',
      text: `Assigned Room ${assignRoomCode.toUpperCase()} (${assignRoomColors.join(', ')}) to user.`,
    });
    fetchOverview(token);
    const targetUser = overview?.users.find((u) => u.id === managedUserId);
    if (targetUser) openManageUserDrawer(targetUser);
  };

  const handleRevokeUserAccess = async () => {
    if (!token || !managedUserId || !destructiveRootPass) return;
    setUserDrawerFeedback(null);
    const res = await fetch(`/api/admin/users/${encodeURIComponent(managedUserId)}/revoke-access`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ confirmPassword: destructiveRootPass }),
    });
    const data = await res.json();
    if (!res.ok) {
      setUserDrawerFeedback({ type: 'err', text: data.error || 'Revoke access failed' });
      return;
    }
    setDestructiveRootPass('');
    setUserDrawerFeedback({
      type: 'ok',
      text: 'Revoked all user sessions, suspended controllers, and cleared colour assignments.',
    });
    fetchOverview(token);
    const targetUser = overview?.users.find((u) => u.id === managedUserId);
    if (targetUser) openManageUserDrawer(targetUser);
  };

  const handleDeleteUserAccount = async () => {
    if (!token || !managedUserId || !destructiveRootPass) return;
    setUserDrawerFeedback(null);
    const res = await fetch(`/api/admin/users/${encodeURIComponent(managedUserId)}`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ confirmPassword: destructiveRootPass }),
    });
    const data = await res.json();
    if (!res.ok) {
      setUserDrawerFeedback({ type: 'err', text: data.error || 'User deletion failed' });
      return;
    }
    setManagedUserId(null);
    setDestructiveRootPass('');
    setUsrFeedback('Permanently deleted user account and revoked all associated resources.');
    fetchOverview(token);
  };

  const handleToggleUserStatus = async (
    userId: string,
    currentStatus: string,
    explicitNextStatus?: 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED' | 'BLOCKED'
  ) => {
    if (!token) return;
    const nextStatus =
      explicitNextStatus || (currentStatus === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE');
    const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status: nextStatus }),
    });
    const data = await res.json();
    if (!res.ok) {
      setUsrFeedback(`Error: ${data.error}`);
      return;
    }
    setUsrFeedback(`Updated user ${data.user.email} to ${nextStatus}`);
    fetchOverview(token);
  };

  const handleExportReport = (format: 'JSON' | 'CSV', datasetName: string, rows: unknown[]) => {
    try {
      let content = '';
      let mime = 'application/json';
      let ext = 'json';
      if (format === 'JSON') {
        content = JSON.stringify(rows, null, 2);
      } else {
        mime = 'text/csv';
        ext = 'csv';
        if (rows.length > 0 && typeof rows[0] === 'object' && rows[0] !== null) {
          const headers = Object.keys(rows[0] as Record<string, unknown>);
          const csvLines = [
            headers.join(','),
            ...rows.map((r) => {
              const obj = r as Record<string, unknown>;
              return headers
                .map((h) => {
                  const val = obj[h];
                  const str =
                    val === null || val === undefined
                      ? ''
                      : typeof val === 'object'
                      ? JSON.stringify(val)
                      : String(val);
                  return `"${str.replace(/"/g, '""')}"`;
                })
                .join(',');
            }),
          ];
          content = csvLines.join('\n');
        }
      }
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `jomy-${datasetName}-${new Date().toISOString().slice(0, 10)}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      // Ignore download errors in headless environments
    }
  };

  const handleSaveDailyClaimConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setDcFeedback(null);
    const res = await fetch('/api/admin/daily-claim/config', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        enabled: dcEnabled,
        rewardAmount: Number(dcRewardAmount),
        streakBonusAmount: Number(dcStreakBonus),
        cooldownHours: Number(dcCooldownHours),
        campaignStartAt: dcCampaignStart ? new Date(dcCampaignStart).getTime() : null,
        campaignEndAt: dcCampaignEnd ? new Date(dcCampaignEnd).getTime() : null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setDcFeedback({ type: 'err', text: data.error || 'Failed to update Daily Claim config' });
      return;
    }
    setDcFeedback({
      type: 'ok',
      text: `Saved Daily Claim configuration (${data.config.rewardAmount} coins + ${data.config.streakBonusAmount} streak bonus)`,
    });
    fetchOverview(token);
  };

  const handleAdjustWalletBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !walletUserId) return;
    setWalletFeedback(null);
    const res = await fetch('/api/admin/wallet/adjust', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        userId: walletUserId,
        amountDelta: Number(walletAmountDelta),
        notes: walletNotes,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setWalletFeedback({ type: 'err', text: data.error || 'Wallet adjustment failed' });
      return;
    }
    setWalletFeedback({
      type: 'ok',
      text: `Updated wallet for ${data.user.email}. New Balance: ${data.user.coinsBalance} Coins.`,
    });
    fetchOverview(token);
  };

  const handleCreateNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setNotifFeedback(null);
    const res = await fetch('/api/admin/notifications', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        title: notifTitle,
        message: notifMessage,
        targetRole: notifTargetRole,
        priority: notifPriority,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setNotifFeedback({ type: 'err', text: data.error || 'Failed to publish notification' });
      return;
    }
    setNotifTitle('');
    setNotifMessage('');
    setNotifFeedback({ type: 'ok', text: `Published notification "${data.notification.title}"` });
    fetchOverview(token);
  };

  const handleUpdateNotificationStatus = async (
    notifId: string,
    status: 'ACTIVE' | 'ARCHIVED' | 'DELETE'
  ) => {
    if (!token) return;
    const res = await fetch(`/api/admin/notifications/${encodeURIComponent(notifId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      fetchOverview(token);
    }
  };

  const handlePreviewCleanup = async () => {
    if (!token) return;
    setCleanupFeedback(null);
    const res = await fetch('/api/admin/cleanup/preview', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        category: cleanupCategory,
        olderThanDays: Number(cleanupOlderDays) || 0,
        statusFilter: cleanupStatusFilter,
        roleFilter: cleanupRoleFilter,
        searchQuery: cleanupSearch,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setCleanupFeedback({ type: 'err', text: data.error || 'Failed to preview cleanup' });
      return;
    }
    setCleanupPreviewData(data);
    setCleanupConfirmText(`CONFIRM CLEANUP ${cleanupCategory}`);
  };

  const handleExecuteCleanup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setCleanupFeedback(null);
    const res = await fetch('/api/admin/cleanup/execute', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        category: cleanupCategory,
        olderThanDays: Number(cleanupOlderDays) || 0,
        statusFilter: cleanupStatusFilter,
        roleFilter: cleanupRoleFilter,
        searchQuery: cleanupSearch,
        mode: cleanupMode,
        confirmationText: cleanupConfirmText,
        adminPassword: cleanupAdminPass,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setCleanupFeedback({ type: 'err', text: data.error || 'Cleanup execution failed' });
      return;
    }
    setCleanupAdminPass('');
    setCleanupFeedback({
      type: 'ok',
      text: `Safe Cleanup (${cleanupMode}) completed on ${cleanupCategory}: ${data.affectedCount} record(s) processed. Automatic backup snapshot ${data.backupId} created.`,
    });
    handlePreviewCleanup();
    fetchOverview(token);
  };

  const handleCreateBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setBackupFeedback(null);
    const res = await fetch('/api/admin/backups', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ label: backupLabel || 'Manual Snapshot' }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBackupFeedback({ type: 'err', text: data.error || 'Backup creation failed' });
      return;
    }
    setBackupFeedback({
      type: 'ok',
      text: `Created database snapshot ${data.backup.id} (${data.backup.label})`,
    });
    fetchOverview(token);
  };

  const handleDownloadBackup = async (backupId: string) => {
    if (!token) return;
    const res = await fetch(`/api/admin/backups/${encodeURIComponent(backupId)}/download`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return;
    const data = await res.json();
    if (data.backup) {
      handleExportReport('JSON', `backup-${backupId}`, [data.backup]);
    }
  };

  const handleRestoreBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !restoreBackupId || !restoreAdminPass) return;
    setBackupFeedback(null);
    const res = await fetch(`/api/admin/backups/${encodeURIComponent(restoreBackupId)}/restore`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ adminPassword: restoreAdminPass }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBackupFeedback({ type: 'err', text: data.error || 'Backup restore failed' });
      return;
    }
    setRestoreBackupId(null);
    setRestoreAdminPass('');
    setBackupFeedback({
      type: 'ok',
      text: `Restored database snapshot ${restoreBackupId} safely while preserving Root Owner authority.`,
    });
    fetchOverview(token);
  };

  const handleUpdateSystemSettings = async (updates: Record<string, unknown>) => {
    if (!token) return;
    setSettingsFeedback(null);
    const res = await fetch('/api/admin/settings', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(updates),
    });
    const data = await res.json();
    if (!res.ok) {
      setSettingsFeedback({ type: 'err', text: data.error || 'Failed to update settings' });
      return;
    }
    setSettingsFeedback({ type: 'ok', text: 'System settings updated and synchronized.' });
    fetchOverview(token);
  };

  const handleCloseRoom = async (roomId: string) => {
    if (!token) return;
    await fetch(`/api/admin/rooms/${encodeURIComponent(roomId)}/close`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    fetchOverview(token);
  };

  const handleToggleInquiryPaymentVerified = async (inqId: string, currentVal: boolean) => {
    if (!token) return;
    setInquiryFeedback(null);
    const res = await fetch(`/api/admin/inquiries/${encodeURIComponent(inqId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ paymentVerified: !currentVal }),
    });
    if (res.ok) {
      setInquiryFeedback({
        type: 'ok',
        text: `Inquiry ${inqId} payment/agreement verification set to ${!currentVal ? 'VERIFIED' : 'UNVERIFIED'}`,
      });
      fetchOverview(token);
    }
  };

  const handleApproveAndProvisionInquiry = async (
    inqId: string,
    tier: 'FREE_TRIAL' | 'MONTHLY' | 'YEARLY' | 'LIFETIME',
    paymentVerified: boolean
  ) => {
    if (!token) return;
    setInquiryFeedback(null);
    const res = await fetch(`/api/admin/inquiries/${encodeURIComponent(inqId)}/approve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        licenseTier: tier,
        paymentVerified,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setInquiryFeedback({
        type: 'err',
        text: data.error || 'Failed to approve inquiry',
      });
      return;
    }
    setInquiryFeedback({
      type: 'ok',
      text: `Provisioned Customer ${data.customer.email} (Initial Password: ${data.initialPassword}) · Controller ${data.controller.id} (Room ${data.controller.activeRoomCode})`,
    });
    fetchOverview(token);
  };

  const handleRejectInquiry = async (inqId: string) => {
    if (!token) return;
    await fetch(`/api/admin/inquiries/${encodeURIComponent(inqId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status: 'REJECTED' }),
    });
    fetchOverview(token);
  };

  const handleUpdateProductPlan = async (
    planId: string,
    updates: { title?: string; pricingNotice?: string; maxDevices?: number; available?: boolean }
  ) => {
    if (!token) return;
    const res = await fetch(`/api/admin/product-plans/${encodeURIComponent(planId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(updates),
    });
    if (res.ok) {
      setInquiryFeedback({ type: 'ok', text: `Updated product plan ${planId}` });
      fetchOverview(token);
    }
  };

  if (!token || !adminUser) {
    return (
      <div className="min-h-screen bg-[#0E1117] text-neutral-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl bg-[#161B22] border border-emerald-500/35 p-6 sm:p-7 shadow-2xl space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center text-emerald-400 shrink-0">
                <ShieldCheck size={22} />
              </div>
              <div>
                <div className="text-[10px] font-mono uppercase tracking-widest text-emerald-400">
                  {portalMode === 'STAFF_ADMIN'
                    ? 'Private Staff Access'
                    : 'Private Owner Login System'}
                </div>
                <h1 className="font-['Chakra_Petch'] font-extrabold text-lg text-white uppercase tracking-wide">
                  {portalMode === 'STAFF_ADMIN'
                    ? 'Staff Admin Sign In'
                    : 'JOMY Personal Admin Login'}
                </h1>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[10px] font-mono text-emerald-300 uppercase">
              Admin Only
            </span>
          </div>

          <p className="text-xs text-neutral-400 leading-relaxed">
            Dedicated private sign-in for{' '}
            {portalMode === 'STAFF_ADMIN'
              ? 'authorized Staff Admins'
              : 'the JOMY Platform Owner'}
            . User and player accounts are strictly blocked from this login.
          </p>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase text-neutral-300 mb-1.5">
                Admin Email or Personal Username
              </label>
              <input
                type="text"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter your Admin email or username"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D1117] border border-white/15 text-white text-sm focus:outline-none focus:border-emerald-400"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase text-neutral-300 mb-1.5">
                Personal Admin Password
              </label>
              <div className="relative">
                <input
                  type={showAdminPass ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your Admin password"
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-[#0D1117] border border-white/15 text-white text-sm focus:outline-none focus:border-emerald-400"
                />
                <button
                  type="button"
                  onClick={() => setShowAdminPass((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-white"
                  title={showAdminPass ? 'Hide password' : 'Show password'}
                >
                  {showAdminPass ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {pinStepRequired && (
              <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-400/35 space-y-2">
                <label className="flex items-center gap-1.5 text-xs font-bold uppercase text-amber-300">
                  <KeyRound size={14} />
                  <span>2-Step Personal Security PIN</span>
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4,8}"
                  required
                  value={adminSecurityPin}
                  onChange={(e) => setAdminSecurityPin(e.target.value)}
                  placeholder="Enter your 4–8 digit Security PIN"
                  className="w-full px-3.5 py-2 rounded-xl bg-[#0D1117] border border-amber-400/40 text-white font-mono text-sm focus:outline-none"
                />
              </div>
            )}

            {authError && (
              <div className="p-3 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs flex items-start gap-2">
                <AlertTriangle size={15} className="shrink-0 mt-0.5 text-red-400" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-['Chakra_Petch'] font-extrabold text-sm uppercase tracking-wider transition-all shadow-lg shadow-emerald-500/20"
            >
              {loading
                ? 'Verifying Personal Authority...'
                : pinStepRequired
                ? 'Verify PIN & Open Admin Portal'
                : 'Sign In to Admin Portal'}
            </button>
          </form>

          {onNavigateToUserPortal && (
            <div className="pt-3 border-t border-white/10 flex items-center justify-between text-[11px] text-neutral-500">
              <span>Looking for the public Ludo game?</span>
              <button
                type="button"
                onClick={onNavigateToUserPortal}
                className="text-neutral-300 hover:text-white underline"
              >
                Open Public Game
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Known rooms for 4-Colour Management selector
  const knownColorRoomIds = Array.from(
    new Set([
      'UXME8K',
      selectedColorRoom,
      ...Object.keys(overview?.colorAssignments || {}),
      ...(overview?.activeMatches.map((m) => m.roomId) || []),
      ...(overview?.activePairingRooms.map((r) => r.code) || []),
      ...(overview?.controllers.map((c) => c.activeRoomCode) || []),
    ])
  ).filter(Boolean);

  const activeRoomColors = overview?.colorAssignments?.[selectedColorRoom] || null;

  const filteredControllers =
    overview?.controllers.filter((c) => {
      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        c.id.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.customerEmail.toLowerCase().includes(q) ||
        c.activeRoomCode.toLowerCase().includes(q)
      );
    }) || [];

  // Central Command unified filtered items
  const cmdQuery = globalSearch.trim().toLowerCase();

  const filteredDashboardControllers =
    overview?.controllers.filter((c) => {
      const matchesColor =
        colorFilter === 'ALL' || (c.assignedColors || ALL_COLORS).includes(colorFilter);
      if (!matchesColor) return false;
      if (!cmdQuery) return true;
      return (
        c.id.toLowerCase().includes(cmdQuery) ||
        c.name.toLowerCase().includes(cmdQuery) ||
        c.customerEmail.toLowerCase().includes(cmdQuery) ||
        c.customerName.toLowerCase().includes(cmdQuery) ||
        c.activeRoomCode.toLowerCase().includes(cmdQuery) ||
        c.authorizedDevices.some(
          (d) =>
            d.deviceId.toLowerCase().includes(cmdQuery) ||
            d.deviceName.toLowerCase().includes(cmdQuery)
        )
      );
    }) || [];

  const filteredRecentCommands =
    overview?.recentCommands.filter((cmd) => {
      const matchesColor =
        colorFilter === 'ALL' || !cmd.targetColor || cmd.targetColor === colorFilter;
      if (!matchesColor) return false;
      if (!cmdQuery) return true;
      return (
        cmd.roomCode.toLowerCase().includes(cmdQuery) ||
        cmd.controllerId.toLowerCase().includes(cmdQuery) ||
        cmd.customerEmail.toLowerCase().includes(cmdQuery) ||
        cmd.statusMessage.toLowerCase().includes(cmdQuery)
      );
    }) || [];

  return (
    <div className="min-h-screen bg-[#141414] text-neutral-100 p-3 sm:p-6">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Top Root Authority Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-[#1A1A22] border border-[#2BEE34]/40 shadow-lg">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#2BEE34] text-black flex items-center justify-center font-bold">
              <ShieldCheck size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-['Chakra_Petch'] font-extrabold text-base sm:text-lg text-white uppercase tracking-wider">
                  {adminUser.role === 'JOMY_SUPER_ADMIN'
                    ? 'JOMY SUPER ADMIN · ROOT OWNER AUTHORITY'
                    : 'JOMY ADMIN DASHBOARD · DELEGATED STAFF'}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-mono uppercase flex items-center gap-1 border ${
                    wsLiveConnected
                      ? 'bg-[#132916] border-[#2BEE34]/50 text-[#2BEE34]'
                      : 'bg-amber-950/40 border-amber-500/40 text-amber-300'
                  }`}
                >
                  <Wifi size={10} />
                  <span>{wsLiveConnected ? 'LIVE SYNC' : 'POLLING'}</span>
                </span>
              </div>
              <div className="text-xs font-mono text-[#2BEE34]">
                {adminUser.name} ({adminUser.email}) · Role: {adminUser.role}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('PERSONAL_ACCOUNT')}
              className={`px-3 py-2 rounded-xl border text-xs font-bold uppercase flex items-center gap-1.5 transition-colors ${
                activeTab === 'PERSONAL_ACCOUNT'
                  ? 'bg-[#2BEE34] text-black border-[#2BEE34]'
                  : 'bg-neutral-800 hover:bg-neutral-700 text-emerald-300 border-emerald-500/30'
              }`}
              title="Customize your Personal Admin Email, Username, Password & PIN"
            >
              <UserCheck size={14} />
              <span>My Admin Login</span>
            </button>
            <button
              type="button"
              onClick={() => token && fetchOverview(token)}
              className="p-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-white/10"
              title="Refresh Platform State"
            >
              <RefreshCw size={16} />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="px-3.5 py-2 rounded-xl bg-red-950/50 hover:bg-red-900/60 border border-red-500/30 text-red-300 text-xs font-bold uppercase flex items-center gap-1.5"
            >
              <LogOut size={14} />
              <span>Logout</span>
            </button>
          </div>
        </header>

        {/* Executive Platform Telemetry Strip */}
        {overview && (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
            <div className="p-3 rounded-2xl bg-[#1A1A22] border border-white/10">
              <div className="text-[10px] font-mono text-neutral-400 uppercase">Customers</div>
              <div className="font-['Chakra_Petch'] font-extrabold text-xl text-white">
                {overview.metrics.totalCustomers}
              </div>
              <div className="text-[10px] text-neutral-500">
                Staff: {overview.metrics.totalStaff}
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-[#1A1A22] border border-white/10">
              <div className="text-[10px] font-mono text-neutral-400 uppercase">Controllers</div>
              <div className="font-['Chakra_Petch'] font-extrabold text-xl text-[#2BEE34]">
                {overview.metrics.totalControllers}
              </div>
              <div className="text-[10px] text-neutral-400">
                {overview.metrics.activeControllers} Active ·{' '}
                {overview.metrics.suspendedControllers || 0} Susp
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-[#1A1A22] border border-white/10">
              <div className="text-[10px] font-mono text-neutral-400 uppercase">
                Online Devices
              </div>
              <div className="font-['Chakra_Petch'] font-extrabold text-xl text-[#2BEE34]">
                {overview.metrics.onlineDevices ?? 0}
              </div>
              <div className="text-[10px] text-neutral-400">
                Offline: {overview.metrics.offlineDevices ?? 0}
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-[#1A1A22] border border-white/10">
              <div className="text-[10px] font-mono text-neutral-400 uppercase">
                Active Game Rooms
              </div>
              <div className="font-['Chakra_Petch'] font-extrabold text-xl text-[#2BEE34]">
                {overview.metrics.activeGameRooms}
              </div>
              <div className="text-[10px] text-neutral-400">
                Pairing Links: {overview.metrics.activePairingRooms}
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-[#1A1A22] border border-white/10">
              <div className="text-[10px] font-mono text-neutral-400 uppercase">
                Active Licenses
              </div>
              <div className="font-['Chakra_Petch'] font-extrabold text-xl text-[#2BEE34]">
                {overview.metrics.activeLicenses}
              </div>
              <div className="text-[10px] text-amber-400">
                Exp/Susp: {overview.metrics.expiredOrSuspendedLicenses}
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-[#1A1A22] border border-white/10">
              <div className="text-[10px] font-mono text-neutral-400 uppercase">
                Colour Policy
              </div>
              <div className="font-['Chakra_Petch'] font-bold text-xs text-white truncate mt-1">
                {overview.colorPolicy.replace(/_/g, ' ')}
              </div>
              <div className="text-[10px] text-[#2BEE34]">4-Colour Enforced</div>
            </div>

            <div className="p-3 rounded-2xl bg-[#1A1A22] border border-white/10">
              <div className="text-[10px] font-mono text-neutral-400 uppercase">
                Pending Approvals
              </div>
              <div className="font-['Chakra_Petch'] font-extrabold text-xl text-white">
                {overview.metrics.pendingApprovals ?? 0}
              </div>
              <div className="text-[10px] text-neutral-400">Instant Provisioning</div>
            </div>

            <div className="p-3 rounded-2xl bg-[#1A1A22] border border-white/10">
              <div className="text-[10px] font-mono text-neutral-400 uppercase">
                Security Alerts
              </div>
              <div className="font-['Chakra_Petch'] font-extrabold text-xl text-amber-400">
                {overview.securityAlerts?.length || 0}
              </div>
              <div className="text-[10px] text-neutral-400">
                Audits: {overview.auditLogs.length}
              </div>
            </div>
          </div>
        )}

        {/* Complete 19-Module Owner Sidebar + Main Content Workspace */}
        <div className="flex flex-col lg:flex-row gap-5 items-start">
          {/* Left Owner Admin Sidebar (Responsive, Searchable, Permission-Aware) */}
          <aside className="w-full lg:w-64 shrink-0 rounded-2xl bg-[#1A1A22] border border-white/10 p-3 space-y-3 lg:sticky lg:top-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-['Chakra_Petch'] font-extrabold text-xs uppercase tracking-wider text-[#2BEE34]">
                Owner Admin Sidebar (19)
              </span>
              <button
                type="button"
                onClick={() => setMobileSidebarOpen((v) => !v)}
                className="lg:hidden px-2.5 py-1 rounded-lg bg-[#121216] border border-white/15 text-[11px] font-mono text-white"
              >
                {mobileSidebarOpen ? 'Hide Menu' : 'Show Menu'}
              </button>
            </div>

            <div className="relative">
              <Search
                size={13}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400"
              />
              <input
                type="text"
                value={sidebarSearch}
                onChange={(e) => setSidebarSearch(e.target.value)}
                placeholder="Search 19 modules..."
                className="w-full pl-8 pr-2.5 py-1.5 rounded-xl bg-[#121216] border border-white/15 text-xs text-white focus:outline-none focus:border-[#2BEE34]"
              />
            </div>

            <nav
              className={`${
                mobileSidebarOpen ? 'block' : 'hidden lg:block'
              } space-y-1 max-h-[68vh] overflow-y-auto pr-0.5`}
            >
              {(
                [
                  {
                    id: 'PERSONAL_ACCOUNT' as AdminSidebarTab,
                    label: '00. My Personal Admin Login',
                    allowed: true,
                  },
                  {
                    id: 'COMMAND' as AdminSidebarTab,
                    label: '01. Dashboard',
                    allowed: true,
                  },
                  {
                    id: 'CUSTOMERS' as AdminSidebarTab,
                    label: '02. User Management',
                    allowed:
                      adminUser.role === 'JOMY_SUPER_ADMIN' ||
                      Boolean(overview?.actorPermissions?.canManageCustomers),
                  },
                  {
                    id: 'LOGIN_ACTIVITY' as AdminSidebarTab,
                    label: '03. Registration & Login',
                    allowed:
                      adminUser.role === 'JOMY_SUPER_ADMIN' ||
                      Boolean(overview?.actorPermissions?.canManageCustomers) ||
                      Boolean(overview?.actorPermissions?.canViewAuditLogs),
                  },
                  {
                    id: 'ROLES_PERMISSIONS' as AdminSidebarTab,
                    label: '04. Roles & Permissions',
                    allowed:
                      adminUser.role === 'JOMY_SUPER_ADMIN' ||
                      Boolean(overview?.actorPermissions?.canManageColors) ||
                      Boolean(overview?.actorPermissions?.canManageCustomers),
                  },
                  {
                    id: 'STAFF_MANAGEMENT' as AdminSidebarTab,
                    label: '05. Staff Management',
                    allowed: adminUser.role === 'JOMY_SUPER_ADMIN',
                  },
                  {
                    id: 'GAME_MANAGEMENT' as AdminSidebarTab,
                    label: '06. Game Management',
                    allowed:
                      adminUser.role === 'JOMY_SUPER_ADMIN' ||
                      Boolean(overview?.actorPermissions?.canManageControllers) ||
                      Boolean(overview?.actorPermissions?.canManageColors),
                  },
                  {
                    id: 'ROOMS' as AdminSidebarTab,
                    label: '07. Live Matches',
                    allowed:
                      adminUser.role === 'JOMY_SUPER_ADMIN' ||
                      Boolean(overview?.actorPermissions?.canManageRooms) ||
                      Boolean(overview?.actorPermissions?.canViewReports),
                  },
                  {
                    id: 'PRIVATE_ROOMS' as AdminSidebarTab,
                    label: '08. Private Rooms',
                    allowed:
                      adminUser.role === 'JOMY_SUPER_ADMIN' ||
                      Boolean(overview?.actorPermissions?.canManageRooms) ||
                      Boolean(overview?.actorPermissions?.canManageControllers),
                  },
                  {
                    id: 'PUBLIC_MATCHMAKING' as AdminSidebarTab,
                    label: '09. Public Matchmaking',
                    allowed:
                      adminUser.role === 'JOMY_SUPER_ADMIN' ||
                      Boolean(overview?.actorPermissions?.canManageRooms) ||
                      Boolean(overview?.actorPermissions?.canViewReports),
                  },
                  {
                    id: 'DICE_CONTROL' as AdminSidebarTab,
                    label: '10. Dice & Test Controls',
                    allowed:
                      adminUser.role === 'JOMY_SUPER_ADMIN' ||
                      Boolean(overview?.actorPermissions?.canManageColors) ||
                      Boolean(overview?.actorPermissions?.canManageControllers),
                  },
                  {
                    id: 'DAILY_CLAIMS' as AdminSidebarTab,
                    label: '11. Daily Claims & Rewards',
                    allowed:
                      adminUser.role === 'JOMY_SUPER_ADMIN' ||
                      Boolean(overview?.actorPermissions?.canViewReports),
                  },
                  {
                    id: 'WALLET_LEDGER' as AdminSidebarTab,
                    label: '12. Coins & Wallet Ledger',
                    allowed:
                      adminUser.role === 'JOMY_SUPER_ADMIN' ||
                      Boolean(overview?.actorPermissions?.canManageCustomers) ||
                      Boolean(overview?.actorPermissions?.canViewReports),
                  },
                  {
                    id: 'REPORTS_ANALYTICS' as AdminSidebarTab,
                    label: '13. Reports & Analytics',
                    allowed:
                      adminUser.role === 'JOMY_SUPER_ADMIN' ||
                      Boolean(overview?.actorPermissions?.canViewReports),
                  },
                  {
                    id: 'NOTIFICATIONS' as AdminSidebarTab,
                    label: '14. Notifications',
                    allowed:
                      adminUser.role === 'JOMY_SUPER_ADMIN' ||
                      Boolean(overview?.actorPermissions?.canManageCustomers),
                  },
                  {
                    id: 'MODERATION_BANS' as AdminSidebarTab,
                    label: '15. Moderation & Bans',
                    allowed:
                      adminUser.role === 'JOMY_SUPER_ADMIN' ||
                      Boolean(overview?.actorPermissions?.canManageCustomers),
                  },
                  {
                    id: 'AUDIT' as AdminSidebarTab,
                    label: '16. Audit Logs',
                    allowed:
                      adminUser.role === 'JOMY_SUPER_ADMIN' ||
                      Boolean(overview?.actorPermissions?.canViewAuditLogs),
                  },
                  {
                    id: 'DATABASE_MANAGEMENT' as AdminSidebarTab,
                    label: '17. Database Management',
                    allowed: adminUser.role === 'JOMY_SUPER_ADMIN',
                  },
                  {
                    id: 'BACKUP_RESTORE' as AdminSidebarTab,
                    label: '18. Backup & Restore',
                    allowed: adminUser.role === 'JOMY_SUPER_ADMIN',
                  },
                  {
                    id: 'SYSTEM_SETTINGS' as AdminSidebarTab,
                    label: '19. System Settings',
                    allowed: adminUser.role === 'JOMY_SUPER_ADMIN',
                  },
                ] as const
              )
                .filter(
                  (item) =>
                    item.allowed &&
                    item.label.toLowerCase().includes(sidebarSearch.trim().toLowerCase())
                )
                .map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileSidebarOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-xl text-xs font-['Chakra_Petch'] font-bold transition-all flex items-center justify-between ${
                      activeTab === item.id
                        ? 'bg-[#2BEE34] text-black shadow-sm'
                        : 'bg-[#121216] text-neutral-300 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <span className="truncate">{item.label}</span>
                  </button>
                ))}

              {/* Additional Direct Hardware & Commercial Sub-Views */}
              <div className="pt-2 mt-2 border-t border-white/10 space-y-1">
                <div className="px-2 text-[10px] font-mono text-neutral-500 uppercase">
                  Specialized Consoles
                </div>
                {(adminUser.role === 'JOMY_SUPER_ADMIN' ||
                  overview?.actorPermissions?.canManageColors) && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('COLORS')}
                    className={`w-full text-left px-3 py-1.5 rounded-xl text-[11px] font-mono ${
                      activeTab === 'COLORS'
                        ? 'bg-[#2BEE34] text-black font-bold'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    4-Colour Slot Matrix
                  </button>
                )}
                {(adminUser.role === 'JOMY_SUPER_ADMIN' ||
                  overview?.actorPermissions?.canManageControllers) && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('FACTORY')}
                    className={`w-full text-left px-3 py-1.5 rounded-xl text-[11px] font-mono ${
                      activeTab === 'FACTORY'
                        ? 'bg-[#2BEE34] text-black font-bold'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    Controller Factory
                  </button>
                )}
                {adminUser.role === 'JOMY_SUPER_ADMIN' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('MASTER_DECK')}
                    className={`w-full text-left px-3 py-1.5 rounded-xl text-[11px] font-mono ${
                      activeTab === 'MASTER_DECK'
                        ? 'bg-[#2BEE34] text-black font-bold'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    Master Deck (UXME8K)
                  </button>
                )}
                {(adminUser.role === 'JOMY_SUPER_ADMIN' ||
                  overview?.actorPermissions?.canManageLicenses) && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('INQUIRIES')}
                    className={`w-full text-left px-3 py-1.5 rounded-xl text-[11px] font-mono ${
                      activeTab === 'INQUIRIES'
                        ? 'bg-[#2BEE34] text-black font-bold'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    Sales &amp; Inquiries ({overview?.metrics.pendingApprovals || 0})
                  </button>
                )}
              </div>
            </nav>
          </aside>

          {/* Main Admin Module Viewport */}
          <div className="flex-1 min-w-0 w-full space-y-5">

        {/* ================================================================
            TAB 0 (DEFAULT): SIMPLE JOMY ADMIN DICE & NUMBER CONTROL PANEL
            Connected directly to the existing normal LUDO MASTER game engine
           ================================================================ */}
        {activeTab === 'DICE_CONTROL' && overview && (() => {
          const selectedMatch = overview.activeMatches.find(
            (m) => m.roomId === selectedColorRoom
          );
          const isPublicCompRoom = Boolean(selectedMatch?.isPublic);
          const selectedColorSlot = activeRoomColors?.[selectedDiceColor];
          const selectedLiveSeat = selectedMatch?.players.find(
            (p) => p.color === selectedDiceColor
          );
          const currentDiceSetting =
            selectedColorSlot?.sandboxDicePreference ?? 'RANDOM';
          const isControlEnabled =
            selectedColorSlot
              ? Boolean(
                  selectedColorSlot.controllerEnabled &&
                    selectedColorSlot.diceCommandPermitted
                )
              : true;
          const activeTurnColor: PlayerColor | null =
            selectedMatch?.activeTurnColor ||
            (selectedMatch && typeof selectedMatch.activeColorIndex === 'number'
              ? selectedMatch.players[selectedMatch.activeColorIndex]?.color || null
              : null);
          const lastDiceVal =
            selectedMatch?.currentDice ??
            selectedMatch?.lastRolledDice ??
            selectedMatch?.lastEvent?.diceValue ??
            null;

          return (
            <div className="max-w-4xl mx-auto space-y-5">
              {/* Simple Panel Header Banner */}
              <div className="rounded-3xl bg-[#1A1A22] border-2 border-[#2BEE34]/45 p-5 shadow-2xl space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-2xl bg-[#2BEE34] text-black flex items-center justify-center shadow-[0_0_16px_rgba(43,238,52,0.4)]">
                      <Dices size={24} />
                    </div>
                    <div>
                      <h2 className="font-['Chakra_Petch'] font-extrabold text-lg sm:text-xl text-white uppercase tracking-wider">
                        JOMY ADMIN · NUMBER CONTROL &amp; DICE CONTROL PANEL
                      </h2>
                      <p className="text-xs text-neutral-400">
                        Direct Server-Authoritative Control Connected to LUDO MASTER Game Engine
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={diceControlBusy}
                      onClick={() => handleCreatePrivateTestRoomFromAdmin(2)}
                      className="px-3 py-1.5 rounded-xl bg-[#2BEE34]/15 hover:bg-[#2BEE34]/25 border border-[#2BEE34]/40 text-[#2BEE34] font-['Chakra_Petch'] font-bold text-xs uppercase"
                    >
                      + New 2P Private Test Room
                    </button>
                    <button
                      type="button"
                      disabled={diceControlBusy}
                      onClick={() => handleCreatePrivateTestRoomFromAdmin(4)}
                      className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-neutral-200 font-['Chakra_Petch'] font-bold text-xs uppercase"
                    >
                      + New 4P Private Test Room
                    </button>
                  </div>
                </div>

                {/* STEP 1: SELECT AUTHORIZED PRIVATE TEST ROOM */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                  <div className="md:col-span-6">
                    <label className="block text-xs font-['Chakra_Petch'] font-bold uppercase text-neutral-300 mb-1.5">
                      1. Select Authorized Private Test Room
                    </label>
                    <select
                      value={selectedColorRoom}
                      onChange={(e) => {
                        setSelectedColorRoom(e.target.value);
                        ensureColorRoomLoaded(e.target.value);
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#121216] border border-[#2BEE34]/50 text-sm font-mono font-bold text-[#2BEE34] focus:outline-none"
                    >
                      {knownColorRoomIds.map((rm) => {
                        const matchInfo = overview.activeMatches.find((m) => m.roomId === rm);
                        const roomTag = matchInfo
                          ? matchInfo.isPublic
                            ? 'PUBLIC COMPETITIVE (FAIR RNG ONLY)'
                            : `PRIVATE TEST ROOM (${matchInfo.playerCount}P · ${matchInfo.turnPhase})`
                          : 'PRIVATE SANDBOX ROOM';
                        return (
                          <option key={rm} value={rm}>
                            ROOM {rm} — {roomTag}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div className="md:col-span-6">
                    <label className="block text-xs font-['Chakra_Petch'] font-bold uppercase text-neutral-400 mb-1.5">
                      Or Enter Room Code Directly
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={8}
                        value={customRoomInput}
                        onChange={(e) => setCustomRoomInput(e.target.value.toUpperCase())}
                        placeholder="Enter 4–8 char room code (e.g. UXME8K)"
                        className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#121216] border border-white/15 text-sm font-mono font-bold text-white uppercase focus:outline-none focus:border-[#2BEE34]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const clean = customRoomInput.trim().toUpperCase();
                          if (/^[A-Z0-9]{4,8}$/.test(clean)) {
                            setSelectedColorRoom(clean);
                            setCustomRoomInput('');
                            ensureColorRoomLoaded(clean);
                          }
                        }}
                        className="px-4 py-2.5 rounded-xl bg-[#2BEE34] hover:bg-[#35ff3f] text-black font-['Chakra_Petch'] font-extrabold text-xs uppercase"
                      >
                        Select Room
                      </button>
                    </div>
                  </div>
                </div>

                {/* Public Competitive Room Warning vs Private Sandbox Badge */}
                {isPublicCompRoom ? (
                  <div className="p-3.5 rounded-2xl bg-red-950/60 border border-red-500/50 text-red-200 text-xs flex items-center gap-2.5">
                    <Lock size={18} className="text-red-400 shrink-0" />
                    <div>
                      <strong className="uppercase text-red-300">
                        Public Competitive Room ({selectedColorRoom}) — Overrides Rejected:
                      </strong>{' '}
                      Public competitive rooms always use fair server-authoritative random dice. Any
                      manual dice override attempt in this room is rejected server-side.
                    </div>
                  </div>
                ) : (
                  <div className="p-3 rounded-2xl bg-[#142617] border border-[#2BEE34]/40 text-[#2BEE34] text-xs flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldCheck size={16} className="shrink-0" />
                      <span>
                        <strong>Authorized Private Test Room ({selectedColorRoom}):</strong> Connected
                        to server-authoritative Ludo Master game engine.
                      </span>
                    </div>
                    {selectedMatch && (
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-white">
                        <span className="bg-black/40 px-2.5 py-1 rounded-lg border border-white/10">
                          Turn:{' '}
                          <strong className="text-[#2BEE34]">
                            {activeTurnColor || 'WAITING'}
                          </strong>
                        </span>
                        <span className="bg-black/40 px-2.5 py-1 rounded-lg border border-white/10">
                          Phase: {selectedMatch.turnPhase}
                        </span>
                        <span className="bg-black/40 px-2.5 py-1 rounded-lg border border-white/10">
                          Last Dice:{' '}
                          <strong className="text-[#2BEE34]">
                            {lastDiceVal ?? '—'}
                          </strong>
                        </span>
                        <span className="bg-black/40 px-2.5 py-1 rounded-lg border border-white/10">
                          Connected: {selectedMatch.connectedCount}/{selectedMatch.playerCount}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* STEP 2: SELECT PLAYER COLOUR (RED, GREEN, YELLOW, BLUE) */}
                <div className="space-y-2">
                  <label className="block text-xs font-['Chakra_Petch'] font-bold uppercase text-neutral-300">
                    2. Select Player Colour (RED, GREEN, YELLOW, BLUE)
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {ALL_COLORS.map((col) => {
                      const slot = activeRoomColors?.[col];
                      const seat = selectedMatch?.players.find((p) => p.color === col);
                      const pref = slot?.sandboxDicePreference ?? 'RANDOM';
                      const enabled = slot
                        ? Boolean(slot.controllerEnabled && slot.diceCommandPermitted)
                        : true;
                      const isSelected = selectedDiceColor === col;

                      return (
                        <button
                          key={col}
                          type="button"
                          onClick={() => setSelectedDiceColor(col)}
                          className={`p-3.5 rounded-2xl border-2 text-left transition-all flex flex-col justify-between gap-2 ${
                            isSelected
                              ? `${COLOR_HEADER_STYLES[col]} ring-2 ring-[#2BEE34] scale-[1.01]`
                              : 'bg-[#121216] border-white/10 hover:border-white/25'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`px-2.5 py-0.5 rounded font-['Chakra_Petch'] font-extrabold text-xs uppercase ${COLOR_PILL_STYLES[col]}`}
                              >
                                {col}
                              </span>
                              {activeTurnColor === col && (
                                <span className="px-1.5 py-0.5 rounded bg-[#2BEE34] text-black font-['Chakra_Petch'] font-extrabold text-[9px] uppercase animate-pulse">
                                  TURN
                                </span>
                              )}
                            </div>
                            <span
                              className={`text-[10px] font-mono px-1.5 py-0.5 rounded uppercase ${
                                enabled
                                  ? 'bg-[#142617] text-[#2BEE34] border border-[#2BEE34]/30'
                                  : 'bg-red-950/60 text-red-300 border border-red-500/30'
                              }`}
                            >
                              {enabled ? 'ON' : 'OFF'}
                            </span>
                          </div>

                          <div className="text-xs font-semibold text-white truncate">
                            {seat?.name || slot?.assignedPlayerName || `Player (${col})`}
                          </div>

                          <div className="flex items-center justify-between text-[11px] font-mono pt-1 border-t border-white/10">
                            <span className="text-neutral-400">Dice:</span>
                            <span className="font-bold text-[#2BEE34]">
                              {pref === 'RANDOM' ? '🎲 RANDOM' : `🎯 NUM ${pref}`}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* CURRENT SELECTION & CONTROL STATUS SUMMARY BAR */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-2xl bg-[#121216] border border-white/15">
                  <div>
                    <div className="text-[10px] font-mono uppercase text-neutral-400">
                      Selected Room
                    </div>
                    <div className="font-mono font-extrabold text-base text-[#2BEE34] mt-0.5">
                      {selectedColorRoom}
                    </div>
                    <div className="text-[10px] text-neutral-400">
                      {isPublicCompRoom ? 'Public (Fair RNG)' : 'Private Test Room'}
                    </div>
                  </div>

                  <div>
                    <div className="text-[10px] font-mono uppercase text-neutral-400">
                      Selected Player
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span
                        className={`px-2 py-0.5 rounded font-['Chakra_Petch'] font-extrabold text-xs uppercase ${COLOR_PILL_STYLES[selectedDiceColor]}`}
                      >
                        {selectedDiceColor}
                      </span>
                      <span className="text-xs font-bold text-white truncate">
                        {selectedLiveSeat?.name ||
                          selectedColorSlot?.assignedPlayerName ||
                          `Player (${selectedDiceColor})`}
                      </span>
                    </div>
                    <div className="text-[10px] text-neutral-400 mt-0.5">
                      {selectedLiveSeat?.isConnected ? 'Device Connected' : 'Ready for Player'}
                    </div>
                  </div>

                  <div>
                    <div className="text-[10px] font-mono uppercase text-neutral-400">
                      Current Dice Setting
                    </div>
                    <div className="font-['Chakra_Petch'] font-extrabold text-base text-[#2BEE34] mt-0.5">
                      {currentDiceSetting === 'RANDOM'
                        ? 'RANDOM (1–6)'
                        : `NUMBER ${currentDiceSetting}`}
                    </div>
                    <div className="text-[10px] text-neutral-400">
                      {currentDiceSetting === 'RANDOM'
                        ? 'Server Random Roll'
                        : `Manual Override = ${currentDiceSetting}`}
                    </div>
                  </div>

                  <div>
                    <div className="text-[10px] font-mono uppercase text-neutral-400">
                      Control Status
                    </div>
                    <div
                      className={`font-['Chakra_Petch'] font-extrabold text-base mt-0.5 ${
                        isControlEnabled && !isPublicCompRoom ? 'text-[#2BEE34]' : 'text-red-400'
                      }`}
                    >
                      {isPublicCompRoom
                        ? 'LOCKED (PUBLIC)'
                        : isControlEnabled
                        ? 'ENABLED'
                        : 'DISABLED'}
                    </div>
                    <div className="text-[10px] text-neutral-400">
                      {isControlEnabled ? 'Override Active' : 'Bypassed (Fair RNG)'}
                    </div>
                  </div>
                </div>

                {/* STEP 3 & 4: ENABLE/DISABLE CONTROLS + DICE & NUMBER CONTROL (RANDOM OR 1-6) */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                  {/* Left: Enable / Disable Control Toggle + Live Dice Visual */}
                  <div className="lg:col-span-5 p-4 rounded-2xl bg-[#121216] border border-white/10 flex flex-col justify-between gap-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-xs font-['Chakra_Petch'] font-bold uppercase text-white">
                          3. Control Power ({selectedDiceColor})
                        </div>
                        <div className="text-[11px] text-neutral-400">
                          Enable or disable dice control for {selectedDiceColor}
                        </div>
                      </div>
                      <DiceFace
                        value={
                          ((typeof currentDiceSetting === 'number'
                            ? currentDiceSetting
                            : selectedMatch?.currentDice || 6) as DiceValue)
                        }
                        size="md"
                        isRolling={diceControlBusy}
                        isPoweredOn={isControlEnabled && !isPublicCompRoom}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={diceControlBusy}
                        onClick={() =>
                          handleAdminDiceControlAction({
                            roomCode: selectedColorRoom,
                            color: selectedDiceColor,
                            enabled: true,
                          })
                        }
                        className={`py-2.5 px-3 rounded-xl font-['Chakra_Petch'] font-extrabold text-xs uppercase border transition-all flex items-center justify-center gap-1.5 ${
                          isControlEnabled
                            ? 'bg-[#2BEE34] text-black border-[#2BEE34] shadow-[0_0_12px_rgba(43,238,52,0.35)]'
                            : 'bg-[#1A1A22] text-neutral-300 border-white/10 hover:text-white'
                        }`}
                      >
                        <Power size={14} />
                        <span>ENABLE</span>
                      </button>

                      <button
                        type="button"
                        disabled={diceControlBusy}
                        onClick={() =>
                          handleAdminDiceControlAction({
                            roomCode: selectedColorRoom,
                            color: selectedDiceColor,
                            enabled: false,
                          })
                        }
                        className={`py-2.5 px-3 rounded-xl font-['Chakra_Petch'] font-extrabold text-xs uppercase border transition-all flex items-center justify-center gap-1.5 ${
                          !isControlEnabled
                            ? 'bg-red-600 text-white border-red-400'
                            : 'bg-[#1A1A22] text-neutral-300 border-white/10 hover:text-white'
                        }`}
                      >
                        <Power size={14} />
                        <span>DISABLE</span>
                      </button>
                    </div>
                  </div>

                  {/* Right: NUMBER CONTROL (1 to 6) & DICE CONTROL (RANDOM) */}
                  <div className="lg:col-span-7 p-4 rounded-2xl bg-[#121216] border border-white/10 space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-xs font-['Chakra_Petch'] font-bold uppercase text-white">
                          4. Number Control &amp; Dice Control ({selectedDiceColor})
                        </div>
                        <div className="text-[11px] text-neutral-400">
                          Select RANDOM or manually choose a dice number from 1 to 6
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded font-['Chakra_Petch'] font-extrabold text-xs uppercase ${COLOR_PILL_STYLES[selectedDiceColor]}`}
                      >
                        {selectedDiceColor}
                      </span>
                    </div>

                    {/* Number Control Buttons 1 - 6 */}
                    <div className="grid grid-cols-6 gap-2">
                      {([1, 2, 3, 4, 5, 6] as const).map((num) => {
                        const isSelectedNum = currentDiceSetting === num;
                        return (
                          <button
                            key={num}
                            type="button"
                            disabled={diceControlBusy}
                            onClick={() =>
                              handleAdminDiceControlAction({
                                roomCode: selectedColorRoom,
                                color: selectedDiceColor,
                                enabled: true,
                                diceSetting: num,
                              })
                            }
                            className={`py-3.5 rounded-xl font-['Chakra_Petch'] font-extrabold text-lg border-2 transition-all ${
                              isSelectedNum
                                ? 'bg-[#2BEE34] text-black border-white shadow-[0_0_16px_rgba(43,238,52,0.45)] scale-[1.03]'
                                : 'bg-[#1A1A22] text-white border-white/15 hover:border-[#2BEE34]/60'
                            }`}
                          >
                            {num}
                          </button>
                        );
                      })}
                    </div>

                    {/* RANDOM Mode Button + Execute Immediate Server Roll Button */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                      <button
                        type="button"
                        disabled={diceControlBusy}
                        onClick={() =>
                          handleAdminDiceControlAction({
                            roomCode: selectedColorRoom,
                            color: selectedDiceColor,
                            diceSetting: 'RANDOM',
                          })
                        }
                        className={`py-3 px-4 rounded-xl font-['Chakra_Petch'] font-extrabold text-xs uppercase border-2 transition-all flex items-center justify-center gap-2 ${
                          currentDiceSetting === 'RANDOM'
                            ? 'bg-[#2BEE34] text-black border-white shadow-[0_0_14px_rgba(43,238,52,0.35)]'
                            : 'bg-[#1A1A22] text-neutral-200 border-white/15 hover:border-[#2BEE34]/50'
                        }`}
                      >
                        <Dices size={16} />
                        <span>RANDOM MODE (1–6)</span>
                      </button>

                      <button
                        type="button"
                        disabled={diceControlBusy}
                        onClick={() =>
                          handleAdminDiceControlAction({
                            roomCode: selectedColorRoom,
                            color: selectedDiceColor,
                            enabled: true,
                            diceSetting: currentDiceSetting,
                            executeRollNow: true,
                          })
                        }
                        className="py-3 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-['Chakra_Petch'] font-extrabold text-xs uppercase border-2 border-amber-200 transition-all flex items-center justify-center gap-2 shadow-lg"
                      >
                        <Sliders size={16} />
                        <span>
                          Roll {selectedDiceColor} Now (
                          {currentDiceSetting === 'RANDOM' ? 'RND' : currentDiceSetting})
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Feedback Banner */}
                {diceControlFeedback && (
                  <div
                    className={`p-3.5 rounded-2xl text-xs font-mono border flex items-center gap-2 ${
                      diceControlFeedback.type === 'ok'
                        ? 'bg-[#142617] border-[#2BEE34]/50 text-[#2BEE34]'
                        : 'bg-red-950/60 border-red-500/50 text-red-200'
                    }`}
                  >
                    {diceControlFeedback.type === 'ok' ? (
                      <CheckCircle2 size={15} className="shrink-0" />
                    ) : (
                      <AlertTriangle size={15} className="shrink-0 text-red-400" />
                    )}
                    <span>{diceControlFeedback.text}</span>
                  </div>
                )}

                {/* All 4 Colours Quick Number Control Strip */}
                <div className="pt-3 border-t border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-['Chakra_Petch'] font-bold uppercase text-neutral-300">
                      All 4 Colours Quick Dice Overview — Room {selectedColorRoom}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        ALL_COLORS.forEach((col) => {
                          handleUpdateColorSlot(selectedColorRoom, col, {
                            sandboxDicePreference: 'RANDOM',
                          });
                        });
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-mono text-[#2BEE34]"
                    >
                      Reset All 4 Colours to RANDOM
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {ALL_COLORS.map((col) => {
                      const slot = activeRoomColors?.[col];
                      const pref = slot?.sandboxDicePreference ?? 'RANDOM';
                      const enabled = slot
                        ? Boolean(slot.controllerEnabled && slot.diceCommandPermitted)
                        : true;
                      return (
                        <div
                          key={col}
                          className="p-2.5 rounded-xl bg-[#121216] border border-white/10 space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <span
                              className={`px-2 py-0.5 rounded font-['Chakra_Petch'] font-extrabold text-[11px] uppercase ${COLOR_PILL_STYLES[col]}`}
                            >
                              {col}
                            </span>
                            <span className="text-[10px] font-mono text-neutral-300">
                              {enabled ? (pref === 'RANDOM' ? 'RND' : `FIXED ${pref}`) : 'DISABLED'}
                            </span>
                          </div>
                          <div className="grid grid-cols-7 gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedDiceColor(col);
                                handleAdminDiceControlAction({
                                  roomCode: selectedColorRoom,
                                  color: col,
                                  enabled: true,
                                  diceSetting: 'RANDOM',
                                });
                              }}
                              className={`py-1 rounded text-[9px] font-mono font-bold uppercase border ${
                                pref === 'RANDOM'
                                  ? 'bg-[#2BEE34] text-black border-[#2BEE34]'
                                  : 'bg-black/40 text-neutral-400 border-white/10'
                              }`}
                            >
                              RND
                            </button>
                            {([1, 2, 3, 4, 5, 6] as const).map((n) => (
                              <button
                                key={n}
                                type="button"
                                onClick={() => {
                                  setSelectedDiceColor(col);
                                  handleAdminDiceControlAction({
                                    roomCode: selectedColorRoom,
                                    color: col,
                                    enabled: true,
                                    diceSetting: n,
                                  });
                                }}
                                className={`py-1 rounded text-[11px] font-mono font-bold border ${
                                  pref === n
                                    ? `${COLOR_PILL_STYLES[col]} border-white`
                                    : 'bg-black/40 text-neutral-300 border-white/10'
                                }`}
                              >
                                {n}
                              </button>
                            ))}
                          </div>
                          <div className="flex items-center gap-1.5 pt-1">
                            <button
                              type="button"
                              disabled={diceControlBusy}
                              onClick={() => {
                                setSelectedDiceColor(col);
                                handleAdminDiceControlAction({
                                  roomCode: selectedColorRoom,
                                  color: col,
                                  enabled: !enabled,
                                });
                              }}
                              className={`px-2 py-1 rounded text-[10px] font-['Chakra_Petch'] font-bold uppercase border ${
                                enabled
                                  ? 'bg-[#142617] text-[#2BEE34] border-[#2BEE34]/40'
                                  : 'bg-red-950/60 text-red-300 border-red-500/40'
                              }`}
                            >
                              {enabled ? 'ON' : 'OFF'}
                            </button>
                            <button
                              type="button"
                              disabled={diceControlBusy}
                              onClick={() => {
                                setSelectedDiceColor(col);
                                handleAdminDiceControlAction({
                                  roomCode: selectedColorRoom,
                                  color: col,
                                  enabled: true,
                                  diceSetting: pref,
                                  executeRollNow: true,
                                });
                              }}
                              className="flex-1 py-1 px-2 rounded bg-amber-400/90 hover:bg-amber-300 text-black font-['Chakra_Petch'] font-extrabold text-[10px] uppercase text-center"
                            >
                              Roll {col} ({pref === 'RANDOM' ? 'RND' : pref})
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* ================================================================
            TAB 1: CENTRAL COMMAND DASHBOARD
           ================================================================ */}
        {activeTab === 'COMMAND' && overview && (
          <div className="space-y-5">
            {/* Search & Colour Filter Bar */}
            <div className="p-3.5 rounded-2xl bg-[#1A1A22] border border-white/10 flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[240px]">
                <Search
                  size={15}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400"
                />
                <input
                  type="text"
                  value={globalSearch}
                  onChange={(e) => setGlobalSearch(e.target.value)}
                  placeholder="Filter Central Command by customer, controller ID, room ID, or device..."
                  className="w-full pl-9 pr-4 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white focus:outline-none focus:border-[#2BEE34]"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-mono text-neutral-400 uppercase mr-1">
                  Colour Filter:
                </span>
                <button
                  type="button"
                  onClick={() => setColorFilter('ALL')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-['Chakra_Petch'] font-bold uppercase border ${
                    colorFilter === 'ALL'
                      ? 'bg-[#2BEE34] text-black border-[#2BEE34]'
                      : 'bg-[#121216] text-neutral-400 border-white/10'
                  }`}
                >
                  ALL
                </button>
                {ALL_COLORS.map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => setColorFilter(col)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-['Chakra_Petch'] font-bold uppercase border ${
                      colorFilter === col
                        ? `${COLOR_PILL_STYLES[col]} border-white/40`
                        : 'bg-[#121216] text-neutral-400 border-white/10 hover:text-white'
                    }`}
                  >
                    {col}
                  </button>
                ))}
              </div>
            </div>

            {/* 4-Colour Assignments Summary Matrix Across Active Rooms */}
            <div className="rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white flex items-center gap-2">
                  <Palette size={16} className="text-[#2BEE34]" />
                  <span>Live 4-Colour Assignments &amp; Players by Colour</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('COLORS')}
                  className="px-3 py-1 rounded-lg bg-[#2BEE34]/15 border border-[#2BEE34]/40 text-[#2BEE34] text-xs font-bold uppercase"
                >
                  Configure 4-Colour Permissions →
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                {ALL_COLORS.filter((c) => colorFilter === 'ALL' || c === colorFilter).map(
                  (color) => {
                    const roomSlot =
                      overview.colorAssignments?.[selectedColorRoom]?.[color] ||
                      overview.colorAssignments?.['UXME8K']?.[color];
                    const activeMatch = overview.activeMatches.find(
                      (m) => m.roomId === selectedColorRoom
                    );
                    const livePlayer = activeMatch?.players.find((p) => p.color === color);

                    return (
                      <div
                        key={color}
                        className="p-3.5 rounded-2xl bg-[#121216] border border-white/10 space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span
                            className={`px-2.5 py-0.5 rounded font-['Chakra_Petch'] font-extrabold text-xs uppercase ${COLOR_PILL_STYLES[color]}`}
                          >
                            {color}
                          </span>
                          <span className="font-mono text-[11px] text-neutral-400">
                            Room {selectedColorRoom}
                          </span>
                        </div>

                        <div className="space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span className="text-neutral-400">Player:</span>
                            <span className="font-semibold text-white">
                              {livePlayer?.name ||
                                roomSlot?.assignedPlayerName ||
                                'Unassigned / Open'}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-neutral-400">Customer:</span>
                            <span className="font-mono text-neutral-200 truncate max-w-[140px]">
                              {roomSlot?.assignedCustomerEmail || 'JOMY Root'}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-neutral-400">Controller:</span>
                            <span className="font-mono text-[#2BEE34]">
                              {roomSlot?.assignedControllerId || 'None'}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-neutral-400">Dice Inject:</span>
                            <span
                              className={
                                roomSlot?.controllerEnabled && roomSlot?.diceCommandPermitted
                                  ? 'text-[#2BEE34] font-semibold'
                                  : 'text-red-400 font-semibold'
                              }
                            >
                              {roomSlot?.controllerEnabled && roomSlot?.diceCommandPermitted
                                ? 'PERMITTED'
                                : 'DISABLED'}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  }
                )}
              </div>
            </div>

            {/* Middle Row: Filtered Controllers & Recent Controller Commands */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Controllers & Assigned Colours */}
              <div className="lg:col-span-7 rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3">
                <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white">
                  Controllers &amp; Colour Authority ({filteredDashboardControllers.length})
                </h2>
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {filteredDashboardControllers.map((c) => (
                    <div
                      key={c.id}
                      className="p-3 rounded-xl bg-[#121216] border border-white/10 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-xs text-[#2BEE34]">
                            {c.id}
                          </span>
                          <span className="font-bold text-xs text-white">{c.name}</span>
                          <span
                            className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                              c.status === 'ACTIVE'
                                ? 'bg-[#162d19] text-[#2BEE34]'
                                : 'bg-red-950/60 text-red-300'
                            }`}
                          >
                            {c.status}
                          </span>
                        </div>
                        <div className="text-[11px] text-neutral-400 mt-0.5">
                          Owner: {c.customerEmail} · Room:{' '}
                          <strong className="text-[#2BEE34] font-mono">{c.activeRoomCode}</strong> ·
                          Devices: {c.authorizedDevices.length}/{c.maxDevices}
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        {(c.assignedColors || ALL_COLORS).map((col) => (
                          <span
                            key={col}
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${COLOR_PILL_STYLES[col]}`}
                          >
                            {col}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Recent Controller Commands Feed */}
              <div className="lg:col-span-5 rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3">
                <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white">
                  Recent Controller Commands ({filteredRecentCommands.length})
                </h2>
                {filteredRecentCommands.length === 0 ? (
                  <p className="text-xs text-neutral-500 py-6 text-center">
                    No matching controller commands recorded yet.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-80 overflow-y-auto">
                    {filteredRecentCommands.map((cmd) => (
                      <div
                        key={cmd.id}
                        className="p-2.5 rounded-xl bg-[#121216] border border-white/10 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-7 h-7 rounded-lg bg-[#2BEE34]/20 border border-[#2BEE34]/50 text-[#2BEE34] font-bold flex items-center justify-center shrink-0">
                            {cmd.diceValue}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-bold text-white">
                                {cmd.roomCode}
                              </span>
                              {cmd.targetColor && (
                                <span
                                  className={`px-1.5 py-0.2 rounded text-[9px] font-bold ${
                                    COLOR_PILL_STYLES[cmd.targetColor]
                                  }`}
                                >
                                  {cmd.targetColor}
                                </span>
                              )}
                              <span className="text-[10px] font-mono text-neutral-400 truncate">
                                {cmd.controllerId}
                              </span>
                            </div>
                            <div className="text-[11px] text-neutral-400 truncate">
                              {cmd.statusMessage}
                            </div>
                          </div>
                        </div>

                        <div className="text-right font-mono text-[10px] shrink-0">
                          <div
                            className={
                              cmd.ackConfirmed ? 'text-[#2BEE34] font-bold' : 'text-amber-400'
                            }
                          >
                            {cmd.ackConfirmed ? 'ACK' : 'SENT'}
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
            </div>

            {/* Security & Connection Alerts Strip */}
            <div className="rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-amber-400 font-['Chakra_Petch'] font-bold text-sm uppercase">
                <AlertTriangle size={16} />
                <span>Live Security &amp; Connection Alerts ({overview.securityAlerts.length})</span>
              </div>
              {overview.securityAlerts.length === 0 ? (
                <div className="text-xs text-neutral-400 py-2">
                  No security violations or unauthorized command attempts detected.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {overview.securityAlerts.slice(0, 15).map((al) => (
                    <div
                      key={al.id}
                      className="p-2.5 rounded-xl bg-[#121216] border border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs font-mono"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            al.severity === 'CRITICAL'
                              ? 'bg-red-600 text-white'
                              : al.severity === 'WARNING'
                              ? 'bg-amber-500 text-black'
                              : 'bg-blue-600 text-white'
                          }`}
                        >
                          {al.severity}
                        </span>
                        <span className="text-[#2BEE34]">[{al.category}]</span>
                        <span className="text-white">{al.message}</span>
                      </div>
                      <div className="text-[10px] text-neutral-400">
                        Actor/Device: {al.actorOrDevice} ·{' '}
                        {new Date(al.timestamp).toLocaleTimeString()}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================================================================
            TAB 2: FOUR-COLOUR MANAGEMENT & PER-PLAYER PERMISSIONS
           ================================================================ */}
        {activeTab === 'COLORS' && overview && (
          <div className="space-y-5">
            {/* Global Policy & Room Selector Header */}
            <div className="p-4 rounded-2xl bg-[#1A1A22] border border-white/10 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-['Chakra_Petch'] font-extrabold text-base uppercase text-white flex items-center gap-2">
                    <Palette size={18} className="text-[#2BEE34]" />
                    <span>Four-Colour Management &amp; Per-Player Permissions</span>
                  </h2>
                  <p className="text-xs text-neutral-400">
                    Independently assign players, customers, controllers, devices, and granular
                    game permissions for RED, GREEN, YELLOW, and BLUE.
                  </p>
                </div>

                {/* Room Switcher */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-mono text-neutral-400 uppercase">Room:</span>
                  <select
                    value={selectedColorRoom}
                    onChange={(e) => {
                      setSelectedColorRoom(e.target.value);
                      ensureColorRoomLoaded(e.target.value);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[#121216] border border-[#2BEE34]/50 text-xs font-mono font-bold text-[#2BEE34]"
                  >
                    {knownColorRoomIds.map((rm) => (
                      <option key={rm} value={rm}>
                        ROOM {rm}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      maxLength={8}
                      value={customRoomInput}
                      onChange={(e) => setCustomRoomInput(e.target.value.toUpperCase())}
                      placeholder="Inspect Room..."
                      className="w-28 px-2.5 py-1.5 rounded-xl bg-[#121216] border border-white/15 text-xs font-mono text-white uppercase"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const clean = customRoomInput.trim().toUpperCase();
                        if (/^[A-Z0-9]{4,8}$/.test(clean)) {
                          setSelectedColorRoom(clean);
                          setCustomRoomInput('');
                          ensureColorRoomLoaded(clean);
                        }
                      }}
                      className="px-3 py-1.5 rounded-xl bg-[#2BEE34] text-black font-bold text-xs uppercase"
                    >
                      Load
                    </button>
                  </div>
                </div>
              </div>

              {/* Configurable Assignment Policy Bar */}
              <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-neutral-300">
                  <Settings size={15} className="text-[#2BEE34]" />
                  <span className="font-semibold uppercase">Colour Assignment Policy:</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      {
                        id: 'ONE_CONTROLLER_PER_COLOR',
                        label: 'One Controller Per Colour',
                      },
                      {
                        id: 'SEPARATE_CONTROLLER_PER_PLAYER',
                        label: 'Separate Controller Every Player',
                      },
                      {
                        id: 'CUSTOMER_MULTI_COLOR',
                        label: 'Customer Managing Multiple Colours',
                      },
                      {
                        id: 'ADMIN_MANAGED_REASSIGNMENT',
                        label: 'Admin-Managed Colour Reassignment',
                      },
                    ] as Array<{ id: ColorAssignmentPolicy; label: string }>
                  ).map((pol) => (
                    <button
                      key={pol.id}
                      type="button"
                      onClick={() => handleUpdateColorPolicy(pol.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-['Chakra_Petch'] font-bold uppercase border transition-all ${
                        overview.colorPolicy === pol.id
                          ? 'bg-[#2BEE34] text-black border-[#2BEE34]'
                          : 'bg-[#121216] text-neutral-400 border-white/10 hover:text-white'
                      }`}
                    >
                      {pol.label}
                    </button>
                  ))}
                </div>
              </div>

              {colorStatusBanner && (
                <div
                  className={`p-3 rounded-xl text-xs font-mono border flex items-center gap-2 ${
                    colorStatusBanner.type === 'ok'
                      ? 'bg-[#142617] border-[#2BEE34]/40 text-[#2BEE34]'
                      : 'bg-red-950/50 border-red-500/40 text-red-300'
                  }`}
                >
                  {colorStatusBanner.type === 'ok' ? (
                    <CheckCircle2 size={14} />
                  ) : (
                    <AlertTriangle size={14} />
                  )}
                  <span>{colorStatusBanner.text}</span>
                </div>
              )}
            </div>

            {/* 4 Independent Colour Management Cards: RED, GREEN, YELLOW, BLUE */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {ALL_COLORS.map((color) => {
                const slot = activeRoomColors?.[color];
                const liveMatch = overview.activeMatches.find(
                  (m) => m.roomId === selectedColorRoom
                );
                const livePlayer = liveMatch?.players.find((p) => p.color === color);

                return (
                  <div
                    key={color}
                    className="rounded-2xl bg-[#1A1A22] border border-white/10 overflow-hidden flex flex-col justify-between"
                  >
                    {/* Colour Card Header */}
                    <div
                      className={`p-3.5 border-b flex items-center justify-between ${COLOR_HEADER_STYLES[color]}`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`px-3 py-1 rounded-lg font-['Chakra_Petch'] font-extrabold text-sm uppercase ${COLOR_PILL_STYLES[color]}`}
                        >
                          {color}
                        </span>
                        <div>
                          <div className="text-xs font-bold text-white">
                            Room {selectedColorRoom} ·{' '}
                            {livePlayer?.isConnected
                              ? `ONLINE (${livePlayer.name})`
                              : slot?.assignedPlayerName
                              ? `Assigned: ${slot.assignedPlayerName}`
                              : 'Seat Open'}
                          </div>
                          <div className="text-[10px] font-mono opacity-80">
                            Controller: {slot?.assignedControllerId || 'Unassigned'} · Owner:{' '}
                            {slot?.assignedCustomerEmail || 'Root'}
                          </div>
                        </div>
                      </div>

                      {/* Clear / Remove Assignment Button */}
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateColorSlot(selectedColorRoom, color, {
                            clearAssignment: true,
                          })
                        }
                        className="px-2.5 py-1 rounded-lg bg-black/40 hover:bg-black/60 text-neutral-200 border border-white/15 text-[11px] font-mono"
                      >
                        Reset Slot
                      </button>
                    </div>

                    {/* Body: Assignments, Toggles & 9 Per-Player Permissions */}
                    <div className="p-4 space-y-4">
                      {/* Player & Customer Assignment Row */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[10px] font-mono text-neutral-400 uppercase mb-1">
                            Assigned Player Name
                          </label>
                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              defaultValue={slot?.assignedPlayerName || ''}
                              placeholder="Player Name..."
                              onBlur={(e) => {
                                const val = e.target.value.trim();
                                if (val !== (slot?.assignedPlayerName || '')) {
                                  handleUpdateColorSlot(selectedColorRoom, color, {
                                    assignedPlayerName: val || null,
                                  });
                                }
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-[#121216] border border-white/15 text-xs text-white"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[10px] font-mono text-neutral-400 uppercase mb-1">
                            Assigned Customer Account
                          </label>
                          <select
                            value={slot?.assignedCustomerId || ''}
                            onChange={(e) =>
                              handleUpdateColorSlot(selectedColorRoom, color, {
                                assignedCustomerId: e.target.value || null,
                              })
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#121216] border border-white/15 text-xs text-white"
                          >
                            <option value="">-- Unassigned (JOMY Root) --</option>
                            {overview.users.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name} ({u.email})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* Controller Instance & Authorized Devices Row */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[10px] font-mono text-neutral-400 uppercase mb-1">
                            Assigned Controller Instance
                          </label>
                          <select
                            value={slot?.assignedControllerId || ''}
                            onChange={(e) =>
                              handleUpdateColorSlot(selectedColorRoom, color, {
                                assignedControllerId: e.target.value || null,
                              })
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#121216] border border-white/15 text-xs font-mono text-[#2BEE34]"
                          >
                            <option value="">-- No Controller Assigned --</option>
                            {overview.controllers.map((ctrl) => (
                              <option key={ctrl.id} value={ctrl.id}>
                                {ctrl.id} · {ctrl.name} ({ctrl.customerEmail})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[10px] font-mono text-neutral-400 uppercase mb-1">
                            Authorized Device IDs (Comma-Separated)
                          </label>
                          <input
                            type="text"
                            key={`${selectedColorRoom}-${color}-${(
                              slot?.authorizedDeviceIds || []
                            ).join(',')}`}
                            defaultValue={(slot?.authorizedDeviceIds || []).join(', ')}
                            placeholder="Any controller-paired device"
                            onBlur={(e) => {
                              const list = e.target.value
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean);
                              handleUpdateColorSlot(selectedColorRoom, color, {
                                authorizedDeviceIds: list,
                              });
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#121216] border border-white/15 text-xs font-mono text-white"
                          />
                        </div>
                      </div>

                      {/* Controller Access & Dice Command Toggles */}
                      <div className="grid grid-cols-2 gap-2.5 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateColorSlot(selectedColorRoom, color, {
                              controllerEnabled: !slot?.controllerEnabled,
                            })
                          }
                          className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-between ${
                            slot?.controllerEnabled !== false
                              ? 'bg-[#142617] border-[#2BEE34]/40 text-[#2BEE34]'
                              : 'bg-red-950/40 border-red-500/30 text-red-300'
                          }`}
                        >
                          <span>Controller Access</span>
                          <span className="font-mono text-[10px] uppercase">
                            {slot?.controllerEnabled !== false ? 'ENABLED' : 'DISABLED'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateColorSlot(selectedColorRoom, color, {
                              diceCommandPermitted: !slot?.diceCommandPermitted,
                            })
                          }
                          className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-between ${
                            slot?.diceCommandPermitted !== false
                              ? 'bg-[#142617] border-[#2BEE34]/40 text-[#2BEE34]'
                              : 'bg-red-950/40 border-red-500/30 text-red-300'
                          }`}
                        >
                          <span>Dice Commands</span>
                          <span className="font-mono text-[10px] uppercase">
                            {slot?.diceCommandPermitted !== false ? 'PERMITTED' : 'BLOCKED'}
                          </span>
                        </button>
                      </div>

                      {/* Colour-Wise Sandbox Dice Preference (RANDOM or 1-6) */}
                      <div className="pt-2 border-t border-white/10 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-mono text-neutral-300 uppercase">
                            Sandbox Dice Preference ({color}):
                          </span>
                          <span className="text-[10px] font-mono text-[#2BEE34]">
                            {slot?.sandboxDicePreference && slot.sandboxDicePreference !== 'RANDOM'
                              ? `FIXED VALUE: ${slot.sandboxDicePreference}`
                              : 'SERVER RANDOM (1–6)'}
                          </span>
                        </div>
                        <div className="grid grid-cols-7 gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateColorSlot(selectedColorRoom, color, {
                                sandboxDicePreference: 'RANDOM',
                              })
                            }
                            className={`py-1.5 rounded-lg text-[10px] font-mono font-bold uppercase border transition-all ${
                              !slot?.sandboxDicePreference ||
                              slot.sandboxDicePreference === 'RANDOM'
                                ? 'bg-[#2BEE34] text-black border-[#2BEE34]'
                                : 'bg-[#121216] text-neutral-400 border-white/10 hover:text-white'
                            }`}
                          >
                            RND
                          </button>
                          {([1, 2, 3, 4, 5, 6] as const).map((num) => (
                            <button
                              key={num}
                              type="button"
                              onClick={() =>
                                handleUpdateColorSlot(selectedColorRoom, color, {
                                  sandboxDicePreference: num,
                                })
                              }
                              className={`py-1.5 rounded-lg text-xs font-mono font-bold border transition-all ${
                                slot?.sandboxDicePreference === num
                                  ? `${COLOR_PILL_STYLES[color]} border-white scale-[1.03]`
                                  : 'bg-[#121216] text-neutral-300 border-white/10 hover:text-white'
                              }`}
                            >
                              {num}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Per-Player Permissions Matrix (9 Granular Permissions) */}
                      <div className="pt-2 border-t border-white/10 space-y-2">
                        <div className="text-[11px] font-mono text-neutral-400 uppercase">
                          Per-Player Gameplay Permissions ({color}):
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {PERMISSION_LABELS.map(({ key, label }) => {
                            const allowed = slot?.playerPermissions?.[key] !== false;
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() =>
                                  handleUpdateColorSlot(selectedColorRoom, color, {
                                    playerPermissions: { [key]: !allowed },
                                  })
                                }
                                className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium text-left flex items-center justify-between transition-all ${
                                  allowed
                                    ? 'bg-[#121216] border-[#2BEE34]/35 text-neutral-100'
                                    : 'bg-red-950/40 border-red-500/40 text-red-300 line-through'
                                }`}
                              >
                                <span className="truncate">{label}</span>
                                <span
                                  className={`w-2 h-2 rounded-full shrink-0 ${
                                    allowed ? 'bg-[#2BEE34]' : 'bg-red-500'
                                  }`}
                                />
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Colour Command History Log */}
                      <div className="pt-2 border-t border-white/10 space-y-1.5">
                        <div className="text-[10px] font-mono text-neutral-400 uppercase">
                          Recent {color} Dice Commands ({slot?.commandHistory?.length || 0})
                        </div>
                        {!slot?.commandHistory || slot.commandHistory.length === 0 ? (
                          <div className="text-[11px] text-neutral-500 py-1">
                            No commands sent for {color} in Room {selectedColorRoom} yet.
                          </div>
                        ) : (
                          <div className="space-y-1 max-h-28 overflow-y-auto font-mono text-[11px]">
                            {slot.commandHistory.slice(0, 6).map((rec) => (
                              <div
                                key={rec.id}
                                className="px-2.5 py-1 rounded bg-[#121216] border border-white/5 flex items-center justify-between"
                              >
                                <span>
                                  <strong className="text-[#2BEE34]">[{rec.diceValue}]</strong> via{' '}
                                  {rec.controllerId}
                                </span>
                                <span
                                  className="truncate max-w-[180px] text-neutral-400"
                                  title={rec.reason}
                                >
                                  {rec.reason}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================================================================
            TAB 3: MULTI-CONTROLLER FACTORY
           ================================================================ */}
        {activeTab === 'FACTORY' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left Column: Create New Controller Form */}
            <form
              onSubmit={handleCreateController}
              className="lg:col-span-4 rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3 h-fit"
            >
              <div className="flex items-center gap-2 text-[#2BEE34] font-['Chakra_Petch'] font-bold text-sm uppercase">
                <Plus size={16} />
                <span>Create New Controller Instance</span>
              </div>

              <div>
                <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                  Controller Name
                </label>
                <input
                  type="text"
                  required
                  value={newCtrlName}
                  onChange={(e) => setNewCtrlName(e.target.value)}
                  placeholder="e.g. Mumbai VIP Controller #1"
                  className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                  Buyer / Customer Email
                </label>
                <input
                  type="email"
                  required
                  value={newCustEmail}
                  onChange={(e) => setNewCustEmail(e.target.value)}
                  placeholder="buyer1@example.com"
                  className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                    Buyer Name
                  </label>
                  <input
                    type="text"
                    value={newCustName}
                    onChange={(e) => setNewCustName(e.target.value)}
                    placeholder="Rajesh Sharma"
                    className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                    Initial Password
                  </label>
                  <input
                    type="text"
                    value={newCustPass}
                    onChange={(e) => setNewCustPass(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-[#2BEE34] font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                    License Tier
                  </label>
                  <select
                    value={newLicenseTier}
                    onChange={(e) =>
                      setNewLicenseTier(
                        e.target.value as 'FREE_TRIAL' | 'MONTHLY' | 'YEARLY' | 'LIFETIME'
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                  >
                    <option value="FREE_TRIAL">FREE TRIAL (7d)</option>
                    <option value="MONTHLY">MONTHLY (30d)</option>
                    <option value="YEARLY">YEARLY (365d)</option>
                    <option value="LIFETIME">LIFETIME</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                    Max Devices
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={newMaxDevices}
                    onChange={(e) => setNewMaxDevices(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                  Authorized Colours for This Controller
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {ALL_COLORS.map((col) => {
                    const active = newAssignedColors.includes(col);
                    return (
                      <button
                        key={col}
                        type="button"
                        onClick={() => toggleNewControllerColor(col)}
                        className={`py-1.5 rounded-lg font-['Chakra_Petch'] font-bold text-xs uppercase border transition-all ${
                          active
                            ? `${COLOR_PILL_STYLES[col]} border-white/40`
                            : 'bg-[#121216] text-neutral-500 border-white/10'
                        }`}
                      >
                        {col}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                  Initial Bound Room Code (Optional)
                </label>
                <input
                  type="text"
                  maxLength={8}
                  value={newRoomCode}
                  onChange={(e) => setNewRoomCode(e.target.value.toUpperCase())}
                  placeholder="Auto-generate 6-char room"
                  className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs font-mono text-[#2BEE34] uppercase"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[#2BEE34] hover:bg-[#35ff3f] text-black font-['Chakra_Petch'] font-extrabold text-xs uppercase tracking-wider"
              >
                Create &amp; Provision Controller
              </button>

              {factoryFeedback && (
                <div className="p-2.5 rounded-xl bg-[#142617] border border-[#2BEE34]/40 text-[#2BEE34] text-xs font-mono">
                  {factoryFeedback}
                </div>
              )}
            </form>

            {/* Right Column: Searchable Controller Instances Table */}
            <div className="lg:col-span-8 rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white">
                  Provisioned Controller Instances ({filteredControllers.length})
                </h2>

                <div className="relative">
                  <Search
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search ID, name, email, room..."
                    className="pl-8 pr-3 py-1.5 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                  />
                </div>
              </div>

              <div className="space-y-2.5 max-h-[540px] overflow-y-auto">
                {filteredControllers.map((ctrl) => (
                  <div
                    key={ctrl.id}
                    className="p-3.5 rounded-2xl bg-[#121216] border border-white/10 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-xs text-[#2BEE34]">
                            {ctrl.id}
                          </span>
                          <span className="font-bold text-sm text-white">{ctrl.name}</span>
                          <span
                            className={`text-[10px] font-mono uppercase ${
                              ctrl.status === 'ACTIVE' ? 'text-[#2BEE34]' : 'text-red-400'
                            }`}
                          >
                            · {ctrl.status}
                          </span>
                        </div>
                        <div className="text-xs text-neutral-400 mt-0.5">
                          Customer: <strong className="text-neutral-200">{ctrl.customerEmail}</strong>{' '}
                          · Room:{' '}
                          <strong className="text-[#2BEE34] font-mono">
                            {ctrl.activeRoomCode}
                          </strong>{' '}
                          · Tier: <strong className="text-white">{ctrl.licenseTier}</strong> ·
                          Devices: {ctrl.authorizedDevices.length}/{ctrl.maxDevices} · Commands:{' '}
                          {ctrl.usageStats.totalCommandsSent}
                        </div>
                      </div>

                      {/* Factory Action Buttons: Clone, Suspend/Restore, +30d, Delete */}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCloneController(ctrl.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs flex items-center gap-1 border border-white/10"
                          title="Clone Controller Instance"
                        >
                          <Copy size={12} />
                          <span>Clone</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleExtendControllerLicense(ctrl.id, 30)}
                          className="px-2.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-[#2BEE34] text-xs font-mono border border-white/10"
                          title="Extend License +30 Days"
                        >
                          +30d
                        </button>

                        {ctrl.id !== 'CTRL-JOMY-MASTER' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleToggleControllerStatus(ctrl.id, ctrl.status)}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 border ${
                                ctrl.status === 'ACTIVE'
                                  ? 'bg-amber-950/40 border-amber-500/30 text-amber-300'
                                  : 'bg-[#172b1a] border-[#2BEE34]/40 text-[#2BEE34]'
                              }`}
                            >
                              <Power size={12} />
                              <span>{ctrl.status === 'ACTIVE' ? 'Suspend' : 'Activate'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setDeleteTargetId(ctrl.id);
                                setDeleteError(null);
                              }}
                              className="p-1.5 rounded-lg bg-red-950/40 hover:bg-red-900/60 border border-red-500/30 text-red-300"
                              title="Delete Controller"
                            >
                              <Trash2 size={13} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Interactive Assigned Colours Toggle Row */}
                    <div className="flex items-center justify-between pt-2 border-t border-white/5 text-xs">
                      <span className="text-[11px] font-mono text-neutral-400">
                        Authorized Colours (Click to Toggle):
                      </span>
                      <div className="flex items-center gap-1.5">
                        {ALL_COLORS.map((col) => {
                          const assigned = (ctrl.assignedColors || ALL_COLORS).includes(col);
                          return (
                            <button
                              key={col}
                              type="button"
                              onClick={() =>
                                handleToggleControllerColor(
                                  ctrl.id,
                                  ctrl.assignedColors || ALL_COLORS,
                                  col
                                )
                              }
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border transition-all ${
                                assigned
                                  ? `${COLOR_PILL_STYLES[col]} border-white/30`
                                  : 'bg-neutral-900 text-neutral-600 border-white/5'
                              }`}
                            >
                              {col}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ================================================================
            TAB 4: MASTER JOMY HARDWARE CONTROLLER DECK (UXME8K)
           ================================================================ */}
        {activeTab === 'MASTER_DECK' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-5">
              <ControllerWorkspace
                defaultRoomCode={selectedColorRoom || 'UXME8K'}
                controllerId="CTRL-JOMY-MASTER"
                authToken={token}
                assignedColors={['RED', 'GREEN', 'YELLOW', 'BLUE']}
              />
            </div>

            {/* Right-hand JOMY Owner Master Quick Console (4-Colour Dice + User Management) */}
            <div className="lg:col-span-7 space-y-4">
              <div className="rounded-2xl bg-[#1A1A22] border border-[#2BEE34]/40 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-['Chakra_Petch'] font-extrabold text-sm uppercase text-[#2BEE34] flex items-center gap-2">
                      <Sliders size={16} />
                      <span>JOMY iPhone Master Controller · 4-Colour Sandbox Matrix</span>
                    </h2>
                    <p className="text-xs text-neutral-400">
                      Synchronized in real time with the iPhone Master Controller Panel &amp; Room{' '}
                      <strong className="text-white font-mono">{selectedColorRoom}</strong>.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={selectedColorRoom}
                      onChange={(e) => {
                        setSelectedColorRoom(e.target.value);
                        ensureColorRoomLoaded(e.target.value);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-[#121216] border border-[#2BEE34]/50 text-xs font-mono font-bold text-[#2BEE34]"
                    >
                      {knownColorRoomIds.map((rm) => (
                        <option key={rm} value={rm}>
                          ROOM {rm}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {ALL_COLORS.map((col) => {
                    const slot = activeRoomColors?.[col];
                    const currentPref = slot?.sandboxDicePreference ?? 'RANDOM';
                    return (
                      <div
                        key={col}
                        className="p-3 rounded-xl bg-[#121216] border border-white/10 space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span
                            className={`px-2.5 py-0.5 rounded font-['Chakra_Petch'] font-extrabold text-xs uppercase ${COLOR_PILL_STYLES[col]}`}
                          >
                            {col}
                          </span>
                          <span className="text-[11px] font-mono text-neutral-300">
                            {currentPref === 'RANDOM' ? '🎲 RANDOM' : `🎯 FIXED: ${currentPref}`}
                          </span>
                        </div>
                        <div className="grid grid-cols-7 gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateColorSlot(selectedColorRoom, col, {
                                sandboxDicePreference: 'RANDOM',
                              })
                            }
                            className={`py-1.5 rounded text-[10px] font-mono font-bold uppercase border ${
                              currentPref === 'RANDOM'
                                ? 'bg-[#2BEE34] text-black border-[#2BEE34]'
                                : 'bg-black/40 text-neutral-400 border-white/10'
                            }`}
                          >
                            RND
                          </button>
                          {([1, 2, 3, 4, 5, 6] as const).map((num) => (
                            <button
                              key={num}
                              type="button"
                              onClick={() =>
                                handleUpdateColorSlot(selectedColorRoom, col, {
                                  sandboxDicePreference: num,
                                })
                              }
                              className={`py-1.5 rounded text-xs font-mono font-bold border ${
                                currentPref === num
                                  ? `${COLOR_PILL_STYLES[col]} border-white`
                                  : 'bg-black/40 text-neutral-300 border-white/10'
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

              {/* Quick JOMY Owner User Management Access from Master Deck */}
              {overview && (
                <div className="rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white flex items-center gap-2">
                      <Users size={15} className="text-[#2BEE34]" />
                      <span>JOMY Owner User Management ({overview.users.length} Accounts)</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('CUSTOMERS')}
                      className="px-3 py-1 rounded-lg bg-[#2BEE34]/15 border border-[#2BEE34]/40 text-[#2BEE34] text-xs font-bold uppercase"
                    >
                      Open Full User Manager →
                    </button>
                  </div>
                  <div className="space-y-2 max-h-80 overflow-y-auto">
                    {overview.users.map((u) => (
                      <div
                        key={u.id}
                        className="p-3 rounded-xl bg-[#121216] border border-white/10 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-bold text-xs text-white flex items-center gap-2">
                            <span>{u.displayName || u.name}</span>
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/5 text-[#2BEE34]">
                              {u.role}
                            </span>
                            <span
                              className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                                u.status === 'ACTIVE'
                                  ? 'bg-[#142617] text-[#2BEE34]'
                                  : 'bg-red-950/60 text-red-300'
                              }`}
                            >
                              {u.status}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-neutral-400">
                            {u.email} · Max Devices: {u.maxDevices ?? 2}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => openManageUserDrawer(u)}
                          className="px-3 py-1.5 rounded-lg bg-[#2BEE34] text-black font-['Chakra_Petch'] font-bold text-xs uppercase"
                        >
                          Manage User &amp; Access
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================================================================
            TAB 4B: COMMERCIAL SALES, CUSTOMER INQUIRIES & PRODUCT PLANS
           ================================================================ */}
        {activeTab === 'INQUIRIES' && overview && (
          <div className="space-y-5">
            {inquiryFeedback && (
              <div
                className={`p-3.5 rounded-2xl text-xs font-mono border flex items-center gap-2 ${
                  inquiryFeedback.type === 'ok'
                    ? 'bg-[#142617] border-[#2BEE34]/50 text-[#2BEE34]'
                    : 'bg-red-950/60 border-red-500/40 text-red-300'
                }`}
              >
                <CheckCircle2 size={15} />
                <span>{inquiryFeedback.text}</span>
              </div>
            )}

            {/* Customer Inquiries & One-Click Provisioning Queue */}
            <div className="rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-['Chakra_Petch'] font-extrabold text-sm uppercase text-white">
                    Commercial Customer Inquiries &amp; Purchase Requests (
                    {overview.inquiries?.length || 0})
                  </h2>
                  <p className="text-xs text-neutral-400">
                    Approve inquiries and provision isolated customer logins + unique controller IDs.
                    Paid plans require explicit Payment / Agreement Verification.
                  </p>
                </div>
                <a
                  href="/jomy-product"
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-xl bg-[#2BEE34]/15 border border-[#2BEE34]/40 text-[#2BEE34] text-xs font-['Chakra_Petch'] font-bold uppercase"
                >
                  Open Public Product Page (/jomy-product) ↗
                </a>
              </div>

              {!overview.inquiries || overview.inquiries.length === 0 ? (
                <div className="p-6 rounded-xl bg-[#121216] border border-white/5 text-center text-xs text-neutral-400">
                  No customer product inquiries submitted yet. Prospective buyers can submit requests
                  at <span className="font-mono text-[#2BEE34]">/jomy-product</span>.
                </div>
              ) : (
                <div className="space-y-3">
                  {overview.inquiries.map((inq) => (
                    <div
                      key={inq.id}
                      className="p-4 rounded-2xl bg-[#121216] border border-white/10 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-xs text-[#2BEE34]">
                              {inq.id}
                            </span>
                            <span className="font-bold text-sm text-white">{inq.buyerName}</span>
                            <span className="text-xs font-mono text-neutral-300">
                              ({inq.buyerEmail})
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                                inq.status === 'APPROVED_PROVISIONED'
                                  ? 'bg-[#142617] text-[#2BEE34]'
                                  : inq.status === 'REJECTED'
                                  ? 'bg-red-950/60 text-red-300'
                                  : 'bg-amber-500/20 text-amber-300'
                              }`}
                            >
                              {inq.status}
                            </span>
                          </div>
                          <div className="text-xs text-neutral-400 mt-0.5">
                            Requested Plan:{' '}
                            <strong className="text-[#2BEE34] font-mono">
                              {inq.requestedTier}
                            </strong>{' '}
                            · Devices: <strong className="text-white">{inq.requestedDevices}</strong>{' '}
                            · Use Case: <span className="font-mono">{inq.useCase}</span>
                            {inq.organization ? ` · Org: ${inq.organization}` : ''}
                            {inq.contactHandle ? ` · Contact: ${inq.contactHandle}` : ''}
                          </div>
                          {inq.message && (
                            <div className="text-xs text-neutral-300 mt-1 italic">
                              “{inq.message}”
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              handleToggleInquiryPaymentVerified(inq.id, inq.paymentVerified)
                            }
                            className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold uppercase border ${
                              inq.paymentVerified
                                ? 'bg-[#142617] border-[#2BEE34] text-[#2BEE34]'
                                : 'bg-neutral-900 border-white/15 text-neutral-400'
                            }`}
                          >
                            {inq.paymentVerified
                              ? '✓ Payment Verified'
                              : 'Mark Payment Verified'}
                          </button>

                          {inq.status !== 'APPROVED_PROVISIONED' && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  handleApproveAndProvisionInquiry(
                                    inq.id,
                                    inq.requestedTier,
                                    inq.paymentVerified
                                  )
                                }
                                className="px-3.5 py-1.5 rounded-xl bg-[#2BEE34] hover:bg-[#35ff3f] text-black font-['Chakra_Petch'] font-extrabold text-xs uppercase"
                              >
                                Approve &amp; Provision Account
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRejectInquiry(inq.id)}
                                className="px-2.5 py-1.5 rounded-xl bg-red-950/50 border border-red-500/30 text-red-300 text-xs font-bold uppercase"
                              >
                                Reject
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {inq.provisionedControllerId && (
                        <div className="pt-2 border-t border-white/10 text-xs font-mono text-[#2BEE34]">
                          Provisioned Controller: <strong>{inq.provisionedControllerId}</strong> ·
                          Bound Room: <strong>{inq.provisionedRoomCode}</strong> · Customer ID:{' '}
                          <strong>{inq.provisionedCustomerId}</strong>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Configurable Commercial Product Plans Editor */}
            <div className="rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3">
              <h2 className="font-['Chakra_Petch'] font-extrabold text-sm uppercase text-white">
                Configurable Public Product Plans (/jomy-product)
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                {(overview.productPlans || []).map((plan) => (
                  <div
                    key={plan.id}
                    className="p-3.5 rounded-2xl bg-[#121216] border border-white/10 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-[#2BEE34]">
                        {plan.tier}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateProductPlan(plan.id, { available: !plan.available })
                        }
                        className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase ${
                          plan.available
                            ? 'bg-[#142617] text-[#2BEE34]'
                            : 'bg-red-950/60 text-red-300'
                        }`}
                      >
                        {plan.available ? 'VISIBLE' : 'HIDDEN'}
                      </button>
                    </div>

                    <div>
                      <label className="block text-[10px] font-mono text-neutral-400 uppercase mb-1">
                        Plan Title
                      </label>
                      <input
                        type="text"
                        defaultValue={plan.title}
                        onBlur={(e) => {
                          if (e.target.value.trim() && e.target.value !== plan.title) {
                            handleUpdateProductPlan(plan.id, { title: e.target.value });
                          }
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#1A1A22] border border-white/15 text-xs text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-mono text-neutral-400 uppercase mb-1">
                        Commercial Terms / Quote Notice
                      </label>
                      <input
                        type="text"
                        defaultValue={plan.pricingNotice}
                        onBlur={(e) => {
                          if (e.target.value.trim() && e.target.value !== plan.pricingNotice) {
                            handleUpdateProductPlan(plan.id, { pricingNotice: e.target.value });
                          }
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#1A1A22] border border-white/15 text-xs font-mono text-[#2BEE34]"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-mono text-neutral-400 uppercase mb-1">
                        Max Devices
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={50}
                        defaultValue={plan.maxDevices}
                        onBlur={(e) => {
                          const v = Number(e.target.value);
                          if (v >= 1 && v !== plan.maxDevices) {
                            handleUpdateProductPlan(plan.id, { maxDevices: v });
                          }
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#1A1A22] border border-white/15 text-xs text-white"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ================================================================
            TAB 5: COMPLETE JOMY OWNER USER MANAGEMENT & RBAC
           ================================================================ */}
        {activeTab === 'CUSTOMERS' && overview && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form
              onSubmit={handleCreateUserAccount}
              className="lg:col-span-4 rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3 h-fit"
            >
              <div className="font-['Chakra_Petch'] font-bold text-sm uppercase text-[#2BEE34] flex items-center gap-2">
                <Plus size={16} />
                <span>Create Customer or Staff Account</span>
              </div>
              <div>
                <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                  Username
                </label>
                <input
                  type="text"
                  value={usrUsername}
                  onChange={(e) => setUsrUsername(e.target.value)}
                  placeholder="e.g. vip_player_01"
                  className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={usrEmail}
                  onChange={(e) => setUsrEmail(e.target.value)}
                  placeholder="customer@example.com"
                  className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                  Full Display Name
                </label>
                <input
                  type="text"
                  required
                  value={usrName}
                  onChange={(e) => setUsrName(e.target.value)}
                  placeholder="Full Name"
                  className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                    Password (min 6)
                  </label>
                  <input
                    type="text"
                    required
                    value={usrPassword}
                    onChange={(e) => setUsrPassword(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs font-mono text-[#2BEE34]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                    Device Limit
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={usrMaxDevices}
                    onChange={(e) => setUsrMaxDevices(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                  Account Role
                </label>
                <select
                  value={usrRole}
                  onChange={(e) =>
                    setUsrRole(
                      e.target.value as 'CONTROLLER_CUSTOMER' | 'STAFF_ADMIN' | 'PUBLIC_USER'
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                >
                  <option value="CONTROLLER_CUSTOMER">CONTROLLER_CUSTOMER</option>
                  <option value="PUBLIC_USER">PUBLIC_USER (Standard Player)</option>
                  {adminUser.role === 'JOMY_SUPER_ADMIN' && (
                    <option value="STAFF_ADMIN">STAFF_ADMIN (Delegated Admin — Super Admin Only)</option>
                  )}
                </select>
              </div>
              {usrRole === 'STAFF_ADMIN' && adminUser.role === 'JOMY_SUPER_ADMIN' && (
                <div className="p-3 rounded-xl bg-[#121216] border border-[#2BEE34]/30 space-y-2">
                  <div className="text-[10px] font-mono text-[#2BEE34] uppercase font-bold">
                    Granular Staff Admin Permissions
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                    {(
                      [
                        ['canManageCustomers', 'Manage Users & Customers'],
                        ['canManageControllers', 'Manage Controllers & Devices'],
                        ['canManageLicenses', 'Manage Licenses'],
                        ['canManageRooms', 'Manage Ludo Rooms'],
                        ['canManageColors', 'Manage 4-Colours'],
                        ['canViewReports', 'View Platform Reports'],
                        ['canViewAuditLogs', 'View Security Audit Logs'],
                      ] as const
                    ).map(([permKey, permLabel]) => (
                      <label
                        key={permKey}
                        className="flex items-center gap-2 text-neutral-300 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(usrDelegatedPerms[permKey])}
                          onChange={(e) =>
                            setUsrDelegatedPerms((prev) => ({
                              ...prev,
                              [permKey]: e.target.checked,
                            }))
                          }
                          className="accent-[#2BEE34]"
                        />
                        <span>{permLabel}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                  Admin Notes
                </label>
                <input
                  type="text"
                  value={usrNotes}
                  onChange={(e) => setUsrNotes(e.target.value)}
                  placeholder="Optional license or tenant notes..."
                  className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[#2BEE34] text-black font-['Chakra_Petch'] font-extrabold text-xs uppercase"
              >
                Create User Account
              </button>
              {usrFeedback && (
                <div className="p-2.5 rounded-xl bg-[#142617] border border-[#2BEE34]/40 text-[#2BEE34] text-xs font-mono">
                  {usrFeedback}
                </div>
              )}
            </form>

            <div className="lg:col-span-8 rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white">
                  JOMY Owner User Management ({overview.users.length} Platform Accounts)
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={userRoleFilter}
                    onChange={(e) => setUserRoleFilter(e.target.value)}
                    className="px-2.5 py-1.5 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                  >
                    <option value="ALL">All Roles</option>
                    <option value="PUBLIC_USER">PUBLIC_USER</option>
                    <option value="CONTROLLER_CUSTOMER">CONTROLLER_CUSTOMER</option>
                    <option value="STAFF_ADMIN">STAFF_ADMIN</option>
                    <option value="JOMY_SUPER_ADMIN">JOMY_SUPER_ADMIN</option>
                  </select>
                  <select
                    value={userStatusFilter}
                    onChange={(e) => setUserStatusFilter(e.target.value)}
                    className="px-2.5 py-1.5 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="SUSPENDED">SUSPENDED</option>
                    <option value="DEACTIVATED">DEACTIVATED</option>
                    <option value="BLOCKED">BLOCKED</option>
                  </select>
                  <div className="relative">
                    <Search
                      size={14}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500"
                    />
                    <input
                      type="text"
                      value={userSearchQuery}
                      onChange={(e) => setUserSearchQuery(e.target.value)}
                      placeholder="Search name, email, ID..."
                      className="pl-8 pr-3 py-1.5 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleExportReport('CSV', 'users-report', overview.users)}
                    className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-[11px] font-mono text-[#2BEE34]"
                  >
                    Export CSV
                  </button>
                </div>
              </div>

              <div className="space-y-2.5">
                {overview.users
                  .filter((u) => {
                    if (userRoleFilter !== 'ALL' && u.role !== userRoleFilter) return false;
                    if (userStatusFilter !== 'ALL' && u.status !== userStatusFilter) return false;
                    const q = userSearchQuery.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      u.name.toLowerCase().includes(q) ||
                      u.email.toLowerCase().includes(q) ||
                      u.id.toLowerCase().includes(q) ||
                      (u.username || '').toLowerCase().includes(q) ||
                      u.role.toLowerCase().includes(q)
                    );
                  })
                  .map((u) => {
                    const userControllers = overview.controllers.filter(
                      (c) => c.customerId === u.id
                    );
                    return (
                      <div
                        key={u.id}
                        className="p-3.5 rounded-2xl bg-[#121216] border border-white/10 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="font-bold text-xs text-white flex items-center gap-2">
                              <span>{u.displayName || u.name}</span>
                              {u.username && (
                                <span className="text-[11px] font-mono text-neutral-400">
                                  @{u.username}
                                </span>
                              )}
                              <span className="text-[#2BEE34] font-mono text-[10px] px-2 py-0.5 rounded bg-white/5">
                                {u.role}
                              </span>
                              <span
                                className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                                  u.status === 'ACTIVE'
                                    ? 'bg-[#142617] text-[#2BEE34]'
                                    : 'bg-red-950/60 text-red-300'
                                }`}
                              >
                                {u.status}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono text-neutral-400 mt-0.5">
                              {u.email} · ID: {u.id} · Registered:{' '}
                              {new Date(u.createdAt).toLocaleDateString()} · Last Login:{' '}
                              {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : 'Never'} ·
                              Coins: <strong className="text-[#2BEE34]">{u.coinsBalance ?? 0}</strong>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openManageUserDrawer(u)}
                              className="px-3 py-1.5 rounded-lg bg-[#2BEE34] text-black font-['Chakra_Petch'] font-bold text-xs uppercase"
                            >
                              Manage User / Activity / Colours
                            </button>

                            {u.role === 'JOMY_SUPER_ADMIN' ? (
                              <span className="text-[10px] font-mono text-[#2BEE34] flex items-center gap-1 px-2 py-1">
                                <Lock size={12} />
                                <span>ROOT OWNER</span>
                              </span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleToggleUserStatus(
                                      u.id,
                                      u.status,
                                      u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE'
                                    )
                                  }
                                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border ${
                                    u.status === 'ACTIVE'
                                      ? 'bg-amber-950/40 border-amber-500/30 text-amber-300'
                                      : 'bg-[#172b1a] border-[#2BEE34]/40 text-[#2BEE34]'
                                  }`}
                                >
                                  {u.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleToggleUserStatus(
                                      u.id,
                                      u.status,
                                      u.status === 'BLOCKED' ? 'ACTIVE' : 'BLOCKED'
                                    )
                                  }
                                  className="px-2.5 py-1.5 rounded-lg text-xs font-bold border bg-red-950/40 border-red-500/30 text-red-300"
                                >
                                  {u.status === 'BLOCKED' ? 'Unblock' : 'Block'}
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {userControllers.length > 0 && (
                          <div className="pt-2 border-t border-white/5 flex flex-wrap items-center gap-2 text-[11px] font-mono">
                            <span className="text-neutral-400">Assigned Controllers:</span>
                            {userControllers.map((c) => (
                              <span
                                key={c.id}
                                className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[#2BEE34]"
                              >
                                {c.id} (Room {c.activeRoomCode} ·{' '}
                                {(c.assignedColors || ALL_COLORS).join('/')})
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        )}

        {/* ================================================================
            TAB 6: LIVE GAME ROOMS & PAIRING MODERATION
           ================================================================ */}
        {activeTab === 'ROOMS' && overview && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3">
              <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white">
                Active Online Ludo Matches ({overview.activeMatches.length})
              </h2>
              {overview.activeMatches.length === 0 ? (
                <p className="text-xs text-neutral-400">No active online matches right now.</p>
              ) : (
                <div className="space-y-2">
                  {overview.activeMatches.map((m) => (
                    <div
                      key={m.roomId}
                      className="p-3 rounded-xl bg-[#121216] border border-white/10 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="font-mono font-bold text-sm text-[#2BEE34]">
                            ROOM {m.roomId} · {m.turnPhase}
                          </div>
                          <div className="text-xs text-neutral-400">
                            Players: {m.connectedCount}/{m.playerCount} · Current Dice:{' '}
                            {m.currentDice || '—'} · Queued Inject:{' '}
                            {m.queuedControllerDice || 'None'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedColorRoom(m.roomId);
                              setActiveTab('COLORS');
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-[#2BEE34]/15 border border-[#2BEE34]/40 text-[#2BEE34] text-xs font-bold"
                          >
                            4-Colours
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCloseRoom(m.roomId)}
                            className="px-3 py-1.5 rounded-lg bg-red-950/50 border border-red-500/30 text-red-300 text-xs font-bold"
                          >
                            Close
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1">
                        {m.players.map((p) => (
                          <div
                            key={p.color}
                            className="px-2 py-1 rounded bg-[#1A1A22] border border-white/5 text-[11px] flex items-center justify-between"
                          >
                            <span
                              className={`px-1.5 py-0.2 rounded text-[9px] font-bold ${
                                COLOR_PILL_STYLES[p.color]
                              }`}
                            >
                              {p.color}
                            </span>
                            <span className="truncate ml-1 text-neutral-200">{p.name}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3">
              <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white">
                Active Controller Pairing Rooms ({overview.activePairingRooms.length})
              </h2>
              {overview.activePairingRooms.length === 0 ? (
                <p className="text-xs text-neutral-400">No active controller pairing rooms.</p>
              ) : (
                <div className="space-y-2">
                  {overview.activePairingRooms.map((r) => (
                    <div
                      key={r.code}
                      className="p-3 rounded-xl bg-[#121216] border border-white/10 flex items-center justify-between"
                    >
                      <div>
                        <div className="font-mono font-bold text-sm text-[#2BEE34]">
                          ROOM {r.code}
                        </div>
                        <div className="text-xs text-neutral-400">
                          Controller: {r.controllerConnected ? r.controllerDevice : 'Offline'} ·
                          Receiver: {r.receiverConnected ? r.receiverDevice : 'Offline'} · Last
                          Dice: {r.lastDice || '—'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedColorRoom(r.code);
                            setActiveTab('COLORS');
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-[#2BEE34]/15 border border-[#2BEE34]/40 text-[#2BEE34] text-xs font-bold"
                        >
                          4-Colours
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCloseRoom(r.code)}
                          className="px-3 py-1.5 rounded-lg bg-red-950/50 border border-red-500/30 text-red-300 text-xs font-bold"
                        >
                          Close
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================================================================
            TAB 7: IMMUTABLE SECURITY AUDIT LOGS & ALERTS
           ================================================================ */}
        {activeTab === 'AUDIT' && overview && (
          <div className="rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white">
                Immutable Administrative Audit Logs ({overview.auditLogs.length})
              </h2>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={auditSearchFilter}
                  onChange={(e) => setAuditSearchFilter(e.target.value)}
                  placeholder="Filter action, actor, details..."
                  className="px-3 py-1.5 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => handleExportReport('JSON', 'audit-logs', overview.auditLogs)}
                  className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-mono text-[#2BEE34]"
                >
                  Export JSON
                </button>
              </div>
            </div>
            <div className="space-y-1.5 max-h-[500px] overflow-y-auto font-mono text-xs">
              {overview.auditLogs
                .filter((log) => {
                  const q = auditSearchFilter.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    log.action.toLowerCase().includes(q) ||
                    log.actorEmail.toLowerCase().includes(q) ||
                    log.details.toLowerCase().includes(q)
                  );
                })
                .map((log) => (
                  <div
                    key={log.id}
                    className="p-2.5 rounded-xl bg-[#121216] border border-white/10 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <span className="text-[#2BEE34] font-bold">[{log.action}]</span>{' '}
                      <span className="text-white">{log.details}</span>
                    </div>
                    <div className="text-[10px] text-neutral-500">
                      Actor: {log.actorEmail} · {new Date(log.timestamp).toLocaleString()}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* ================================================================
            03. REGISTRATION & LOGIN ACTIVITY MONITORING
           ================================================================ */}
        {activeTab === 'LOGIN_ACTIVITY' && overview && (
          <div className="rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white">
                  Registration &amp; Login Activity Monitor (
                  {overview.loginActivityLogs?.length || 0})
                </h2>
                <p className="text-xs text-neutral-400">
                  Real-time log of successful logins, failed authentication attempts, and new user
                  registrations.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={loginEventFilter}
                  onChange={(e) => setLoginEventFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                >
                  <option value="ALL">All Events</option>
                  <option value="LOGIN_SUCCESS">LOGIN_SUCCESS</option>
                  <option value="LOGIN_FAILED">LOGIN_FAILED</option>
                  <option value="REGISTRATION">REGISTRATION</option>
                </select>
                <button
                  type="button"
                  onClick={() =>
                    handleExportReport(
                      'CSV',
                      'login-activity',
                      overview.loginActivityLogs || []
                    )
                  }
                  className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-mono text-[#2BEE34]"
                >
                  Export CSV
                </button>
              </div>
            </div>

            <div className="space-y-1.5 max-h-[520px] overflow-y-auto font-mono text-xs">
              {(overview.loginActivityLogs || [])
                .filter(
                  (ev) => loginEventFilter === 'ALL' || ev.eventType === loginEventFilter
                )
                .map((ev) => (
                  <div
                    key={ev.id}
                    className="p-3 rounded-xl bg-[#121216] border border-white/10 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          ev.eventType === 'LOGIN_FAILED'
                            ? 'bg-red-950/80 text-red-300 border border-red-500/30'
                            : ev.eventType === 'REGISTRATION'
                            ? 'bg-blue-950/80 text-blue-300 border border-blue-500/30'
                            : 'bg-[#142617] text-[#2BEE34] border border-[#2BEE34]/30'
                        }`}
                      >
                        {ev.eventType}
                      </span>
                      <span className="text-white font-bold">{ev.email}</span>
                      <span className="text-neutral-400">({ev.role})</span>
                      <span className="text-neutral-300">— {ev.reason}</span>
                    </div>
                    <div className="text-[10px] text-neutral-500">
                      IP: {ev.ipAddress} · {new Date(ev.timestamp).toLocaleString()}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* ================================================================
            04. ROLES & PERMISSIONS MATRIX
           ================================================================ */}
        {activeTab === 'ROLES_PERMISSIONS' && overview && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white">
                    Platform Role-Based Access Control (RBAC) Matrix
                  </h2>
                  <p className="text-xs text-neutral-400">
                    Strict server-enforced authority separation across Root Owner, Staff Admin,
                    Controller Customer, and Public Player accounts.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('COLORS')}
                  className="px-3 py-1.5 rounded-xl bg-[#2BEE34] text-black font-bold text-xs uppercase"
                >
                  Open 4-Colour Per-Player Permissions →
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-[#121216] border border-[#2BEE34]/40 space-y-1.5">
                  <div className="font-mono font-bold text-[#2BEE34]">JOMY_SUPER_ADMIN</div>
                  <p className="text-neutral-300">
                    Immutable Root Owner authority. Full access to all 19 modules, database cleanup,
                    backups, staff creation, and private test dice controls. Cannot be deleted or
                    demoted.
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#121216] border border-white/10 space-y-1.5">
                  <div className="font-mono font-bold text-blue-400">STAFF_ADMIN</div>
                  <p className="text-neutral-300">
                    Delegated Staff Administrator. Access strictly governed by assigned permissions
                    (Users, Controllers, Licenses, Rooms, 4-Colours, Reports, Audit Logs).
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#121216] border border-white/10 space-y-1.5">
                  <div className="font-mono font-bold text-amber-400">CONTROLLER_CUSTOMER</div>
                  <p className="text-neutral-300">
                    Tenant-isolated customer account. Accesses only their own assigned controller
                    instances and authorized private rooms. Zero access to admin APIs.
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#121216] border border-white/10 space-y-1.5">
                  <div className="font-mono font-bold text-neutral-200">PUBLIC_USER</div>
                  <p className="text-neutral-300">
                    Standard Ludo player account. Accesses only Public Ludo Game, Daily Claim, and
                    personal match history. Zero access to admin or controller routes.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================
            05. STAFF MANAGEMENT (DELEGATED STAFF ADMINS)
           ================================================================ */}
        {activeTab === 'STAFF_MANAGEMENT' && overview && (
          <div className="rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white">
                  Staff Admin Management ({overview.users.filter((u) => u.role === 'STAFF_ADMIN').length})
                </h2>
                <p className="text-xs text-neutral-400">
                  Create and manage delegated Staff Admin accounts and their module permissions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setUsrRole('STAFF_ADMIN');
                  setActiveTab('CUSTOMERS');
                }}
                className="px-3.5 py-1.5 rounded-xl bg-[#2BEE34] text-black font-bold text-xs uppercase"
              >
                + Create New Staff Admin
              </button>
            </div>
            <div className="space-y-2.5">
              {overview.users
                .filter((u) => u.role === 'STAFF_ADMIN')
                .map((staff) => (
                  <div
                    key={staff.id}
                    className="p-3.5 rounded-xl bg-[#121216] border border-white/10 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-bold text-xs text-white flex items-center gap-2">
                        <span>{staff.name}</span>
                        <span className="font-mono text-[11px] text-[#2BEE34]">{staff.email}</span>
                        <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-white/5">
                          {staff.status}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-neutral-400 mt-1">
                        Permissions:{' '}
                        {Object.entries(staff.delegatedPermissions || {})
                          .filter(([, v]) => Boolean(v))
                          .map(([k]) => k)
                          .join(', ') || 'None'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openManageUserDrawer(staff)}
                      className="px-3 py-1.5 rounded-lg bg-[#2BEE34] text-black font-bold text-xs uppercase"
                    >
                      Edit Staff Permissions
                    </button>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* ================================================================
            06. GAME MANAGEMENT HUB
           ================================================================ */}
        {activeTab === 'GAME_MANAGEMENT' && overview && (
          <div className="rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-4">
            <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white">
              Ludo Game Engine, 4-Colour Policy &amp; Controller Management
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <button
                type="button"
                onClick={() => setActiveTab('DICE_CONTROL')}
                className="p-4 rounded-2xl bg-[#121216] hover:bg-white/5 border border-[#2BEE34]/40 text-left space-y-1"
              >
                <div className="font-['Chakra_Petch'] font-bold text-xs uppercase text-[#2BEE34]">
                  Dice &amp; Test Controls
                </div>
                <p className="text-xs text-neutral-400">
                  Control RED, GREEN, YELLOW, BLUE dice (1–6 or RANDOM) in private test rooms.
                </p>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('COLORS')}
                className="p-4 rounded-2xl bg-[#121216] hover:bg-white/5 border border-white/10 text-left space-y-1"
              >
                <div className="font-['Chakra_Petch'] font-bold text-xs uppercase text-white">
                  4-Colour Slot Permissions
                </div>
                <p className="text-xs text-neutral-400">
                  Configure per-colour player permissions, controllers, and assignment policy.
                </p>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('FACTORY')}
                className="p-4 rounded-2xl bg-[#121216] hover:bg-white/5 border border-white/10 text-left space-y-1"
              >
                <div className="font-['Chakra_Petch'] font-bold text-xs uppercase text-white">
                  Controller Factory ({overview.controllers.length})
                </div>
                <p className="text-xs text-neutral-400">
                  Create, clone, suspend, and license multi-tenant controller instances.
                </p>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('MASTER_DECK')}
                className="p-4 rounded-2xl bg-[#121216] hover:bg-white/5 border border-white/10 text-left space-y-1"
              >
                <div className="font-['Chakra_Petch'] font-bold text-xs uppercase text-white">
                  Master Deck (UXME8K)
                </div>
                <p className="text-xs text-neutral-400">
                  Direct iPhone-to-Android hardware pairing deck and live room telemetry.
                </p>
              </button>
            </div>
          </div>
        )}

        {/* ================================================================
            08. PRIVATE ROOMS MANAGEMENT
           ================================================================ */}
        {activeTab === 'PRIVATE_ROOMS' && overview && (
          <div className="rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white">
                Private Friends &amp; Authorized Test Rooms (
                {overview.activeMatches.filter((m) => !m.isPublic).length})
              </h2>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handleCreatePrivateTestRoomFromAdmin(2)}
                  className="px-3 py-1.5 rounded-xl bg-[#2BEE34] text-black font-bold text-xs uppercase"
                >
                  + Create 2P Private Room
                </button>
                <button
                  type="button"
                  onClick={() => handleCreatePrivateTestRoomFromAdmin(4)}
                  className="px-3 py-1.5 rounded-xl bg-white/10 text-white font-bold text-xs uppercase"
                >
                  + Create 4P Private Room
                </button>
              </div>
            </div>
            <div className="space-y-2">
              {overview.activeMatches
                .filter((m) => !m.isPublic)
                .map((m) => (
                  <div
                    key={m.roomId}
                    className="p-3 rounded-xl bg-[#121216] border border-white/10 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-mono font-bold text-sm text-[#2BEE34]">
                        PRIVATE ROOM {m.roomId} · {m.turnPhase} ({m.connectedCount}/{m.playerCount}P)
                      </div>
                      <div className="text-xs text-neutral-400">
                        Active Turn: {m.activeTurnColor || 'WAITING'} · Last Dice:{' '}
                        {m.lastRolledDice ?? '—'}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedColorRoom(m.roomId);
                          setActiveTab('DICE_CONTROL');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#2BEE34] text-black font-bold text-xs uppercase"
                      >
                        Open Dice Control
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCloseRoom(m.roomId)}
                        className="px-3 py-1.5 rounded-lg bg-red-950/60 text-red-300 border border-red-500/30 font-bold text-xs uppercase"
                      >
                        Close Room
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* ================================================================
            09. PUBLIC MATCHMAKING MONITOR
           ================================================================ */}
        {activeTab === 'PUBLIC_MATCHMAKING' && overview && (
          <div className="rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white">
                  Public Competitive Matchmaking Rooms (
                  {overview.activeMatches.filter((m) => m.isPublic).length})
                </h2>
                <p className="text-xs text-neutral-400">
                  All public matchmaking rooms strictly enforce 100% server-authoritative fair
                  random dice. Manual dice overrides are blocked with HTTP 403.
                </p>
              </div>
              <span className="px-3 py-1 rounded-full bg-[#142617] border border-[#2BEE34]/40 text-[#2BEE34] text-xs font-mono">
                FAIR RNG ENFORCED
              </span>
            </div>
            <div className="space-y-2">
              {overview.activeMatches.filter((m) => m.isPublic).length === 0 ? (
                <div className="text-xs text-neutral-400 py-4">
                  No active public matchmaking rooms at this moment.
                </div>
              ) : (
                overview.activeMatches
                  .filter((m) => m.isPublic)
                  .map((m) => (
                    <div
                      key={m.roomId}
                      className="p-3 rounded-xl bg-[#121216] border border-white/10 flex items-center justify-between"
                    >
                      <div>
                        <div className="font-mono font-bold text-sm text-white">
                          PUBLIC ROOM {m.roomId} · {m.turnPhase} ({m.connectedCount}/{m.playerCount}P)
                        </div>
                        <div className="text-xs text-neutral-400">
                          Turn: {m.activeTurnColor || 'WAITING'} · Fair Server RNG Active
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCloseRoom(m.roomId)}
                        className="px-3 py-1.5 rounded-lg bg-red-950/60 text-red-300 border border-red-500/30 font-bold text-xs uppercase"
                      >
                        Close Room
                      </button>
                    </div>
                  ))
              )}
            </div>
          </div>
        )}

        {/* ================================================================
            11. DAILY CLAIMS & REWARDS CONFIGURATION
           ================================================================ */}
        {activeTab === 'DAILY_CLAIMS' && overview && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form
              onSubmit={handleSaveDailyClaimConfig}
              className="lg:col-span-5 rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3"
            >
              <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-[#2BEE34]">
                Configure Homepage Daily Claim Campaign
              </h2>
              <label className="flex items-center justify-between p-2.5 rounded-xl bg-[#121216] border border-white/10 text-xs text-white cursor-pointer">
                <span>Enable Daily Claim on Public Homepage</span>
                <input
                  type="checkbox"
                  checked={dcEnabled}
                  onChange={(e) => setDcEnabled(e.target.checked)}
                  className="accent-[#2BEE34]"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                    Base Reward (Coins)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100000}
                    value={dcRewardAmount}
                    onChange={(e) => setDcRewardAmount(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                    Streak Bonus (Coins)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={50000}
                    value={dcStreakBonus}
                    onChange={(e) => setDcStreakBonus(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                    Campaign Start (Optional)
                  </label>
                  <input
                    type="date"
                    value={dcCampaignStart}
                    onChange={(e) => setDcCampaignStart(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                    Campaign End (Optional)
                  </label>
                  <input
                    type="date"
                    value={dcCampaignEnd}
                    onChange={(e) => setDcCampaignEnd(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[#2BEE34] text-black font-['Chakra_Petch'] font-extrabold text-xs uppercase"
              >
                Save Daily Claim Settings
              </button>
              {dcFeedback && (
                <div
                  className={`p-2.5 rounded-xl text-xs font-mono border ${
                    dcFeedback.type === 'ok'
                      ? 'bg-[#142617] border-[#2BEE34]/40 text-[#2BEE34]'
                      : 'bg-red-950/60 border-red-500/40 text-red-300'
                  }`}
                >
                  {dcFeedback.text}
                </div>
              )}
            </form>

            <div className="lg:col-span-7 rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3">
              <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white">
                Recent Daily Claims (
                {(overview.rewardLedger || []).filter((r) => r.type === 'DAILY_CLAIM').length})
              </h2>
              <div className="space-y-1.5 max-h-96 overflow-y-auto font-mono text-xs">
                {(overview.rewardLedger || [])
                  .filter((r) => r.type === 'DAILY_CLAIM')
                  .map((entry) => (
                    <div
                      key={entry.id}
                      className="p-2.5 rounded-xl bg-[#121216] border border-white/10 flex items-center justify-between"
                    >
                      <div>
                        <span className="text-[#2BEE34] font-bold">+{entry.amount} Coins</span> ·{' '}
                        <span className="text-white">{entry.userName}</span> ({entry.userEmail})
                        <div className="text-[10px] text-neutral-400">{entry.notes}</div>
                      </div>
                      <div className="text-right text-[10px] text-neutral-400">
                        <div>Balance: {entry.balanceAfter}</div>
                        <div>{new Date(entry.timestamp).toLocaleString()}</div>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        )}

        {/* ================================================================
            12. COINS & WALLET LEDGER
           ================================================================ */}
        {activeTab === 'WALLET_LEDGER' && overview && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form
              onSubmit={handleAdjustWalletBalance}
              className="lg:col-span-4 rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3 h-fit"
            >
              <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-[#2BEE34]">
                Credit / Debit User Coins Wallet
              </h2>
              <div>
                <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                  Select User Account
                </label>
                <select
                  required
                  value={walletUserId}
                  onChange={(e) => setWalletUserId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                >
                  <option value="">-- Select Account --</option>
                  {overview.users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.email}) — {u.coinsBalance ?? 0} Coins
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                  Coin Delta (+ Credit / - Debit)
                </label>
                <input
                  type="number"
                  required
                  value={walletAmountDelta}
                  onChange={(e) => setWalletAmountDelta(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs font-mono text-[#2BEE34]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                  Ledger Audit Note
                </label>
                <input
                  type="text"
                  required
                  value={walletNotes}
                  onChange={(e) => setWalletNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[#2BEE34] text-black font-['Chakra_Petch'] font-extrabold text-xs uppercase"
              >
                Apply Wallet Adjustment
              </button>
              {walletFeedback && (
                <div
                  className={`p-2.5 rounded-xl text-xs font-mono border ${
                    walletFeedback.type === 'ok'
                      ? 'bg-[#142617] border-[#2BEE34]/40 text-[#2BEE34]'
                      : 'bg-red-950/60 border-red-500/40 text-red-300'
                  }`}
                >
                  {walletFeedback.text}
                </div>
              )}
            </form>

            <div className="lg:col-span-8 rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white">
                  Persistent Coins &amp; Reward Ledger ({overview.rewardLedger?.length || 0})
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    handleExportReport('CSV', 'wallet-ledger', overview.rewardLedger || [])
                  }
                  className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-mono text-[#2BEE34]"
                >
                  Export Ledger CSV
                </button>
              </div>
              <div className="space-y-1.5 max-h-[480px] overflow-y-auto font-mono text-xs">
                {(overview.rewardLedger || []).map((entry) => (
                  <div
                    key={entry.id}
                    className="p-2.5 rounded-xl bg-[#121216] border border-white/10 flex items-center justify-between"
                  >
                    <div>
                      <span
                        className={`font-bold ${
                          entry.amount >= 0 ? 'text-[#2BEE34]' : 'text-red-400'
                        }`}
                      >
                        {entry.amount >= 0 ? `+${entry.amount}` : entry.amount} Coins
                      </span>{' '}
                      <span className="text-neutral-400">[{entry.type}]</span> ·{' '}
                      <span className="text-white">{entry.userEmail}</span>
                      <div className="text-[10px] text-neutral-400">{entry.notes}</div>
                    </div>
                    <div className="text-right text-[10px] text-neutral-400">
                      <div>Bal: {entry.balanceAfter}</div>
                      <div>{new Date(entry.timestamp).toLocaleString()}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ================================================================
            13. REPORTS & ANALYTICS
           ================================================================ */}
        {activeTab === 'REPORTS_ANALYTICS' && overview && (
          <div className="rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white">
                Platform Reports &amp; Analytics Export Center
              </h2>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleExportReport('CSV', 'users', overview.users)}
                  className="px-3 py-1.5 rounded-xl bg-[#2BEE34] text-black font-bold text-xs uppercase"
                >
                  Export Users CSV
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleExportReport('CSV', 'login-activity', overview.loginActivityLogs || [])
                  }
                  className="px-3 py-1.5 rounded-xl bg-white/10 text-white font-bold text-xs uppercase"
                >
                  Export Login Activity CSV
                </button>
                <button
                  type="button"
                  onClick={() => handleExportReport('JSON', 'audit-logs', overview.auditLogs)}
                  className="px-3 py-1.5 rounded-xl bg-white/10 text-white font-bold text-xs uppercase"
                >
                  Export Audit JSON
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-xs">
              <div className="p-3.5 rounded-xl bg-[#121216] border border-white/10">
                <div className="text-neutral-400">Total Registered Accounts</div>
                <div className="text-xl font-bold text-white mt-1">{overview.users.length}</div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#121216] border border-white/10">
                <div className="text-neutral-400">Login Events Logged</div>
                <div className="text-xl font-bold text-[#2BEE34] mt-1">
                  {overview.loginActivityLogs?.length || 0}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#121216] border border-white/10">
                <div className="text-neutral-400">Reward Ledger Entries</div>
                <div className="text-xl font-bold text-amber-400 mt-1">
                  {overview.rewardLedger?.length || 0}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#121216] border border-white/10">
                <div className="text-neutral-400">Database Snapshots</div>
                <div className="text-xl font-bold text-white mt-1">
                  {overview.backups?.length || 0}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================
            14. NOTIFICATIONS MANAGEMENT
           ================================================================ */}
        {activeTab === 'NOTIFICATIONS' && overview && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form
              onSubmit={handleCreateNotification}
              className="lg:col-span-4 rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3 h-fit"
            >
              <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-[#2BEE34]">
                Publish Platform Notification
              </h2>
              <div>
                <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                  Title
                </label>
                <input
                  type="text"
                  required
                  value={notifTitle}
                  onChange={(e) => setNotifTitle(e.target.value)}
                  placeholder="Announcement title..."
                  className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                  Message
                </label>
                <textarea
                  rows={3}
                  required
                  value={notifMessage}
                  onChange={(e) => setNotifMessage(e.target.value)}
                  placeholder="Notification details..."
                  className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={notifTargetRole}
                  onChange={(e) => setNotifTargetRole(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                >
                  <option value="ALL">All Users</option>
                  <option value="PUBLIC_USER">Public Players</option>
                  <option value="CONTROLLER_CUSTOMER">Customers</option>
                  <option value="STAFF_ADMIN">Staff Admins</option>
                </select>
                <select
                  value={notifPriority}
                  onChange={(e) =>
                    setNotifPriority(e.target.value as 'NORMAL' | 'IMPORTANT')
                  }
                  className="px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                >
                  <option value="NORMAL">Normal</option>
                  <option value="IMPORTANT">Important</option>
                </select>
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[#2BEE34] text-black font-['Chakra_Petch'] font-extrabold text-xs uppercase"
              >
                Publish Notification
              </button>
              {notifFeedback && (
                <div className="p-2.5 rounded-xl bg-[#142617] border border-[#2BEE34]/40 text-[#2BEE34] text-xs font-mono">
                  {notifFeedback.text}
                </div>
              )}
            </form>

            <div className="lg:col-span-8 rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3">
              <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white">
                Platform Notifications ({overview.notifications?.length || 0})
              </h2>
              <div className="space-y-2">
                {(overview.notifications || []).map((n) => (
                  <div
                    key={n.id}
                    className="p-3 rounded-xl bg-[#121216] border border-white/10 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-bold text-xs text-white flex items-center gap-2">
                        <span>{n.title}</span>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/5 text-[#2BEE34]">
                          {n.targetRole}
                        </span>
                        <span className="text-[10px] font-mono text-neutral-400">{n.status}</span>
                      </div>
                      <p className="text-xs text-neutral-300 mt-1">{n.message}</p>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateNotificationStatus(
                            n.id,
                            n.status === 'ACTIVE' ? 'ARCHIVED' : 'ACTIVE'
                          )
                        }
                        className="px-2.5 py-1 rounded bg-white/5 hover:bg-white/10 text-xs font-mono text-white"
                      >
                        {n.status === 'ACTIVE' ? 'Archive' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateNotificationStatus(n.id, 'DELETE')}
                        className="px-2.5 py-1 rounded bg-red-950/60 text-red-300 text-xs font-mono"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ================================================================
            15. MODERATION & BANS
           ================================================================ */}
        {activeTab === 'MODERATION_BANS' && overview && (
          <div className="rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3">
            <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white">
              Account Moderation &amp; Ban History ({overview.moderationBans?.length || 0})
            </h2>
            <div className="space-y-2 max-h-[480px] overflow-y-auto font-mono text-xs">
              {!overview.moderationBans || overview.moderationBans.length === 0 ? (
                <div className="text-xs text-neutral-400 py-4">
                  No moderation bans or suspensions recorded yet. Use User Management to Suspend,
                  Deactivate, Block, or Unblock accounts.
                </div>
              ) : (
                overview.moderationBans.map((ban) => (
                  <div
                    key={ban.id}
                    className="p-3 rounded-xl bg-[#121216] border border-white/10 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <span className="text-amber-400 font-bold">[{ban.action}]</span>{' '}
                      <span className="text-white">{ban.targetEmail}</span> — {ban.reason}
                    </div>
                    <div className="text-[10px] text-neutral-400">
                      By {ban.actorEmail} · {new Date(ban.timestamp).toLocaleString()}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ================================================================
            17. DATABASE MANAGEMENT — SAFE FILTER-WISE DATA CLEANUP
           ================================================================ */}
        {activeTab === 'DATABASE_MANAGEMENT' && overview && (
          <div className="rounded-2xl bg-[#1A1A22] border-2 border-amber-500/40 p-5 space-y-4">
            <div>
              <h2 className="font-['Chakra_Petch'] font-extrabold text-base uppercase text-white">
                Safe Filter-Wise Database Cleanup &amp; Retention Manager
              </h2>
              <p className="text-xs text-neutral-400">
                Preview exact filtered counts and sample records before archiving or deleting. Root
                Owner (`jomy@ludomaster.io`), active matches, and mandatory security/financial
                retention records are automatically protected.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-[10px] font-mono text-neutral-400 uppercase mb-1">
                  Cleanup Module / Category
                </label>
                <select
                  value={cleanupCategory}
                  onChange={(e) => {
                    setCleanupCategory(e.target.value as typeof cleanupCategory);
                    setCleanupPreviewData(null);
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white font-mono"
                >
                  <option value="COMPLETED_MATCHES">Completed Matches</option>
                  <option value="EXPIRED_ROOMS">Expired Rooms</option>
                  <option value="USERS">Users (Filtered)</option>
                  <option value="INACTIVE_ACCOUNTS">Old Inactive Accounts</option>
                  <option value="TEST_RECORDS">Test Records</option>
                  <option value="NOTIFICATIONS">Notifications</option>
                  <option value="REWARD_HISTORY">Reward History</option>
                  <option value="OLD_AUDIT_RECORDS">Old Audit Records</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-mono text-neutral-400 uppercase mb-1">
                  Older Than (Days)
                </label>
                <input
                  type="number"
                  min={0}
                  max={3650}
                  value={cleanupOlderDays}
                  onChange={(e) => setCleanupOlderDays(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-[10px] font-mono text-neutral-400 uppercase mb-1">
                  Role Filter (If Users)
                </label>
                <select
                  value={cleanupRoleFilter}
                  onChange={(e) => setCleanupRoleFilter(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                >
                  <option value="ALL">All Non-Root Roles</option>
                  <option value="PUBLIC_USER">PUBLIC_USER</option>
                  <option value="CONTROLLER_CUSTOMER">CONTROLLER_CUSTOMER</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-mono text-neutral-400 uppercase mb-1">
                  Keyword Filter
                </label>
                <input
                  type="text"
                  value={cleanupSearch}
                  onChange={(e) => setCleanupSearch(e.target.value)}
                  placeholder="Optional email/code..."
                  className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                />
              </div>

              <div className="flex items-end">
                <button
                  type="button"
                  onClick={handlePreviewCleanup}
                  className="w-full py-2 rounded-xl bg-[#2BEE34] text-black font-['Chakra_Petch'] font-extrabold text-xs uppercase"
                >
                  1. Preview Filtered Records
                </button>
              </div>
            </div>

            {cleanupPreviewData && (
              <div className="p-4 rounded-2xl bg-[#121216] border border-white/15 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-mono text-xs text-white">
                    Category: <strong className="text-[#2BEE34]">{cleanupPreviewData.category}</strong>{' '}
                    · Eligible Filtered Records:{' '}
                    <strong className="text-amber-400">{cleanupPreviewData.matchedCount}</strong> ·
                    Protected / Skipped:{' '}
                    <strong className="text-neutral-300">
                      {cleanupPreviewData.protectedSkippedCount}
                    </strong>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleExportReport(
                        'JSON',
                        `cleanup-preview-${cleanupPreviewData.category.toLowerCase()}`,
                        cleanupPreviewData.sampleRecords
                      )
                    }
                    className="px-3 py-1 rounded-lg bg-white/10 text-xs font-mono text-[#2BEE34]"
                  >
                    Export Preview JSON
                  </button>
                </div>

                <div className="text-xs text-amber-300 font-mono">
                  Policy: {cleanupPreviewData.retentionNotice}
                </div>

                {cleanupPreviewData.sampleRecords.length > 0 && (
                  <div className="space-y-1 max-h-40 overflow-y-auto font-mono text-[11px]">
                    {cleanupPreviewData.sampleRecords.map((sr) => (
                      <div
                        key={sr.id}
                        className="px-2.5 py-1.5 rounded bg-[#1A1A22] border border-white/5 flex items-center justify-between"
                      >
                        <span className="text-white">
                          <strong>{sr.label}</strong> — {sr.sublabel}
                        </span>
                        <span className="text-neutral-500">
                          {new Date(sr.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <form
                  onSubmit={handleExecuteCleanup}
                  className="pt-3 border-t border-white/10 grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
                >
                  <div>
                    <label className="block text-[10px] font-mono text-neutral-400 uppercase mb-1">
                      Cleanup Mode
                    </label>
                    <select
                      value={cleanupMode}
                      onChange={(e) => setCleanupMode(e.target.value as 'ARCHIVE' | 'DELETE')}
                      className="w-full px-3 py-2 rounded-xl bg-[#1A1A22] border border-white/15 text-xs text-white"
                    >
                      <option value="ARCHIVE">Archive / Soft-Delete (Recommended)</option>
                      <option value="DELETE">Permanent Delete</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-neutral-400 uppercase mb-1">
                      Typed Confirmation
                    </label>
                    <input
                      type="text"
                      required
                      value={cleanupConfirmText}
                      onChange={(e) => setCleanupConfirmText(e.target.value)}
                      placeholder={`CONFIRM CLEANUP ${cleanupCategory}`}
                      className="w-full px-3 py-2 rounded-xl bg-[#1A1A22] border border-white/15 text-xs font-mono text-amber-300"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-neutral-400 uppercase mb-1">
                      Super Admin Password
                    </label>
                    <input
                      type="password"
                      required
                      value={cleanupAdminPass}
                      onChange={(e) => setCleanupAdminPass(e.target.value)}
                      placeholder="Confirm Root Password"
                      className="w-full px-3 py-2 rounded-xl bg-[#1A1A22] border border-white/15 text-xs text-white"
                    />
                  </div>
                  <button
                    type="submit"
                    className="py-2 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-['Chakra_Petch'] font-extrabold text-xs uppercase"
                  >
                    2. Backup &amp; Execute ({cleanupMode})
                  </button>
                </form>
              </div>
            )}

            {cleanupFeedback && (
              <div
                className={`p-3 rounded-xl text-xs font-mono border ${
                  cleanupFeedback.type === 'ok'
                    ? 'bg-[#142617] border-[#2BEE34]/40 text-[#2BEE34]'
                    : 'bg-red-950/60 border-red-500/40 text-red-300'
                }`}
              >
                {cleanupFeedback.text}
              </div>
            )}
          </div>
        )}

        {/* ================================================================
            18. BACKUP & RESTORE
           ================================================================ */}
        {activeTab === 'BACKUP_RESTORE' && overview && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form
              onSubmit={handleCreateBackup}
              className="lg:col-span-4 rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3 h-fit"
            >
              <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-[#2BEE34]">
                Create Database Backup Snapshot
              </h2>
              <div>
                <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                  Snapshot Label
                </label>
                <input
                  type="text"
                  required
                  value={backupLabel}
                  onChange={(e) => setBackupLabel(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[#2BEE34] text-black font-['Chakra_Petch'] font-extrabold text-xs uppercase"
              >
                Create Instant Snapshot
              </button>
              {backupFeedback && (
                <div
                  className={`p-2.5 rounded-xl text-xs font-mono border ${
                    backupFeedback.type === 'ok'
                      ? 'bg-[#142617] border-[#2BEE34]/40 text-[#2BEE34]'
                      : 'bg-red-950/60 border-red-500/40 text-red-300'
                  }`}
                >
                  {backupFeedback.text}
                </div>
              )}
            </form>

            <div className="lg:col-span-8 rounded-2xl bg-[#1A1A22] border border-white/10 p-4 space-y-3">
              <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white">
                Available Database Snapshots ({overview.backups?.length || 0})
              </h2>
              <div className="space-y-2">
                {(overview.backups || []).map((bk) => (
                  <div
                    key={bk.id}
                    className="p-3 rounded-xl bg-[#121216] border border-white/10 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-mono font-bold text-xs text-[#2BEE34]">
                          {bk.id} · {bk.label} ({bk.reason})
                        </div>
                        <div className="text-[11px] font-mono text-neutral-400">
                          Users: {bk.recordCounts.users} · Controllers:{' '}
                          {bk.recordCounts.controllers} · Matches: {bk.recordCounts.matches} ·{' '}
                          {new Date(bk.createdAt).toLocaleString()}
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleDownloadBackup(bk.id)}
                          className="px-3 py-1 rounded-lg bg-white/10 text-xs font-mono text-white"
                        >
                          Export JSON
                        </button>
                        <button
                          type="button"
                          onClick={() => setRestoreBackupId(bk.id)}
                          className="px-3 py-1 rounded-lg bg-amber-500 text-black font-bold text-xs uppercase"
                        >
                          Restore
                        </button>
                      </div>
                    </div>
                    {restoreBackupId === bk.id && (
                      <form
                        onSubmit={handleRestoreBackup}
                        className="pt-2 border-t border-white/10 flex gap-2"
                      >
                        <input
                          type="password"
                          required
                          value={restoreAdminPass}
                          onChange={(e) => setRestoreAdminPass(e.target.value)}
                          placeholder="Enter Super Admin Password to Restore..."
                          className="flex-1 px-3 py-1.5 rounded-lg bg-[#1A1A22] border border-white/15 text-xs text-white"
                        />
                        <button
                          type="submit"
                          className="px-3 py-1.5 rounded-lg bg-[#2BEE34] text-black font-bold text-xs uppercase"
                        >
                          Confirm Restore
                        </button>
                      </form>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ================================================================
            19. SYSTEM SETTINGS
           ================================================================ */}
        {activeTab === 'SYSTEM_SETTINGS' && overview && (
          <div className="rounded-2xl bg-[#1A1A22] border border-white/10 p-5 space-y-4">
            <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white">
              Global System Settings &amp; Security Policy
            </h2>
            {settingsFeedback && (
              <div className="p-2.5 rounded-xl bg-[#142617] border border-[#2BEE34]/40 text-[#2BEE34] text-xs font-mono">
                {settingsFeedback.text}
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <button
                type="button"
                onClick={() =>
                  handleUpdateSystemSettings({
                    allowPublicRegistration: !overview.settings?.allowPublicRegistration,
                  })
                }
                className="p-3.5 rounded-xl bg-[#121216] border border-white/10 flex items-center justify-between"
              >
                <span className="text-white font-semibold">Allow Public Registration</span>
                <span className="font-mono text-[#2BEE34]">
                  {overview.settings?.allowPublicRegistration !== false ? 'ENABLED' : 'DISABLED'}
                </span>
              </button>
              <button
                type="button"
                onClick={() =>
                  handleUpdateSystemSettings({
                    requireReauthForDestructive: !overview.settings?.requireReauthForDestructive,
                  })
                }
                className="p-3.5 rounded-xl bg-[#121216] border border-white/10 flex items-center justify-between"
              >
                <span className="text-white font-semibold">Re-Auth for Destructive Actions</span>
                <span className="font-mono text-[#2BEE34]">
                  {overview.settings?.requireReauthForDestructive !== false ? 'REQUIRED' : 'OFF'}
                </span>
              </button>
              <button
                type="button"
                onClick={() =>
                  handleUpdateSystemSettings({
                    maintenanceMode: !overview.settings?.maintenanceMode,
                  })
                }
                className="p-3.5 rounded-xl bg-[#121216] border border-white/10 flex items-center justify-between"
              >
                <span className="text-white font-semibold">Maintenance Mode</span>
                <span className="font-mono text-amber-400">
                  {overview.settings?.maintenanceMode ? 'ACTIVE' : 'NORMAL'}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* ================================================================
            00. MY PERSONAL ADMIN LOGIN & SECURITY CREDENTIALS
           ================================================================ */}
        {activeTab === 'PERSONAL_ACCOUNT' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form
              onSubmit={handleUpdatePersonalAdmin}
              className="lg:col-span-7 rounded-2xl bg-[#1A1A22] border border-emerald-500/35 p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                    <KeyRound size={18} />
                  </div>
                  <div>
                    <h2 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white">
                      Personal Admin Login Credentials &amp; 2-Step PIN
                    </h2>
                    <p className="text-[11px] text-neutral-400">
                      Set your own personal email, username, password, and optional PIN for Admin login
                    </p>
                  </div>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                  {adminUser.role}
                </span>
              </div>

              {personalFeedback && (
                <div
                  className={`p-3 rounded-xl text-xs font-mono border ${
                    personalFeedback.type === 'ok'
                      ? 'bg-[#142617] border-[#2BEE34]/40 text-[#2BEE34]'
                      : 'bg-red-950/60 border-red-500/40 text-red-300'
                  }`}
                >
                  {personalFeedback.text}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                    Primary System ID (Protected)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={adminUser.email}
                    className="w-full px-3 py-2 rounded-xl bg-[#101014] border border-white/10 text-xs font-mono text-neutral-400"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                    Display Name
                  </label>
                  <input
                    type="text"
                    value={personalName}
                    onChange={(e) => setPersonalName(e.target.value)}
                    placeholder="Owner Display Name"
                    className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                    Personal Admin Email (Sign-in Alias)
                  </label>
                  <input
                    type="email"
                    value={personalEmailInput}
                    onChange={(e) => setPersonalEmailInput(e.target.value)}
                    placeholder="yourname@gmail.com"
                    className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                    Personal Admin Username
                  </label>
                  <input
                    type="text"
                    value={personalUsername}
                    onChange={(e) => setPersonalUsername(e.target.value)}
                    placeholder="e.g. jomyowner"
                    className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs font-mono text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                    New Personal Admin Password (Optional)
                  </label>
                  <input
                    type="password"
                    minLength={6}
                    value={personalNewPass}
                    onChange={(e) => setPersonalNewPass(e.target.value)}
                    placeholder="Leave blank to keep current password"
                    className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono text-neutral-400 uppercase mb-1">
                    2-Step Security PIN (4–8 digits)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="password"
                      inputMode="numeric"
                      value={personalNewPin}
                      onChange={(e) => setPersonalNewPin(e.target.value)}
                      placeholder={personalEnablePin ? 'Enter new PIN to change' : 'Optional 4–8 digit PIN'}
                      className="flex-1 px-3 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs font-mono text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setPersonalEnablePin((prev) => !prev)}
                      className={`px-3 py-2 rounded-xl text-[11px] font-mono font-bold border ${
                        personalEnablePin
                          ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                          : 'bg-[#121216] border-white/15 text-neutral-400'
                      }`}
                    >
                      {personalEnablePin ? 'PIN ON' : 'PIN OFF'}
                    </button>
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-white/10">
                <label className="block text-[11px] font-mono text-amber-300 uppercase mb-1">
                  Verify Current Admin Password to Save Changes *
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="password"
                    required
                    value={personalCurrentPass}
                    onChange={(e) => setPersonalCurrentPass(e.target.value)}
                    placeholder="Enter your current Admin password"
                    className="flex-1 px-3 py-2.5 rounded-xl bg-[#121216] border border-amber-400/40 text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={personalBusy}
                    className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-['Chakra_Petch'] font-extrabold text-xs uppercase tracking-wider"
                  >
                    {personalBusy ? 'Saving...' : 'Save Personal Admin Login'}
                  </button>
                </div>
              </div>
            </form>

            <div className="lg:col-span-5 rounded-2xl bg-[#1A1A22] border border-white/10 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-['Chakra_Petch'] font-bold text-sm uppercase text-white">
                  Personal Admin Login Activity
                </h3>
                <span className="text-[11px] font-mono text-neutral-400">
                  Direct Portal URL: <strong className="text-emerald-300">/jomy-admin</strong>
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#121216] border border-white/10 text-[11px] font-mono text-neutral-300 space-y-1">
                <div>
                  Direct Personal Login URLs:{' '}
                  <span className="text-emerald-300">/jomy-admin</span> ·{' '}
                  <span className="text-emerald-300">/admin-login</span> ·{' '}
                  <span className="text-emerald-300">/owner-login</span>
                </div>
                <div className="text-neutral-500">
                  User accounts are blocked on Admin login URLs and can only play on /.
                </div>
              </div>
              <div className="space-y-1.5 max-h-72 overflow-y-auto font-mono text-[11px]">
                {adminLoginHistory.length > 0 ? (
                  adminLoginHistory.map((item) => (
                    <div
                      key={item.id}
                      className="px-3 py-2 rounded-xl bg-[#121216] border border-white/5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] ${
                              item.eventType === 'LOGIN_SUCCESS'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-red-500/20 text-red-300'
                            }`}
                          >
                            {item.eventType}
                          </span>
                          <span className="text-white truncate">{item.email}</span>
                        </div>
                        <div className="text-[10px] text-neutral-500 truncate mt-0.5">
                          IP: {item.ipAddress} · {item.reason}
                        </div>
                      </div>
                      <span className="text-[10px] text-neutral-500 shrink-0">
                        {new Date(item.timestamp).toLocaleString()}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="text-xs text-neutral-500">No personal admin logins recorded yet.</div>
                )}
              </div>
            </div>
          </div>
        )}
          </div>
        </div>
      </div>

      {/* Complete JOMY Owner User Management Modal / Command Drawer */}
      {managedUserId && overview && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div className="w-full max-w-5xl rounded-3xl bg-[#1A1A22] border-2 border-[#2BEE34]/50 p-5 space-y-5 shadow-2xl max-h-[92vh] overflow-y-auto">
            {(() => {
              const targetUser = overview.users.find((u) => u.id === managedUserId);
              if (!targetUser) return null;
              return (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <Users size={18} className="text-[#2BEE34]" />
                        <h2 className="font-['Chakra_Petch'] font-extrabold text-base uppercase text-white">
                          JOMY Owner User Management · {targetUser.displayName || targetUser.name}
                        </h2>
                        <span className="text-xs font-mono px-2 py-0.5 rounded bg-[#2BEE34]/15 text-[#2BEE34]">
                          {targetUser.role}
                        </span>
                      </div>
                      <p className="text-xs font-mono text-neutral-400 mt-0.5">
                        ID: {targetUser.id} · Email: {targetUser.email} · Status: {targetUser.status}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setManagedUserId(null)}
                      className="px-3.5 py-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-mono uppercase border border-white/15"
                    >
                      Close Inspector
                    </button>
                  </div>

                  {userDrawerFeedback && (
                    <div
                      className={`p-3 rounded-xl text-xs font-mono border ${
                        userDrawerFeedback.type === 'ok'
                          ? 'bg-[#142617] border-[#2BEE34]/40 text-[#2BEE34]'
                          : 'bg-red-950/50 border-red-500/40 text-red-300'
                      }`}
                    >
                      {userDrawerFeedback.text}
                    </div>
                  )}

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {/* 1. Edit User Profile, Role, Device Limits & Notes */}
                    <form
                      onSubmit={handleSaveUserProfile}
                      className="p-4 rounded-2xl bg-[#121216] border border-white/10 space-y-3"
                    >
                      <div className="font-['Chakra_Petch'] font-bold text-xs uppercase text-[#2BEE34]">
                        1. Edit Profile, Role &amp; Device Quota
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-mono text-neutral-400 uppercase mb-1">
                            Display Name
                          </label>
                          <input
                            type="text"
                            required
                            value={editUsrName}
                            onChange={(e) => setEditUsrName(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#1A1A22] border border-white/15 text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-mono text-neutral-400 uppercase mb-1">
                            Username
                          </label>
                          <input
                            type="text"
                            value={editUsrUsername}
                            onChange={(e) => setEditUsrUsername(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#1A1A22] border border-white/15 text-xs font-mono text-white"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-mono text-neutral-400 uppercase mb-1">
                            Email
                          </label>
                          <input
                            type="email"
                            required
                            value={editUsrEmail}
                            onChange={(e) => setEditUsrEmail(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#1A1A22] border border-white/15 text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-mono text-neutral-400 uppercase mb-1">
                            Max Devices
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={50}
                            value={editUsrMaxDevices}
                            onChange={(e) => setEditUsrMaxDevices(Number(e.target.value))}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#1A1A22] border border-white/15 text-xs text-white"
                          />
                        </div>
                      </div>
                      {targetUser.role !== 'JOMY_SUPER_ADMIN' && (
                        <div>
                          <label className="block text-[10px] font-mono text-neutral-400 uppercase mb-1">
                            Role &amp; Authority
                          </label>
                          <select
                            value={editUsrRole}
                            disabled={adminUser.role !== 'JOMY_SUPER_ADMIN'}
                            onChange={(e) =>
                              setEditUsrRole(
                                e.target.value as
                                  | 'CONTROLLER_CUSTOMER'
                                  | 'STAFF_ADMIN'
                                  | 'PUBLIC_USER'
                              )
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#1A1A22] border border-white/15 text-xs text-white"
                          >
                            <option value="CONTROLLER_CUSTOMER">CONTROLLER_CUSTOMER</option>
                            <option value="PUBLIC_USER">PUBLIC_USER</option>
                            <option value="STAFF_ADMIN">STAFF_ADMIN</option>
                          </select>
                        </div>
                      )}
                      {editUsrRole === 'STAFF_ADMIN' &&
                        targetUser.role !== 'JOMY_SUPER_ADMIN' &&
                        adminUser.role === 'JOMY_SUPER_ADMIN' && (
                          <div className="p-2.5 rounded-xl bg-[#1A1A22] border border-[#2BEE34]/30 space-y-1.5">
                            <div className="text-[10px] font-mono text-[#2BEE34] uppercase font-bold">
                              Assigned Staff Admin Permissions (Editable by Super Admin Only)
                            </div>
                            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                              {(
                                [
                                  ['canManageCustomers', 'Manage Users'],
                                  ['canManageControllers', 'Manage Controllers'],
                                  ['canManageLicenses', 'Manage Licenses'],
                                  ['canManageRooms', 'Manage Rooms'],
                                  ['canManageColors', 'Manage 4-Colours'],
                                  ['canViewReports', 'View Reports'],
                                  ['canViewAuditLogs', 'View Audit Logs'],
                                ] as const
                              ).map(([permKey, permLabel]) => (
                                <label
                                  key={permKey}
                                  className="flex items-center gap-1.5 text-neutral-200 cursor-pointer"
                                >
                                  <input
                                    type="checkbox"
                                    checked={Boolean(editUsrDelegatedPerms[permKey])}
                                    onChange={(e) =>
                                      setEditUsrDelegatedPerms((prev) => ({
                                        ...prev,
                                        [permKey]: e.target.checked,
                                      }))
                                    }
                                    className="accent-[#2BEE34]"
                                  />
                                  <span>{permLabel}</span>
                                </label>
                              ))}
                            </div>
                          </div>
                        )}
                      <div>
                        <label className="block text-[10px] font-mono text-neutral-400 uppercase mb-1">
                          Admin Notes
                        </label>
                        <input
                          type="text"
                          value={editUsrNotes}
                          onChange={(e) => setEditUsrNotes(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[#1A1A22] border border-white/15 text-xs text-white"
                        />
                      </div>
                      <button
                        type="submit"
                        className="w-full py-2 rounded-xl bg-[#2BEE34] text-black font-['Chakra_Petch'] font-bold text-xs uppercase"
                      >
                        Save Profile &amp; Permissions
                      </button>
                    </form>

                    {/* 2. Assign Room & Colours (RED, GREEN, YELLOW, BLUE) + Assign Controller */}
                    <div className="p-4 rounded-2xl bg-[#121216] border border-white/10 space-y-3">
                      <div className="font-['Chakra_Petch'] font-bold text-xs uppercase text-[#2BEE34]">
                        2. Assign Controllers, Rooms &amp; 4-Colour Authority
                      </div>
                      <form onSubmit={handleAssignControllerToUser} className="flex gap-2">
                        <select
                          value={assignCtrlId}
                          onChange={(e) => setAssignCtrlId(e.target.value)}
                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#1A1A22] border border-white/15 text-xs font-mono text-white"
                        >
                          <option value="">-- Select Controller to Assign --</option>
                          {overview.controllers.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.id} · {c.name} ({c.customerEmail})
                            </option>
                          ))}
                        </select>
                        <button
                          type="submit"
                          className="px-3 py-1.5 rounded-lg bg-[#2BEE34] text-black font-bold text-xs uppercase"
                        >
                          Assign Ctrl
                        </button>
                      </form>

                      <form
                        onSubmit={handleAssignUserRoomAndColors}
                        className="pt-2 border-t border-white/10 space-y-2"
                      >
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] font-mono text-neutral-400 uppercase mb-1">
                              Room Code
                            </label>
                            <input
                              type="text"
                              maxLength={8}
                              value={assignRoomCode}
                              onChange={(e) => setAssignRoomCode(e.target.value.toUpperCase())}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-[#1A1A22] border border-white/15 text-xs font-mono text-[#2BEE34] uppercase"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-mono text-neutral-400 uppercase mb-1">
                              Bind Controller (Optional)
                            </label>
                            <select
                              value={assignRoomCtrlId}
                              onChange={(e) => setAssignRoomCtrlId(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-[#1A1A22] border border-white/15 text-xs font-mono text-white"
                            >
                              <option value="">-- Auto / Current --</option>
                              {overview.controllers.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.id}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[10px] font-mono text-neutral-400 uppercase mb-1">
                            Authorized Colours in Room
                          </label>
                          <div className="grid grid-cols-4 gap-1.5">
                            {ALL_COLORS.map((col) => {
                              const active = assignRoomColors.includes(col);
                              return (
                                <button
                                  key={col}
                                  type="button"
                                  onClick={() =>
                                    setAssignRoomColors((prev) =>
                                      prev.includes(col)
                                        ? prev.length > 1
                                          ? prev.filter((c) => c !== col)
                                          : prev
                                        : [...prev, col]
                                    )
                                  }
                                  className={`py-1.5 rounded-lg text-[10px] font-bold uppercase border ${
                                    active
                                      ? `${COLOR_PILL_STYLES[col]} border-white/40`
                                      : 'bg-[#1A1A22] text-neutral-500 border-white/10'
                                  }`}
                                >
                                  {col}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <button
                          type="submit"
                          className="w-full py-2 rounded-xl bg-[#2BEE34]/20 hover:bg-[#2BEE34]/30 border border-[#2BEE34]/50 text-[#2BEE34] font-['Chakra_Petch'] font-bold text-xs uppercase"
                        >
                          Assign Room &amp; Selected Colours to User
                        </button>
                      </form>
                    </div>

                    {/* 3. Assign / Revoke Paired Hardware Devices */}
                    <div className="p-4 rounded-2xl bg-[#121216] border border-white/10 space-y-3">
                      <div className="font-['Chakra_Petch'] font-bold text-xs uppercase text-[#2BEE34]">
                        3. Assign &amp; Manage Authorized Devices
                      </div>
                      <form onSubmit={handleAssignDeviceToUser} className="space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <select
                            value={assignDevCtrlId}
                            onChange={(e) => setAssignDevCtrlId(e.target.value)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#1A1A22] border border-white/15 text-xs font-mono text-white"
                          >
                            <option value="">-- Controller --</option>
                            {overview.controllers.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.id}
                              </option>
                            ))}
                          </select>
                          <select
                            value={assignDevRole}
                            onChange={(e) =>
                              setAssignDevRole(e.target.value as 'controller' | 'receiver')
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-[#1A1A22] border border-white/15 text-xs text-white"
                          >
                            <option value="receiver">Android Receiver</option>
                            <option value="controller">iPhone Controller</option>
                          </select>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            required
                            value={assignDevId}
                            onChange={(e) => setAssignDevId(e.target.value)}
                            placeholder="Device ID (e.g. dev-oneplus-9)"
                            className="px-2.5 py-1.5 rounded-lg bg-[#1A1A22] border border-white/15 text-xs font-mono text-white"
                          />
                          <input
                            type="text"
                            required
                            value={assignDevName}
                            onChange={(e) => setAssignDevName(e.target.value)}
                            placeholder="Device Name"
                            className="px-2.5 py-1.5 rounded-lg bg-[#1A1A22] border border-white/15 text-xs text-white"
                          />
                        </div>
                        <button
                          type="submit"
                          className="w-full py-1.5 rounded-xl bg-[#2BEE34] text-black font-bold text-xs uppercase"
                        >
                          Authorize Device
                        </button>
                      </form>

                      <div className="space-y-1.5 max-h-32 overflow-y-auto pt-2 border-t border-white/10">
                        {userActivityData?.pairedDevices &&
                        userActivityData.pairedDevices.length > 0 ? (
                          userActivityData.pairedDevices.map((d) => (
                            <div
                              key={`${d.controllerId}-${d.deviceId}`}
                              className="px-2.5 py-1.5 rounded bg-[#1A1A22] border border-white/10 flex items-center justify-between text-[11px] font-mono"
                            >
                              <span>
                                <strong className="text-[#2BEE34]">{d.deviceName}</strong> (
                                {d.deviceId}) · {d.controllerId}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRemoveUserDevice(d.controllerId, d.deviceId)}
                                className="text-red-400 hover:underline text-[10px]"
                              >
                                Remove
                              </button>
                            </div>
                          ))
                        ) : (
                          <div className="text-[11px] text-neutral-500">
                            No paired hardware devices registered for this user.
                          </div>
                        )}
                      </div>
                    </div>

                    {/* 4. Password Reset & Destructive Access Revocation (Root Password Confirmed) */}
                    <div className="p-4 rounded-2xl bg-[#121216] border border-white/10 space-y-3">
                      <div className="font-['Chakra_Petch'] font-bold text-xs uppercase text-amber-400">
                        4. Password Reset &amp; Access Revocation (Root Re-Auth)
                      </div>
                      <form onSubmit={handleResetUserPassword} className="space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            required
                            value={resetPassNew}
                            onChange={(e) => setResetPassNew(e.target.value)}
                            placeholder="New User Password (min 6)"
                            className="px-2.5 py-1.5 rounded-lg bg-[#1A1A22] border border-white/15 text-xs font-mono text-[#2BEE34]"
                          />
                          <input
                            type="password"
                            required
                            value={resetPassRootConfirm}
                            onChange={(e) => setResetPassRootConfirm(e.target.value)}
                            placeholder="Confirm Root Password"
                            className="px-2.5 py-1.5 rounded-lg bg-[#1A1A22] border border-white/15 text-xs text-white"
                          />
                        </div>
                        <button
                          type="submit"
                          className="w-full py-1.5 rounded-xl bg-amber-400 text-black font-bold text-xs uppercase"
                        >
                          Reset User Password
                        </button>
                      </form>

                      {targetUser.role !== 'JOMY_SUPER_ADMIN' && (
                        <div className="pt-2 border-t border-white/10 space-y-2">
                          <input
                            type="password"
                            value={destructiveRootPass}
                            onChange={(e) => setDestructiveRootPass(e.target.value)}
                            placeholder="Enter Root Owner Password to Revoke or Delete..."
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#1A1A22] border border-red-500/40 text-xs text-white"
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={handleRevokeUserAccess}
                              className="py-1.5 rounded-xl bg-amber-950/60 hover:bg-amber-900/70 border border-amber-500/40 text-amber-300 font-bold text-xs uppercase"
                            >
                              Revoke All Access
                            </button>
                            <button
                              type="button"
                              onClick={handleDeleteUserAccount}
                              className="py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs uppercase"
                            >
                              Delete User
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 5. User Activity, Assigned Colour Slots & Command History */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-white/10">
                    <div className="p-3.5 rounded-2xl bg-[#121216] border border-white/10 space-y-2">
                      <div className="text-xs font-['Chakra_Petch'] font-bold uppercase text-white">
                        User Command History ({userActivityData?.commandHistory?.length || 0})
                      </div>
                      <div className="space-y-1.5 max-h-44 overflow-y-auto font-mono text-[11px]">
                        {userActivityData?.commandHistory &&
                        userActivityData.commandHistory.length > 0 ? (
                          userActivityData.commandHistory.map((cmd) => (
                            <div
                              key={cmd.id}
                              className="px-2.5 py-1.5 rounded bg-[#1A1A22] border border-white/5 flex items-center justify-between"
                            >
                              <span>
                                <strong className="text-[#2BEE34]">[{cmd.diceValue}]</strong> Room{' '}
                                {cmd.roomCode} {cmd.targetColor ? `(${cmd.targetColor})` : ''} —{' '}
                                {cmd.statusMessage}
                              </span>
                              <span className="text-[10px] text-neutral-500">
                                {new Date(cmd.timestamp).toLocaleTimeString()}
                              </span>
                            </div>
                          ))
                        ) : (
                          <div className="text-xs text-neutral-500">
                            No controller commands logged for this user yet.
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-[#121216] border border-white/10 space-y-2">
                      <div className="text-xs font-['Chakra_Petch'] font-bold uppercase text-white">
                        User Activity &amp; Audit Trail ({userActivityData?.auditTrail?.length || 0})
                      </div>
                      <div className="space-y-1.5 max-h-44 overflow-y-auto font-mono text-[11px]">
                        {userActivityData?.auditTrail && userActivityData.auditTrail.length > 0 ? (
                          userActivityData.auditTrail.map((log) => (
                            <div
                              key={log.id}
                              className="px-2.5 py-1.5 rounded bg-[#1A1A22] border border-white/5 flex items-center justify-between gap-2"
                            >
                              <span className="truncate">
                                <strong className="text-[#2BEE34]">[{log.action}]</strong>{' '}
                                {log.details}
                              </span>
                              <span className="text-[10px] text-neutral-500 shrink-0">
                                {new Date(log.timestamp).toLocaleTimeString()}
                              </span>
                            </div>
                          ))
                        ) : (
                          <div className="text-xs text-neutral-500">
                            No recent audit events for this user.
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* 6. User Login History & Match History */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-white/10">
                    <div className="p-3.5 rounded-2xl bg-[#121216] border border-white/10 space-y-2">
                      <div className="text-xs font-['Chakra_Petch'] font-bold uppercase text-white">
                        User Login &amp; Auth History ({userActivityData?.loginHistory?.length || 0})
                      </div>
                      <div className="space-y-1.5 max-h-40 overflow-y-auto font-mono text-[11px]">
                        {userActivityData?.loginHistory &&
                        userActivityData.loginHistory.length > 0 ? (
                          userActivityData.loginHistory.map((lh) => (
                            <div
                              key={lh.id}
                              className="px-2.5 py-1.5 rounded bg-[#1A1A22] border border-white/5 flex items-center justify-between gap-2"
                            >
                              <span>
                                <strong className="text-[#2BEE34]">[{lh.eventType}]</strong>{' '}
                                {lh.reason}
                              </span>
                              <span className="text-[10px] text-neutral-500">
                                {new Date(lh.timestamp).toLocaleString()}
                              </span>
                            </div>
                          ))
                        ) : (
                          <div className="text-xs text-neutral-500">
                            No login activity recorded for this account yet.
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-[#121216] border border-white/10 space-y-2">
                      <div className="text-xs font-['Chakra_Petch'] font-bold uppercase text-white">
                        User Ludo Match History ({userActivityData?.matchHistory?.length || 0})
                      </div>
                      <div className="space-y-1.5 max-h-40 overflow-y-auto font-mono text-[11px]">
                        {userActivityData?.matchHistory &&
                        userActivityData.matchHistory.length > 0 ? (
                          userActivityData.matchHistory.map((mh) => (
                            <div
                              key={mh.id}
                              className="px-2.5 py-1.5 rounded bg-[#1A1A22] border border-white/5 flex items-center justify-between gap-2"
                            >
                              <span>
                                <strong className="text-[#2BEE34]">Room {mh.roomId}</strong> (
                                {mh.assignedColor}) · {mh.turnPhase}
                                {mh.myRank ? ` · Rank #${mh.myRank}` : ''}
                              </span>
                              <span className="text-[10px] text-neutral-500">
                                {new Date(mh.updatedAt).toLocaleDateString()}
                              </span>
                            </div>
                          ))
                        ) : (
                          <div className="text-xs text-neutral-500">
                            No recorded Ludo matches for this user yet.
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Password Re-Authentication Modal for Deleting a Controller */}
      {deleteTargetId && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmDeleteController}
            className="w-full max-w-md rounded-3xl bg-[#1A1A22] border-2 border-red-500/50 p-5 space-y-4 shadow-2xl"
          >
            <div className="font-['Chakra_Petch'] font-extrabold text-base text-red-400 uppercase">
              Confirm Permanent Controller Deletion ({deleteTargetId})
            </div>
            <p className="text-xs text-neutral-300">
              Re-enter your JOMY Super Admin password to permanently delete controller{' '}
              <strong className="text-white font-mono">{deleteTargetId}</strong> and revoke its
              license.
            </p>
            <input
              type="password"
              required
              value={confirmPassInput}
              onChange={(e) => setConfirmPassInput(e.target.value)}
              placeholder="JOMY Super Admin Password"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#121216] border border-white/15 text-white text-sm"
            />
            {deleteError && <div className="text-xs text-red-400">{deleteError}</div>}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDeleteTargetId(null);
                  setConfirmPassInput('');
                }}
                className="px-4 py-2 rounded-xl bg-neutral-800 text-white text-xs font-bold uppercase"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold uppercase"
              >
                Confirm Delete
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
