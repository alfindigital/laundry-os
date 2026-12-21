import { describe, it, expect } from 'vitest';
import { 
  format32Columns, 
  generateQrCodeEscPosCommands, 
  generateEscPos58mmReceipt 
} from '../../src/adapters/escpos';

describe('ESC/POS 58mm Thermal Printer Adapter (Tier 1, 2, 3)', () => {
  describe('format32Columns', () => {
    it('should format left and right text with space padding to exactly 32 characters', () => {
      const line = format32Columns('Subtotal', 'Rp25.000');
      expect(line.length).toBe(32);
      expect(line.startsWith('Subtotal')).toBe(true);
      expect(line.endsWith('Rp25.000')).toBe(true);
    });

    it('should format long left text by truncating to ensure 32 characters total', () => {
      const longItem = 'Cuci Komplit Reguler Wangi Mawar Putih';
      const price = 'Rp100.000';
      const line = format32Columns(longItem, price);
      expect(line.length).toBe(32);
      expect(line.endsWith('Rp100.000')).toBe(true);
    });

    it('should handle empty strings and pad to 32 spaces', () => {
      const line = format32Columns('', '');
      expect(line.length).toBe(32);
      expect(line.trim()).toBe('');
    });
  });

  describe('generateQrCodeEscPosCommands (Model 2)', () => {
    it('should generate standard GS ( k Model 2 QR code command sequences', () => {
      const trackingUrl = 'https://laundry.app/track/INV-001';
      const bytes = generateQrCodeEscPosCommands(trackingUrl);

      expect(bytes).toBeInstanceOf(Uint8Array);
      expect(bytes.length).toBeGreaterThan(0);

      // Model 2 Selection: GS ( k pL pH cn fn n1 n2 -> 1D 28 6B 04 00 31 41 32 00
      const hex = Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join(' ');
      
      // Check for GS ( k (1d 28 6b)
      expect(hex).toContain('1d 28 6b');
      // Check for Model 2 code (31 41 32)
      expect(hex).toContain('31 41 32');
      // Check for Print command (31 51 30)
      expect(hex).toContain('31 51 30');
    });

    it('should encode URL payload bytes accurately into the command sequence', () => {
      const url = 'https://laundry.app/track/123';
      const bytes = generateQrCodeEscPosCommands(url);
      const textDecoder = new TextDecoder();
      const decoded = textDecoder.decode(bytes);
      expect(decoded).toContain(url);
    });
  });

  describe('generateEscPos58mmReceipt', () => {
    const sampleOutlet = {
      id: 'outlet-001',
      name: 'Laundry Contoh',
      address: 'Jl. Contoh No. 12, Kota Contoh',
      phone: '0812-3456-7890',
      receiptFooter: 'Terima kasih atas kepercayaan Anda!',
    };

    const sampleOrder = {
      id: 'order-001',
      invoiceNumber: 'INV-260905-001',
      cashierName: 'Dimas Kasir',
      createdAt: '05/09/2026 14:00',
      customerName: 'Budi Santoso',
      items: [
        {
          serviceName: 'Cuci Komplit',
          quantity: 3.0,
          unitPrice: 7000,
          totalPrice: 21000,
        },
      ],
      subtotal: 21000,
      discount: 1000,
      grandTotal: 20000,
      paidAmount: 50000,
      changeAmount: 30000,
      paymentMethod: 'CASH',
      paymentStatus: 'PAID' as const,
    };

    it('should generate complete ESC/POS binary receipt with initialization and cut commands', () => {
      const bytes = generateEscPos58mmReceipt(sampleOrder, sampleOutlet);

      expect(bytes).toBeInstanceOf(Uint8Array);
      expect(bytes.length).toBeGreaterThan(100);

      // Verify printer init ESC @ (0x1B, 0x40)
      expect(bytes[0]).toBe(0x1b);
      expect(bytes[1]).toBe(0x40);

      // Verify Cut command at the end: Feed 3 lines (1B 64 03) & Paper Cut (1D 56 00)
      const lastBytes = Array.from(bytes.slice(-5));
      expect(lastBytes).toEqual([0x1b, 0x64, 0x03, 0x1d, 0x56]); // or ending with 0x00/0x01
    });

    it('should contain 32-dash divider line and invoice details in the byte stream', () => {
      const bytes = generateEscPos58mmReceipt(sampleOrder, sampleOutlet);
      const textDecoder = new TextDecoder('latin1');
      const text = textDecoder.decode(bytes);

      // 32-character separator
      expect(text).toContain('--------------------------------');
      // Store name & invoice info
      expect(text).toContain('Laundry Contoh');
      expect(text).toContain('INV-260905-001');
      expect(text).toContain('Dimas Kasir');
      expect(text).toContain('Cuci Komplit');
      expect(text).toContain('Terima kasih');
    });
  });
});
