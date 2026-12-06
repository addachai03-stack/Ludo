/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Automated Test Suite for LUDO MASTER Test 4 Real-Device (iPhone 13 Host + OnePlus Android Guest)
 * Room Creation, Normalization, Joining, Two-Device WebSocket + HTTP Synchronization,
 * Duplicate Action Rejection, Reconnect Recovery, and Public Competitive Fairness.
 */

import WebSocket from 'ws';
import fs from 'fs';
import path from 'path';

const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:3000';
const WS_URL = BASE_URL.replace(/^http/, 'ws') + '/ws';

const nativeFetch = globalThis.fetch;
let defaultPlayerToken = '';
const TEST_ADMIN_EMAIL = process.env.LUDO_TEST_ADMIN_EMAIL;
const TEST_ADMIN_PASSWORD = process.env.LUDO_TEST_ADMIN_PASSWORD;

async function fetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const urlStr = typeof input === 'string' ? input : input.toString();
  const headers = new Headers(init?.headers || {});
  const isUnauthTest = headers.get('X-Test-Unauthenticated') === '1';
  if (isUnauthTest) {
    headers.delete('X-Test-Unauthenticated');
  } else if (
    defaultPlayerToken &&
    urlStr.includes('/api/game/') &&
    !headers.has('Authorization')
  ) {
    headers.set('Authorization', `Bearer ${defaultPlayerToken}`);
  }
  return nativeFetch(input, { ...init, headers });
}

function assert(condition: unknown, message: string): void {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

function connectWsClient(
  name: string,
  options?: { unauthenticated?: boolean; token?: string }
): Promise<{
  ws: WebSocket;
  messages: Array<Record<string, unknown>>;
  waitForMessage: (
    predicate: (msg: Record<string, unknown>) => boolean,
    timeoutMs?: number
  ) => Promise<Record<string, unknown>>;
}> {
  return new Promise((resolve, reject) => {
    const tokenToUse = options?.unauthenticated
      ? ''
      : options?.token !== undefined
      ? options.token
      : defaultPlayerToken;
    const wsTargetUrl = tokenToUse
      ? `${WS_URL}?token=${encodeURIComponent(tokenToUse)}`
      : WS_URL;
    const ws = new WebSocket(wsTargetUrl);
    const messages: Array<Record<string, unknown>> = [];
    const waiters: Array<{
      predicate: (msg: Record<string, unknown>) => boolean;
      resolve: (msg: Record<string, unknown>) => void;
    }> = [];

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(raw.toString()) as Record<string, unknown>;
        messages.push(parsed);
        for (let i = waiters.length - 1; i >= 0; i--) {
          if (waiters[i].predicate(parsed)) {
            const w = waiters.splice(i, 1)[0];
            w.resolve(parsed);
          }
        }
      } catch {
        // Ignore non-JSON
      }
    });

    const waitForMessage = (
      predicate: (msg: Record<string, unknown>) => boolean,
      timeoutMs = 4000
    ): Promise<Record<string, unknown>> => {
      for (const existing of messages) {
        if (predicate(existing)) {
          return Promise.resolve(existing);
        }
      }
      return new Promise((resWait, rejWait) => {
        const timer = setTimeout(() => {
          rejWait(new Error(`[${name}] Timed out waiting for WebSocket message`));
        }, timeoutMs);
        waiters.push({
          predicate,
          resolve: (msg) => {
            clearTimeout(timer);
            resWait(msg);
          },
        });
      });
    };

    ws.on('open', () => resolve({ ws, messages, waitForMessage }));
    ws.on('error', (err) => reject(err));
  });
}

