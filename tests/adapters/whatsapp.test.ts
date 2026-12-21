import { describe, it, expect } from 'vitest';
import { 
  normalizePhoneNumber, 
  buildDepositReceiptMessage, 
  buildReadyForPickupMessage, 
  buildWhatsAppIntentUrl 
} from '../../src/adapters/whatsapp';

describe('WhatsApp Adapter & Template Builder (Tier 1, 2, 3)', () => {
  const sampleOutlet = {
    id: 'outlet-001',
    name: 'Laundry Contoh',
    address: 'Jl. Contoh No. 12, Kota Contoh',
    phone: '0812-3456-7890',
  };

  const sampleOrder = {
    id: 'order-uuid-001',
    invoiceNumber: 'INV-260905-001',
    customerName: 'Siti Aminah',
    customerPhone: '081234567890',
    createdAt: '05/09/2026 10:00',
    estimateCompletionAt: '07/09/2026 17:00',
    rackLocation: 'Rak B-04',
    items: [
      {
        serviceName: 'Cuci Komplit Reguler',
        quantity: 3.5,
        unitType: 'KG',
        totalPrice: 24500,
      },
      {
        serviceName: 'Bedcover Besar',
        quantity: 1,
        unitType: 'PCS',
        totalPrice: 25000,
      },
    ],
    subtotal: 49500,
    discount: 0,
    grandTotal: 49500,
    paidAmount: 49500,
    paymentStatus: 'PAID' as const,
  };

  describe('normalizePhoneNumber (Tier 1 & 2)', () => {
    it('should normalize 08xx numbers to 628xx', () => {
      expect(normalizePhoneNumber('081234567890')).toBe('6281234567890');
    });

    it('should strip leading + from +628xx numbers', () => {
      expect(normalizePhoneNumber('+6281234567890')).toBe('6281234567890');
    });

    it('should keep existing 628xx format intact', () => {
      expect(normalizePhoneNumber('6281234567890')).toBe('6281234567890');
    });

    it('should sanitize dashes, spaces, and brackets', () => {
      expect(normalizePhoneNumber('0812-3456-7890')).toBe('6281234567890');
      expect(normalizePhoneNumber('+62 812 3456 7890')).toBe('6281234567890');
      expect(normalizePhoneNumber('(0812) 34567890')).toBe('6281234567890');
    });

    it('should throw or reject invalid non-Indonesian or corrupt phone numbers', () => {
      expect(() => normalizePhoneNumber('0712345678')).toThrow();
      expect(() => normalizePhoneNumber('12345')).toThrow();
      expect(() => normalizePhoneNumber('abcdefghij')).toThrow();
      expect(() => normalizePhoneNumber('')).toThrow();
    });
  });

  describe('buildDepositReceiptMessage (Template A)', () => {
    it('should generate accurate deposit receipt text with outlet and order details', () => {
      const msg = buildDepositReceiptMessage(sampleOrder, sampleOutlet, 'https://laundry.app');

      // Header verification
      expect(msg).toContain('*LAUNDRY CONTOH* 🧺✨');
      expect(msg).toContain('Jl. Contoh No. 12, Kota Contoh');
      expect(msg).toContain('Halo Kak *Siti Aminah*');

      // Invoice metadata
      expect(msg).toContain('INV-260905-001');
      expect(msg).toContain('05/09/2026 10:00');
      expect(msg).toContain('07/09/2026 17:00');

      // Item breakdown
      expect(msg).toContain('Cuci Komplit Reguler (3.5 KG) = Rp24500');
      expect(msg).toContain('Bedcover Besar (1 PCS) = Rp25000');

      // Financials
      expect(msg).toContain('Rp49500');
      expect(msg).toContain('LUNAS');

      // Tracking URL
      expect(msg).toContain('https://laundry.app/track/INV-260905-001');
    });

    it('should show remaining unpaid balance when paymentStatus is UNPAID or PARTIAL', () => {
      const unpaidOrder = {
        ...sampleOrder,
        paidAmount: 20000,
        paymentStatus: 'UNPAID' as const,
      };
      const msg = buildDepositReceiptMessage(unpaidOrder, sampleOutlet, 'https://laundry.app');
      expect(msg).toMatch(/BELUM LUNAS|UNPAID/);
      expect(msg).toContain('Rp29500'); // 49500 - 20000
    });
  });

  describe('buildReadyForPickupMessage (Template B)', () => {
    it('should generate ready for pickup notice with rack location and invoice number', () => {
      const msg = buildReadyForPickupMessage(sampleOrder, sampleOutlet);

      expect(msg).toContain('*CUCIAN SUDAH SELESAI!* 🧺🎉');
      expect(msg).toContain('Kak *Siti Aminah*');
      expect(msg).toContain('INV-260905-001');
      expect(msg).toContain('📍 *Posisi:* Rak B-04');
      expect(msg).toContain('LUNAS');
    });

    it('should clearly indicate pending payment if customer has not paid', () => {
      const unpaidOrder = {
        ...sampleOrder,
        paidAmount: 0,
        paymentStatus: 'UNPAID' as const,
      };
      const msg = buildReadyForPickupMessage(unpaidOrder, sampleOutlet);
      expect(msg).toMatch(/BELUM LUNAS|Belum Lunas/i);
    });
  });

  describe('buildWhatsAppIntentUrl (wa.me)', () => {
    it('should format URL with normalized phone and properly encode UTF-8 emojis', () => {
      const rawPhone = '0812-3456-7890';
      const text = 'Halo Kak Siti! Cucian Anda sudah selesai 🧺🎉 di Rak B-04. 👉 https://laundry.app/track/123 🙏';
      const url = buildWhatsAppIntentUrl(rawPhone, text);

      expect(url.startsWith('https://wa.me/6281234567890?text=')).toBe(true);

      // Verify that URL decoding completely restores the original text and emojis
      const queryParam = url.split('?text=')[1];
      const decoded = decodeURIComponent(queryParam);
      expect(decoded).toBe(text);
      expect(decoded).toContain('🧺🎉');
      expect(decoded).toContain('👉');
      expect(decoded).toContain('🙏');
    });
  });
});
