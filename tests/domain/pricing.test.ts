import { describe, it, expect } from 'vitest';
import { 
  calculateLineItemTotal, 
  calculateOrderTotals 
} from '../../src/domain/pricing';

describe('Pricing & Decimal Weighing Service (Tier 1, 2, 3)', () => {
  describe('calculateLineItemTotal', () => {
    describe('Tier 1: Standard Weighing & Multipliers (Happy Path)', () => {
      it('should calculate standard decimal weight exceeding default minUnit (1.0 kg)', () => {
        const result = calculateLineItemTotal(2.45, 7000, 1.0);
        expect(result.measuredQuantity).toBe(2.45);
        expect(result.billableQuantity).toBe(2.45);
        expect(result.unitPrice).toBe(7000);
        // 2.45 * 7000 = 17150
        expect(result.totalPrice).toBe(17150);
        expect(result.isMinimumApplied).toBe(false);
      });

      it('should calculate integer piece (PCS) items accurately', () => {
        const result = calculateLineItemTotal(3, 25000, 1.0);
        expect(result.measuredQuantity).toBe(3);
        expect(result.billableQuantity).toBe(3);
        expect(result.totalPrice).toBe(75000);
        expect(result.isMinimumApplied).toBe(false);
      });

      it('should use 1.0 as default minUnit when omitted', () => {
        const result = calculateLineItemTotal(5.5, 8000);
        expect(result.billableQuantity).toBe(5.5);
        expect(result.totalPrice).toBe(44000);
        expect(result.isMinimumApplied).toBe(false);
      });
    });

    describe('Tier 2: Minimum Unit Thresholds & Boundary Conditions', () => {
      it('should apply minimum order threshold when weight is below minUnit (e.g. 1.5 kg with 3.0 kg min)', () => {
        const result = calculateLineItemTotal(1.5, 7000, 3.0);
        expect(result.measuredQuantity).toBe(1.5);
        expect(result.billableQuantity).toBe(3.0);
        // 3.0 * 7000 = 21000
        expect(result.totalPrice).toBe(21000);
        expect(result.isMinimumApplied).toBe(true);
      });

      it('should NOT flag minimum applied when measured weight equals minUnit exactly (boundary)', () => {
        const result = calculateLineItemTotal(3.0, 7000, 3.0);
        expect(result.measuredQuantity).toBe(3.0);
        expect(result.billableQuantity).toBe(3.0);
        expect(result.totalPrice).toBe(21000);
        expect(result.isMinimumApplied).toBe(false);
      });

      it('should NOT flag minimum applied when measured weight exceeds minUnit (e.g. 3.01 kg with 3.0 kg min)', () => {
        const result = calculateLineItemTotal(3.01, 7000, 3.0);
        expect(result.measuredQuantity).toBe(3.01);
        expect(result.billableQuantity).toBe(3.01);
        expect(result.totalPrice).toBe(Math.round(3.01 * 7000));
        expect(result.isMinimumApplied).toBe(false);
      });

      it('should enforce minUnit on tiny decimal quantities (e.g. 0.25 kg with 3.0 kg min)', () => {
        const result = calculateLineItemTotal(0.25, 7000, 3.0);
        expect(result.billableQuantity).toBe(3.0);
        expect(result.totalPrice).toBe(21000);
        expect(result.isMinimumApplied).toBe(true);
      });

      it('should round total price to integer Rupiah without fractional cents', () => {
        // 2.33 * 7000 = 16310
        const result = calculateLineItemTotal(2.33, 7000, 1.0);
        expect(Number.isInteger(result.totalPrice)).toBe(true);
        expect(result.totalPrice).toBe(16310);
      });

      it('should throw or handle zero/negative quantity gracefully', () => {
        expect(() => calculateLineItemTotal(-1, 7000, 1.0)).toThrow();
        expect(() => calculateLineItemTotal(0, 7000, 1.0)).toThrow();
      });
    });
  });

  describe('calculateOrderTotals', () => {
    describe('Tier 1: Subtotal and Grand Total (Happy Path)', () => {
      it('should sum multiple line items into subtotal and grandTotal without discount', () => {
        const items = [
          { totalPrice: 21000 },
          { totalPrice: 35000 },
          { totalPrice: 15000 },
        ];
        const result = calculateOrderTotals(items, 0);
        expect(result.subtotal).toBe(71000);
        expect(result.discount).toBe(0);
        expect(result.grandTotal).toBe(71000);
      });

      it('should apply discount correctly when discount < subtotal', () => {
        const items = [
          { totalPrice: 50000 },
        ];
        const result = calculateOrderTotals(items, 10000);
        expect(result.subtotal).toBe(50000);
        expect(result.discount).toBe(10000);
        expect(result.grandTotal).toBe(40000);
      });
    });

    describe('Tier 2 & 3: Discount Capping & Mixed Baskets', () => {
      it('should cap grandTotal at 0 when discount exceeds subtotal', () => {
        const items = [{ totalPrice: 25000 }];
        const result = calculateOrderTotals(items, 30000);
        expect(result.subtotal).toBe(25000);
        expect(result.grandTotal).toBe(0);
      });

      it('should handle empty items array with 0 subtotal and 0 grandTotal', () => {
        const result = calculateOrderTotals([], 5000);
        expect(result.subtotal).toBe(0);
        expect(result.grandTotal).toBe(0);
      });

      it('should accurately calculate mixed basket: kiloan under min + kiloan normal + satuan item', () => {
        // Item 1: 1.8 kg Cuci Komplit (min 3.0 kg) @ 8.000 = 24.000
        const item1 = calculateLineItemTotal(1.8, 8000, 3.0);
        // Item 2: 4.5 kg Cuci Reguler (min 1.0 kg) @ 6.000 = 27.000
        const item2 = calculateLineItemTotal(4.5, 6000, 1.0);
        // Item 3: 2 pcs Bedcover @ 30.000 = 60.000
        const item3 = calculateLineItemTotal(2, 30000, 1.0);

        const items = [
          { totalPrice: item1.totalPrice },
          { totalPrice: item2.totalPrice },
          { totalPrice: item3.totalPrice },
        ];
        // subtotal = 24000 + 27000 + 60000 = 111000
        // discount = 11000
        // grandTotal = 100000
        const orderTotals = calculateOrderTotals(items, 11000);

        expect(orderTotals.subtotal).toBe(111000);
        expect(orderTotals.discount).toBe(11000);
        expect(orderTotals.grandTotal).toBe(100000);
      });
    });
  });
});
