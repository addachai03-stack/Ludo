/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type DiceValue = 1 | 2 | 3 | 4 | 5 | 6;

export type CommandType = 'MANUAL' | 'RANDOM';

export interface CommandRecord {
  id: string;
  timestamp: string; // ISO or formatted
  displayTime: string; // HH:mm:ss.SS
  type: CommandType;
  value: DiceValue;
  cycleId: string;
  latencyMs: number;
}

export type BluetoothStatus = 
  | 'UNSUPPORTED' 
  | 'DISCONNECTED' 
  | 'SCANNING' 
  | 'CONNECTING' 
  | 'ERROR';

export interface BluetoothDeviceInfo {
  name?: string;
  id?: string;
  connected: boolean;
}

export interface ControllerState {
  isPoweredOn: boolean;
  lastValue: DiceValue | null;
  lastCommandType: CommandType | null;
  lastTimestamp: string | null;
  isRolling: boolean;
  history: CommandRecord[];
  soundEnabled: boolean;
  hapticEnabled: boolean;
}
