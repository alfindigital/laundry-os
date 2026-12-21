import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from '../../src/db/schema';
import * as fs from 'fs';
import * as path from 'path';
import {
  normalizeIndonesianPhone,
  normalizePhoneNumber,
  buildDepositReceiptMessage,
  buildReadyForPickupMessage,
  buildStatusUpdateMessage,
  buildWhatsAppIntentUrl,
  createWhatsAppGatewayPayload,
  LAUNDRY_STATUS_LABELS,
} from '../../src/adapters/whatsapp';
import {
  format32ColumnLine,
  format32Columns,
  generateQrCodeEscPosCommands,
  generateEscPos58mmReceipt,
  cmdInit,
  cmdAlign,
  cmdBold,
  cmdFontSize,
  cmdFeedLines,
  cmdPaperCut,
} from '../../src/adapters/escpos';
import {
  isBluetoothSupported,
  writeChunkedEscPosData,
  PRINTER_SERVICE_UUID,
  PRINTER_WRITE_CHARACTERISTIC_UUID,
} from '../../src/adapters/bluetooth';
import {
  calculateExpectedCash,
  calculateShiftDifference,
  aggregateCashPayments,
  isNonCashPayment,
  isCashPayment,
  ShiftAlreadyOpenError,
  ShiftAlreadyClosedError,
  ShiftNotFoundError,
  ShiftDomainError,
} from '../../src/domain/shift';
import {
  openShift,
  getCurrentOpenShift,
  closeShift,
  getShiftSummary,
  getShiftById,
  listShifts,
  ShiftService,
} from '../../src/services/shift.service';

