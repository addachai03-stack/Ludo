/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DeviceRole,
  DicePacket,
  DiceAckPacket,
  TransmissionStatus,
  LinkState,
  LinkStatusInfo,
  TestPingResult,
} from '../types/connection';
import { DiceValue, CommandType } from '../types/controller';

type DiceCallback = (packet: DicePacket) => void;
type StatusCallback = (status: LinkStatusInfo) => void;
type TestPingCallback = (result: TestPingResult) => void;
type TransmissionCallback = (status: TransmissionStatus) => void;

export function normalizePairingCode(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const urlMatch = trimmed.match(/[?&](?:room|code|match)=([A-Za-z0-9]{4,8})/i);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1].toUpperCase();
  }
  return trimmed.replace(/[\s-]+/g, '').toUpperCase().slice(0, 8);
}

export function extractRoomFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('room') || params.get('code');
    const clean = raw ? normalizePairingCode(raw) : '';
    if (clean && /^[A-Z0-9]{4,8}$/i.test(clean)) {
      return clean;
    }
    if (window.location.hash) {
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#\/?|\?/g, ''));
      const hashRaw = hashParams.get('room') || hashParams.get('code');
      const hashClean = hashRaw ? normalizePairingCode(hashRaw) : '';
      if (hashClean && /^[A-Z0-9]{4,8}$/i.test(hashClean)) {
        return hashClean;
      }
    }
  } catch {
    // Ignore URL parse errors
  }
  return null;
}

export function generateUniqueRoomCode(): string {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) {
    const arr = new Uint32Array(6);
    window.crypto.getRandomValues(arr);
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[arr[i] % chars.length];
    }
    return code;
  }
  let fallback = '';
  for (let i = 0; i < 6; i++) {
    fallback += chars[Math.floor(Math.random() * chars.length)];
  }
  return fallback;
}

export function getShareableJoinUrl(roomCode: string): string {
  if (typeof window === 'undefined') return '';
  const clean = normalizePairingCode(roomCode);
  const publicOrigin = window.location.origin.replace(/^https:\/\/ais-dev-/, 'https://ais-pre-');
  return `${publicOrigin}/?room=${encodeURIComponent(clean)}&role=receiver`;
}

class P2PLinkService {
  private ws: WebSocket | null = null;
  private peerConnection: RTCPeerConnection | null = null;
  private dataChannel: RTCDataChannel | null = null;

  private currentRole: DeviceRole = 'controller';
  private currentRoomCode: string = '';
  private deviceName: string = 'iPhone Controller';
  private deviceId: string = '';
  private controllerId: string | undefined = undefined;
  private targetColor: string | null = null;
  private lastSentMsgId: string = '';

  private linkState: LinkState = 'IDLE';
  private peerOnline: boolean = false;
  private peerDeviceName: string | null = null;
  private transport: 'WebRTC P2P' | 'Wi-Fi Socket' | 'HTTP Relay' | 'None' = 'None';
  private lastPingMs: number | null = null;
  private statusMessage: string = 'Standby. Generate a room on iPhone to start.';
  private errorMessage: string | null = null;

  // Sequence and acknowledgment tracking
  private currentSeq: number = 0;
  private lastReceivedSeq: number = 0;
  private inFlightTimeout: number | null = null;
  private currentTransmission: TransmissionStatus = {
    state: 'IDLE',
    seq: 0,
    value: null,
    sentAt: 0,
    ackAt: null,
    rttMs: null,
    message: 'Ready to transmit',
  };

  private diceListeners: Set<DiceCallback> = new Set();
  private statusListeners: Set<StatusCallback> = new Set();
  private pingListeners: Set<TestPingCallback> = new Set();
  private transmissionListeners: Set<TransmissionCallback> = new Set();

  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private pollTimer: number | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      let savedId = '';
      try {
        savedId = localStorage.getItem('ludo_device_id') || '';
      } catch {
        // Ignore storage read error
      }
      if (!savedId) {
        savedId = `dev-${Math.random().toString(36).substring(2, 9)}-${Date.now().toString(36)}`;
        try {
          localStorage.setItem('ludo_device_id', savedId);
        } catch {
          // Safe
        }
      }
      this.deviceId = savedId;

