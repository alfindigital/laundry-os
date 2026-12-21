/**
 * Web Bluetooth Thermal Printer Adapter
 * LaundryOS - ESC/POS 58mm / 80mm Bluetooth Printing Service
 */

export const PRINTER_SERVICE_UUID = '000018f0-0000-1000-8000-00805f9b34fb';
export const PRINTER_WRITE_CHARACTERISTIC_UUID = '00002af1-0000-1000-8000-00805f9b34fb';

export const SUPPORTED_PRINTER_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb', // Standard POS-58 / POS-80
  '0000e781-0000-1000-8000-00805f9b34fb', // Custom POS Thermal
  '49535343-fe7d-4ae5-8fa9-9fafd205e455', // ISSC Transparent UART
  '0000ffe0-0000-1000-8000-00805f9b34fb', // Generic BLE SPP
  '0000ff00-0000-1000-8000-00805f9b34fb', // Chinese Microprinter BLE
];

export const SUPPORTED_WRITE_CHARACTERISTICS = [
  '00002af1-0000-1000-8000-00805f9b34fb',
  '00002af0-0000-1000-8000-00805f9b34fb',
  '49535343-8841-43f4-a8d4-ecbe34729bb3',
  '0000ffe1-0000-1000-8000-00805f9b34fb',
  '0000ff02-0000-1000-8000-00805f9b34fb',
];

export interface BluetoothCharacteristicProperties {
  write?: boolean;
  writeWithoutResponse?: boolean;
  notify?: boolean;
  read?: boolean;
}

export interface BluetoothGATTCharacteristicLike {
  uuid: string;
  properties?: BluetoothCharacteristicProperties;
  writeValue?(value: BufferSource): Promise<void>;
  writeValueWithoutResponse?(value: BufferSource): Promise<void>;
  writeValueWithResponse?(value: BufferSource): Promise<void>;
}

export interface BluetoothGATTServiceLike {
  uuid: string;
  getCharacteristic(characteristic: string): Promise<BluetoothGATTCharacteristicLike>;
  getCharacteristics(): Promise<BluetoothGATTCharacteristicLike[]>;
}

export interface BluetoothGATTServerLike {
  connected: boolean;
  device: BluetoothDeviceLike;
  connect(): Promise<BluetoothGATTServerLike>;
  disconnect(): void;
  getPrimaryService(service: string): Promise<BluetoothGATTServiceLike>;
  getPrimaryServices(): Promise<BluetoothGATTServiceLike[]>;
}

export interface BluetoothDeviceLike {
  id: string;
  name?: string;
  gatt?: BluetoothGATTServerLike;
}

export interface BluetoothPrinterConnection {
  device: BluetoothDeviceLike;
  server: BluetoothGATTServerLike;
  service: BluetoothGATTServiceLike;
  characteristic: BluetoothGATTCharacteristicLike;
  write(data: Uint8Array): Promise<number>;
  disconnect(): void;
}

export interface BluetoothPrintOptions {
  chunkSize?: number;
  delayMs?: number;
  device?: BluetoothDeviceLike;
  disconnectAfterPrint?: boolean;
}

export interface BluetoothPrintResult {
  success: boolean;
  bytesWritten: number;
  deviceName?: string;
}

/**
 * Checks whether the current runtime environment supports Web Bluetooth.
 */
export function isBluetoothSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  return 'bluetooth' in navigator && typeof (navigator as any).bluetooth?.requestDevice === 'function';
}

/**
 * Delays execution for specified milliseconds.
 */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Writes data in chunks (default 64 bytes) with a delay between chunks
 * to avoid buffer overflow in thermal printer microcontrollers.
 */
