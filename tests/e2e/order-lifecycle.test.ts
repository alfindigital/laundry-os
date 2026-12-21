import { describe, it, expect } from 'vitest';
import { LaundryStateMachine } from '../../src/domain/state-machine';
import { calculateLineItemTotal, calculateOrderTotals } from '../../src/domain/pricing';
import { 
  calculateExpectedCash, 
  calculateShiftDifference, 
  aggregateCashPayments 
} from '../../src/domain/shift';
import { 
  buildDepositReceiptMessage, 
  buildReadyForPickupMessage, 
  buildWhatsAppIntentUrl 
} from '../../src/adapters/whatsapp';
import { generateEscPos58mmReceipt } from '../../src/adapters/escpos';

describe('Tier 4 E2E: Complete UMKM Operational Lifecycle', () => {
  it('should execute full operational flow: Open Shift -> Order Entry -> Production -> Pickup -> Close Shift', () => {
    // -------------------------------------------------------------
    // Phase 1: Cashier Opens Shift
    // -------------------------------------------------------------
    const cashierId = 'user-cashier-001';
    const operatorId = 'user-operator-001';
    const startCash = 100000; // Modal awal kasir Rp100.000

    const shift = {
      id: 'shift-001',
      cashierId,
      openedAt: new Date().toISOString(),
      startCash,
      status: 'OPEN',
    };
    expect(shift.status).toBe('OPEN');
    expect(shift.startCash).toBe(100000);

    // -------------------------------------------------------------
    // Phase 2: Rapid Order Entry with Minimum Kg Threshold
    // -------------------------------------------------------------
    const outlet = {
      id: 'outlet-001',
      name: 'Laundry Contoh',
      address: 'Jl. Contoh No. 12, Kota Contoh',
      phone: '0812-3456-7890',
      receiptFooter: 'Cucian Bersih, Hidup Berkah!',
    };

    // Item 1: 1.85 kg Cuci Komplit (minimum 3.0 kg threshold applied!)
    const item1 = calculateLineItemTotal(1.85, 7000, 3.0);
    expect(item1.measuredQuantity).toBe(1.85);
    expect(item1.billableQuantity).toBe(3.0);
    expect(item1.isMinimumApplied).toBe(true);
    expect(item1.totalPrice).toBe(21000);

    // Item 2: 1 pcs Bedcover Sedang
    const item2 = calculateLineItemTotal(1, 25000, 1.0);
    expect(item2.totalPrice).toBe(25000);
    expect(item2.isMinimumApplied).toBe(false);

    // Order Totals
    const orderTotals = calculateOrderTotals(
      [{ totalPrice: item1.totalPrice }, { totalPrice: item2.totalPrice }],
      0
    );
    expect(orderTotals.subtotal).toBe(46000);
    expect(orderTotals.grandTotal).toBe(46000);

    // Customer deposits partial cash Rp25.000
    const depositCash = 25000;
    const order = {
      id: 'order-e2e-001',
      invoiceNumber: 'INV-260905-999',
      customerName: 'Budi Santoso',
      customerPhone: '081234567890',
      laundryStatus: 'RECEIVED' as const,
      paymentStatus: 'UNPAID' as const,
      subtotal: orderTotals.subtotal,
      discount: 0,
      grandTotal: orderTotals.grandTotal,
      paidAmount: depositCash,
      items: [
        {
          serviceName: 'Cuci Komplit Reguler',
          quantity: item1.measuredQuantity,
          unitType: 'KG',
          unitPrice: item1.unitPrice,
          totalPrice: item1.totalPrice,
        },
        {
          serviceName: 'Bedcover Sedang',
          quantity: item2.measuredQuantity,
          unitType: 'PCS',
          unitPrice: item2.unitPrice,
          totalPrice: item2.totalPrice,
        },
      ],
      createdAt: '05/09/2026 09:00',
      estimateCompletionAt: '06/09/2026 17:00',
      rackLocation: undefined as string | undefined,
    };

    // Build Deposit Receipt WhatsApp Message (Template A)
    const depositMsg = buildDepositReceiptMessage(order, outlet, 'https://laundry.app');
    expect(depositMsg).toContain('INV-260905-999');
    expect(depositMsg).toContain('Rp46000');
    expect(depositMsg).toContain('Budi Santoso');
    
    const waDepositUrl = buildWhatsAppIntentUrl(order.customerPhone, depositMsg);
    expect(waDepositUrl).toContain('https://wa.me/6281234567890?text=');

    // -------------------------------------------------------------
    // Phase 3: Production Pipeline Through 7-Step State Machine
    // -------------------------------------------------------------
    const stateMachine = new LaundryStateMachine();

    // RECEIVED -> WASHING
    let transitionRes = stateMachine.transition({
      orderId: order.id,
      fromStatus: order.laundryStatus,
      toStatus: 'WASHING',
      userId: operatorId,
      userRole: 'OPERATOR',
    });
    expect(transitionRes.success).toBe(true);
    order.laundryStatus = transitionRes.order.laundryStatus;

    // WASHING -> DRYING
    transitionRes = stateMachine.transition({
      orderId: order.id,
      fromStatus: order.laundryStatus,
      toStatus: 'DRYING',
      userId: operatorId,
      userRole: 'OPERATOR',
    });
    expect(transitionRes.success).toBe(true);
    order.laundryStatus = transitionRes.order.laundryStatus;

    // DRYING -> IRONING
    transitionRes = stateMachine.transition({
      orderId: order.id,
      fromStatus: order.laundryStatus,
      toStatus: 'IRONING',
      userId: operatorId,
      userRole: 'OPERATOR',
    });
    expect(transitionRes.success).toBe(true);
    order.laundryStatus = transitionRes.order.laundryStatus;

    // IRONING -> PACKED
    transitionRes = stateMachine.transition({
      orderId: order.id,
      fromStatus: order.laundryStatus,
      toStatus: 'PACKED',
      userId: operatorId,
      userRole: 'OPERATOR',
    });
    expect(transitionRes.success).toBe(true);
    order.laundryStatus = transitionRes.order.laundryStatus;

    // Guard: PACKED -> READY_TO_PICKUP without rack fails
    expect(() => {
      stateMachine.transition({
        orderId: order.id,
        fromStatus: order.laundryStatus,
        toStatus: 'READY_TO_PICKUP',
        userId: operatorId,
        userRole: 'OPERATOR',
      });
    }).toThrow();

    // PACKED -> READY_TO_PICKUP with rack succeeds
    transitionRes = stateMachine.transition({
      orderId: order.id,
      fromStatus: order.laundryStatus,
      toStatus: 'READY_TO_PICKUP',
      userId: operatorId,
      userRole: 'OPERATOR',
      rackLocation: 'Rak C-02',
    });
    expect(transitionRes.success).toBe(true);
    order.laundryStatus = transitionRes.order.laundryStatus;
    order.rackLocation = transitionRes.order.rackLocation;
    expect(order.rackLocation).toBe('Rak C-02');

    // Build Ready for Pickup WhatsApp Message (Template B)
    const pickupMsg = buildReadyForPickupMessage(order, outlet);
    expect(pickupMsg).toContain('Rak C-02');
    expect(pickupMsg).toContain('INV-260905-999');

    // -------------------------------------------------------------
    // Phase 4: Customer Pickup & Remaining Settlement
    // -------------------------------------------------------------
    const settlementCash = 21000; // Remaining Rp21.000 paid
    order.paidAmount += settlementCash;
    order.paymentStatus = 'PAID';

    transitionRes = stateMachine.transition({
      orderId: order.id,
      fromStatus: order.laundryStatus,
      toStatus: 'COMPLETED',
      userId: cashierId,
      userRole: 'CASHIER',
    });
    expect(transitionRes.success).toBe(true);
    order.laundryStatus = transitionRes.order.laundryStatus;
    expect(order.laundryStatus).toBe('COMPLETED');

    // Generate ESC/POS 58mm Thermal Print Bytes
    const printPayload = generateEscPos58mmReceipt({
      ...order,
      cashierName: 'Dimas Kasir',
      changeAmount: 0,
      paymentMethod: 'CASH',
    }, outlet);
    expect(printPayload.length).toBeGreaterThan(50);

    // -------------------------------------------------------------
    // Phase 5: Cashier Shift Closure & Discrepancy Reconciliation
    // -------------------------------------------------------------
    // Operational cash out during shift (e.g. Rp15.000 for detergent)
    const operationalCashOut = 15000;

    // Shift payments log
    const allShiftPayments = [
      { amount: depositCash, paymentMethod: 'CASH' as const },
      { amount: 50000, paymentMethod: 'QRIS' as const }, // Separate customer QRIS
      { amount: settlementCash, paymentMethod: 'CASH' as const },
    ];

    const aggregated = aggregateCashPayments(allShiftPayments);
    expect(aggregated.cashTotal).toBe(46000); // 25000 + 21000
    expect(aggregated.nonCashTotal).toBe(50000); // QRIS isolated

    // Expected Drawer Cash: 100.000 (start) + 46.000 (cash) - 15.000 (out) = 131.000
    const expectedCash = calculateExpectedCash(startCash, aggregated.cashTotal, operationalCashOut);
    expect(expectedCash).toBe(131000);

    // Physical cash count: cashier discovers Rp128.000 in drawer (Rp3.000 shortage)
    const actualCashCounted = 128000;
    const reconciliation = calculateShiftDifference(actualCashCounted, expectedCash);

    expect(reconciliation.difference).toBe(-3000);
    expect(reconciliation.status).toBe('SHORTAGE');
  });
});