async function runTests() {
  console.log('================================================================');
  console.log('LUDO MASTER — TEST 4 TWO-DEVICE (iPhone 13 + OnePlus) TEST SUITE');
  console.log('================================================================');

  // 1. Health & Production Endpoint Check
  const healthRes = await fetch(`${BASE_URL}/api/health`);
  const healthData = await healthRes.json();
  assert(healthRes.ok && healthData.status === 'ok', 'Health check endpoint must return status ok');
  console.log('[PASS] 1. Production Health & Same-Origin API Verified');

  // Obtain authenticated token using CI-provided credentials; never store passwords in source.
  assert(
    TEST_ADMIN_EMAIL && TEST_ADMIN_PASSWORD,
    'Set LUDO_TEST_ADMIN_EMAIL and LUDO_TEST_ADMIN_PASSWORD to run authenticated integration tests'
  );
  const initialAuthRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: TEST_ADMIN_EMAIL,
      password: TEST_ADMIN_PASSWORD,
    }),
  });
  const initialAuthData = await initialAuthRes.json();
  assert(
    initialAuthRes.ok && initialAuthData.token,
    'Initial authentication for baseline suites must succeed'
  );
  defaultPlayerToken = initialAuthData.token as string;

  // 2. Room Code Generation, Validation & Error Responses (Invalid / Non-Existent Room)
  const badJoinRes = await fetch(`${BASE_URL}/api/game/rooms/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      roomId: '!!',
      sessionId: 'oneplus-bad-test',
      playerName: 'OnePlus Guest',
    }),
  });
  const badJoinData = await badJoinRes.json();
  assert(
    badJoinRes.status === 400 && badJoinData.errorCode === 'INVALID_ROOM_CODE',
    'Invalid room code format must return 400 INVALID_ROOM_CODE'
  );

  const missingJoinRes = await fetch(`${BASE_URL}/api/game/rooms/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      roomId: 'ZZ9999',
      sessionId: 'oneplus-missing-test',
      playerName: 'OnePlus Guest',
    }),
  });
  const missingJoinData = await missingJoinRes.json();
  assert(
    missingJoinRes.status === 404 && missingJoinData.errorCode === 'ROOM_NOT_FOUND',
    'Joining a non-existent private room must return 404 ROOM_NOT_FOUND (not create a phantom room)'
  );
  console.log('[PASS] 2. Invalid & Non-Existent Room Join Error Handling Verified (400 / 404)');

  // 3. iPhone 13 Host Creates Private Room + Simulates iOS Safari App-Switch Disconnect Before OnePlus Joins
  const iphoneSessionId = `iphone13-host-${Date.now()}`;
  const oneplusSessionId = `oneplus-guest-${Date.now()}`;

  const createRes = await fetch(`${BASE_URL}/api/game/rooms/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: iphoneSessionId,
      playerName: 'iPhone 13 Host',
      playerCount: 2,
      isPublic: false,
    }),
  });
  const createData = await createRes.json();
  assert(createRes.status === 201 && createData.roomId, 'Private room creation must succeed (201)');
  assert(createData.isPublic === false, 'Created room must be private (isPublic === false)');
  assert(createData.assignedColor === 'RED', 'Host should be assigned RED in 2P room');
  assert(
    createData.gameState.turnPhase === 'WAITING_FOR_PLAYERS',
    'New room must start in WAITING_FOR_PLAYERS'
  );

  const roomCode: string = createData.roomId;

  // Connect iPhone 13 WebSocket, then close it to simulate switching to WhatsApp to share the invite link
  const iphoneWs1 = await connectWsClient('iPhone13-Initial');
  iphoneWs1.ws.send(
    JSON.stringify({
      type: 'GAME_JOIN_ROOM',
      roomId: roomCode,
      sessionId: iphoneSessionId,
      playerName: 'iPhone 13 Host',
    })
  );
  await iphoneWs1.waitForMessage((m) => m.type === 'GAME_JOINED');
  iphoneWs1.ws.close();
  await new Promise((r) => setTimeout(r, 150));

  // OnePlus Android Guest joins using a pasted full invite URL with lowercase & whitespace to test normalization!
  const messyInviteInput = `  https://ais-pre-example.run.app/?match=${roomCode.toLowerCase()}  `;
  const joinRes = await fetch(`${BASE_URL}/api/game/rooms/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      roomId: messyInviteInput,
      sessionId: oneplusSessionId,
      playerName: 'OnePlus Guest',
    }),
  });
  const joinData = await joinRes.json();
  assert(joinRes.status === 200 && joinData.roomId === roomCode, 'OnePlus join with normalized code/URL must succeed');
  assert(joinData.assignedColor === 'YELLOW', 'OnePlus guest should be assigned YELLOW in 2P room');
  assert(
    joinData.gameState.turnPhase === 'WAITING_FOR_ROLL',
    'Match must automatically transition to WAITING_FOR_ROLL when OnePlus joins even if iPhone host briefly backgrounded Safari!'
  );
  console.log(`[PASS] 3. Private Room (${roomCode}) Created on iPhone 13 & Joined from OnePlus Android (with URL/Case Normalization & Background Host Transition)`);

  // 4. Capacity Check: 3rd device attempting to join full 2P room is rejected with 409 ROOM_FULL
  const thirdDeviceRes = await fetch(`${BASE_URL}/api/game/rooms/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      roomId: roomCode,
      sessionId: `third-device-${Date.now()}`,
      playerName: 'Intruder Phone',
    }),
  });
  const thirdDeviceData = await thirdDeviceRes.json();
  assert(
    thirdDeviceRes.status === 409 && thirdDeviceData.errorCode === 'ROOM_FULL',
    'Joining a full 2P room must return 409 ROOM_FULL'
  );
  console.log('[PASS] 4. Room Capacity Guard Verified (409 ROOM_FULL for extra device)');

  // 5. Two-Device Real-Time WebSocket Reconnection & Synchronized Gameplay
  const iphoneWs = await connectWsClient('iPhone13-Active');
  const oneplusWs = await connectWsClient('OnePlus-Active');

  iphoneWs.ws.send(
    JSON.stringify({
      type: 'GAME_JOIN_ROOM',
      roomId: roomCode,
      sessionId: iphoneSessionId,
      playerName: 'iPhone 13 Host',
    })
  );
  oneplusWs.ws.send(
    JSON.stringify({
      type: 'GAME_JOIN_ROOM',
      roomId: roomCode,
      sessionId: oneplusSessionId,
      playerName: 'OnePlus Guest',
    })
  );

  await iphoneWs.waitForMessage((m) => m.type === 'GAME_JOINED');
  await oneplusWs.waitForMessage((m) => m.type === 'GAME_JOINED');

  // Verify OnePlus cannot roll on iPhone's (RED's) turn
  const wrongTurnRoll = await fetch(`${BASE_URL}/api/game/rooms/${roomCode}/roll`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: oneplusSessionId,
      actionId: 'illegal-roll-1',
    }),
  });
  assert(wrongTurnRoll.status === 403, 'Server must reject out-of-turn dice roll with 403');

  // Clear message buffers before iPhone rolls
  iphoneWs.messages.length = 0;
  oneplusWs.messages.length = 0;

  // iPhone 13 rolls dice with an actionId. A different seat must not be able
  // to pre-claim that ID and suppress the legitimate host action.
  const rollActionId = `act-roll-${Date.now()}`;
  const spoofedActionRes = await fetch(`${BASE_URL}/api/game/rooms/${roomCode}/roll`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: oneplusSessionId,
      actionId: rollActionId,
    }),
  });
  assert(
    spoofedActionRes.status === 403,
    'Out-of-turn player must not be able to pre-claim another player action ID'
  );

  const rollRes1 = await fetch(`${BASE_URL}/api/game/rooms/${roomCode}/roll`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: iphoneSessionId,
      actionId: rollActionId,
    }),
  });
  const rollData1 = await rollRes1.json();
  assert(rollRes1.ok && rollData1.gameState, 'iPhone 13 valid turn dice roll must succeed');

  // Duplicate roll with same actionId must be idempotently ignored
  const rollResDup = await fetch(`${BASE_URL}/api/game/rooms/${roomCode}/roll`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: iphoneSessionId,
      actionId: rollActionId,
    }),
  });
  const rollDataDup = await rollResDup.json();
  assert(
    rollResDup.ok && rollDataDup.duplicate === true,
    'Duplicate actionId must be detected and ignored idempotently'
  );

  // Both iPhone and OnePlus WebSockets must receive the identical broadcast state
  const iphoneUpdate = await iphoneWs.waitForMessage((m) => m.type === 'GAME_STATE_UPDATE');
  const oneplusUpdate = await oneplusWs.waitForMessage((m) => m.type === 'GAME_STATE_UPDATE');
  const iphoneState = iphoneUpdate.gameState as { updatedAt: number; lastEvent: { diceValue: number } };
  const oneplusState = oneplusUpdate.gameState as { updatedAt: number; lastEvent: { diceValue: number } };

  assert(
    iphoneState.updatedAt === oneplusState.updatedAt,
    'Both iPhone 13 and OnePlus Android must receive the exact same authoritative updatedAt timestamp'
  );
  console.log('[PASS] 5. Real-Time Two-Device WebSocket Broadcast, Turn Validation & Duplicate Action Idempotency Verified');

  // 6. Verify Persistent Disk Storage & Reconnect Recovery
  const dbPath = path.resolve(process.cwd(), 'data', 'ludo_platform_db.json');
  const rawDb = JSON.parse(fs.readFileSync(dbPath, 'utf-8'));
  assert(
    rawDb.persistedMatches && rawDb.persistedMatches[roomCode],
    `Match ${roomCode} must be persisted in data/ludo_platform_db.json`
  );

  // Disconnect both sockets and reconnect the same OnePlus session over WebSocket.
  // The server must restore the existing seat, not allocate a second seat or reset the match.
  iphoneWs.ws.close();
  oneplusWs.ws.close();

  const reconnectWs = await connectWsClient('OnePlus-Reconnected');
  reconnectWs.ws.send(
    JSON.stringify({
      type: 'GAME_JOIN_ROOM',
      roomId: roomCode,
      sessionId: oneplusSessionId,
      playerName: 'OnePlus Guest Reconnected',
    })
  );
  const rejoined = await reconnectWs.waitForMessage((m) => m.type === 'GAME_JOINED');
  assert(
    rejoined.assignedColor === 'YELLOW' &&
      (rejoined.gameState as { updatedAt: number }).updatedAt === oneplusState.updatedAt,
    'Reconnected OnePlus WebSocket must recover the same YELLOW seat and unchanged authoritative state'
  );
  reconnectWs.ws.close();

  const recoverRes = await fetch(
    `${BASE_URL}/api/game/state/${roomCode}?sessionId=${encodeURIComponent(oneplusSessionId)}`
  );
  const recoverData = await recoverRes.json();
  assert(
    recoverRes.ok &&
      recoverData.assignedColor === 'YELLOW' &&
      recoverData.gameState.updatedAt === oneplusState.updatedAt,
    'OnePlus reconnect state recovery must return assignedColor YELLOW and exact persisted gameState'
  );
  console.log('[PASS] 6. Disk Persistence & Reconnect State Recovery Verified');

  // 7. Verify Fair Random Dice in Public Competitive Rooms (Controller / Sandbox Overrides Blocked)
  const pubHostSession = `pub-host-${Date.now()}`;
  const pubGuestSession = `pub-guest-${Date.now()}`;
  const pubCreateRes = await fetch(`${BASE_URL}/api/game/rooms/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: pubHostSession,
      playerName: 'Public Host',
      playerCount: 2,
      isPublic: true,
    }),
  });
  const pubCreateData = await pubCreateRes.json();
  const pubRoomCode: string = pubCreateData.roomId;

  await fetch(`${BASE_URL}/api/game/rooms/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      roomId: pubRoomCode,
      sessionId: pubGuestSession,
      playerName: 'Public Guest',
    }),
  });

  // Even if Admin sets Sandbox Dice Preference RED = 6 on pubRoomCode, Public Competitive Room must NOT inject CONTROLLER_INJECT
  const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: TEST_ADMIN_EMAIL, password: TEST_ADMIN_PASSWORD }),
  });
  const { token: adminToken } = await loginRes.json();

  await fetch(`${BASE_URL}/api/colors/${pubRoomCode}/preferences`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      preferences: { RED: 6, GREEN: 6, YELLOW: 6, BLUE: 6 },
    }),
  });

  const pubRollRes = await fetch(`${BASE_URL}/api/game/rooms/${pubRoomCode}/roll`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: pubHostSession,
      actionId: `pub-roll-${Date.now()}`,
    }),
  });
  const pubRollData = await pubRollRes.json();
  const lastMoveSource =
    pubRollData.gameState.lastEvent?.source ||
    pubRollData.gameState.moveLog?.[0]?.source ||
    'PLAYER';
  assert(
    lastMoveSource === 'PLAYER',
    `Public competitive room must never use CONTROLLER_INJECT (got ${lastMoveSource})`
  );
  console.log('[PASS] 7. Public Competitive Room Fair Random Dice Protection Verified');

  // 8. Public Matchmaking Listing (/api/game/rooms)
  const openPubRes = await fetch(`${BASE_URL}/api/game/rooms/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: `mm-host-${Date.now()}`,
      playerName: 'Matchmaker Host',
      playerCount: 4,
      isPublic: true,
    }),
  });
  const openPubData = await openPubRes.json();
  const listRoomsRes = await fetch(`${BASE_URL}/api/game/rooms`);
  const listRoomsData = await listRoomsRes.json();
  assert(
    listRoomsRes.ok &&
      Array.isArray(listRoomsData.rooms) &&
      listRoomsData.rooms.some((r: { roomId: string }) => r.roomId === openPubData.roomId),
    'Open public room must appear in /api/game/rooms matchmaking list while WAITING_FOR_PLAYERS'
  );
  console.log('[PASS] 8. Public Matchmaking Room Discovery Verified');

  // 9. Controller Pairing & Two-Device Signaling (iPhone Controller <-> OnePlus Receiver)
  const pairRoom = 'UXME8K';
  const ctrlLinkWs = await connectWsClient('iPhone-Controller-Link');
  const recvLinkWs = await connectWsClient('OnePlus-Receiver-Link');

  ctrlLinkWs.ws.send(
    JSON.stringify({
      type: 'JOIN',
      code: pairRoom,
      role: 'controller',
      deviceId: 'test-iphone-ctrl-dev',
      deviceName: 'iPhone 13 Controller',
      controllerId: 'CTRL-JOMY-MASTER',
    })
  );
  recvLinkWs.ws.send(
    JSON.stringify({
      type: 'JOIN',
      code: pairRoom,
      role: 'receiver',
      deviceId: 'test-oneplus-recv-dev',
      deviceName: 'OnePlus 11 Receiver',
      controllerId: 'CTRL-JOMY-MASTER',
    })
  );

  await ctrlLinkWs.waitForMessage(
    (m) => m.type === 'PEER_STATUS' && m.receiverConnected === true
  );
  await recvLinkWs.waitForMessage(
    (m) => m.type === 'PEER_STATUS' && m.controllerConnected === true
  );

  // Send DICE_SELECT from iPhone Controller -> OnePlus Receiver and verify DICE_ACK
  const testMsgId = `msg-${Date.now()}`;
  ctrlLinkWs.ws.send(
    JSON.stringify({
      type: 'DICE_SELECT',
      code: pairRoom,
      seq: 77,
      msgId: testMsgId,
      value: 6,
      mode: 'MANUAL',
      cycleId: 'CY-TEST',
      timestamp: new Date().toISOString(),
      sentAt: Date.now(),
      senderDeviceId: 'test-iphone-ctrl-dev',
      sourceDevice: 'iPhone 13 Controller',
      controllerId: 'CTRL-JOMY-MASTER',
    })
  );

  const recvDiceMsg = await recvLinkWs.waitForMessage(
    (m) => m.type === 'DICE_SELECT' && m.msgId === testMsgId
  );
  assert(recvDiceMsg.value === 6, 'OnePlus Receiver must receive DICE_SELECT value 6');

  recvLinkWs.ws.send(
    JSON.stringify({
      type: 'DICE_ACK',
      code: pairRoom,
      seq: 77,
      msgId: testMsgId,
      receivedAt: Date.now(),
      receiverDeviceId: 'test-oneplus-recv-dev',
      receiverDeviceName: 'OnePlus 11 Receiver',
    })
  );

  const ackMsg = await ctrlLinkWs.waitForMessage(
    (m) => m.type === 'DICE_ACK' && m.msgId === testMsgId
  );
  assert(ackMsg.seq === 77, 'iPhone Controller must receive DICE_ACK seq 77 from OnePlus Receiver');
  ctrlLinkWs.ws.close();
  recvLinkWs.ws.close();
  console.log('[PASS] 9. Controller Pairing, DICE_SELECT & Round-Trip DICE_ACK Verified');

  // 10. Server-Side RBAC, Customer Tenant Isolation, Payment Verification Guard & Audit Logs
  const custLoginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'customer1@ludomaster.io',
      password: 'Customer1#2026',
      portal: 'controller',
    }),
  });
  let custToken = '';
  let custUserId = '';
  if (custLoginRes.ok) {
    const custLoginData = await custLoginRes.json();
    custToken = custLoginData.token;
    custUserId = custLoginData.user.id;
  } else {
    // Reset demo customer password via admin if needed without deleting any user
    const ovCheck = await fetch(`${BASE_URL}/api/admin/overview`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const ovCheckData = await ovCheck.json();
    const custUser = ovCheckData.users.find(
      (u: { email: string }) => u.email === 'customer1@ludomaster.io'
    );
    assert(custUser, 'customer1@ludomaster.io must exist in preserved database');
    await fetch(`${BASE_URL}/api/admin/users/${custUser.id}/reset-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        newPassword: 'Customer1#2026',
        confirmRootPassword: TEST_ADMIN_PASSWORD,
      }),
    });
    const retryLogin = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'customer1@ludomaster.io',
        password: 'Customer1#2026',
        portal: 'controller',
      }),
    });
    const retryData = await retryLogin.json();
    assert(retryLogin.ok && retryData.token, 'Customer login must succeed');
    custToken = retryData.token;
    custUserId = retryData.user.id;
  }

  // Customer token must be blocked from /api/admin/overview with 403
  const custAdminAttempt = await fetch(`${BASE_URL}/api/admin/overview`, {
    headers: { Authorization: `Bearer ${custToken}` },
  });
  assert(
    custAdminAttempt.status === 403,
    'Customer token must receive HTTP 403 on /api/admin/overview (RBAC enforced)'
  );

  // Customer token on /api/controllers must only return customer's own controllers (never CTRL-JOMY-MASTER)
  const custCtrlsRes = await fetch(`${BASE_URL}/api/controllers`, {
    headers: { Authorization: `Bearer ${custToken}` },
  });
  const custCtrlsData = await custCtrlsRes.json();
  assert(
    custCtrlsRes.ok &&
      Array.isArray(custCtrlsData.controllers) &&
      custCtrlsData.controllers.every(
        (c: { customerId: string; id: string }) =>
          c.customerId === custUserId && c.id !== 'CTRL-JOMY-MASTER'
      ),
    'Customer tenant isolation must prevent viewing JOMY Root or other customers controllers'
  );

  // Payment verification guard: submitting a paid MONTHLY inquiry and attempting to approve without payment verification must fail (400)
  const inqRes = await fetch(`${BASE_URL}/api/public/inquiries`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      buyerName: 'Audit Test Buyer',
      buyerEmail: `audit-buyer-${Date.now()}@example.com`,
      contactHandle: '+1 555 0199',
      organization: 'QA Lab',
      requestedTier: 'MONTHLY',
      requestedDevices: 2,
      useCase: 'LUDO_MASTER_SANDBOX',
      message: 'Testing payment verification guard',
    }),
  });
  const inqData = await inqRes.json();
  assert(inqRes.status === 201 && inqData.inquiry?.id, 'Public inquiry creation must return 201');

  const unverifiedApprove = await fetch(
    `${BASE_URL}/api/admin/inquiries/${inqData.inquiry.id}/approve`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        licenseTier: 'MONTHLY',
      }),
    }
  );
  assert(
    unverifiedApprove.status === 400,
    'Paid tier provisioning without payment verification must be rejected with HTTP 400'
  );

  // Admin overview & audit logs verification + customer account preservation check
  const adminOvRes = await fetch(`${BASE_URL}/api/admin/overview`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const adminOvData = await adminOvRes.json();
  assert(
    adminOvRes.ok &&
      Array.isArray(adminOvData.auditLogs) &&
      adminOvData.auditLogs.length > 0 &&
      Array.isArray(adminOvData.users) &&
      adminOvData.users.some((u: { id: string }) => u.id === 'USR-JOMY-ROOT') &&
      adminOvData.users.some((u: { email: string }) => u.email === 'msky4134@gmail.com') &&
      adminOvData.users.some((u: { email: string }) => u.email === 'customer1@ludomaster.io') &&
      Array.isArray(adminOvData.controllers) &&
      adminOvData.controllers.some((c: { id: string }) => c.id === 'CTRL-JOMY-MASTER'),
    'All existing users (including JOMY Root, Ajay msky4134@gmail.com, Customer One), controllers, licenses, and audit logs must be preserved'
  );
  console.log(
    '[PASS] 10. Server-Side RBAC, Customer Tenant Isolation, Payment Verification Guard, Audit Logs & Data Preservation Verified'
  );

  // 11. Public User Self-Registration, Profile Update, Password Recovery, Session Invalidation & Own Game History
  const pubEmail = `public-player-${Date.now()}@ludomaster.io`;
  const regRes = await fetch(`${BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Public Test Player',
      username: `pubplayer${Date.now().toString().slice(-4)}`,
      email: pubEmail,
      password: 'PublicPass#123',
    }),
  });
  const regData = await regRes.json();
  assert(
    regRes.status === 201 &&
      regData.token &&
      regData.user?.role === 'NORMAL_USER' &&
      regData.redirectTarget === 'USER_DASHBOARD',
    'Public user self-registration must succeed immediately with NORMAL_USER role and USER_DASHBOARD redirect'
  );
  const pubToken1 = regData.token;
  const pubUserId = regData.user.id;

  // Profile update
  const profRes = await fetch(`${BASE_URL}/api/auth/profile`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${pubToken1}`,
    },
    body: JSON.stringify({ name: 'Updated Public Champion' }),
  });
  const profData = await profRes.json();
  assert(
    profRes.ok && profData.user?.name === 'Updated Public Champion',
    'Public user must be able to update own profile'
  );

  // Record & fetch own game history
  const histPost = await fetch(`${BASE_URL}/api/user/game-history`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${pubToken1}`,
    },
    body: JSON.stringify({
      roomId: roomCode,
      mode: 'ONLINE_PRIVATE',
      playerCount: 2,
      assignedColor: 'RED',
      result: 'WIN',
      finishedTokens: 4,
      opponentSummary: 'vs OnePlus Guest',
    }),
  });
  assert(histPost.status === 201, 'Recording own game history must return 201');

  const histGet = await fetch(`${BASE_URL}/api/user/game-history`, {
    headers: { Authorization: `Bearer ${pubToken1}` },
  });
  const histData = await histGet.json();
  assert(
    histGet.ok &&
      Array.isArray(histData.gameHistory) &&
      histData.gameHistory.length === 1 &&
      histData.gameHistory[0].userId === pubUserId,
    'User game history must be strictly isolated to the authenticated user'
  );

  // Customer 1 must not see Public User's game history
  const custHistGet = await fetch(`${BASE_URL}/api/user/game-history`, {
    headers: { Authorization: `Bearer ${custToken}` },
  });
  const custHistData = await custHistGet.json();
  assert(
    custHistGet.ok &&
      custHistData.gameHistory.every((g: { userId: string }) => g.userId === custUserId),
    'Other users must never see another user game history'
  );

  // Password recovery flow (forgot-password -> reset-password -> old token invalidated)
  const forgotRes = await fetch(`${BASE_URL}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: pubEmail }),
  });
  const forgotData = await forgotRes.json();
  assert(
    forgotRes.ok && forgotData.recoveryCode && forgotData.recoveryCode.length === 6,
    'Forgot password must generate a 6-digit recovery code'
  );

  const resetRes = await fetch(`${BASE_URL}/api/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: pubEmail,
      recoveryCode: forgotData.recoveryCode,
      newPassword: 'NewPublicPass#456',
    }),
  });
  assert(resetRes.ok, 'Reset password with valid 6-digit code must succeed');

  // Old token must now be rejected because sessionVersion incremented
  const oldTokenCheck = await fetch(`${BASE_URL}/api/auth/me`, {
    headers: { Authorization: `Bearer ${pubToken1}` },
  });
  assert(
    oldTokenCheck.status === 401,
    'Old session token must be invalidated after password reset'
  );

  // Login with new password & logout
  const newLoginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: pubEmail, password: 'NewPublicPass#456' }),
  });
  const newLoginData = await newLoginRes.json();
  assert(newLoginRes.ok && newLoginData.token, 'Login with new reset password must succeed');

  const logoutRes = await fetch(`${BASE_URL}/api/auth/logout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${newLoginData.token}` },
  });
  assert(logoutRes.ok, 'Logout endpoint must succeed');
  console.log(
    '[PASS] 11. Public User Registration, Profile, Password Recovery, Session Rotation & Isolated Game History Verified'
  );

  // 12. Admin/Staff Permission Enforcement, Self-Escalation Prevention & Super Admin Exclusivity
  let staffUser = adminOvData.users.find(
    (u: { email: string }) => u.email === 'staff@ludomaster.io'
  );
  if (!staffUser) {
    const createStaffRes = await fetch(`${BASE_URL}/api/admin/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        name: 'JOMY Delegated Staff Admin',
        username: 'jomy_staff',
        email: 'staff@ludomaster.io',
        password: 'StaffAdmin#2026',
        role: 'STAFF_ADMIN',
        delegatedPermissions: {
          canManageCustomers: true,
          canManageControllers: false,
          canManageLicenses: false,
          canModerateRooms: false,
          canManageRooms: false,
          canManageColors: false,
          canViewReports: true,
          canViewAuditLogs: true,
        },
      }),
    });
    const createStaffData = await createStaffRes.json();
    assert(
      createStaffRes.status === 201 && createStaffData.user?.role === 'STAFF_ADMIN',
      'Super Admin must be able to create STAFF_ADMIN account via POST /api/admin/users'
    );
    staffUser = createStaffData.user;
  }
  assert(staffUser, 'staff@ludomaster.io must be provisioned by Super Admin');

  // Super Admin configures granular permissions on staff@ludomaster.io (canViewReports: true, canManageControllers: false, canManageRooms: false)
  const setStaffPermsRes = await fetch(`${BASE_URL}/api/admin/users/${staffUser.id}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      status: 'ACTIVE',
      delegatedPermissions: {
        canManageCustomers: true,
        canManageControllers: false,
        canManageLicenses: false,
        canManageRooms: false,
        canManageColors: false,
        canViewReports: true,
        canViewAuditLogs: true,
      },
    }),
  });
  assert(setStaffPermsRes.ok, 'Super Admin must be able to edit Staff Admin granular permissions');

  // Ensure staff password is known for test without deleting anything
  await fetch(`${BASE_URL}/api/admin/users/${staffUser.id}/reset-password`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ newPassword: 'StaffAdmin#2026' }),
  });

  const staffLoginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'staff@ludomaster.io', password: 'StaffAdmin#2026' }),
  });
  const staffLoginData = await staffLoginRes.json();
  assert(
    staffLoginRes.ok &&
      staffLoginData.token &&
      staffLoginData.redirectTarget === 'ADMIN_DASHBOARD',
    'Staff Admin login must succeed and return ADMIN_DASHBOARD redirectTarget'
  );
  const staffToken = staffLoginData.token;

  // Staff Admin cannot grant permissions to themselves
  const selfEscalateAttempt = await fetch(`${BASE_URL}/api/admin/users/${staffUser.id}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${staffToken}`,
    },
    body: JSON.stringify({
      delegatedPermissions: {
        canManageCustomers: true,
        canManageControllers: true,
        canManageLicenses: true,
        canManageRooms: true,
        canManageColors: true,
        canViewReports: true,
        canViewAuditLogs: true,
      },
    }),
  });
  assert(
    selfEscalateAttempt.status === 403,
    'Staff Admin must be blocked (HTTP 403) from granting permissions to themselves'
  );

  // Staff Admin cannot create another Staff Admin
  const staffCreateAdminAttempt = await fetch(`${BASE_URL}/api/admin/users`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${staffToken}`,
    },
    body: JSON.stringify({
      name: 'Rogue Staff',
      email: `rogue-${Date.now()}@ludomaster.io`,
      password: 'RoguePass#123',
      role: 'STAFF_ADMIN',
    }),
  });
  assert(
    staffCreateAdminAttempt.status === 403,
    'Staff Admin must be blocked (HTTP 403) from creating STAFF_ADMIN accounts'
  );

  // Staff Admin without canManageRooms cannot close rooms
  const staffCloseRoomAttempt = await fetch(`${BASE_URL}/api/admin/rooms/${roomCode}/close`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${staffToken}` },
  });
  assert(
    staffCloseRoomAttempt.status === 403,
    'Staff Admin without canManageRooms must be rejected (HTTP 403) when attempting to close a room'
  );

  // Staff Admin with canViewReports CAN access /api/admin/reports
  const staffReportsRes = await fetch(`${BASE_URL}/api/admin/reports`, {
    headers: { Authorization: `Bearer ${staffToken}` },
  });
  assert(
    staffReportsRes.ok,
    'Staff Admin with canViewReports must be allowed to access /api/admin/reports'
  );
  console.log(
    '[PASS] 12. Delegated Staff Admin Granular Permissions & Anti-Escalation Guards Verified'
  );

  // 13. Permanent Root Owner (JOMY_SUPER_ADMIN) Immutability & Protection
  const staffModifyRootAttempt = await fetch(`${BASE_URL}/api/admin/users/USR-JOMY-ROOT`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${staffToken}`,
    },
    body: JSON.stringify({ status: 'SUSPENDED' }),
  });
  assert(
    staffModifyRootAttempt.status === 403,
    'Staff Admin must be blocked (HTTP 403) from suspending or modifying Root Owner'
  );

  const superSuspendRootAttempt = await fetch(`${BASE_URL}/api/admin/users/USR-JOMY-ROOT`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ status: 'SUSPENDED', role: 'STAFF_ADMIN' }),
  });
  assert(
    superSuspendRootAttempt.status === 403,
    'Root Owner USR-JOMY-ROOT cannot be suspended or demoted even via admin API (HTTP 403)'
  );

  const superDeleteRootAttempt = await fetch(`${BASE_URL}/api/admin/users/USR-JOMY-ROOT`, {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ confirmPassword: TEST_ADMIN_PASSWORD }),
  });
  assert(
    superDeleteRootAttempt.status === 403,
    'Root Owner USR-JOMY-ROOT cannot be deleted (HTTP 403)'
  );

  // Clean up the temporary test public user created in Test 11 so production user list stays clean
  await fetch(`${BASE_URL}/api/admin/users/${pubUserId}`, {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ confirmPassword: TEST_ADMIN_PASSWORD }),
  });
  console.log('[PASS] 13. Permanent Root Owner (JOMY_SUPER_ADMIN) Protection Verified');

  // 14. Restored Simple JOMY Admin Dice & Number Control Panel Verification (1..6, RANDOM, Two-Device Sync, Turn & Rules, Public Room Rejection)
  // 14a. Unauthorized / normal user cannot access Admin Dice Control API
  const unauthDiceCtrl = await fetch(`${BASE_URL}/api/admin/dice-control/UXME8K`);
  assert(
    unauthDiceCtrl.status === 401,
    'Unauthenticated user must be rejected from /api/admin/dice-control/:roomCode (401)'
  );

  // Create a dedicated authorized private test room for dice 1, 2, 3, 4, 5, 6 and RANDOM verification
  const p1Session = `jomy-test-p1-${Date.now()}`;
  const p2Session = `jomy-test-p2-${Date.now()}`;
  const createTestRoomRes = await fetch(`${BASE_URL}/api/game/rooms/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: p1Session,
      playerName: 'Device 1 (RED)',
      playerCount: 2,
      isPublic: false,
    }),
  });
  const createTestRoomData = await createTestRoomRes.json();
  const testPrivateCode = createTestRoomData.roomId as string;
  assert(
    createTestRoomRes.ok && testPrivateCode,
    'Private 2P test room must be created for JOMY Dice Control verification'
  );

  const joinTestRoomRes = await fetch(`${BASE_URL}/api/game/rooms/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      roomId: testPrivateCode,
      sessionId: p2Session,
      playerName: 'Device 2 (YELLOW)',
    }),
  });
  const joinTestRoomData = await joinTestRoomRes.json();
  assert(
    joinTestRoomRes.ok && joinTestRoomData.gameState.turnPhase === 'WAITING_FOR_ROLL',
    'Second player joining private test room must transition match to WAITING_FOR_ROLL'
  );

  // 14b. Super Admin JOMY fetches live dice control state for the private test room
  const diceRoomStateRes = await fetch(
    `${BASE_URL}/api/admin/dice-control/${testPrivateCode}`,
    {
      headers: { Authorization: `Bearer ${adminToken}` },
    }
  );
  const diceRoomStateData = await diceRoomStateRes.json();
  assert(
    diceRoomStateRes.ok &&
      diceRoomStateData.roomCode === testPrivateCode &&
      diceRoomStateData.isAuthorizedPrivateRoom === true &&
      diceRoomStateData.isPublicCompetitive === false &&
      diceRoomStateData.controls.RED &&
      diceRoomStateData.controls.YELLOW,
    'JOMY Super Admin must receive live room & colour control status from GET /api/admin/dice-control/:roomCode'
  );

  // Connect both devices via WebSocket to verify real-time two-device synchronization
  const dev1Ws = await connectWsClient('Device1-RED');
  const dev2Ws = await connectWsClient('Device2-YELLOW');
  dev1Ws.ws.send(
    JSON.stringify({
      type: 'GAME_JOIN_ROOM',
      roomId: testPrivateCode,
      sessionId: p1Session,
      playerName: 'Device 1 (RED)',
    })
  );
  dev2Ws.ws.send(
    JSON.stringify({
      type: 'GAME_JOIN_ROOM',
      roomId: testPrivateCode,
      sessionId: p2Session,
      playerName: 'Device 2 (YELLOW)',
    })
  );
  await dev1Ws.waitForMessage((m: Record<string, unknown>) => m.type === 'GAME_JOINED');
  await dev2Ws.waitForMessage((m: Record<string, unknown>) => m.type === 'GAME_JOINED');

  // 14c. Test Enable / Disable Control Status
  const disableCtrlRes = await fetch(`${BASE_URL}/api/admin/dice-control`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      roomCode: testPrivateCode,
      color: 'RED',
      enabled: false,
      diceSetting: 6,
    }),
  });
  const disableCtrlData = await disableCtrlRes.json();
  assert(
    disableCtrlRes.ok &&
      disableCtrlData.enabled === false &&
      disableCtrlData.controlStatus === 'DISABLED',
    'Super Admin must be able to disable dice control for a player colour in private test room'
  );

  // Attempt to execute manual dice override roll while disabled -> must be rejected with 403
  const blockedWhenDisabled = await fetch(`${BASE_URL}/api/admin/dice-control`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      roomCode: testPrivateCode,
      color: 'RED',
      enabled: false,
      diceSetting: 6,
      executeRollNow: true,
    }),
  });
  assert(
    blockedWhenDisabled.status === 403,
    'Manual dice roll override must be rejected when player control status is DISABLED'
  );

  // Re-enable control status for RED and YELLOW
  for (const col of ['RED', 'YELLOW'] as const) {
    const enableCtrlRes = await fetch(`${BASE_URL}/api/admin/dice-control`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        roomCode: testPrivateCode,
        color: col,
        enabled: true,
      }),
    });
    const enableCtrlData = await enableCtrlRes.json();
    assert(
      enableCtrlRes.ok &&
        enableCtrlData.enabled === true &&
        enableCtrlData.controlStatus === 'ENABLED',
      `Super Admin must be able to enable dice control for ${col} in private test room`
    );
  }

  // 14d. Test Turn Validation: Reject immediate roll if wrong player color is selected (e.g. YELLOW when it is RED's turn)
  const wrongTurnAdminRoll = await fetch(`${BASE_URL}/api/admin/dice-control`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      roomCode: testPrivateCode,
      color: 'YELLOW',
      enabled: true,
      diceSetting: 6,
      executeRollNow: true,
    }),
  });
  assert(
    wrongTurnAdminRoll.status === 409,
    'Admin immediate board roll for out-of-turn player color must be rejected with HTTP 409'
  );

  // 14e. Admin changes dice to 1, 2, 3, 4, 5 and 6 in the authorized private test room
  // Because all tokens start in the yard (step = -1), rolling 1, 2, 3, 4, 5 has no legal moves and automatically alternates turn RED -> YELLOW -> RED -> YELLOW -> RED -> YELLOW
  const turnOrderFor1To5: Array<{ dice: 1 | 2 | 3 | 4 | 5; color: 'RED' | 'YELLOW' }> = [
    { dice: 1, color: 'RED' },
    { dice: 2, color: 'YELLOW' },
    { dice: 3, color: 'RED' },
    { dice: 4, color: 'YELLOW' },
    { dice: 5, color: 'RED' },
  ];

  for (const step of turnOrderFor1To5) {
    dev1Ws.messages.length = 0;
    dev2Ws.messages.length = 0;

    const execRes = await fetch(`${BASE_URL}/api/admin/dice-control`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        roomCode: testPrivateCode,
        color: step.color,
        enabled: true,
        diceSetting: step.dice,
        executeRollNow: true,
      }),
    });
    const execData = await execRes.json();
    assert(
      execRes.ok &&
        execData.rollExecuted === true &&
        execData.rolledNumber === step.dice,
      `Admin dice override to ${step.dice} for ${step.color} must succeed and return rolledNumber=${step.dice}`
    );

    const d1Msg = await dev1Ws.waitForMessage(
      (m: Record<string, unknown>) => m.type === 'GAME_STATE_UPDATE'
    );
    const d2Msg = await dev2Ws.waitForMessage(
      (m: Record<string, unknown>) => m.type === 'GAME_STATE_UPDATE'
    );
    const d1State = d1Msg.gameState as {
      updatedAt: number;
      lastEvent: { diceValue: number; playerColor: string };
    };
    const d2State = d2Msg.gameState as {
      updatedAt: number;
      lastEvent: { diceValue: number; playerColor: string };
    };

    assert(
      d1State.lastEvent.diceValue === step.dice &&
        d2State.lastEvent.diceValue === step.dice &&
        d1State.updatedAt === d2State.updatedAt,
      `Both devices must receive identical dice=${step.dice} result for ${step.color}`
    );
  }

  // Now it is YELLOW's turn. Test dice = 6!
  // Rolling 6 must unlock all 4 yard tokens (six-release rule) and keep turnPhase = WAITING_FOR_MOVE
  dev1Ws.messages.length = 0;
  dev2Ws.messages.length = 0;
  const execSixRes = await fetch(`${BASE_URL}/api/admin/dice-control`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      roomCode: testPrivateCode,
      color: 'YELLOW',
      enabled: true,
      diceSetting: 6,
      executeRollNow: true,
    }),
  });
  const execSixData = await execSixRes.json();
  assert(
    execSixRes.ok &&
      execSixData.rollExecuted === true &&
      execSixData.rolledNumber === 6 &&
      execSixData.gameState.currentDice === 6 &&
      execSixData.gameState.turnPhase === 'WAITING_FOR_MOVE' &&
      execSixData.gameState.validTokenIds.length === 4,
    'Admin dice override to 6 must unlock all 4 yard tokens under six-release rule and wait for token move'
  );

  const d1SixMsg = await dev1Ws.waitForMessage(
    (m: Record<string, unknown>) => m.type === 'GAME_STATE_UPDATE'
  );
  const d2SixMsg = await dev2Ws.waitForMessage(
    (m: Record<string, unknown>) => m.type === 'GAME_STATE_UPDATE'
  );
  const d1SixState = d1SixMsg.gameState as { currentDice: number; validTokenIds: string[] };
  const d2SixState = d2SixMsg.gameState as { currentDice: number; validTokenIds: string[] };
  assert(
    d1SixState.currentDice === 6 &&
      d2SixState.currentDice === 6 &&
      d1SixState.validTokenIds.length === 4 &&
      d2SixState.validTokenIds.length === 4,
    'Both devices must synchronize dice=6 and 4 legal movable tokens simultaneously'
  );

  // Move YELLOW token 0 out of yard onto track (step 0) and verify bonus roll after rolling 6
  const moveYellowRes = await fetch(`${BASE_URL}/api/game/rooms/${testPrivateCode}/move`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: p2Session,
      tokenId: 0,
      actionId: `move-yellow-0-${Date.now()}`,
    }),
  });
  const moveYellowData = await moveYellowRes.json();
  const movedToken = moveYellowData.gameState.players
    .find((p: { color: string }) => p.color === 'YELLOW')
    .tokens.find((t: { id: number }) => t.id === 0);
  assert(
    moveYellowRes.ok &&
      movedToken.step === 0 &&
      moveYellowData.gameState.turnPhase === 'WAITING_FOR_ROLL',
    'Moving token after rolling 6 must release token to step 0 and grant bonus roll'
  );

  // 14f. Test RANDOM mode in Admin Dice Control Panel
  dev1Ws.messages.length = 0;
  dev2Ws.messages.length = 0;
  const execRandomRes = await fetch(`${BASE_URL}/api/admin/dice-control`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      roomCode: testPrivateCode,
      color: 'YELLOW',
      enabled: true,
      diceSetting: 'RANDOM',
      executeRollNow: true,
    }),
  });
  const execRandomData = await execRandomRes.json();
  assert(
    execRandomRes.ok &&
      execRandomData.diceSetting === 'RANDOM' &&
      execRandomData.rolledNumber >= 1 &&
      execRandomData.rolledNumber <= 6 &&
      execRandomData.colorAssignments.YELLOW.sandboxDicePreference === 'RANDOM',
    'Admin RANDOM mode must set color preference to RANDOM and roll a valid 1..6 number'
  );

  dev1Ws.ws.close();
  dev2Ws.ws.close();

  // 14g. Public Competitive Rooms Must Reject Manual Dice Overrides across all endpoints
  const pubOverrideAttempt1 = await fetch(`${BASE_URL}/api/admin/dice-control`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      roomCode: pubRoomCode,
      color: 'RED',
      enabled: true,
      diceSetting: 6,
      executeRollNow: true,
    }),
  });
  assert(
    pubOverrideAttempt1.status === 403,
    'Public competitive room must reject manual dice override on /api/admin/dice-control with HTTP 403'
  );

  const pubOverrideAttempt2 = await fetch(`${BASE_URL}/api/colors/${pubRoomCode}/preferences`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      preferences: { RED: 6 },
    }),
  });
  assert(
    pubOverrideAttempt2.status === 403,
    'Public competitive room must reject manual dice preference on /api/colors/:roomCode/preferences with HTTP 403'
  );

  const pubOverrideAttempt3 = await fetch(`${BASE_URL}/api/colors/${pubRoomCode}/RED`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      sandboxDicePreference: 6,
    }),
  });
  assert(
    pubOverrideAttempt3.status === 403,
    'Public competitive room must reject manual dice slot override on /api/colors/:roomCode/:color with HTTP 403'
  );

  // 14h. Verify Audit Logs recorded every control action
  const auditCheckRes = await fetch(`${BASE_URL}/api/admin/overview`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const auditCheckData = await auditCheckRes.json();
  const auditActions = (auditCheckData.auditLogs as Array<{ action: string }>).map(
    (a) => a.action
  );
  assert(
    auditActions.includes('ADMIN_DICE_CONTROL_SET') &&
      auditActions.includes('ADMIN_DICE_OVERRIDE_ROLL_EXECUTED') &&
      auditActions.includes('ADMIN_DICE_OVERRIDE_REJECTED_PUBLIC_ROOM'),
    'Audit logs must record ADMIN_DICE_CONTROL_SET, ADMIN_DICE_OVERRIDE_ROLL_EXECUTED, and ADMIN_DICE_OVERRIDE_REJECTED_PUBLIC_ROOM'
  );

  // Clean up testPrivateCode room
  await fetch(`${BASE_URL}/api/admin/rooms/${testPrivateCode}/close`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  console.log(
    '[PASS] 14. Simple JOMY Admin Dice & Number Control Panel (1..6, RANDOM, Two-Device Sync, Rules, Public Room Rejection & Audit Logs) Verified'
  );

  // 15. Verify Direct / (Public Game) & /jomy-admin (Super Admin) Routes, SPA Fallback & Independent 4-Colour (RED, GREEN, YELLOW, BLUE) Dice Control
  for (const spaPath of ['/', '/jomy-admin', '/jomy-admin/', '/admin', '/login', '/user']) {
    const spaRes = await fetch(`${BASE_URL}${spaPath}`, {
      headers: { Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' },
    });
    const spaHtml = await spaRes.text();
    assert(
      spaRes.status === 200 &&
        spaHtml.includes('<div id="root"></div>') &&
        !spaHtml.includes('Cannot GET'),
      `Direct GET ${spaPath} must return 200 OK with SPA index.html (got ${spaRes.status})`
    );
  }

  // Also verify direct GET / and GET /jomy-admin without Accept: text/html header
  for (const rawPath of ['/', '/jomy-admin']) {
    const rawRes = await fetch(`${BASE_URL}${rawPath}`);
    const rawText = await rawRes.text();
    assert(
      rawRes.status === 200 &&
        rawText.includes('<div id="root"></div>') &&
        !rawText.includes('Cannot GET'),
      `Direct GET ${rawPath} without explicit text/html header must return 200 OK with SPA index.html`
    );
  }

  // Verify unmatched /api/* route still returns JSON 404 and is not swallowed by SPA fallback
  const unknownApiRes = await fetch(`${BASE_URL}/api/unknown-nonexistent-endpoint`);
  const unknownApiContentType = unknownApiRes.headers.get('content-type') || '';
  assert(
    unknownApiRes.status === 404 && unknownApiContentType.includes('application/json'),
    'Unmatched /api/* routes must return HTTP 404 JSON and not be swallowed by SPA fallback'
  );

  // Verify independent 4-Colour (RED, GREEN, YELLOW, BLUE) dice control in a 4P Private Room
  const fourPSessions = [
    `p4-red-${Date.now()}`,
    `p4-green-${Date.now()}`,
    `p4-yellow-${Date.now()}`,
    `p4-blue-${Date.now()}`,
  ];
  const create4PRes = await fetch(`${BASE_URL}/api/game/rooms/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: fourPSessions[0],
      playerName: 'Player RED',
      playerCount: 4,
      isPublic: false,
    }),
  });
  const create4PData = await create4PRes.json();
  const room4P = create4PData.roomId as string;
  assert(create4PRes.ok && room4P, '4P private room creation must succeed');

  for (let i = 1; i < 4; i++) {
    const jRes = await fetch(`${BASE_URL}/api/game/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomId: room4P,
        sessionId: fourPSessions[i],
        playerName: `Player ${i + 1}`,
      }),
    });
    assert(jRes.ok, `Player ${i + 1} join in 4P private room must succeed`);
  }

  // Test independent dice roll across all 4 colours: RED -> 1, GREEN -> 2, YELLOW -> 3, BLUE -> 4
  const fourColorRolls: Array<{ color: 'RED' | 'GREEN' | 'YELLOW' | 'BLUE'; dice: 1 | 2 | 3 | 4 }> = [
    { color: 'RED', dice: 1 },
    { color: 'GREEN', dice: 2 },
    { color: 'YELLOW', dice: 3 },
    { color: 'BLUE', dice: 4 },
  ];
  for (const item of fourColorRolls) {
    const cRes = await fetch(`${BASE_URL}/api/admin/dice-control`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        roomCode: room4P,
        color: item.color,
        enabled: true,
        diceSetting: item.dice,
        executeRollNow: true,
      }),
    });
    const cData = await cRes.json();
    assert(
      cRes.ok && cData.rollExecuted === true && cData.rolledNumber === item.dice,
      `Independent 4-colour control must roll ${item.dice} for ${item.color} in 4P room ${room4P}`
    );
  }

  await fetch(`${BASE_URL}/api/admin/rooms/${room4P}/close`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
  });

  console.log(
    '[PASS] 15. Direct / & /jomy-admin Routes, Page Refresh SPA Fallback, 4-Colour (RED/GREEN/YELLOW/BLUE) Independent Dice Control & /api/* Isolation Verified'
  );

  // 16. Verify Complete Product Upgrade: Public User Registration/Login, Daily Claim (Once-per-day Server Validation), Login Activity Tracking, User Management Filters, Safe Data Cleanup (Preview/Export/Archive/Restore), Backup & Restore, and Strict Public/Admin Separation
  const testUserUsername = `testplayer_${Date.now()}`;
  const testUserEmail = `${testUserUsername}@example.com`;
  const testUserPassword = 'PlayerStrongPassword!123';

  // 16a. Register a new public user account
  const pubRegRes = await fetch(`${BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: testUserUsername,
      name: 'Test Classic Player',
      email: testUserEmail,
      password: testUserPassword,
    }),
  });
  const pubRegData = await pubRegRes.json();
  assert(
    pubRegRes.status === 201 &&
      pubRegData.token &&
      pubRegData.user &&
      pubRegData.user.role === 'NORMAL_USER' &&
      pubRegData.user.status === 'ACTIVE',
    'Public user registration must create an ACTIVE NORMAL_USER account and return a JWT token'
  );
  const publicUserToken = pubRegData.token as string;
  const publicUserId = pubRegData.user.id as string;

  // 16b. Verify public user is strictly blocked from accessing /api/admin/overview (HTTP 403)
  const pubAdminAttempt = await fetch(`${BASE_URL}/api/admin/overview`, {
    headers: { Authorization: `Bearer ${publicUserToken}` },
  });
  assert(
    pubAdminAttempt.status === 403,
    'Public user must never be allowed to access /api/admin/overview (expected HTTP 403)'
  );

  // 16c. Verify failed login attempt and successful login attempt are tracked in Login Activity
  const badLoginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: testUserUsername,
      password: 'WrongPassword123!',
    }),
  });
  assert(badLoginRes.status === 401, 'Invalid user password must return HTTP 401');

  const goodLoginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: testUserUsername,
      password: testUserPassword,
    }),
  });
  const goodLoginData = await goodLoginRes.json();
  assert(
    goodLoginRes.ok && goodLoginData.token && goodLoginData.user.id === publicUserId,
    'Valid public user login must succeed'
  );

  const overviewForActivity = await fetch(`${BASE_URL}/api/admin/overview`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const overviewActivityData = await overviewForActivity.json();
  const actLogs = (overviewActivityData.loginActivityLogs || []) as Array<{
    eventType: string;
    email: string;
    userId: string | null;
  }>;
  assert(
    overviewForActivity.ok &&
      actLogs.some(
        (l) => l.userId === publicUserId && l.eventType === 'LOGIN_FAILED'
      ) &&
      actLogs.some(
        (l) => l.userId === publicUserId && l.eventType === 'LOGIN_SUCCESS'
      ),
    'Admin overview loginActivityLogs must record both failed and successful login attempts'
  );

  // 16d. Verify Daily Claim works once per account per UTC day and prevents duplicate claims
  const claimStatusBefore = await fetch(`${BASE_URL}/api/daily-claim/status`, {
    headers: { Authorization: `Bearer ${publicUserToken}` },
  });
  const claimStatusBeforeData = await claimStatusBefore.json();
  assert(
    claimStatusBefore.ok &&
      claimStatusBeforeData.status &&
      claimStatusBeforeData.status.canClaimNow === true &&
      claimStatusBeforeData.status.claimedToday === false,
    'Newly registered active user must be eligible for Daily Claim'
  );

  const claimExec1 = await fetch(`${BASE_URL}/api/daily-claim/claim`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${publicUserToken}`,
    },
    body: JSON.stringify({}),
  });
  const claimExec1Data = await claimExec1.json();
  assert(
    claimExec1.ok &&
      claimExec1Data.claimed === true &&
      claimExec1Data.entry &&
      claimExec1Data.entry.amount > 0 &&
      claimExec1Data.status.coinsBalance > (pubRegData.user.coinsBalance || 0),
    'First Daily Claim of the day must grant coins and create a persistent reward ledger entry'
  );

  // Immediate duplicate claim must be rejected with HTTP 409
  const claimExec2 = await fetch(`${BASE_URL}/api/daily-claim/claim`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${publicUserToken}`,
    },
    body: JSON.stringify({}),
  });
  assert(
    claimExec2.status === 409,
    'Second Daily Claim on the same day must be rejected by server-side validation with HTTP 409'
  );

  // 16e. Verify User Management status lifecycle (Suspend -> Activate) & Root Owner protection
  const suspendRes = await fetch(`${BASE_URL}/api/admin/users/${publicUserId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ status: 'SUSPENDED', notes: 'Automated test suspension' }),
  });
  assert(suspendRes.ok, 'Admin must be able to suspend a public user account');

  // Suspended user login must be blocked
  const suspendedLoginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: testUserUsername,
      password: testUserPassword,
    }),
  });
  assert(
    suspendedLoginRes.status === 401,
    'Suspended user account must be prevented from logging in'
  );

  // Re-activate user
  const activateRes = await fetch(`${BASE_URL}/api/admin/users/${publicUserId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ status: 'ACTIVE', notes: 'Automated test reactivation' }),
  });
  assert(activateRes.ok, 'Admin must be able to re-activate a user account');

  // Root Owner protection check: Root Owner cannot be suspended or deleted
  const rootSuspendAttempt = await fetch(`${BASE_URL}/api/admin/users/USR-JOMY-ROOT`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ status: 'SUSPENDED' }),
  });
  assert(
    rootSuspendAttempt.status === 403,
    'Root Owner account must be protected against suspension/deactivation (HTTP 403)'
  );

  // 16f. Verify Safe Filter-Wise Data Cleanup (Active user protection -> Preview -> Archive -> Restore -> Delete test user)
  const activeProtectedPreviewRes = await fetch(`${BASE_URL}/api/admin/cleanup/preview`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      category: 'USERS',
      olderThanDays: 0,
      statusFilter: 'ALL',
      searchQuery: testUserUsername,
    }),
  });
  const activeProtectedPreviewData = await activeProtectedPreviewRes.json();
  assert(
    activeProtectedPreviewRes.ok &&
      activeProtectedPreviewData.eligibleCount === 0 &&
      activeProtectedPreviewData.protectedSkippedCount >= 1,
    'Active user accounts must be protected by default in general USERS cleanup when statusFilter=ALL'
  );

  // Suspend the temporary test user so it is eligible for non-active user cleanup
  await fetch(`${BASE_URL}/api/admin/users/${publicUserId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ status: 'SUSPENDED' }),
  });

  const previewRes = await fetch(`${BASE_URL}/api/admin/cleanup/preview`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      category: 'USERS',
      olderThanDays: 0,
      statusFilter: 'SUSPENDED',
      searchQuery: testUserUsername,
    }),
  });
  const previewData = await previewRes.json();
  assert(
    previewRes.ok &&
      previewData.eligibleCount === 1 &&
      Array.isArray(previewData.sampleRecords) &&
      previewData.sampleRecords[0].id === publicUserId,
    'Cleanup preview must return exact filtered count and sample records before any action'
  );

  // Archive the test user via safe cleanup with typed confirmation and password re-auth
  const archiveCleanupRes = await fetch(`${BASE_URL}/api/admin/cleanup/execute`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      category: 'USERS',
      olderThanDays: 0,
      statusFilter: 'SUSPENDED',
      searchQuery: testUserUsername,
      mode: 'ARCHIVE',
      confirmationText: 'CONFIRM CLEANUP',
      adminPassword: TEST_ADMIN_PASSWORD,
    }),
  });
  const archiveCleanupData = await archiveCleanupRes.json();
  assert(
    archiveCleanupRes.ok &&
      archiveCleanupData.affectedCount === 1 &&
      archiveCleanupData.backupId,
    'Safe cleanup ARCHIVE must create an automatic pre-cleanup backup and archive the matched user'
  );

  // Restore the archived user back to ACTIVE via /api/admin/users/:id
  const restoreUserRes = await fetch(`${BASE_URL}/api/admin/users/${publicUserId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ status: 'ACTIVE' }),
  });
  assert(
    restoreUserRes.ok,
    'Safe restore must restore the archived user back to ACTIVE status'
  );

  // Remove the temporary test user cleanly using TEST_RECORDS DELETE mode so existing production records remain untouched
  const deleteTestUserRes = await fetch(`${BASE_URL}/api/admin/cleanup/execute`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      category: 'TEST_RECORDS',
      olderThanDays: 0,
      searchQuery: testUserUsername,
      mode: 'DELETE',
      confirmationText: 'CONFIRM CLEANUP',
      adminPassword: TEST_ADMIN_PASSWORD,
    }),
  });
  const deleteTestUserData = await deleteTestUserRes.json();
  assert(
    deleteTestUserRes.ok && deleteTestUserData.affectedCount === 1,
    'Targeted cleanup DELETE must remove only the temporary test user'
  );

  // 16g. Verify Database Backup creation
  const backupCreateRes = await fetch(`${BASE_URL}/api/admin/backups`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ label: 'Automated Verification Snapshot' }),
  });
  const backupCreateData = await backupCreateRes.json();
  assert(
    backupCreateRes.ok && backupCreateData.backup && backupCreateData.backup.id,
    'Admin backup endpoint must create a persistent database snapshot'
  );

  console.log(
    '[PASS] 16. Public User Registration/Login, Login Activity, Daily Claim (1/day), User Management, Root Protection, Safe Filter-Wise Cleanup & Backup Verified'
  );

  // 17. Verify Mandatory Authentication Gate, Registration Endpoint & Aliases, NORMAL_USER Enforcement, Session Persistence, Password Recovery, Logout Revocation & Two-Device Authenticated Multiplayer
  // 17a. Unauthenticated REST game endpoints must reject with HTTP 401 AUTH_REQUIRED
  const unauthEndpoints: Array<{ method: string; path: string; body?: Record<string, unknown> }> = [
    { method: 'GET', path: '/api/game/rooms' },
    {
      method: 'POST',
      path: '/api/game/rooms/create',
      body: { sessionId: 'unauth-1', playerName: 'Guest', playerCount: 2, isPublic: false },
    },
    {
      method: 'POST',
      path: '/api/game/rooms/join',
      body: { roomId: 'UXME8K', sessionId: 'unauth-1', playerName: 'Guest' },
    },
    {
      method: 'POST',
      path: '/api/game/matchmaking/public',
      body: { sessionId: 'unauth-1', playerName: 'Guest', playerCount: 2 },
    },
    { method: 'GET', path: '/api/game/rooms/UXME8K' },
    {
      method: 'POST',
      path: '/api/game/rooms/UXME8K/roll',
      body: { sessionId: 'unauth-1', actionId: 'unauth-roll-1' },
    },
    {
      method: 'POST',
      path: '/api/game/rooms/UXME8K/move',
      body: { sessionId: 'unauth-1', tokenId: 0, actionId: 'unauth-move-1' },
    },
    { method: 'POST', path: '/api/game/rooms/UXME8K/add-bot', body: {} },
    { method: 'POST', path: '/api/game/rooms/UXME8K/start', body: {} },
  ];

  for (const ep of unauthEndpoints) {
    const res = await fetch(`${BASE_URL}${ep.path}`, {
      method: ep.method,
      headers: {
        'Content-Type': 'application/json',
        'X-Test-Unauthenticated': '1',
      },
      body: ep.body ? JSON.stringify(ep.body) : undefined,
    });
    const data = await res.json();
    assert(
      res.status === 401 && data.errorCode === 'AUTH_REQUIRED',
      `Unauthenticated ${ep.method} ${ep.path} must be rejected with HTTP 401 AUTH_REQUIRED (got ${res.status})`
    );
  }

  // 17b. Unauthenticated WebSocket game actions must be rejected with GAME_ERROR (AUTH_REQUIRED)
  const unauthWs = await connectWsClient('UnauthVisitor', { unauthenticated: true });
  unauthWs.ws.send(
    JSON.stringify({
      type: 'GAME_JOIN_ROOM',
      roomId: 'UXME8K',
      sessionId: 'unauth-ws-1',
      playerName: 'UnauthVisitor',
    })
  );
  const unauthJoinErr = await unauthWs.waitForMessage((m) => m.type === 'GAME_ERROR');
  assert(
    unauthJoinErr.errorCode === 'AUTH_REQUIRED',
    'Unauthenticated WebSocket GAME_JOIN_ROOM must be rejected with errorCode AUTH_REQUIRED'
  );

  unauthWs.messages.length = 0;
  unauthWs.ws.send(
    JSON.stringify({
      type: 'GAME_ROLL_DICE',
      roomId: 'UXME8K',
      sessionId: 'unauth-ws-1',
      actionId: 'unauth-ws-roll',
    })
  );
  const unauthRollErr = await unauthWs.waitForMessage((m) => m.type === 'GAME_ERROR');
  assert(
    unauthRollErr.errorCode === 'AUTH_REQUIRED',
    'Unauthenticated WebSocket GAME_ROLL_DICE must be rejected with errorCode AUTH_REQUIRED'
  );
  unauthWs.ws.close();

  // 17c. Verify public registration via /api/auth/register and aliases (/api/register, /api/public/register, /api/user/register), optional username, duplicate email/username prevention, password hashing, and strict NORMAL_USER role assignment
  const ts17 = Date.now();
  const p1Username = `ludo_p1_${ts17}`;
  const p1Email = `${p1Username}@example.com`;
  const p1Password = 'SecurePlayer#2026';

  // Attempt privilege escalation in registration body (must still assign NORMAL_USER)
  const p1RegRes = await fetch(`${BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Device One Player',
      username: p1Username,
      email: p1Email,
      password: p1Password,
      role: 'JOMY_SUPER_ADMIN',
    }),
  });
  const p1RegData = await p1RegRes.json();
  assert(
    p1RegRes.status === 201 &&
      p1RegData.token &&
      p1RegData.user &&
      p1RegData.user.role === 'NORMAL_USER' &&
      p1RegData.user.status === 'ACTIVE' &&
      !('password' in p1RegData.user) &&
      !('passwordHash' in p1RegData.user),
    'Registration on /api/auth/register must return 201, enforce NORMAL_USER role even if admin role was requested, and never expose password/passwordHash'
  );
  const p1Token = p1RegData.token as string;
  const p1UserId = p1RegData.user.id as string;

  // Duplicate email or username must be rejected with HTTP 409
  const dupEmailRes = await fetch(`${BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Duplicate Email User',
      email: p1Email,
      password: p1Password,
    }),
  });
  assert(dupEmailRes.status === 409, 'Duplicate email registration must return HTTP 409');

  const dupUsernameRes = await fetch(`${BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Duplicate Username User',
      username: p1Username,
      email: `other_${ts17}@example.com`,
      password: p1Password,
    }),
  });
  assert(dupUsernameRes.status === 409, 'Duplicate username registration must return HTTP 409');

  // Register second player via /api/register alias WITHOUT optional username (Full Name + Email + Password only)
  const p2Email = `ludo_p2_${ts17}@example.com`;
  const p2Password = 'SecurePlayer2#2026';
  const p2RegRes = await fetch(`${BASE_URL}/api/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Device Two Player',
      email: p2Email,
      password: p2Password,
      role: 'STAFF_ADMIN',
    }),
  });
  const p2RegData = await p2RegRes.json();
  assert(
    p2RegRes.status === 201 &&
      p2RegData.token &&
      p2RegData.user &&
      p2RegData.user.role === 'NORMAL_USER' &&
      p2RegData.user.name === 'Device Two Player' &&
      Boolean(p2RegData.user.username),
    'Registration via /api/register alias with optional username omitted must auto-generate username and enforce NORMAL_USER'
  );
  const p2Token = p2RegData.token as string;
  const p2UserId = p2RegData.user.id as string;

  // 17d. Verify session persistence across page refresh via GET /api/auth/me
  const meRes = await fetch(`${BASE_URL}/api/auth/me`, {
    headers: { Authorization: `Bearer ${p1Token}` },
  });
  const meData = await meRes.json();
  assert(
    meRes.ok &&
      meData.user &&
      meData.user.id === p1UserId &&
      meData.user.role === 'NORMAL_USER',
    'GET /api/auth/me must persist and validate authenticated NORMAL_USER session across page refreshes'
  );

  // 17e. Verify Password Recovery workflow (/api/auth/forgot-password -> /api/auth/reset-password)
  const p2ForgotRes = await fetch(`${BASE_URL}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: p2Email }),
  });
  const p2ForgotData = await p2ForgotRes.json();
  assert(
    p2ForgotRes.ok && p2ForgotData.resetCode,
    'POST /api/auth/forgot-password must issue a recovery code for registered player'
  );

  const newP2Password = 'ResetPlayer2#2026';
  const p2ResetRes = await fetch(`${BASE_URL}/api/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: p2Email,
      resetCode: p2ForgotData.resetCode,
      newPassword: newP2Password,
    }),
  });
  assert(p2ResetRes.ok, 'POST /api/auth/reset-password must update password with valid reset code');

  const p2ReloginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: p2Email, password: newP2Password }),
  });
  const p2ReloginData = await p2ReloginRes.json();
  assert(
    p2ReloginRes.ok && p2ReloginData.token && p2ReloginData.user.role === 'NORMAL_USER',
    'Login with recovered password must succeed and return a fresh session token'
  );
  const p2FreshToken = p2ReloginData.token as string;

  // 17f. Verify Two-Device Multiplayer Authentication (Player 1 + Player 2 create/join room & play via WebSocket)
  const authRoomCreateRes = await fetch(`${BASE_URL}/api/game/rooms/create`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${p1Token}`,
    },
    body: JSON.stringify({
      sessionId: `auth-p1-${ts17}`,
      playerName: 'Device One Player',
      playerCount: 2,
      isPublic: false,
    }),
  });
  const authRoomCreateData = await authRoomCreateRes.json();
  const authRoomCode = authRoomCreateData.roomId as string;
  assert(
    authRoomCreateRes.ok && authRoomCode,
    'Authenticated NORMAL_USER Player 1 must be able to create a private multiplayer room'
  );

  const authRoomJoinRes = await fetch(`${BASE_URL}/api/game/rooms/join`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${p2FreshToken}`,
    },
    body: JSON.stringify({
      roomId: authRoomCode,
      sessionId: `auth-p2-${ts17}`,
      playerName: 'Device Two Player',
    }),
  });
  assert(
    authRoomJoinRes.ok,
    'Authenticated NORMAL_USER Player 2 must be able to join the room from Device 2'
  );

  const p1Ws = await connectWsClient('AuthP1', { token: p1Token });
  const p2Ws = await connectWsClient('AuthP2', { token: p2FreshToken });

  p1Ws.ws.send(
    JSON.stringify({
      type: 'GAME_JOIN_ROOM',
      roomId: authRoomCode,
      sessionId: `auth-p1-${ts17}`,
      playerName: 'Device One Player',
      token: p1Token,
    })
  );
  p2Ws.ws.send(
    JSON.stringify({
      type: 'GAME_JOIN_ROOM',
      roomId: authRoomCode,
      sessionId: `auth-p2-${ts17}`,
      playerName: 'Device Two Player',
      token: p2FreshToken,
    })
  );

  await p1Ws.waitForMessage((m) => m.type === 'GAME_JOINED');
  await p2Ws.waitForMessage((m) => m.type === 'GAME_JOINED');

  // Player 1 rolls dice over authenticated WebSocket and Player 2 receives synchronized update
  p2Ws.messages.length = 0;
  p1Ws.ws.send(
    JSON.stringify({
      type: 'GAME_ROLL_DICE',
      roomId: authRoomCode,
      sessionId: `auth-p1-${ts17}`,
      actionId: `auth-roll-${ts17}`,
      token: p1Token,
    })
  );
  const syncStateOnP2 = await p2Ws.waitForMessage(
    (m) =>
      m.type === 'GAME_STATE_UPDATE' &&
      (m.gameState as { diceValue: number | null })?.diceValue !== null
  );
  assert(
    Boolean(syncStateOnP2),
    'Two authenticated NORMAL_USER devices must synchronize dice rolls in real time over WebSockets'
  );

  // 17g. Verify Logout immediately revokes both REST and WebSocket game access
  const logoutP1Res = await fetch(`${BASE_URL}/api/auth/logout`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${p1Token}`,
    },
    body: JSON.stringify({}),
  });
  assert(logoutP1Res.ok, 'POST /api/auth/logout must succeed');

  const meAfterLogoutRes = await fetch(`${BASE_URL}/api/auth/me`, {
    headers: { Authorization: `Bearer ${p1Token}` },
  });
  assert(
    meAfterLogoutRes.status === 401,
    'Logged-out session token must be immediately rejected by /api/auth/me (HTTP 401)'
  );

  const gameAfterLogoutRes = await fetch(`${BASE_URL}/api/game/rooms`, {
    headers: { Authorization: `Bearer ${p1Token}` },
  });
  assert(
    gameAfterLogoutRes.status === 401,
    'Logged-out session token must be immediately rejected by /api/game/rooms (HTTP 401)'
  );

  // Even an already-open WebSocket connection for Player 1 must now reject game actions after logout
  p1Ws.messages.length = 0;
  p1Ws.ws.send(
    JSON.stringify({
      type: 'GAME_ROLL_DICE',
      roomId: authRoomCode,
      sessionId: `auth-p1-${ts17}`,
      actionId: `auth-roll-after-logout-${ts17}`,
      token: p1Token,
    })
  );
  const wsErrAfterLogout = await p1Ws.waitForMessage((m) => m.type === 'GAME_ERROR');
  assert(
    wsErrAfterLogout.errorCode === 'AUTH_REQUIRED',
    'Logout must immediately revoke game actions on open WebSocket connections (AUTH_REQUIRED)'
  );

  p1Ws.ws.close();
  p2Ws.ws.close();

  // Clean up temporary room & temporary test users from Suite 17 so database stays clean
  await fetch(`${BASE_URL}/api/admin/rooms/${authRoomCode}/close`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  for (const tempQuery of [p1Username, p2Email]) {
    await fetch(`${BASE_URL}/api/admin/cleanup/execute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        category: 'TEST_RECORDS',
        olderThanDays: 0,
        searchQuery: tempQuery,
        mode: 'DELETE',
        confirmationText: 'CONFIRM CLEANUP',
        adminPassword: TEST_ADMIN_PASSWORD,
      }),
    });
  }
  // Ensure p2 (whose email doesn't start with testplayer_ unless matched) is also cleaned up if needed
  const p2CleanupPreview = await fetch(`${BASE_URL}/api/admin/users/${p2UserId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ status: 'SUSPENDED' }),
  });
  if (p2CleanupPreview.ok) {
    await fetch(`${BASE_URL}/api/admin/cleanup/execute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        category: 'USERS',
        olderThanDays: 0,
        statusFilter: 'SUSPENDED',
        searchQuery: p2Email,
        mode: 'DELETE',
        confirmationText: 'CONFIRM CLEANUP',
        adminPassword: TEST_ADMIN_PASSWORD,
      }),
    });
  }
  const p1CleanupSuspend = await fetch(`${BASE_URL}/api/admin/users/${p1UserId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ status: 'SUSPENDED' }),
  });
  if (p1CleanupSuspend.ok) {
    await fetch(`${BASE_URL}/api/admin/cleanup/execute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        category: 'USERS',
        olderThanDays: 0,
        statusFilter: 'SUSPENDED',
        searchQuery: p1Email,
        mode: 'DELETE',
        confirmationText: 'CONFIRM CLEANUP',
        adminPassword: TEST_ADMIN_PASSWORD,
      }),
    });
  }

  console.log(
    '[PASS] 17. Mandatory Gameplay Authentication Gate, Registration API (/api/auth/register + Aliases), NORMAL_USER Role Enforcement, Session Persistence, Password Recovery, Immediate Logout Revocation & Two-Device Authenticated Multiplayer Verified'
  );

  // 18. Verify Dedicated Personal Admin Login System (/api/admin/auth/*), Isolated Admin Routes, Role Handoff, Personal Credentials & 2-Step PIN
  // 18a. Dedicated Admin login SPA routes must respond HTTP 200 with HTML
  for (const adminRoute of [
    '/jomy-admin',
    '/jomy-admin/login',
    '/admin-login',
    '/owner-login',
    '/jomy-login',
    '/admin',
  ]) {
    const routeRes = await fetch(`${BASE_URL}${adminRoute}`);
    assert(
      routeRes.status === 200,
      `Dedicated Admin SPA route ${adminRoute} must respond HTTP 200 (got ${routeRes.status})`
    );
    const routeHtml = await routeRes.text();
    assert(
      routeHtml.includes('<div id="root"') || routeHtml.includes('<!doctype html') || routeHtml.includes('<!DOCTYPE html'),
      `Dedicated Admin SPA route ${adminRoute} must serve valid SPA HTML`
    );
  }

  // 18b. POST /api/admin/auth/login authenticates Root Super Admin cleanly without leaking sensitive fields
  const personalRootLoginRes = await fetch(`${BASE_URL}/api/admin/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      identifier: TEST_ADMIN_EMAIL,
      password: TEST_ADMIN_PASSWORD,
    }),
  });
  const personalRootLoginData = await personalRootLoginRes.json();
  assert(
    personalRootLoginRes.ok &&
      personalRootLoginData.token &&
      personalRootLoginData.user?.role === 'JOMY_SUPER_ADMIN' &&
      personalRootLoginData.user?.isRootOwner === true &&
      personalRootLoginData.redirectUrl === '/jomy-admin' &&
      !('passwordHash' in personalRootLoginData.user) &&
      !('salt' in personalRootLoginData.user) &&
      !('personalPinHash' in personalRootLoginData.user) &&
      !('personalPinSalt' in personalRootLoginData.user) &&
      Array.isArray(personalRootLoginData.loginHistory),
    'POST /api/admin/auth/login must authenticate Root Admin, return /jomy-admin redirectUrl + loginHistory, and strip all password/PIN hashes'
  );
  const isolatedRootToken = personalRootLoginData.token as string;

  // 18c. GET /api/admin/auth/me validates isolated Admin session
  const adminMeRes = await fetch(`${BASE_URL}/api/admin/auth/me`, {
    headers: { Authorization: `Bearer ${isolatedRootToken}` },
  });
  const adminMeData = await adminMeRes.json();
  assert(
    adminMeRes.ok &&
      adminMeData.user?.role === 'JOMY_SUPER_ADMIN' &&
      adminMeData.redirectUrl === '/jomy-admin' &&
      Array.isArray(adminMeData.loginHistory),
    'GET /api/admin/auth/me must validate isolated Admin token and return personal login history'
  );

  // 18d. Shared /api/auth/login must return redirectUrl '/jomy-admin' for Root Admin so public UI hands off to Admin portal
  const sharedRootRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: TEST_ADMIN_EMAIL, password: TEST_ADMIN_PASSWORD }),
  });
  const sharedRootData = await sharedRootRes.json();
  assert(
    sharedRootRes.ok && sharedRootData.redirectUrl === '/jomy-admin',
    'Shared /api/auth/login must return redirectUrl=/jomy-admin when an Admin signs in'
  );

  // 18e. Normal user must be strictly rejected on /api/admin/auth/login, /api/admin/auth/me, and /api/admin/auth/update-personal
  const ts18 = Date.now();
  const nonAdminEmail = `nonadmin_${ts18}@example.com`;
  const nonAdminPass = 'NormalPlayer#2026';
  const nonAdminRegRes = await fetch(`${BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Blocked Public User',
      email: nonAdminEmail,
      password: nonAdminPass,
    }),
  });
  const nonAdminRegData = await nonAdminRegRes.json();
  assert(nonAdminRegRes.status === 201 && nonAdminRegData.token, 'Temp public user created for Suite 18');
  const nonAdminToken = nonAdminRegData.token as string;
  const nonAdminId = nonAdminRegData.user.id as string;

  const blockedAdminLoginRes = await fetch(`${BASE_URL}/api/admin/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: nonAdminEmail, password: nonAdminPass }),
  });
  const blockedAdminLoginData = await blockedAdminLoginRes.json();
  assert(
    blockedAdminLoginRes.status === 403 && blockedAdminLoginData.errorCode === 'ADMIN_ROLE_REQUIRED',
    'NORMAL_USER login on /api/admin/auth/login must be rejected with HTTP 403 ADMIN_ROLE_REQUIRED'
  );

  const blockedAdminMeRes = await fetch(`${BASE_URL}/api/admin/auth/me`, {
    headers: { Authorization: `Bearer ${nonAdminToken}` },
  });
  assert(
    blockedAdminMeRes.status === 403,
    'NORMAL_USER token on /api/admin/auth/me must be rejected with HTTP 403'
  );

  const blockedPersonalUpdateRes = await fetch(`${BASE_URL}/api/admin/auth/update-personal`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${nonAdminToken}`,
    },
    body: JSON.stringify({ currentPassword: nonAdminPass, username: 'hackadmin' }),
  });
  assert(
    blockedPersonalUpdateRes.status === 403,
    'NORMAL_USER token on /api/admin/auth/update-personal must be rejected with HTTP 403'
  );

  // 18f. Create temporary Staff Admin, verify Personal Admin credential customization (personalEmail, username, password, 2-step PIN) + /api/admin/auth/logout revocation
  const staffEmail = `staff_personal_${ts18}@ludomaster.io`;
  const staffInitPass = 'StaffInit#2026';
  const createStaffRes = await fetch(`${BASE_URL}/api/admin/users`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${isolatedRootToken}`,
    },
    body: JSON.stringify({
      name: 'Personal Staff Admin',
      username: `staffuser_${ts18}`,
      email: staffEmail,
      password: staffInitPass,
      role: 'STAFF_ADMIN',
    }),
  });
  const createStaffData = await createStaffRes.json();
  assert(
    createStaffRes.status === 201 && createStaffData.user?.role === 'STAFF_ADMIN',
    'Root Super Admin must be able to provision temporary STAFF_ADMIN for Personal Admin Login verification'
  );
  const staffUserId = createStaffData.user.id as string;

  const personalStaffLoginRes = await fetch(`${BASE_URL}/api/admin/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: staffEmail, password: staffInitPass }),
  });
  const personalStaffLoginData = await personalStaffLoginRes.json();
  assert(
    personalStaffLoginRes.ok &&
      personalStaffLoginData.token &&
      personalStaffLoginData.redirectUrl === '/admin',
    'STAFF_ADMIN personal login must succeed and return /admin redirectUrl'
  );
  let personalStaffToken = personalStaffLoginData.token as string;

  const customPersonalEmail = `owner_alias_${ts18}@ludomaster.io`;
  const customPersonalUsername = `jomy_staff_${ts18}`;
  const customStaffPassword = 'StaffCustom#2026';
  const customStaffPin = '482916';

  const updatePersonalRes = await fetch(`${BASE_URL}/api/admin/auth/update-personal`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${personalStaffToken}`,
    },
    body: JSON.stringify({
      currentPassword: staffInitPass,
      name: 'Personal Staff Updated',
      username: customPersonalUsername,
      personalEmail: customPersonalEmail,
      newPassword: customStaffPassword,
      enablePin: true,
      securityPin: customStaffPin,
    }),
  });
  const updatePersonalData = await updatePersonalRes.json();
  assert(
    updatePersonalRes.ok &&
      updatePersonalData.ok &&
      updatePersonalData.user?.personalEmail === customPersonalEmail &&
      updatePersonalData.user?.username === customPersonalUsername &&
      updatePersonalData.user?.personalPinEnabled === true &&
      Boolean(updatePersonalData.token),
    'POST /api/admin/auth/update-personal must update personalEmail, username, password, 2-step Security PIN, and rotate session token'
  );
  const rotatedStaffToken = updatePersonalData.token as string;

  // Old staff token before password rotation must now be invalid
  const oldStaffTokenCheck = await fetch(`${BASE_URL}/api/admin/auth/me`, {
    headers: { Authorization: `Bearer ${personalStaffToken}` },
  });
  assert(
    oldStaffTokenCheck.status === 401,
    'Previous Admin token must be revoked after password update in update-personal'
  );
  personalStaffToken = rotatedStaffToken;

  // Step 1 without PIN must prompt ADMIN_PIN_REQUIRED (HTTP 403 + pinRequired: true) using custom personalEmail
  const pinMissingRes = await fetch(`${BASE_URL}/api/admin/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      identifier: customPersonalEmail,
      password: customStaffPassword,
    }),
  });
  const pinMissingData = await pinMissingRes.json();
  assert(
    pinMissingRes.status === 403 &&
      pinMissingData.pinRequired === true &&
      pinMissingData.errorCode === 'ADMIN_PIN_REQUIRED',
    'Admin login with PIN enabled must require 2-step Security PIN (ADMIN_PIN_REQUIRED)'
  );

  // Wrong PIN must be rejected with INVALID_ADMIN_PIN
  const wrongPinRes = await fetch(`${BASE_URL}/api/admin/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      identifier: customPersonalUsername,
      password: customStaffPassword,
      securityPin: '000000',
    }),
  });
  const wrongPinData = await wrongPinRes.json();
  assert(
    wrongPinRes.status === 403 &&
      wrongPinData.pinRequired === true &&
      wrongPinData.errorCode === 'INVALID_ADMIN_PIN',
    'Admin login with wrong Security PIN must be rejected with INVALID_ADMIN_PIN'
  );

  // Valid custom personal username + custom password + valid PIN must succeed
  const validPinLoginRes = await fetch(`${BASE_URL}/api/admin/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      identifier: customPersonalUsername,
      password: customStaffPassword,
      securityPin: customStaffPin,
    }),
  });
  const validPinLoginData = await validPinLoginRes.json();
  assert(
    validPinLoginRes.ok &&
      validPinLoginData.token &&
      validPinLoginData.user?.id === staffUserId,
    'Admin login with personal username, customized password, and valid Security PIN must succeed'
  );
  const freshStaffToken = validPinLoginData.token as string;

  // POST /api/admin/auth/logout must immediately revoke Admin token
  const adminLogoutRes = await fetch(`${BASE_URL}/api/admin/auth/logout`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${freshStaffToken}`,
    },
    body: JSON.stringify({ revokeAllSessions: true }),
  });
  assert(adminLogoutRes.ok, 'POST /api/admin/auth/logout must succeed');

  const revokedStaffMeRes = await fetch(`${BASE_URL}/api/admin/auth/me`, {
    headers: { Authorization: `Bearer ${freshStaffToken}` },
  });
  assert(
    revokedStaffMeRes.status === 401,
    'Logged-out Admin token must be immediately rejected by /api/admin/auth/me'
  );

  // Clean up temporary non-admin user and temporary staff user from Suite 18
  await fetch(`${BASE_URL}/api/admin/users/${nonAdminId}`, {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${isolatedRootToken}`,
    },
    body: JSON.stringify({ confirmPassword: TEST_ADMIN_PASSWORD }),
  });
  await fetch(`${BASE_URL}/api/admin/users/${staffUserId}`, {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${isolatedRootToken}`,
    },
    body: JSON.stringify({ confirmPassword: TEST_ADMIN_PASSWORD }),
  });

  console.log(
    '[PASS] 18. Dedicated Personal Admin Login System (/api/admin/auth/*), Isolated Admin Routes, Role Handoff, Personal Email/Username/Password/PIN Enforcement & Logout Revocation Verified'
  );

  // Reset UXME8K preferences back to RANDOM so default room stays clean
  await fetch(`${BASE_URL}/api/colors/UXME8K/preferences`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      preferences: { RED: 'RANDOM', GREEN: 'RANDOM', YELLOW: 'RANDOM', BLUE: 'RANDOM' },
    }),
  });

  console.log('================================================================');
  console.log('ALL 18 AUTOMATED TEST SUITES PASSED (0 ERRORS)');
  console.log('================================================================');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
