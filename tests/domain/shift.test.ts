import { describe, it, expect } from 'vitest';
import { 
  calculateExpectedCash, 
  calculateShiftDifference,
  aggregateCashPayments
} from '../../src/domain/shift';

describe('Shift Reconciliation & Drawer Service (Tier 1, 2, 3)', () => {
  describe('calculateExpectedCash', () => {
    describe('Tier 1: Standard Cash Calculations (Happy Path)', () => {
      it('should calculate expected cash with start cash and cash collected without cash out', () => {
        // startCash: 100.000, cashCollected: 250.000, cashOut: 0
        const expected = calculateExpectedCash(100000, 250000, 0);
        expect(expected).toBe(350000);
      });

      it('should subtract operational cash out from drawer total', () => {
        // startCash: 100.000, cashCollected: 250.000, cashOut: 35.000 (beli deterjen)
        const expected = calculateExpectedCash(100000, 250000, 35000);
        expect(expected).toBe(315000);
      });

      it('should default cashOut to 0 when omitted', () => {
        const expected = calculateExpectedCash(50000, 120000);
        expect(expected).toBe(170000);
      });
    });

    describe('Tier 2: Boundary & Corner Cases', () => {
      it('should handle zero transactions during quiet shift', () => {
        const expected = calculateExpectedCash(100000, 0, 0);
        expect(expected).toBe(100000);
      });

      it('should throw or reject negative startCash', () => {
        expect(() => calculateExpectedCash(-50000, 100000, 0)).toThrow();
      });

      it('should throw or reject negative cashCollected', () => {
        expect(() => calculateExpectedCash(100000, -10000, 0)).toThrow();
      });

      it('should throw or reject negative cashOut', () => {
        expect(() => calculateExpectedCash(100000, 50000, -5000)).toThrow();
      });
    });
  });

  describe('calculateShiftDifference', () => {
    describe('Tier 1 & 2: Variance & Discrepancy Statuses', () => {
      it('should classify as BALANCED when actualCash equals expectedCash', () => {
        const result = calculateShiftDifference(315000, 315000);
        expect(result.difference).toBe(0);
        expect(result.status).toBe('BALANCED');
      });

      it('should classify as SURPLUS when physical cash exceeds expected cash', () => {
        // Kasir kelebihan uang Rp10.000 (misal pelanggan tidak ambil kembalian)
        const result = calculateShiftDifference(325000, 315000);
        expect(result.difference).toBe(10000);
        expect(result.status).toBe('SURPLUS');
      });

      it('should classify as SHORTAGE when physical cash is less than expected cash', () => {
        // Kasir tekor Rp5.000
        const result = calculateShiftDifference(310000, 315000);
        expect(result.difference).toBe(-5000);
        expect(result.status).toBe('SHORTAGE');
      });

      it('should handle zero actual cash with total shortage', () => {
        const result = calculateShiftDifference(0, 100000);
        expect(result.difference).toBe(-100000);
        expect(result.status).toBe('SHORTAGE');
      });
    });
  });

  describe('aggregateCashPayments (Tier 2 & 3: Non-Cash Isolation)', () => {
    it('should isolate non-cash payments (QRIS, TRANSFER) from physical drawer cash', () => {
      const payments = [
        { amount: 50000, paymentMethod: 'CASH' as const },
        { amount: 35000, paymentMethod: 'QRIS' as const },
        { amount: 20000, paymentMethod: 'CASH' as const },
        { amount: 150000, paymentMethod: 'TRANSFER' as const },
        { amount: 45000, paymentMethod: 'QRIS' as const },
      ];

      const aggregated = aggregateCashPayments(payments);

      // Only CASH payments go to cash drawer
      expect(aggregated.cashTotal).toBe(70000); // 50000 + 20000
      // QRIS and TRANSFER isolated
      expect(aggregated.qrisTotal).toBe(80000); // 35000 + 45000
      expect(aggregated.transferTotal).toBe(150000);
      expect(aggregated.nonCashTotal).toBe(230000);
    });

    it('should return 0 cashTotal when all payments are digital (QRIS / TRANSFER)', () => {
      const payments = [
        { amount: 75000, paymentMethod: 'QRIS' as const },
        { amount: 100000, paymentMethod: 'TRANSFER' as const },
      ];
      const aggregated = aggregateCashPayments(payments);
      expect(aggregated.cashTotal).toBe(0);
      expect(aggregated.nonCashTotal).toBe(175000);
    });

    it('should handle empty payments array cleanly', () => {
      const aggregated = aggregateCashPayments([]);
      expect(aggregated.cashTotal).toBe(0);
      expect(aggregated.nonCashTotal).toBe(0);
      expect(aggregated.qrisTotal).toBe(0);
      expect(aggregated.transferTotal).toBe(0);
    });
  });
});