export async function writeChunkedEscPosData(
  characteristic: BluetoothGATTCharacteristicLike,
  data: Uint8Array,
  chunkSize: number = 64,
  delayMs: number = 30
): Promise<number> {
  if (!characteristic) {
    throw new Error('Bluetooth characteristic is required for transmission');
  }

  let offset = 0;
  let totalWritten = 0;

  while (offset < data.length) {
    const chunkEnd = Math.min(offset + chunkSize, data.length);
    const chunk = data.slice(offset, chunkEnd);

    // Prefer writeValueWithoutResponse for faster thermal printing if supported
    if (typeof characteristic.writeValueWithoutResponse === 'function') {
      await characteristic.writeValueWithoutResponse(chunk);
    } else if (typeof characteristic.writeValue === 'function') {
      await characteristic.writeValue(chunk);
    } else if (typeof characteristic.writeValueWithResponse === 'function') {
      await characteristic.writeValueWithResponse(chunk);
    } else {
      throw new Error('Characteristic does not support write operations');
    }

    totalWritten += chunk.length;
    offset += chunkSize;

    // Buffer flow control delay for microcontrollers
    if (offset < data.length && delayMs > 0) {
      await sleep(delayMs);
    }
  }

  return totalWritten;
}

/**
 * Requests and connects to a Bluetooth thermal printer.
 * Scans for standard 58mm/80mm printer GATT service (000018f0-0000-1000-8000-00805f9b34fb)
 * or generic SPP services.
 */
export async function connectBluetoothPrinter(
  options?: { optionalServices?: string[] }
): Promise<BluetoothPrinterConnection> {
  if (!isBluetoothSupported()) {
    throw new Error('Web Bluetooth is not supported in this browser. Please use Google Chrome on Android or Desktop.');
  }

  const navBluetooth = (navigator as any).bluetooth;
  const optionalServices = options?.optionalServices || SUPPORTED_PRINTER_SERVICES;

  let device: BluetoothDeviceLike;
  try {
    device = await navBluetooth.requestDevice({
      filters: [{ services: [PRINTER_SERVICE_UUID] }],
      optionalServices,
    });
  } catch {
    // Fallback: prompt with acceptAllDevices if service filter fails or is rejected
    device = await navBluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices,
    });
  }

  if (!device || !device.gatt) {
    throw new Error('Selected Bluetooth device does not provide GATT server capability');
  }

  const server = await device.gatt.connect();

  // Try standard printer service first, then alternatives
  let service: BluetoothGATTServiceLike | null = null;
  for (const serviceUuid of optionalServices) {
    try {
      service = await server.getPrimaryService(serviceUuid);
      if (service) break;
    } catch {
      continue;
    }
  }

  if (!service) {
    throw new Error('No compatible ESC/POS thermal printer GATT service found on connected device');
  }

  // Find writable characteristic
  let characteristic: BluetoothGATTCharacteristicLike | null = null;

  for (const charUuid of SUPPORTED_WRITE_CHARACTERISTICS) {
    try {
      characteristic = await service.getCharacteristic(charUuid);
      if (characteristic) break;
    } catch {
      continue;
    }
  }

  // If known UUIDs didn't match, inspect all characteristics of the service
  if (!characteristic && typeof service.getCharacteristics === 'function') {
    const characteristics = await service.getCharacteristics();
    characteristic = characteristics.find(
      (c) => c.properties?.write || c.properties?.writeWithoutResponse
    ) || null;
  }

  if (!characteristic) {
    throw new Error('No writable ESC/POS characteristic found on printer service');
  }

  return {
    device,
    server,
    service,
    characteristic,
    write: (data: Uint8Array) => writeChunkedEscPosData(characteristic!, data, 64, 30),
    disconnect: () => {
      if (server && server.connected) {
        server.disconnect();
      }
    },
  };
}

/**
 * High-level helper to connect, send ESC/POS byte sequence with 64-byte chunking,
 * and optionally disconnect.
 */
export async function printEscPosReceiptViaBluetooth(
  receiptBytes: Uint8Array,
  options: BluetoothPrintOptions = {}
): Promise<BluetoothPrintResult> {
  const chunkSize = options.chunkSize ?? 64;
  const delayMs = options.delayMs ?? 30;
  const disconnectAfterPrint = options.disconnectAfterPrint ?? true;

  const connection = await connectBluetoothPrinter();

  try {
    const bytesWritten = await writeChunkedEscPosData(
      connection.characteristic,
      receiptBytes,
      chunkSize,
      delayMs
    );

    return {
      success: true,
      bytesWritten,
      deviceName: connection.device.name,
    };
  } finally {
    if (disconnectAfterPrint) {
      // Allow final bytes to be flushed before disconnecting
      await sleep(100);
      connection.disconnect();
    }
  }
}
