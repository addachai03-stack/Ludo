/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { DiceValue, CommandType } from './controller';

export type DeviceRole = 'controller' | 'receiver';

export type LinkState =
  | 'IDLE' // Not joined to any room
  | 'CONNECTING' // Connecting to server / signaling
  | 'AWAITING_PEER' // In room, waiting for OnePlus / iPhone to connect
  | 'CONNECTED' // Both phones are genuinely connected & handshaked
  | 'ERROR';

export interface DicePacket {
  type: 'DICE_SELECT';
  seq: number;
  msgId: string;
  value: DiceValue;
  mode: CommandType;
  cycleId: string;
  timestamp: string;
  sentAt: number;
  senderDeviceId: string;
  sourceDevice: string;
}

export interface DiceAckPacket {
  type: 'DICE_ACK';
  seq: number;
  msgId: string;
  receivedAt: number;
  receiverDeviceId: string;
  receiverDeviceName: string;
}

export interface TransmissionStatus {
  state: 'IDLE' | 'TRANSMITTING' | 'ACKNOWLEDGED' | 'FAILED';
  seq: number;
  value: DiceValue | null;
  sentAt: number;
  ackAt: number | null;
  rttMs: number | null;
  message: string;
}

export interface LinkStatusInfo {
  state: LinkState;
  roomCode: string;
  role: DeviceRole;
  deviceId: string;
  peerOnline: boolean;
  peerDeviceName: string | null;
  transport: 'WebRTC P2P' | 'Wi-Fi Socket' | 'HTTP Relay' | 'None';
  lastPingMs: number | null;
  statusMessage: string;
  errorMessage: string | null;
}

export interface TestPingResult {
  success: boolean;
  roundTripMs: number;
  peerOnline: boolean;
  peerDevice?: string;
  message: string;
}