      const ua = navigator.userAgent || '';
      if (/Android/i.test(ua)) {
        this.deviceName = 'OnePlus Android';
      } else if (/iPhone|iPad|iPod/i.test(ua)) {
        this.deviceName = 'iPhone Controller';
      } else {
        this.deviceName = 'Web Controller';
      }

      // Automatically reconnect when network returns or tab wakes up
      window.addEventListener('online', () => {
        if (this.currentRoomCode) {
          this.errorMessage = null;
          this.connect(this.currentRoomCode, this.currentRole, true);
        }
      });

      document.addEventListener('visibilitychange', () => {
        if (
          document.visibilityState === 'visible' &&
          this.currentRoomCode &&
          (!this.ws || this.ws.readyState !== WebSocket.OPEN)
        ) {
          this.connect(this.currentRoomCode, this.currentRole, true);
        }
      });
    }
  }

  public getDeviceId(): string {
    return this.deviceId;
  }

  public getLastMsgId(): string {
    return this.lastSentMsgId;
  }

  public setControllerContext(controllerId?: string, targetColor?: string | null) {
    if (controllerId !== undefined) {
      this.controllerId = controllerId;
    }
    if (targetColor !== undefined) {
      this.targetColor = targetColor;
    }
  }

  public getStatus(): LinkStatusInfo {
    return {
      state: this.linkState,
      roomCode: this.currentRoomCode,
      role: this.currentRole,
      deviceId: this.deviceId,
      peerOnline: this.peerOnline,
      peerDeviceName: this.peerDeviceName,
      transport: this.transport,
      lastPingMs: this.lastPingMs,
      statusMessage: this.statusMessage,
      errorMessage: this.errorMessage,
    };
  }

  public getTransmissionStatus(): TransmissionStatus {
    return this.currentTransmission;
  }

  public setRole(role: DeviceRole, customDeviceName?: string) {
    const roleChanged = this.currentRole !== role;
    this.currentRole = role;
    if (customDeviceName) {
      this.deviceName = customDeviceName;
    } else {
      this.deviceName = role === 'controller' ? 'iPhone Controller' : 'OnePlus Android';
    }

    if (roleChanged && this.currentRoomCode) {
      this.connect(this.currentRoomCode, role, true);
    } else {
      this.notifyStatus();
    }
  }

  public connect(roomCode: string, role?: DeviceRole, forceReconnect: boolean = false) {
    if (typeof window === 'undefined') return;

    const cleanCode = normalizePairingCode(roomCode);
    if (!/^[A-Z0-9]{4,8}$/.test(cleanCode)) {
      this.linkState = 'ERROR';
      this.peerOnline = false;
      this.errorMessage = 'Invalid room code format (must be 4–8 alphanumeric characters).';
      this.statusMessage = this.errorMessage;
      this.notifyStatus();
      return;
    }

    const targetRole = role || this.currentRole;

    // Avoid tearing down an already healthy connection to the exact same room & role
    if (
      !forceReconnect &&
      this.currentRoomCode === cleanCode &&
      this.currentRole === targetRole &&
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    const roomChanged = this.currentRoomCode !== cleanCode;
    this.currentRoomCode = cleanCode;
    this.currentRole = targetRole;
    this.deviceName = targetRole === 'controller' ? 'iPhone Controller' : 'OnePlus Android';

    if (roomChanged) {
      this.lastReceivedSeq = 0;
    }

    this.disconnect(false);

    this.peerOnline = false;
    this.peerDeviceName = null;
    this.errorMessage = null;
    this.linkState = 'CONNECTING';
    this.statusMessage = `Joining room ${this.currentRoomCode}...`;
    this.notifyStatus();

    this.initWebSocket();
    this.startHttpPollingFallback();
  }

  private initWebSocket() {
    try {
      const isHttps = window.location.protocol === 'https:';
      const wsProto = isHttps ? 'wss:' : 'ws:';
      const wsUrl = `${wsProto}//${window.location.host}/ws`;

      const socket = new WebSocket(wsUrl);
      this.ws = socket;

      socket.onopen = () => {
        if (this.ws !== socket) return;
        this.transport = 'Wi-Fi Socket';
        this.errorMessage = null;

        this.sendWsMessage({
          type: 'JOIN',
          code: this.currentRoomCode,
          role: this.currentRole,
          deviceId: this.deviceId,
          deviceName: this.deviceName,
          controllerId: this.controllerId,
        });

        this.startHeartbeat();
      };

      socket.onmessage = (event) => {
        if (this.ws !== socket) return;
        try {
          const data = JSON.parse(event.data);
          this.handleIncomingMessage(data);
        } catch {
          // Ignore malformed frame
        }
      };

      socket.onclose = () => {
        if (this.ws !== socket) return;
        this.stopHeartbeat();
        this.peerOnline = false;
        if (this.linkState !== 'IDLE') {
          this.linkState = 'CONNECTING';
          this.errorMessage = 'Connection interrupted — reconnecting to signaling server...';
          this.statusMessage = 'Reconnecting to room ' + this.currentRoomCode + '...';
          this.notifyStatus();
          this.scheduleReconnect();
        }
      };

      socket.onerror = () => {
        if (this.ws !== socket) return;
        this.transport = 'HTTP Relay';
        this.errorMessage = 'WebSocket error — falling back to HTTP relay & retrying...';
        this.notifyStatus();
      };
    } catch {
      this.transport = 'HTTP Relay';
      this.errorMessage = 'Unable to open WebSocket — using HTTP relay.';
      this.notifyStatus();
    }
  }

  private handleIncomingMessage(data: Record<string, unknown>) {
    switch (data.type) {
      case 'ERROR': {
        this.linkState = 'ERROR';
        this.peerOnline = false;
        this.errorMessage = String(data.message || 'Server rejected connection request.');
        this.statusMessage = this.errorMessage;
        this.notifyStatus();
        break;
      }

      case 'PEER_STATUS': {
        const otherPeerOnline =
          this.currentRole === 'controller'
            ? !!data.receiverConnected
            : !!data.controllerConnected;

        this.peerOnline = otherPeerOnline;
        this.peerDeviceName =
          (this.currentRole === 'controller'
            ? (data.receiverDevice as string)
            : (data.controllerDevice as string)) || null;
        this.errorMessage = null;

        if (otherPeerOnline) {
          this.linkState = 'CONNECTED';
          this.statusMessage = `LINKED TO ${(
            this.peerDeviceName ||
            (this.currentRole === 'controller' ? 'ONEPLUS ANDROID' : 'IPHONE CONTROLLER')
          ).toUpperCase()}`;

          if (this.currentRole === 'controller' && !this.peerConnection) {
            this.initiateWebRTC();
          }
        } else {
          this.linkState = 'AWAITING_PEER';
          this.statusMessage =
            this.currentRole === 'controller'
              ? `Room ${this.currentRoomCode} ready · Waiting for Android to open link`
              : `Joined room ${this.currentRoomCode} · Waiting for iPhone Controller`;
        }

        // If receiver just joined and there's a stored last message, process it
        if (this.currentRole === 'receiver' && data.lastMessage) {
          const msg = data.lastMessage as DicePacket;
          if (msg.seq > this.lastReceivedSeq) {
            this.processIncomingDice(msg);
          }
        }

        this.notifyStatus();
        break;
      }

      case 'DICE_SELECT': {
        if (this.currentRole === 'receiver') {
          const packet: DicePacket = {
            type: 'DICE_SELECT',
            seq: Number(data.seq) || 1,
            msgId: String(data.msgId || ''),
            value: data.value as DiceValue,
            mode: (data.mode as CommandType) || 'MANUAL',
            cycleId: (data.cycleId as string) || 'CY-00',
            timestamp: (data.timestamp as string) || new Date().toISOString(),
            sentAt: Number(data.sentAt) || Date.now(),
            senderDeviceId: (data.senderDeviceId as string) || '',
            sourceDevice: (data.sourceDevice as string) || 'iPhone Controller',
          };
          this.processIncomingDice(packet);
        }
        break;
      }

      case 'DICE_ACK': {
        if (this.currentRole === 'controller') {
          const ack: DiceAckPacket = {
            type: 'DICE_ACK',
            seq: Number(data.seq),
            msgId: String(data.msgId),
            receivedAt: Number(data.receivedAt) || Date.now(),
            receiverDeviceId: String(data.receiverDeviceId || ''),
            receiverDeviceName: String(data.receiverDeviceName || 'OnePlus Android'),
          };
          this.processDiceAck(ack);
        }
        break;
      }

      case 'TEST_PING': {
        this.sendWsMessage({
          type: 'TEST_PONG',
          code: this.currentRoomCode,
          timestamp: data.timestamp,
        });

        this.statusMessage = `Test ping received from ${
          data.fromRole === 'controller' ? 'iPhone' : 'OnePlus'
        }`;
        this.notifyStatus();
        break;
      }

      case 'TEST_PONG': {
        const sentTime = Number(data.timestamp);
        const rtt = sentTime ? Math.max(1, Date.now() - sentTime) : 10;
        this.lastPingMs = rtt;

        const isOnline = data.targetOnline !== false;
        const result: TestPingResult = {
          success: isOnline,
          roundTripMs: rtt,
          peerOnline: isOnline,
          peerDevice: (data.device as string) || this.peerDeviceName || undefined,
          message: isOnline
            ? `Verified! Round-trip latency: ${rtt}ms via ${this.transport}`
            : `Peer offline in room ${this.currentRoomCode}. Open the pairing link on the other phone.`,
        };

        if (isOnline) {
          this.peerOnline = true;
          this.linkState = 'CONNECTED';
        }

        this.notifyPingListeners(result);
        this.notifyStatus();
        break;
      }

      case 'WEBRTC_SIGNAL': {
        this.handleWebRTCSignal(data.signal as Record<string, unknown>);
        break;
      }
    }
  }

  private processIncomingDice(packet: DicePacket) {
    if (packet.seq <= this.lastReceivedSeq && packet.seq !== 0) {
      this.sendDiceAck(packet.seq, packet.msgId);
      return;
    }

    this.lastReceivedSeq = packet.seq;
    this.sendDiceAck(packet.seq, packet.msgId);
    this.notifyDiceListeners(packet);
  }

  private sendDiceAck(seq: number, msgId: string) {
    const ack: DiceAckPacket = {
      type: 'DICE_ACK',
      seq,
      msgId,
      receivedAt: Date.now(),
      receiverDeviceId: this.deviceId,
      receiverDeviceName: this.deviceName,
    };

    let sent = false;

    if (this.dataChannel && this.dataChannel.readyState === 'open') {
      try {
        this.dataChannel.send(JSON.stringify(ack));
        sent = true;
      } catch {
        sent = false;
      }
    }

    if (!sent && this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.sendWsMessage({
          ...ack,
          code: this.currentRoomCode,
        });
        sent = true;
      } catch {
        sent = false;
      }
    }

    if (!sent) {
      fetch('/api/link/ack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: this.currentRoomCode,
          ack,
        }),
      }).catch(() => {});
    }
  }

  private processDiceAck(ack: DiceAckPacket) {
    if (this.inFlightTimeout) {
      clearTimeout(this.inFlightTimeout);
      this.inFlightTimeout = null;
    }

    if (this.currentTransmission.seq === ack.seq) {
      const now = Date.now();
      const rtt = Math.max(1, now - this.currentTransmission.sentAt);
      this.lastPingMs = rtt;

      this.currentTransmission = {
        state: 'ACKNOWLEDGED',
        seq: ack.seq,
        value: this.currentTransmission.value,
        sentAt: this.currentTransmission.sentAt,
        ackAt: now,
        rttMs: rtt,
        message: `Delivered & Acknowledged by ${ack.receiverDeviceName} (${rtt}ms)`,
      };

      this.notifyTransmissionListeners(this.currentTransmission);
      this.notifyStatus();
    }
  }

  private async initiateWebRTC() {
    if (typeof window === 'undefined' || !window.RTCPeerConnection) return;

    try {
      this.peerConnection = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });

      this.dataChannel = this.peerConnection.createDataChannel('ludoDice', {
        ordered: true,
      });

      this.dataChannel.onopen = () => {
        this.transport = 'WebRTC P2P';
        this.notifyStatus();
      };

      this.dataChannel.onmessage = (e) => {
        try {
          const packet = JSON.parse(e.data);
          if (packet.type === 'DICE_SELECT') {
            this.processIncomingDice(packet);
          } else if (packet.type === 'DICE_ACK') {
            this.processDiceAck(packet);
          }
        } catch {
          // Safe fail
        }
      };

      this.peerConnection.onicecandidate = (event) => {
        if (event.candidate) {
          this.sendWsMessage({
            type: 'WEBRTC_SIGNAL',
            code: this.currentRoomCode,
            signal: { candidate: event.candidate },
          });
        }
      };

      const offer = await this.peerConnection.createOffer();
      await this.peerConnection.setLocalDescription(offer);

      this.sendWsMessage({
        type: 'WEBRTC_SIGNAL',
        code: this.currentRoomCode,
        signal: { sdp: this.peerConnection.localDescription },
      });
    } catch {
      // Fallback stays on Wi-Fi Socket
    }
  }

  private async handleWebRTCSignal(signal: Record<string, unknown>) {
    if (!signal || typeof window === 'undefined' || !window.RTCPeerConnection) return;

    try {
      if (signal.sdp) {
        const desc = signal.sdp as RTCSessionDescriptionInit;
        if (!this.peerConnection) {
          this.peerConnection = new RTCPeerConnection({
            iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
          });

          this.peerConnection.ondatachannel = (event) => {
            this.dataChannel = event.channel;
            this.dataChannel.onopen = () => {
              this.transport = 'WebRTC P2P';
              this.notifyStatus();
            };
            this.dataChannel.onmessage = (e) => {
              try {
                const packet = JSON.parse(e.data);
                if (packet.type === 'DICE_SELECT') {
                  this.processIncomingDice(packet);
                } else if (packet.type === 'DICE_ACK') {
                  this.processDiceAck(packet);
                }
              } catch {
                // Safe fail
              }
            };
          };

          this.peerConnection.onicecandidate = (event) => {
            if (event.candidate) {
              this.sendWsMessage({
                type: 'WEBRTC_SIGNAL',
                code: this.currentRoomCode,
                signal: { candidate: event.candidate },
              });
            }
          };
        }

        await this.peerConnection.setRemoteDescription(new RTCSessionDescription(desc));

        if (desc.type === 'offer') {
          const answer = await this.peerConnection.createAnswer();
          await this.peerConnection.setLocalDescription(answer);
          this.sendWsMessage({
            type: 'WEBRTC_SIGNAL',
            code: this.currentRoomCode,
            signal: { sdp: this.peerConnection.localDescription },
          });
        }
      } else if (signal.candidate && this.peerConnection) {
        await this.peerConnection.addIceCandidate(
          new RTCIceCandidate(signal.candidate as RTCIceCandidateInit)
        );
      }
    } catch {
      // Safe fallback
    }
  }

  public sendDiceNumber(
    value: DiceValue,
    mode: CommandType = 'MANUAL',
    cycleId: string = 'CY-01'
  ): boolean {
    if (!this.currentRoomCode) {
      this.currentTransmission = {
        state: 'FAILED',
        seq: this.currentSeq,
        value,
        sentAt: Date.now(),
        ackAt: null,
        rttMs: null,
        message: 'Not in a room. Tap GENERATE & CONNECT first.',
      };
      this.notifyTransmissionListeners(this.currentTransmission);
      return false;
    }

    this.currentSeq += 1;
    const seq = this.currentSeq;
    const msgId = `${this.deviceId}-${seq}-${Date.now()}`;
    this.lastSentMsgId = msgId;
    const sentAt = Date.now();

    const packet: DicePacket = {
      type: 'DICE_SELECT',
      seq,
      msgId,
      value,
      mode,
      cycleId,
      timestamp: new Date().toISOString(),
      sentAt,
      senderDeviceId: this.deviceId,
      sourceDevice: this.deviceName,
    };

    this.currentTransmission = {
      state: 'TRANSMITTING',
      seq,
      value,
      sentAt,
      ackAt: null,
      rttMs: null,
      message: `Transmitting [${value}] (Seq #${seq})... Awaiting Android ACK`,
    };
    this.notifyTransmissionListeners(this.currentTransmission);

    if (this.inFlightTimeout) clearTimeout(this.inFlightTimeout);
    this.inFlightTimeout = window.setTimeout(() => {
      if (
        this.currentTransmission.state === 'TRANSMITTING' &&
        this.currentTransmission.seq === seq
      ) {
        this.currentTransmission = {
          state: 'FAILED',
          seq,
          value,
          sentAt,
          ackAt: null,
          rttMs: null,
          message: this.peerOnline
            ? `Delivery unacknowledged (Seq #${seq}). Check Android connection.`
            : `Delivery failed: Android Receiver has not joined room ${this.currentRoomCode}.`,
        };
        this.notifyTransmissionListeners(this.currentTransmission);
      }
    }, 2500);

    let sent = false;

    if (this.dataChannel && this.dataChannel.readyState === 'open') {
      try {
        this.dataChannel.send(JSON.stringify(packet));
        sent = true;
      } catch {
        sent = false;
      }
    }

    if (!sent && this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.sendWsMessage({
          ...packet,
          code: this.currentRoomCode,
          controllerId: this.controllerId,
          color: this.targetColor || undefined,
        });
        sent = true;
      } catch {
        sent = false;
      }
    }

    if (!sent) {
      this.sendHttpRelay(packet);
      sent = true;
    }

    return sent;
  }

  public async sendTestPing(): Promise<TestPingResult> {
    if (!this.currentRoomCode) {
      return {
        success: false,
        roundTripMs: 0,
        peerOnline: false,
        message: 'No active room. Tap GENERATE & CONNECT first.',
      };
    }

    const clientTimestamp = Date.now();

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendWsMessage({
        type: 'TEST_PING',
        code: this.currentRoomCode,
        timestamp: clientTimestamp,
      });

      return new Promise<TestPingResult>((resolve) => {
        const timeout = setTimeout(() => {
          this.pingListeners.delete(listener);
          resolve({
            success: false,
            roundTripMs: 0,
            peerOnline: false,
            message: `Ping timed out. Open the pairing link on the other phone to join room ${this.currentRoomCode}.`,
          });
        }, 3000);

        const listener = (res: TestPingResult) => {
          clearTimeout(timeout);
          this.pingListeners.delete(listener);
          resolve(res);
        };
        this.pingListeners.add(listener);
      });
    }

    try {
      const res = await fetch('/api/link/ping', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: this.currentRoomCode,
          clientTimestamp,
          role: this.currentRole,
        }),
      });

      const data = await res.json();
      const rtt = Math.max(1, Date.now() - clientTimestamp);

      const result: TestPingResult = {
        success: !!data.otherPeerOnline,
        roundTripMs: rtt,
        peerOnline: !!data.otherPeerOnline,
        peerDevice: data.otherDevice,
        message: data.otherPeerOnline
          ? `Connection verified! Round-trip: ${rtt}ms`
          : `Server reached (${rtt}ms), waiting for peer in room ${this.currentRoomCode}.`,
      };

      this.lastPingMs = rtt;
      this.peerOnline = !!data.otherPeerOnline;
      this.notifyPingListeners(result);
      this.notifyStatus();
      return result;
    } catch {
      return {
        success: false,
        roundTripMs: 0,
        peerOnline: false,
        message: 'Network error reaching signaling server.',
      };
    }
  }

  private sendWsMessage(msg: Record<string, unknown>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  private async sendHttpRelay(payload: DicePacket) {
    try {
      await fetch('/api/link/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: this.currentRoomCode,
          role: this.currentRole,
          payload,
        }),
      });
    } catch {
      // Safe fallback
    }
  }

  private startHttpPollingFallback() {
    if (this.pollTimer) clearInterval(this.pollTimer);

    this.pollTimer = window.setInterval(async () => {
      if (!this.currentRoomCode) return;

      try {
        const res = await fetch(`/api/link/status/${this.currentRoomCode}`);
        if (!res.ok) return;
        const data = await res.json();

        const peerActive =
          this.currentRole === 'controller'
            ? !!data.receiverConnected
            : !!data.controllerConnected;

        if (peerActive !== this.peerOnline) {
          this.peerOnline = peerActive;
          this.peerDeviceName =
            this.currentRole === 'controller' ? data.receiverDevice : data.controllerDevice;

          if (peerActive) {
            this.linkState = 'CONNECTED';
            this.statusMessage = `LINKED TO ${(
              this.peerDeviceName ||
              (this.currentRole === 'controller' ? 'ONEPLUS ANDROID' : 'IPHONE CONTROLLER')
            ).toUpperCase()}`;
          } else {
            this.linkState = 'AWAITING_PEER';
            this.statusMessage =
              this.currentRole === 'controller'
                ? `Room ${this.currentRoomCode} ready · Waiting for Android to open link`
                : `Joined room ${this.currentRoomCode} · Waiting for iPhone Controller`;
          }
          this.notifyStatus();
        }

        if (this.currentRole === 'receiver' && data.lastMessage) {
          const lastMsg = data.lastMessage as DicePacket;
          if (lastMsg.seq > this.lastReceivedSeq) {
            this.processIncomingDice(lastMsg);
          }
        }

        if (this.currentRole === 'controller' && data.lastAck) {
          const lastAck = data.lastAck as DiceAckPacket;
          if (
            lastAck.seq === this.currentTransmission.seq &&
            this.currentTransmission.state === 'TRANSMITTING'
          ) {
            this.processDiceAck(lastAck);
          }
        }
      } catch {
        // Safe fail
      }
    }, 2500);
  }

  private startHeartbeat() {
    this.stopHeartbeat();
    this.heartbeatTimer = window.setInterval(() => {
      this.sendWsMessage({ type: 'HEARTBEAT' });
    }, 15000);
  }

  private stopHeartbeat() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private scheduleReconnect() {
    if (this.reconnectTimer) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.currentRoomCode && this.linkState !== 'IDLE') {
        this.initWebSocket();
      }
    }, 2500);
  }

  public disconnect(fullReset: boolean = true) {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.inFlightTimeout) {
      clearTimeout(this.inFlightTimeout);
      this.inFlightTimeout = null;
    }
    this.stopHeartbeat();

    if (this.dataChannel) {
      try {
        this.dataChannel.onopen = null;
        this.dataChannel.onmessage = null;
        this.dataChannel.close();
      } catch {
        // Safe
      }
      this.dataChannel = null;
    }

    if (this.peerConnection) {
      try {
        this.peerConnection.onicecandidate = null;
        this.peerConnection.ondatachannel = null;
        this.peerConnection.close();
      } catch {
        // Safe
      }
      this.peerConnection = null;
    }

    if (this.ws) {
      const oldWs = this.ws;
      this.ws = null;
      try {
        oldWs.onopen = null;
        oldWs.onmessage = null;
        oldWs.onclose = null;
        oldWs.onerror = null;
        oldWs.close();
      } catch {
        // Safe
      }
    }

    if (fullReset) {
      this.currentRoomCode = '';
      this.linkState = 'IDLE';
      this.peerOnline = false;
      this.peerDeviceName = null;
      this.transport = 'None';
      this.errorMessage = null;
      this.statusMessage = 'Disconnected. Tap GENERATE & CONNECT to start.';
      this.notifyStatus();
    }
  }

  public onDicePacket(cb: DiceCallback): () => void {
    this.diceListeners.add(cb);
    return () => this.diceListeners.delete(cb);
  }

  public onStatusChange(cb: StatusCallback): () => void {
    this.statusListeners.add(cb);
    cb(this.getStatus());
    return () => this.statusListeners.delete(cb);
  }

  public onTestPingResult(cb: TestPingCallback): () => void {
    this.pingListeners.add(cb);
    return () => this.pingListeners.delete(cb);
  }

  public onTransmissionStatus(cb: TransmissionCallback): () => void {
    this.transmissionListeners.add(cb);
    cb(this.currentTransmission);
    return () => this.transmissionListeners.delete(cb);
  }

  private notifyDiceListeners(packet: DicePacket) {
    this.diceListeners.forEach((listener) => {
      try {
        listener(packet);
      } catch {
        // Safe
      }
    });
  }

  private notifyStatus() {
    const status = this.getStatus();
    this.statusListeners.forEach((listener) => {
      try {
        listener(status);
      } catch {
        // Safe
      }
    });
  }

  private notifyPingListeners(result: TestPingResult) {
    this.pingListeners.forEach((listener) => {
      try {
        listener(result);
      } catch {
        // Safe
      }
    });
  }

  private notifyTransmissionListeners(tx: TransmissionStatus) {
    this.transmissionListeners.forEach((listener) => {
      try {
        listener(tx);
      } catch {
        // Safe
      }
    });
  }
}

export const p2pLink = new P2PLinkService();