describe('Milestone M3 & M4 Comprehensive Review & Adversarial Stress Suite', () => {
  // =========================================================================
  // M3: WhatsApp Adapter Adversarial Tests
  // =========================================================================
  describe('M3 WhatsApp Adapter: Adversarial & Boundary Validation', () => {
    describe('Phone Normalization with all Indonesian Prefix Permutations', () => {
      it('handles standard 08 prefix with various valid lengths', () => {
        // 10 digits: 0812345678 -> 62812345678
        expect(normalizeIndonesianPhone('0812345678')).toBe('62812345678');
        // 12 digits: 081234567890 -> 6281234567890
        expect(normalizeIndonesianPhone('081234567890')).toBe('6281234567890');
        // 13 digits: 0812345678901 -> 62812345678901
        expect(normalizeIndonesianPhone('0812345678901')).toBe('62812345678901');
      });

      it('handles +628 international format', () => {
        expect(normalizeIndonesianPhone('+6281234567890')).toBe('6281234567890');
        expect(normalizeIndonesianPhone('+62 812 3456 7890')).toBe('6281234567890');
      });

      it('handles 628 format without leading plus', () => {
        expect(normalizeIndonesianPhone('6281234567890')).toBe('6281234567890');
      });

      it('handles prefix 8 format without leading zero', () => {
        // 81234567890 -> 6281234567890
        expect(normalizeIndonesianPhone('81234567890')).toBe('6281234567890');
      });

      it('sanitizes common Indonesian separator symbols (spaces, dashes, parentheses, dots)', () => {
        expect(normalizeIndonesianPhone('(0812) 345-6789')).toBe('628123456789');
        expect(normalizeIndonesianPhone('0812.3456.7890')).toBe('6281234567890');
        expect(normalizeIndonesianPhone('+62 (812) 3456-7890')).toBe('6281234567890');
      });

      it('rejects invalid, malformed, or foreign numbers', () => {
        // Not Indonesian mobile
        expect(() => normalizeIndonesianPhone('0217654321')).toThrow(/Invalid Indonesian phone number format/);
        // Too short
        expect(() => normalizeIndonesianPhone('08123')).toThrow();
        // Alpha characters
        expect(() => normalizeIndonesianPhone('0812abc4567')).toThrow();
        // Empty or whitespace
        expect(() => normalizeIndonesianPhone('')).toThrow();
        expect(() => normalizeIndonesianPhone('   ')).toThrow();
        expect(() => normalizeIndonesianPhone(null as any)).toThrow();
      });

      it('ensures normalizePhoneNumber is identical alias to normalizeIndonesianPhone', () => {
        expect(normalizePhoneNumber).toBe(normalizeIndonesianPhone);
      });
    });

    describe('Template C: Status Update Messages for all lifecycle stages', () => {
      const sampleOrder = {
        invoiceNumber: 'INV-TEST-001',
        customerName: 'Budi Santoso',
        rackLocation: 'Rak C-01',
      };
      const sampleOutlet = {
        name: 'Laundry Contoh Express',
      };

      it('generates correct message for all intermediate production states', () => {
        const statuses = ['RECEIVED', 'WASHING', 'DRYING', 'IRONING', 'PACKED', 'COMPLETED', 'VOID'];
        for (const st of statuses) {
          const msg = buildStatusUpdateMessage(sampleOrder, sampleOutlet, st, 'https://laundry.app');
          expect(msg).toContain('UPDATE STATUS CUCIAN');
          expect(msg).toContain('LAUNDRY CONTOH EXPRESS');
          expect(msg).toContain('Budi Santoso');
          expect(msg).toContain('INV-TEST-001');
          expect(msg).toContain(LAUNDRY_STATUS_LABELS[st]);
          expect(msg).toContain('https://laundry.app/track/INV-TEST-001');
        }
      });

      it('includes rack location specifically when status is READY_TO_PICKUP', () => {
        const msg = buildStatusUpdateMessage(sampleOrder, sampleOutlet, 'READY_TO_PICKUP', 'https://laundry.app');
        expect(msg).toContain('📍 *Posisi:* Rak C-01');
      });
    });

    describe('WhatsApp Intent URL and Gateway Payload', () => {
      it('creates correct wa.me URL with properly encoded emojis and query parameters', () => {
        const rawPhone = '0857-1234-5678';
        const rawMessage = 'Halo Kak! 🧺 Cucian di Rak A-1 sudah selesai! Total Rp25.000 (LUNAS) ✨ Silakan diambil 🙏';
        const url = buildWhatsAppIntentUrl(rawPhone, rawMessage);

        expect(url).toBe(`https://wa.me/6285712345678?text=${encodeURIComponent(rawMessage)}`);
        const decoded = decodeURIComponent(url.split('?text=')[1]);
        expect(decoded).toBe(rawMessage);
      });

      it('creates correct external gateway webhook payload', () => {
        const payload = createWhatsAppGatewayPayload('081234567890', 'Pesan uji coba');
        expect(payload).toEqual({
          target: '6281234567890',
          message: 'Pesan uji coba',
          countryCode: '62',
        });
      });
    });
  });

  // =========================================================================
  // M3: ESC/POS 58mm Printer Adapter Adversarial Tests
  // =========================================================================
  describe('M3 ESC/POS Thermal Printer Adapter: Layout & Binary Encoding', () => {
    describe('format32ColumnLine edge cases', () => {
      it('pads with spaces to exactly 32 columns when left and right are short', () => {
        const line = format32ColumnLine('Kasir', 'Budi');
        expect(line.length).toBe(32);
        expect(line).toBe('Kasir' + ' '.repeat(23) + 'Budi');
      });

      it('truncates left text when combined length exceeds 32 characters', () => {
        const left = 'Cuci Komplit Reguler Wangi Melati Ekstra Wangi';
        const right = 'Rp150.000';
        const line = format32ColumnLine(left, right);
        expect(line.length).toBe(32);
        expect(line.endsWith('Rp150.000')).toBe(true);
        expect(line).toBe('Cuci Komplit Reguler WaRp150.000');
      });

      it('slices right text if right text itself meets or exceeds 32 characters', () => {
        const right32 = '12345678901234567890123456789012';
        expect(format32ColumnLine('ABC', right32).length).toBe(32);
        expect(format32ColumnLine('ABC', right32)).toBe(right32);

        const right35 = '12345678901234567890123456789012XXX';
        const formatted = format32ColumnLine('ABC', right35);
        expect(formatted.length).toBe(32);
        expect(formatted).toBe('45678901234567890123456789012XXX');
      });

      it('handles empty or nullish strings safely', () => {
        expect(format32ColumnLine(null as any, null as any)).toBe(' '.repeat(32));
        expect(format32ColumnLine(undefined as any, undefined as any)).toBe(' '.repeat(32));
      });
    });

    describe('generateQrCodeEscPosCommands binary structure', () => {
      it('generates standard Model 2 ESC/POS GS ( k sequence', () => {
        const testPayload = 'https://laundryos.app/track/INV-2026-999';
        const qrBytes = generateQrCodeEscPosCommands(testPayload);

        expect(qrBytes).toBeInstanceOf(Uint8Array);

        // Byte checks:
        // Model 2 selection: 1D 28 6B 04 00 31 41 32 00
        expect(qrBytes[0]).toBe(0x1d);
        expect(qrBytes[1]).toBe(0x28);
        expect(qrBytes[2]).toBe(0x6b);
        expect(qrBytes[3]).toBe(0x04);
        expect(qrBytes[4]).toBe(0x00);
        expect(qrBytes[5]).toBe(0x31);
        expect(qrBytes[6]).toBe(0x41);
        expect(qrBytes[7]).toBe(0x32);
        expect(qrBytes[8]).toBe(0x00);

        // Module size: 1D 28 6B 03 00 31 43 06
        expect(qrBytes.slice(9, 17)).toEqual(new Uint8Array([0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, 0x06]));

        // Error correction Level M: 1D 28 6B 03 00 31 45 31
        expect(qrBytes.slice(17, 25)).toEqual(new Uint8Array([0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31]));

        // Print command at end: 1D 28 6B 03 00 31 51 30
        const last8 = qrBytes.slice(-8);
        expect(last8).toEqual(new Uint8Array([0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30]));
      });
    });

    describe('Individual command helpers', () => {
      it('generates correct individual ESC/POS commands', () => {
        expect(cmdInit()).toEqual(new Uint8Array([0x1b, 0x40]));
        expect(cmdAlign('left')).toEqual(new Uint8Array([0x1b, 0x61, 0x00]));
        expect(cmdAlign('center')).toEqual(new Uint8Array([0x1b, 0x61, 0x01]));
        expect(cmdAlign('right')).toEqual(new Uint8Array([0x1b, 0x61, 0x02]));
        expect(cmdBold(true)).toEqual(new Uint8Array([0x1b, 0x45, 0x01]));
        expect(cmdBold(false)).toEqual(new Uint8Array([0x1b, 0x45, 0x00]));
        expect(cmdFontSize('normal')).toEqual(new Uint8Array([0x1d, 0x21, 0x00]));
        expect(cmdFontSize('double')).toEqual(new Uint8Array([0x1d, 0x21, 0x11]));
        expect(cmdFeedLines(4)).toEqual(new Uint8Array([0x1b, 0x64, 0x04]));
        expect(cmdPaperCut(1)).toEqual(new Uint8Array([0x1d, 0x56, 0x01]));
      });
    });
  });

  // =========================================================================
  // M3: Web Bluetooth Adapter Tests
  // =========================================================================
  describe('M3 Web Bluetooth Adapter', () => {
    it('isBluetoothSupported returns false in Node environment without crashing', () => {
      expect(isBluetoothSupported()).toBe(false);
    });

    it('chunked writer splits data into 64-byte chunks and counts written bytes', async () => {
      const sentChunks: Uint8Array[] = [];
      const mockCharacteristic = {
        uuid: PRINTER_WRITE_CHARACTERISTIC_UUID,
        writeValue: async (chunk: BufferSource) => {
          sentChunks.push(new Uint8Array(chunk as ArrayBuffer));
        },
      };

      const testData = new Uint8Array(150); // 150 bytes -> 64 + 64 + 22 bytes (3 chunks)
      for (let i = 0; i < testData.length; i++) {
        testData[i] = i & 0xff;
      }

      const written = await writeChunkedEscPosData(mockCharacteristic as any, testData, 64, 0);
      expect(written).toBe(150);
      expect(sentChunks.length).toBe(3);
      expect(sentChunks[0].length).toBe(64);
      expect(sentChunks[1].length).toBe(64);
      expect(sentChunks[2].length).toBe(22);
    });

    it('prefers writeValueWithoutResponse if available', async () => {
      let withoutResponseCalled = false;
      const mockCharacteristic = {
        uuid: PRINTER_WRITE_CHARACTERISTIC_UUID,
        writeValueWithoutResponse: async () => {
          withoutResponseCalled = true;
        },
        writeValue: async () => {
          throw new Error('Should not call writeValue');
        },
      };

      await writeChunkedEscPosData(mockCharacteristic as any, new Uint8Array([1, 2, 3]), 64, 0);
      expect(withoutResponseCalled).toBe(true);
    });
  });

  // =========================================================================
  // M4: Shift Domain & Math Validation
  // =========================================================================
  describe('M4 Shift Domain Mathematical Invariants', () => {
    it('verifies expected cash invariant: startCash + cashCollected - cashOut', () => {
      expect(calculateExpectedCash(150000, 350000, 50000)).toBe(450000);
      expect(calculateExpectedCash(0, 0, 0)).toBe(0);
    });

    it('rejects negative parameters strictly', () => {
      expect(() => calculateExpectedCash(-1, 1000, 0)).toThrow('Start cash cannot be negative');
      expect(() => calculateExpectedCash(1000, -1, 0)).toThrow('Cash collected cannot be negative');
      expect(() => calculateExpectedCash(1000, 1000, -1)).toThrow('Cash out cannot be negative');
    });

    it('verifies shift difference calculation and statuses', () => {
      // Balanced
      const b = calculateShiftDifference(500000, 500000);
      expect(b.difference).toBe(0);
      expect(b.status).toBe('BALANCED');

      // Surplus
      const s = calculateShiftDifference(520000, 500000);
      expect(s.difference).toBe(20000);
      expect(s.status).toBe('SURPLUS');

      // Shortage
      const sh = calculateShiftDifference(480000, 500000);
      expect(sh.difference).toBe(-20000);
      expect(sh.status).toBe('SHORTAGE');
    });

    it('verifies non-cash vs cash payment categorization', () => {
      expect(isNonCashPayment('QRIS')).toBe(true);
      expect(isNonCashPayment('TRANSFER')).toBe(true);
      expect(isNonCashPayment('CASH')).toBe(false);

      expect(isCashPayment('CASH')).toBe(true);
      expect(isCashPayment('QRIS')).toBe(false);
      expect(isCashPayment('TRANSFER')).toBe(false);
    });

    it('verifies ShiftDomainError inheritance', () => {
      const err1 = new ShiftAlreadyOpenError();
      const err2 = new ShiftAlreadyClosedError();
      const err3 = new ShiftNotFoundError();

      expect(err1).toBeInstanceOf(ShiftDomainError);
      expect(err1).toBeInstanceOf(Error);
      expect(err2).toBeInstanceOf(ShiftDomainError);
      expect(err3).toBeInstanceOf(ShiftDomainError);
    });
  });

  // =========================================================================
  // M4: ShiftService Integration with SQLite Database
  // =========================================================================
  describe('M4 ShiftService SQLite Integration & Concurrency Integrity', () => {
    let sqlite: Database.Database;
    let db: ReturnType<typeof drizzle>;

    beforeEach(async () => {
      sqlite = new Database(':memory:');
      sqlite.pragma('foreign_keys = ON');

      const migrationPath = path.resolve(__dirname, '../../src/db/migrations/0000_low_lord_hawal.sql');
      const ddl = fs.readFileSync(migrationPath, 'utf-8');
      const statements = ddl.split('--> statement-breakpoint');

      for (const stmt of statements) {
        const clean = stmt.trim();
        if (clean) {
          sqlite.exec(clean);
        }
      }

      db = drizzle(sqlite, { schema });

      // Seed minimal outlet and cashier
      db.insert(schema.outlets).values({
        id: 'outlet-01',
        name: 'Laundry Contoh Test',
        address: 'Jl. Uji No. 1',
        phone: '081234567890',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }).run();

      db.insert(schema.users).values({
        id: 'cashier-01',
        outletId: 'outlet-01',
        fullName: 'Kasir Uji',
        username: 'kasir1',
        passwordHash: 'hash',
        role: 'CASHIER',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }).run();
    });

    afterEach(() => {
      sqlite.close();
    });

    it('successfully opens a shift with valid start cash', async () => {
      const shift = await openShift({
        outletId: 'outlet-01',
        cashierId: 'cashier-01',
        startCash: 100000,
        notes: 'Shift Pagi',
      }, db as any);

      expect(shift.id).toBeDefined();
      expect(shift.outletId).toBe('outlet-01');
      expect(shift.cashierId).toBe('cashier-01');
      expect(shift.startCash).toBe(100000);
      expect(shift.closedAt).toBeNull();
      expect(shift.notes).toBe('Shift Pagi');
    });

    it('blocks duplicate open shift for same cashier or outlet', async () => {
      await openShift({
        outletId: 'outlet-01',
        cashierId: 'cashier-01',
        startCash: 100000,
      }, db as any);

      // Attempt second open shift for same cashier
      await expect(
        openShift({
          outletId: 'outlet-01',
          cashierId: 'cashier-01',
          startCash: 50000,
        }, db as any)
      ).rejects.toThrow(ShiftAlreadyOpenError);
    });

    it('returns existing shift if returnExistingIfExists is true', async () => {
      const original = await openShift({
        outletId: 'outlet-01',
        cashierId: 'cashier-01',
        startCash: 100000,
      }, db as any);

      const retrieved = await openShift({
        outletId: 'outlet-01',
        cashierId: 'cashier-01',
        startCash: 200000,
        returnExistingIfExists: true,
      }, db as any);

      expect(retrieved.id).toBe(original.id);
      expect(retrieved.startCash).toBe(100000);
    });

    it('retrieves active shift and aggregates payments correctly', async () => {
      const shift = await openShift({
        outletId: 'outlet-01',
        cashierId: 'cashier-01',
        startCash: 100000,
      }, db as any);

      // Add dummy order to satisfy FK
      db.insert(schema.customers).values({
        id: 'cust-01',
        outletId: 'outlet-01',
        name: 'Pelanggan 1',
        phone: '081234567890',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }).run();

      db.insert(schema.orders).values({
        id: 'ord-01',
        outletId: 'outlet-01',
        customerId: 'cust-01',
        createdById: 'cashier-01',
        invoiceNumber: 'INV-001',
        subtotal: 50000,
        grandTotal: 50000,
        estimateCompletionAt: Date.now() + 86400000,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }).run();

      // Record payments: 1 CASH (30.000), 1 QRIS (20.000)
      db.insert(schema.payments).values({
        id: 'pay-01',
        orderId: 'ord-01',
        cashierId: 'cashier-01',
        amount: 30000,
        paymentMethod: 'CASH',
        paidAt: Date.now(),
      }).run();

      db.insert(schema.payments).values({
        id: 'pay-02',
        orderId: 'ord-01',
        cashierId: 'cashier-01',
        amount: 20000,
        paymentMethod: 'QRIS',
        paidAt: Date.now(),
      }).run();

      const active = await getCurrentOpenShift({
        outletId: 'outlet-01',
        cashierId: 'cashier-01',
      }, db as any);

      expect(active).not.toBeNull();
      expect(active!.cashCollected).toBe(30000);
      expect(active!.cashTotal).toBe(30000);
      expect(active!.qrisTotal).toBe(20000);
      expect(active!.nonCashTotal).toBe(20000);
      // Expected cash = 100.000 (startCash) + 30.000 (CASH only) = 130.000
      expect(active!.currentExpectedCash).toBe(130000);
    });

    it('closes shift atomically, computes reconciliation difference and updates record', async () => {
      const shift = await openShift({
        outletId: 'outlet-01',
        cashierId: 'cashier-01',
        startCash: 100000,
      }, db as any);

      // Add order & payments
      db.insert(schema.customers).values({
        id: 'cust-01',
        outletId: 'outlet-01',
        name: 'Pelanggan 1',
        phone: '081234567890',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }).run();

      db.insert(schema.orders).values({
        id: 'ord-01',
        outletId: 'outlet-01',
        customerId: 'cust-01',
        createdById: 'cashier-01',
        invoiceNumber: 'INV-001',
        subtotal: 75000,
        grandTotal: 75000,
        estimateCompletionAt: Date.now() + 86400000,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }).run();

      db.insert(schema.payments).values({
        id: 'pay-01',
        orderId: 'ord-01',
        cashierId: 'cashier-01',
        amount: 75000,
        paymentMethod: 'CASH',
        paidAt: Date.now(),
      }).run();

      // Close shift with actualCash = 165.000, cashOut = 10.000 (beli plastik)
      // expectedCash = 100.000 + 75.000 - 10.000 = 165.000
      // difference = 165.000 - 165.000 = 0 -> BALANCED
      const closeRes = await closeShift({
        shiftId: shift.id,
        actualCash: 165000,
        cashOut: 10000,
      }, db as any);

      expect(closeRes.closedAt).not.toBeNull();
      expect(closeRes.expectedCash).toBe(165000);
      expect(closeRes.actualCash).toBe(165000);
      expect(closeRes.difference).toBe(0);
      expect(closeRes.status).toBe('BALANCED');

      // Attempting to close again throws ShiftAlreadyClosedError
      await expect(
        closeShift({
          shiftId: shift.id,
          actualCash: 165000,
        }, db as any)
      ).rejects.toThrow(ShiftAlreadyClosedError);
    });

    it('generates accurate shift summary for closed shift', async () => {
      const shift = await openShift({
        outletId: 'outlet-01',
        cashierId: 'cashier-01',
        startCash: 50000,
      }, db as any);

      await closeShift({
        shiftId: shift.id,
        actualCash: 60000, // surplus of 10.000
        cashOut: 0,
      }, db as any);

      const summary = await getShiftSummary(shift.id, db as any);
      expect(summary.status).toBe('SURPLUS');
      expect(summary.difference).toBe(10000);
      expect(summary.isBalanced).toBe(false);
      expect(summary.hasDiscrepancy).toBe(true);
    });

    it('ShiftService class wrapper methods work identically to standalone functions', async () => {
      const service = new ShiftService(db as any);
      const shift = await service.openShift({
        outletId: 'outlet-01',
        cashierId: 'cashier-01',
        startCash: 80000,
      });

      expect(shift.id).toBeDefined();

      const active = await service.getCurrentOpenShift({ cashierId: 'cashier-01' });
      expect(active?.id).toBe(shift.id);

      const closed = await service.closeShift({
        shiftId: shift.id,
        actualCash: 75000,
        cashOut: 0,
      });
      expect(closed.status).toBe('SHORTAGE');
      expect(closed.difference).toBe(-5000);

      const summary = await service.getShiftSummary(shift.id);
      expect(summary.status).toBe('SHORTAGE');

      const byId = await service.getShiftById(shift.id);
      expect(byId?.id).toBe(shift.id);

      const list = await service.listShifts({ cashierId: 'cashier-01' });
      expect(list.length).toBeGreaterThan(0);
    });
  });

  // =========================================================================
  // Forensic Integrity Checks: Source Code Analysis
  // =========================================================================
  describe('Forensic Integrity Checks for M3 and M4 Source Code', () => {
    it('verifies no hardcoded mock invoice or test constants in whatsapp.ts', () => {
      const code = fs.readFileSync(path.resolve(__dirname, '../../src/adapters/whatsapp.ts'), 'utf-8');
      expect(code).not.toContain('INV-260905-001');
      expect(code).not.toContain('Siti Aminah');
      expect(code).not.toContain('Laundry Contoh');
    });

    it('verifies genuine calculation in shift.ts without mock return constants', () => {
      const code = fs.readFileSync(path.resolve(__dirname, '../../src/domain/shift.ts'), 'utf-8');
      expect(code).not.toContain('return 350000');
      expect(code).not.toContain('return 315000');
      expect(code).not.toContain('return 70000');
      expect(code).not.toContain('return 80000');
    });

    it('verifies genuine calculation and transaction wrapping in shift.service.ts', () => {
      const code = fs.readFileSync(path.resolve(__dirname, '../../src/services/shift.service.ts'), 'utf-8');
      expect(code).toContain('database.transaction');
      expect(code).toContain('calculateExpectedCash');
      expect(code).toContain('calculateShiftDifference');
      expect(code).toContain('aggregateCashPayments');
    });
  });
});
