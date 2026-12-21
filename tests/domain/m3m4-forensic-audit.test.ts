import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from '../../src/db/schema';
import * as fs from 'fs';
import * as path from 'path';
import { seed } from '../../src/db/seed';
import {
  openShift,
  getCurrentOpenShift,
  closeShift,
  getShiftSummary,
  getShiftById,
  listShifts,
  ShiftService,
} from '../../src/services/shift.service';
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
  normalizeIndonesianPhone,
  buildDepositReceiptMessage,
  buildReadyForPickupMessage,
  buildStatusUpdateMessage,
  buildWhatsAppIntentUrl,
  createWhatsAppGatewayPayload,
} from '../../src/adapters/whatsapp';
import {
  ESC_POS_COMMANDS,
  cmdInit,
  cmdAlign,
  cmdBold,
  cmdFontSize,
  cmdFeedLines,
  cmdPaperCut,
  format32ColumnLine,
  generateQrCodeEscPosCommands,
  generateEscPos58mmReceipt,
} from '../../src/adapters/escpos';
import {
  PRINTER_SERVICE_UUID,
  PRINTER_WRITE_CHARACTERISTIC_UUID,
  SUPPORTED_PRINTER_SERVICES,
  SUPPORTED_WRITE_CHARACTERISTICS,
  isBluetoothSupported,
  writeChunkedEscPosData,
  type BluetoothGATTCharacteristicLike,
} from '../../src/adapters/bluetooth';
import { eq, isNull } from 'drizzle-orm';

