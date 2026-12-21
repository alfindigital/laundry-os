import { describe, it, expect } from 'vitest';
import { 
  createOrderItemSchema, 
  createOrderSchema, 
  updateOrderStatusSchema 
} from '../../src/domain/validation';

describe('Validation Schemas (Zod)', () => {
  const validServiceId = '018f3a2c-4b5d-7a8e-9f0a-1b2c3d4e5f60';
  const validOutletId = '018f3a2c-4b5d-7a8e-9f0a-1b2c3d4e5f61';

  describe('createOrderItemSchema (Tier 1 & 2)', () => {
    it('should validate a valid order item with decimal weight', () => {
      const validItem = {
        serviceId: validServiceId,
        quantity: 2.75,
        notes: 'Baju putih dipisah',
      };
      const result = createOrderItemSchema.safeParse(validItem);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.quantity).toBe(2.75);
        expect(result.data.notes).toBe('Baju putih dipisah');
      }
    });

    it('should validate a valid order item without optional notes', () => {
      const validItem = {
        serviceId: validServiceId,
        quantity: 1,
      };
      const result = createOrderItemSchema.safeParse(validItem);
      expect(result.success).toBe(true);
    });

    it('should reject zero quantity (boundary)', () => {
      const item = {
        serviceId: validServiceId,
        quantity: 0,
      };
      const result = createOrderItemSchema.safeParse(item);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].message).toMatch(/lebih dari 0|positive/i);
      }
    });

    it('should reject negative quantity (adversarial)', () => {
      const item = {
        serviceId: validServiceId,
        quantity: -2.5,
      };
      const result = createOrderItemSchema.safeParse(item);
      expect(result.success).toBe(false);
    });

    it('should reject non-UUID serviceId', () => {
      const item = {
        serviceId: 'not-a-valid-uuid',
        quantity: 3.0,
      };
      const result = createOrderItemSchema.safeParse(item);
      expect(result.success).toBe(false);
    });
  });

  describe('createOrderSchema (Tier 1 & 2)', () => {
    const baseValidOrder = {
      outletId: validOutletId,
      customerName: 'Budi Santoso',
      customerPhone: '081234567890',
      customerAddress: 'Jl. Merdeka No. 45',
      items: [
        {
          serviceId: validServiceId,
          quantity: 3.5,
        },
      ],
      paymentMethod: 'CASH' as const,
      paidAmount: 25000,
    };

    it('should validate a standard cash order', () => {
      const result = createOrderSchema.safeParse(baseValidOrder);
      expect(result.success).toBe(true);
    });

    it('should validate with 628-prefixed phone number', () => {
      const order = { ...baseValidOrder, customerPhone: '6281234567890' };
      const result = createOrderSchema.safeParse(order);
      expect(result.success).toBe(true);
    });

    it('should default paidAmount to 0 if omitted', () => {
      const { paidAmount, ...orderWithoutPaidAmount } = baseValidOrder;
      const result = createOrderSchema.safeParse(orderWithoutPaidAmount);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.paidAmount).toBe(0);
      }
    });

    it('should allow UNPAID paymentMethod with 0 paidAmount', () => {
      const order = {
        ...baseValidOrder,
        paymentMethod: 'UNPAID' as const,
        paidAmount: 0,
      };
      const result = createOrderSchema.safeParse(order);
      expect(result.success).toBe(true);
    });

    it('should reject invalid phone format starting with 07 or 09', () => {
      const order = { ...baseValidOrder, customerPhone: '07123456789' };
      const result = createOrderSchema.safeParse(order);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].message).toMatch(/Format nomor WhatsApp tidak valid/i);
      }
    });

    it('should reject phone numbers with dashes or spaces in raw schema input', () => {
      const order = { ...baseValidOrder, customerPhone: '0812-3456-7890' };
      const result = createOrderSchema.safeParse(order);
      expect(result.success).toBe(false);
    });

    it('should reject phone number that is too short (< 10 total digits)', () => {
      const order = { ...baseValidOrder, customerPhone: '0812345' };
      const result = createOrderSchema.safeParse(order);
      expect(result.success).toBe(false);
    });

    it('should reject customer name shorter than 2 characters', () => {
      const order = { ...baseValidOrder, customerName: 'A' };
      const result = createOrderSchema.safeParse(order);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].message).toMatch(/minimal 2 karakter/i);
      }
    });

    it('should reject empty items array', () => {
      const order = { ...baseValidOrder, items: [] };
      const result = createOrderSchema.safeParse(order);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].message).toMatch(/Minimal pilih 1 layanan/i);
      }
    });

    it('should reject negative paidAmount', () => {
      const order = { ...baseValidOrder, paidAmount: -5000 };
      const result = createOrderSchema.safeParse(order);
      expect(result.success).toBe(false);
    });

    it('should reject unsupported payment method (e.g. CREDIT_CARD)', () => {
      const order = { ...baseValidOrder, paymentMethod: 'CREDIT_CARD' };
      const result = createOrderSchema.safeParse(order);
      expect(result.success).toBe(false);
    });
  });

  describe('updateOrderStatusSchema (Tier 1 & 2)', () => {
    const validStatuses = [
      'RECEIVED',
      'WASHING',
      'DRYING',
      'IRONING',
      'PACKED',
      'READY_TO_PICKUP',
      'COMPLETED',
      'VOID',
    ] as const;

    validStatuses.forEach((status) => {
      it(`should accept valid enum status: ${status}`, () => {
        const result = updateOrderStatusSchema.safeParse({ toStatus: status });
        expect(result.success).toBe(true);
      });
    });

    it('should reject invalid status name', () => {
      const result = updateOrderStatusSchema.safeParse({ toStatus: 'IN_PROGRESS' });
      expect(result.success).toBe(false);
    });

    it('should accept rackLocation when provided', () => {
      const result = updateOrderStatusSchema.safeParse({
        toStatus: 'READY_TO_PICKUP',
        rackLocation: 'Rak A-01',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.rackLocation).toBe('Rak A-01');
      }
    });

    it('should accept voidReason when provided', () => {
      const result = updateOrderStatusSchema.safeParse({
        toStatus: 'VOID',
        voidReason: 'Pelanggan membatalkan pesanan',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.voidReason).toBe('Pelanggan membatalkan pesanan');
      }
    });
  });
});
