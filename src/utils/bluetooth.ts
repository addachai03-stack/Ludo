/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BluetoothStatus, BluetoothDeviceInfo } from '../types/controller';

export interface BluetoothScanResult {
  success: boolean;
  device?: BluetoothDeviceInfo;
  message: string;
}

export class BluetoothService {
  private static instance: BluetoothService;
  private currentStatus: BluetoothStatus = 'DISCONNECTED';
  private connectedDevice: BluetoothDeviceInfo | null = null;

  private constructor() {
    this.detectEnvironment();
  }

  static getInstance(): BluetoothService {
    if (!BluetoothService.instance) {
      BluetoothService.instance = new BluetoothService();
    }
    return BluetoothService.instance;
  }

  isSupported(): boolean {
    if (typeof window === 'undefined') return false;
    return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
  }

  detectEnvironment(): { isSupported: boolean; isSafariIOS: boolean; reason: string } {
    if (typeof window === 'undefined') {
      return { isSupported: false, isSafariIOS: false, reason: 'Server environment' };
    }

    const ua = navigator.userAgent || '';
    const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isSafari = /Safari/.test(ua) && !/Chrome|CriOS|FxiOS|EdgiOS/.test(ua);
    const isSafariIOS = isIOS && isSafari;

    const supported = this.isSupported();

    if (!supported) {
      this.currentStatus = 'UNSUPPORTED';
      const reason = isSafariIOS
        ? 'Apple WebKit policy: Web Bluetooth API is not supported in Safari on iOS. Controller functions as an independent standalone simulator.'
        : 'Web Bluetooth API is not supported on this browser engine.';
      return { isSupported: false, isSafariIOS, reason };
    }

    this.currentStatus = 'DISCONNECTED';
    return {
      isSupported: true,
      isSafariIOS: false,
      reason: 'Web Bluetooth API available in browser. Ready to scan for authorized peripheral hardware.',
    };
  }

  getStatus(): BluetoothStatus {
    return this.currentStatus;
  }

  getConnectedDevice(): BluetoothDeviceInfo | null {
    return this.connectedDevice;
  }

  /**
   * Real Web Bluetooth device request
   * Queries browser hardware prompt without fake simulation
   */
  async requestDevice(): Promise<BluetoothScanResult> {
    if (!this.isSupported()) {
      this.currentStatus = 'UNSUPPORTED';
      const env = this.detectEnvironment();
      return {
        success: false,
        message: env.reason,
      };
    }

    try {
      this.currentStatus = 'SCANNING';

      const navBluetooth = (
        navigator as unknown as {
          bluetooth: {
            requestDevice: (options: {
              acceptAllDevices?: boolean;
              optionalServices?: string[];
            }) => Promise<{ id: string; name?: string }>;
          };
        }
      ).bluetooth;

      const device = await navBluetooth.requestDevice({
        acceptAllDevices: true,
      });

      if (!device) {
        this.currentStatus = 'DISCONNECTED';
        return {
          success: false,
          message: 'No Bluetooth peripheral selected.',
        };
      }

      this.connectedDevice = {
        name: device.name || 'External Peripheral',
        id: device.id,
        connected: false, // Disconnected until GATT server is paired
      };
      this.currentStatus = 'DISCONNECTED';

      return {
        success: true,
        device: this.connectedDevice,
        message: `Device detected: ${device.name || 'Unknown'}. Standalone controller does not link to third-party games.`,
      };
    } catch (err: unknown) {
      this.currentStatus = 'DISCONNECTED';
      const errorMsg = err instanceof Error ? err.message : String(err);

      if (errorMsg.includes('User cancelled') || errorMsg.includes('cancelled')) {
        return {
          success: false,
          message: 'Device scan cancelled by user. No hardware linked.',
        };
      }

      return {
        success: false,
        message: `Bluetooth request: ${errorMsg}`,
      };
    }
  }

  disconnect(): void {
    this.connectedDevice = null;
    this.currentStatus = this.isSupported() ? 'DISCONNECTED' : 'UNSUPPORTED';
  }
}

export const bluetoothService = BluetoothService.getInstance();