describe('Milestones M3 & M4 Forensic Integrity Audit Suite', () => {
  let sqlite: Database.Database;
  let db: ReturnType<typeof drizzle>;

  beforeEach(async () => {
    sqlite = new Database(':memory:');
    sqlite.pragma('foreign_keys = ON');
    sqlite.pragma('journal_mode = WAL');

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
    await seed(db as any);
  });

  afterEach(() => {
    sqlite.close();
  });

  // =========================================================================
  // FORENSIC CHECK 1: WhatsApp Adapter Authenticity & Formatting
  // =========================================================================
  describe('Forensic Check 1: WhatsApp Adapter Authenticity', () => {
    it('normalizes diverse Indonesian phone formats strictly into canonical 628xxx format', () => {
      expect(normalizeIndonesianPhone('081234567890')).toBe('6281234567890');
      expect(normalizeIndonesianPhone('+6281234567890')).toBe('6281234567890');
      expect(normalizeIndonesianPhone('6281234567890')).toBe('6281234567890');
      expect(normalizeIndonesianPhone('81234567890')).toBe('6281234567890');
      expect(normalizeIndonesianPhone('0812-3456-7890')).toBe('6281234567890');
      expect(normalizeIndonesianPhone('+62 812 3456 7890')).toBe('6281234567890');
      expect(normalizeIndonesianPhone('(0812) 3456-7890')).toBe('6281234567890');

      // Invalid / corrupt formats
      expect(() => normalizeIndonesianPhone('')).toThrow();
      expect(() => normalizeIndonesianPhone('   ')).toThrow();
      expect(() => normalizeIndonesianPhone('0215551234')).toThrow(); // Landline 021
      expect(() => normalizeIndonesianPhone('+14155552671')).toThrow(); // US number
      expect(() => normalizeIndonesianPhone('0812')).toThrow(); // Too short
      expect(() => normalizeIndonesianPhone('081234567890123456')).toThrow(); // Too long
    });

    it('builds genuine Deposit Receipt message (Template A) dynamically without hardcoding', () => {
      const order = {
        invoiceNumber: 'INV-2026-X99',
        customerName: 'Dewi Sartika',
        createdAt: '2026-09-05 14:00',
        estimateCompletionAt: '2026-09-06 18:00',
        subtotal: 50000,
        discount: 5000,
        grandTotal: 45000,
        paidAmount: 20000,
        paymentStatus: 'UNPAID',
        items: [
          { serviceName: 'Cuci Express', quantity: 2.5, unitType: 'KG', totalPrice: 25000 },
          { serviceName: 'Setrika Kemeja', quantity: 4, unitType: 'PCS', totalPrice: 25000 },
        ],
      };
      const outlet = {
        name: 'Laundry Bersih Jaya',
        address: 'Jl. Sudirman No. 45',
        phone: '08123456789',
      };

      const msg = buildDepositReceiptMessage(order, outlet, 'https://laundry.app');
      expect(msg).toContain('LAUNDRY BERSIH JAYA');
      expect(msg).toContain('Dewi Sartika');
      expect(msg).toContain('INV-2026-X99');
      expect(msg).toContain('Cuci Express (2.5 KG) = Rp25000');
      expect(msg).toContain('Setrika Kemeja (4 PCS) = Rp25000');
      expect(msg).toContain('Subtotal: Rp50000');
      expect(msg).toContain('Diskon: -Rp5000');
      expect(msg).toContain('Total Tagihan:* Rp45000');
      expect(msg).toContain('Status Bayar:* BELUM LUNAS (Sisa: Rp25000)');
      expect(msg).toContain('https://laundry.app/track/INV-2026-X99');
    });

    it('builds Ready for Pickup message (Template B) with rack location and balance notice', () => {
      const order = {
        invoiceNumber: 'INV-2026-B02',
        customerName: 'Agus Salim',
        grandTotal: 30000,
        paidAmount: 30000,
        paymentStatus: 'PAID',
        rackLocation: 'Lemari-A3',
      };
      const outlet = { name: 'Outlet Kilat' };

      const msg = buildReadyForPickupMessage(order, outlet);
      expect(msg).toContain('CUCIAN SUDAH SELESAI!');
      expect(msg).toContain('Agus Salim');
      expect(msg).toContain('INV-2026-B02');
      expect(msg).toContain('Posisi:* Lemari-A3');
      expect(msg).toContain('Status Tagihan:* LUNAS');
    });

    it('generates direct wa.me URLs preserving emojis and external gateway payloads correctly', () => {
      const phone = '081298765432';
      const text = 'Halo 🧺✨ Cucian Anda sudah selesai di Rak A-1! Silakan ambil 🙏';
      const url = buildWhatsAppIntentUrl(phone, text);

      expect(url.startsWith('https://wa.me/6281298765432?text=')).toBe(true);
      const queryParam = url.split('?text=')[1];
      expect(decodeURIComponent(queryParam)).toBe(text);

      const gatewayPayload = createWhatsAppGatewayPayload(phone, text);
      expect(gatewayPayload).toEqual({
        target: '6281298765432',
        message: text,
        countryCode: '62',
      });
    });
  });

  // =========================================================================
  // FORENSIC CHECK 2: ESC/POS Binary Receipt Generation
  // =========================================================================
  describe('Forensic Check 2: ESC/POS Binary Command Generation', () => {
    it('generates authentic ESC/POS binary command sequences as Uint8Array bytes', () => {
      expect(ESC_POS_COMMANDS.INIT).toEqual(new Uint8Array([0x1b, 0x40]));
      expect(cmdInit()).toEqual(new Uint8Array([0x1b, 0x40]));

      expect(cmdAlign('center')).toEqual(new Uint8Array([0x1b, 0x61, 0x01]));
      expect(cmdAlign('right')).toEqual(new Uint8Array([0x1b, 0x61, 0x02]));
      expect(cmdAlign('left')).toEqual(new Uint8Array([0x1b, 0x61, 0x00]));

      expect(cmdBold(true)).toEqual(new Uint8Array([0x1b, 0x45, 0x01]));
      expect(cmdBold(false)).toEqual(new Uint8Array([0x1b, 0x45, 0x00]));

      expect(cmdFontSize('double')).toEqual(new Uint8Array([0x1d, 0x21, 0x11]));
      expect(cmdFontSize('normal')).toEqual(new Uint8Array([0x1d, 0x21, 0x00]));

      expect(cmdFeedLines(4)).toEqual(new Uint8Array([0x1b, 0x64, 0x04]));
      expect(cmdPaperCut(0)).toEqual(new Uint8Array([0x1d, 0x56, 0x00]));
    });

    it('enforces exact 32-column formatting for 58mm thermal receipts with truncation and padding', () => {
      const line1 = format32ColumnLine('Subtotal', 'Rp50.000');
      expect(line1.length).toBe(32);
      expect(line1).toBe('Subtotal                Rp50.000');

      const longLeft = 'Super Long Service Title That Exceeds Line Width';
      const line2 = format32ColumnLine(longLeft, 'Rp10.000');
      expect(line2.length).toBe(32);
      expect(line2.endsWith('Rp10.000')).toBe(true);

      const emptyLine = format32ColumnLine('', '');
      expect(emptyLine.length).toBe(32);
      expect(emptyLine).toBe(' '.repeat(32));
    });

    it('generates native ESC/POS Model 2 QR code command sequences using GS ( k', () => {
      const testData = 'https://laundryos.app/track/INV-99999';
      const qrBytes = generateQrCodeEscPosCommands(testData);

      expect(qrBytes).toBeInstanceOf(Uint8Array);
      expect(qrBytes.length).toBeGreaterThan(testData.length);

      // Model 2 header: 1D 28 6B 04 00 31 41 32 00
      expect(qrBytes.slice(0, 9)).toEqual(
        new Uint8Array([0x1d, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00])
      );

      // Module size 6: 1D 28 6B 03 00 31 43 06
      expect(qrBytes.slice(9, 17)).toEqual(
        new Uint8Array([0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, 0x06])
      );

      // Error correction Level M: 1D 28 6B 03 00 31 45 31
      expect(qrBytes.slice(17, 25)).toEqual(
        new Uint8Array([0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31])
      );

      // Verify payload is contained in byte stream
      const decoded = new TextDecoder().decode(qrBytes);
      expect(decoded).toContain(testData);

      // Symbol print command at end: 1D 28 6B 03 00 31 51 30
      const last8 = qrBytes.slice(-8);
      expect(last8).toEqual(
        new Uint8Array([0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30])
      );
    });

    it('assembles complete 58mm thermal receipt binary stream with init, items, totals, QR, and cut', () => {
      const order = {
        invoiceNumber: 'INV-TEST-001',
        createdAt: '05/09/2026 14:00',
        cashierName: 'Andi Kasir',
        customerName: 'Siti Rahma',
        items: [
          { serviceName: 'Cuci Kering', quantity: 3, unitType: 'KG', unitPrice: 8000, totalPrice: 24000 },
        ],
        subtotal: 24000,
        discount: 2000,
        grandTotal: 22000,
        paidAmount: 50000,
        changeAmount: 28000,
        paymentMethod: 'CASH',
        paymentStatus: 'PAID',
      };
      const outlet = {
        name: 'Berkah Laundry',
        address: 'Jl. Kenanga 10',
        phone: '081234567890',
        receiptFooter: 'Simpan struk ini untuk klaim pakaian',
      };

      const receiptBytes = generateEscPos58mmReceipt(order, outlet);

      expect(receiptBytes).toBeInstanceOf(Uint8Array);
      expect(receiptBytes.length).toBeGreaterThan(150);

      // Verify initialization command ESC @ at start
      expect(receiptBytes[0]).toBe(0x1b);
      expect(receiptBytes[1]).toBe(0x40);

      // Verify feed and cut at end: 1B 64 03 1D 56
      const trailingBytes = Array.from(receiptBytes.slice(-5));
      expect(trailingBytes).toEqual([0x1b, 0x64, 0x03, 0x1d, 0x56]);

      // Verify decoded text contains line divider and content
      const latin1Text = new TextDecoder('latin1').decode(receiptBytes);
      expect(latin1Text).toContain('--------------------------------');
      expect(latin1Text).toContain('Berkah Laundry');
      expect(latin1Text).toContain('INV-TEST-001');
      expect(latin1Text).toContain('Andi Kasir');
      expect(latin1Text).toContain('Siti Rahma');
      expect(latin1Text).toContain('Cuci Kering');
      expect(latin1Text).toContain('Simpan struk ini');
    });
  });

  // =========================================================================
  // FORENSIC CHECK 3: Web Bluetooth Flow Control & UUIDs
  // =========================================================================
  describe('Forensic Check 3: Web Bluetooth Flow Control & Service Architecture', () => {
    it('defines standard and fallback thermal printer UUIDs compliant with POS-58/POS-80 specs', () => {
      expect(PRINTER_SERVICE_UUID).toBe('000018f0-0000-1000-8000-00805f9b34fb');
      expect(PRINTER_WRITE_CHARACTERISTIC_UUID).toBe('00002af1-0000-1000-8000-00805f9b34fb');

      expect(SUPPORTED_PRINTER_SERVICES).toContain('000018f0-0000-1000-8000-00805f9b34fb');
      expect(SUPPORTED_PRINTER_SERVICES).toContain('49535343-fe7d-4ae5-8fa9-9fafd205e455'); // ISSC UART
      expect(SUPPORTED_WRITE_CHARACTERISTICS).toContain('00002af1-0000-1000-8000-00805f9b34fb');
    });

    it('transmits byte streams in chunked packets (default 64 bytes) to prevent buffer overflows', async () => {
      const chunksWritten: Uint8Array[] = [];
      const mockCharacteristic: BluetoothGATTCharacteristicLike = {
        uuid: PRINTER_WRITE_CHARACTERISTIC_UUID,
        writeValueWithoutResponse: async (val: BufferSource) => {
          chunksWritten.push(new Uint8Array(val as ArrayBuffer));
        },
      };

      // 150 bytes of sample data
      const sampleData = new Uint8Array(150);
      for (let i = 0; i < 150; i++) sampleData[i] = i % 256;

      const totalWritten = await writeChunkedEscPosData(mockCharacteristic, sampleData, 64, 0);

      expect(totalWritten).toBe(150);
      expect(chunksWritten.length).toBe(3); // 64 + 64 + 22 bytes
      expect(chunksWritten[0].length).toBe(64);
      expect(chunksWritten[1].length).toBe(64);
      expect(chunksWritten[2].length).toBe(22);
    });

    it('safely handles non-browser environment in isBluetoothSupported', () => {
      // In Node.js environment without window/navigator, isBluetoothSupported returns false
      expect(isBluetoothSupported()).toBe(false);
    });
  });

  // =========================================================================
  // FORENSIC CHECK 4: Domain Shift Math & Non-Cash Isolation
  // =========================================================================
  describe('Forensic Check 4: Shift Domain Reconciliation & Non-Cash Isolation', () => {
    it('calculates expected drawer cash with strict positive constraints', () => {
      // startCash + cashCollected - cashOut
      expect(calculateExpectedCash(150000, 275000, 25000)).toBe(400000);
      expect(calculateExpectedCash(100000, 0, 0)).toBe(100000);

      expect(() => calculateExpectedCash(-1000, 50000, 0)).toThrow('Start cash cannot be negative');
      expect(() => calculateExpectedCash(50000, -1000, 0)).toThrow('Cash collected cannot be negative');
      expect(() => calculateExpectedCash(50000, 50000, -1000)).toThrow('Cash out cannot be negative');
    });

    it('accurately classifies drawer status into BALANCED, SURPLUS, and SHORTAGE', () => {
      expect(calculateShiftDifference(200000, 200000)).toEqual({
        difference: 0,
        status: 'BALANCED',
      });

      expect(calculateShiftDifference(205000, 200000)).toEqual({
        difference: 5000,
        status: 'SURPLUS',
      });

      expect(calculateShiftDifference(190000, 200000)).toEqual({
        difference: -10000,
        status: 'SHORTAGE',
      });
    });

    it('strictly isolates QRIS and TRANSFER payments from physical cash drawer', () => {
      const paymentBatch = [
        { amount: 50000, paymentMethod: 'CASH' as const },
        { amount: 75000, paymentMethod: 'QRIS' as const },
        { amount: 100000, paymentMethod: 'TRANSFER' as const },
        { amount: 30000, paymentMethod: 'CASH' as const },
        { amount: 25000, paymentMethod: 'QRIS' as const },
      ];

      const agg = aggregateCashPayments(paymentBatch);

      expect(agg.cashTotal).toBe(80000); // 50000 + 30000 ONLY
      expect(agg.qrisTotal).toBe(100000); // 75000 + 25000
      expect(agg.transferTotal).toBe(100000);
      expect(agg.nonCashTotal).toBe(200000);

      expect(isCashPayment('CASH')).toBe(true);
      expect(isCashPayment('QRIS')).toBe(false);
      expect(isNonCashPayment('QRIS')).toBe(true);
      expect(isNonCashPayment('TRANSFER')).toBe(true);
      expect(isNonCashPayment('CASH')).toBe(false);
    });

    it('verifies Shift Domain exception classes inherit from ShiftDomainError and Error', () => {
      const e1 = new ShiftAlreadyOpenError();
      const e2 = new ShiftAlreadyClosedError();
      const e3 = new ShiftNotFoundError();

      expect(e1).toBeInstanceOf(ShiftDomainError);
      expect(e1).toBeInstanceOf(Error);
      expect(e1.name).toBe('ShiftAlreadyOpenError');

      expect(e2).toBeInstanceOf(ShiftDomainError);
      expect(e2).toBeInstanceOf(Error);
      expect(e2.name).toBe('ShiftAlreadyClosedError');

      expect(e3).toBeInstanceOf(ShiftDomainError);
      expect(e3).toBeInstanceOf(Error);
      expect(e3.name).toBe('ShiftNotFoundError');
    });
  });

  // =========================================================================
  // FORENSIC CHECK 5: ShiftService SQLite Database Transactions
  // =========================================================================
  describe('Forensic Check 5: ShiftService SQLite Database Transactions & Integrity', () => {
    it('manages full shift lifecycle: openShift -> payments query -> atomic closeShift', async () => {
      const outlet = db.select().from(schema.outlets).limit(1).all()[0];
      const cashier = db.select().from(schema.users).where(eq(schema.users.role, 'CASHIER')).limit(1).all()[0];

      // 1. Open Shift
      const startCash = 100000;
      const openTime = Date.now() - 10000;
      const openedShift = await openShift(
        {
          outletId: outlet.id,
          cashierId: cashier.id,
          startCash,
          notes: 'Shift Pagi',
          openedAt: openTime,
        },
        db as any
      );

      expect(openedShift).toBeDefined();
      expect(openedShift.startCash).toBe(startCash);
      expect(openedShift.closedAt).toBeNull();
      expect(openedShift.outletId).toBe(outlet.id);
      expect(openedShift.cashierId).toBe(cashier.id);

      // 2. Prevent opening duplicate active shift for same cashier/outlet
      await expect(
        openShift(
          {
            outletId: outlet.id,
            cashierId: cashier.id,
            startCash: 50000,
          },
          db as any
        )
      ).rejects.toThrow(ShiftAlreadyOpenError);

      // 3. Insert realistic payments during shift window: CASH, QRIS, TRANSFER
      const customer = db.select().from(schema.customers).limit(1).all()[0];
      const orderId = 'order-test-shift-001';

      db.insert(schema.orders).values({
        id: orderId,
        outletId: outlet.id,
        customerId: customer.id,
        invoiceNumber: 'INV-SHIFT-001',
        laundryStatus: 'RECEIVED',
        paymentStatus: 'PAID',
        subtotal: 185000,
        discount: 0,
        grandTotal: 185000,
        paidAmount: 185000,
        createdById: cashier.id,
        createdAt: openTime,
        updatedAt: openTime,
        estimateCompletionAt: openTime + 86400000,
      }).run();

      db.insert(schema.payments).values([
        {
          id: 'pay-cash-1',
          orderId: orderId,
          outletId: outlet.id,
          cashierId: cashier.id,
          amount: 35000,
          paymentMethod: 'CASH',
          paidAt: openTime + 1000,
        },
        {
          id: 'pay-qris-1',
          orderId: orderId,
          outletId: outlet.id,
          cashierId: cashier.id,
          amount: 50000,
          paymentMethod: 'QRIS',
          paidAt: openTime + 2000,
        },
        {
          id: 'pay-cash-2',
          orderId: orderId,
          outletId: outlet.id,
          cashierId: cashier.id,
          amount: 25000,
          paymentMethod: 'CASH',
          paidAt: openTime + 3000,
        },
        {
          id: 'pay-transfer-1',
          orderId: orderId,
          outletId: outlet.id,
          cashierId: cashier.id,
          amount: 75000,
          paymentMethod: 'TRANSFER',
          paidAt: openTime + 4000,
        },
      ]).run();

      // 4. Test getCurrentOpenShift - verifies payments aggregation & cash isolation
      const currentShiftInfo = await getCurrentOpenShift(
        { outletId: outlet.id, cashierId: cashier.id },
        db as any
      );

      expect(currentShiftInfo).not.toBeNull();
      expect(currentShiftInfo?.cashTotal).toBe(60000); // 35.000 + 25.000 CASH only
      expect(currentShiftInfo?.qrisTotal).toBe(50000);
      expect(currentShiftInfo?.transferTotal).toBe(75000);
      expect(currentShiftInfo?.nonCashTotal).toBe(125000);
      // Expected Drawer Cash: 100.000 start + 60.000 cash = 160.000
      expect(currentShiftInfo?.currentExpectedCash).toBe(160000);

      // 5. Close Shift with Cash Out (operational expense) and Discrepancy
      const cashOut = 10000; // e.g. Beli deterjen
      // Expected Cash = 100.000 + 60.000 - 10.000 = 150.000
      // Actual Cash Counted in Drawer = 148.000 (Shortage Rp2.000)
      const actualCash = 148000;

      const closedResult = await closeShift(
        {
          shiftId: openedShift.id,
          actualCash,
          cashOut,
          notes: 'Tutup Shift Sore',
        },
        db as any
      );

      expect(closedResult.closedAt).not.toBeNull();
      expect(closedResult.expectedCash).toBe(150000);
      expect(closedResult.actualCash).toBe(148000);
      expect(closedResult.difference).toBe(-2000);
      expect(closedResult.status).toBe('SHORTAGE');
      expect(closedResult.cashCollected).toBe(60000);
      expect(closedResult.nonCashTotal).toBe(125000);

      // 6. Verify record in SQLite cash_shifts table
      const storedShift = db
        .select()
        .from(schema.cashShifts)
        .where(eq(schema.cashShifts.id, openedShift.id))
        .limit(1)
        .all()[0];

      expect(storedShift.closedAt).not.toBeNull();
      expect(storedShift.expectedCash).toBe(150000);
      expect(storedShift.actualCash).toBe(148000);
      expect(storedShift.difference).toBe(-2000);

      // 7. Verify attempt to close already closed shift throws ShiftAlreadyClosedError
      await expect(
        closeShift(
          {
            shiftId: openedShift.id,
            actualCash: 150000,
          },
          db as any
        )
      ).rejects.toThrow(ShiftAlreadyClosedError);

      // 8. Test getShiftSummary audit trail
      const summary = await getShiftSummary(openedShift.id, db as any);
      expect(summary.shiftId).toBe(openedShift.id);
      expect(summary.isBalanced).toBe(false);
      expect(summary.hasDiscrepancy).toBe(true);
      expect(summary.difference).toBe(-2000);
      expect(summary.status).toBe('SHORTAGE');
      expect(summary.payments.length).toBe(4);
    });

    it('supports ShiftService OOP class wrapper with dependency injection', async () => {
      const shiftService = new ShiftService(db as any);
      const outlet = db.select().from(schema.outlets).limit(1).all()[0];
      const cashier = db.select().from(schema.users).where(eq(schema.users.role, 'CASHIER')).limit(1).all()[0];

      const created = await shiftService.openShift({
        outletId: outlet.id,
        cashierId: cashier.id,
        startCash: 50000,
      });

      expect(created.startCash).toBe(50000);

      const byId = await shiftService.getShiftById(created.id);
      expect(byId?.id).toBe(created.id);

      const list = await shiftService.listShifts({ outletId: outlet.id });
      expect(list.length).toBeGreaterThan(0);
    });
  });

  // =========================================================================
  // FORENSIC CHECK 6: Scan for Prohibited Patterns (Zero Facade/Hardcoding)
  // =========================================================================
  describe('Forensic Check 6: Prohibited Pattern Source Code Scans', () => {
    it('verifies no hardcoded dummy returns, mocks, or stubs exist in adapters and shift files', () => {
      const targetFiles = [
        path.resolve(__dirname, '../../src/adapters/whatsapp.ts'),
        path.resolve(__dirname, '../../src/adapters/escpos.ts'),
        path.resolve(__dirname, '../../src/adapters/bluetooth.ts'),
        path.resolve(__dirname, '../../src/domain/shift.ts'),
        path.resolve(__dirname, '../../src/services/shift.service.ts'),
      ];

      for (const filePath of targetFiles) {
        expect(fs.existsSync(filePath)).toBe(true);
        const content = fs.readFileSync(filePath, 'utf-8');

        // Check for placeholder returns like return null, return true, return {}
        expect(content).not.toMatch(/return\s+(true|false|null|0|""|'');\s*\/\/\s*dummy/i);
        expect(content).not.toMatch(/\/\/\s*TODO:\s*implement/i);
        expect(content).not.toMatch(/\/\/\s*FIXME/i);
        expect(content).not.toMatch(/NotImplementedError/i);
      }
    });
  });
});
