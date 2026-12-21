import { describe, it, expect } from 'vitest';
import { serializePublicTrackingData } from '../../src/services/public.service';

describe('Tier 3 & 4: Public Tracking Page & Data Sanitization', () => {
  const rawOrder = {
    id: '018f3a2c-4b5d-7a8e-9f0a-1b2c3d4e5f99',
    invoiceNumber: 'INV-260905-088',
    customer: {
      id: 'cust-01',
      name: 'Raditya Dika',
      phone: '081234567890',
      address: 'Jl. Kemang Timur No. 10',
    },
    outlet: {
      id: 'outlet-01',
      name: 'Laundry Contoh',
      phone: '081198765432',
      address: 'Jl. Contoh No. 12, Kota Contoh',
    },
    createdById: 'user-secret-internal-id',
    internalCost: 12000,
    staffNotes: 'Pelanggan rewel, harap hati-hati',
    deletedAt: null,
    laundryStatus: 'WASHING' as const,
    paymentStatus: 'PAID' as const,
    rackLocation: 'Rak Temp A-1',
    subtotal: 35000,
    discount: 5000,
    grandTotal: 30000,
    paidAmount: 30000,
    createdAt: '2026-09-05T08:00:00.000Z',
    estimateCompletionAt: '2026-09-06T18:00:00.000Z',
    items: [
      {
        id: 'item-01',
        serviceName: 'Cuci Komplit Reguler',
        quantity: 5.0,
        unitType: 'KG',
        totalPrice: 35000,
      },
    ],
  };

  it('should sanitize and strip all internal staff notes and credentials from public view', () => {
    const publicData = serializePublicTrackingData(rawOrder);

    // Public identifiers available
    expect(publicData.invoiceNumber).toBe('INV-260905-088');
    expect(publicData.outletName).toBe('Laundry Contoh');

    // Customer name safe/sanitized
    expect(publicData.customerName).toBe('Raditya Dika');

    // Phone number should be partially masked for public unauthenticated access
    expect(publicData.maskedPhone).toMatch(/^0812\*{3,6}7890$/);

    // CRITICAL SECURITY: Internal sensitive fields MUST NOT be present
    expect((publicData as any).internalCost).toBeUndefined();
    expect((publicData as any).staffNotes).toBeUndefined();
    expect((publicData as any).createdById).toBeUndefined();
    expect((publicData as any).deletedAt).toBeUndefined();
  });

  it('should calculate accurate progress stage index for UI stepper', () => {
    // 7 Steps: 0: RECEIVED, 1: WASHING, 2: DRYING, 3: IRONING, 4: PACKED, 5: READY_TO_PICKUP, 6: COMPLETED
    const washingOrder = serializePublicTrackingData({
      ...rawOrder,
      laundryStatus: 'WASHING',
    });
    expect(washingOrder.currentStepIndex).toBe(1);
    expect(washingOrder.statusText).toBe('Sedang Dicuci');

    const readyOrder = serializePublicTrackingData({
      ...rawOrder,
      laundryStatus: 'READY_TO_PICKUP',
    });
    expect(readyOrder.currentStepIndex).toBe(5);
    expect(readyOrder.statusText).toBe('Siap Diambil');
  });

  it('should only expose rackLocation when status is READY_TO_PICKUP or COMPLETED', () => {
    // While in WASHING, rackLocation must be hidden or null
    const washingOrder = serializePublicTrackingData({
      ...rawOrder,
      laundryStatus: 'WASHING',
      rackLocation: 'Rak Temp A-1',
    });
    expect(washingOrder.rackLocation).toBeNull();

    // When READY_TO_PICKUP, rackLocation is shown to customer
    const readyOrder = serializePublicTrackingData({
      ...rawOrder,
      laundryStatus: 'READY_TO_PICKUP',
      rackLocation: 'Rak B-02',
    });
    expect(readyOrder.rackLocation).toBe('Rak B-02');
  });

  it('should display correct payment badge and remaining unpaid balance', () => {
    const unpaidOrder = serializePublicTrackingData({
      ...rawOrder,
      paymentStatus: 'UNPAID',
      paidAmount: 10000,
      grandTotal: 30000,
    });
    expect(unpaidOrder.paymentStatusText).toBe('BELUM LUNAS');
    expect(unpaidOrder.remainingBalance).toBe(20000);
    expect(unpaidOrder.isPaid).toBe(false);

    const paidOrder = serializePublicTrackingData({
      ...rawOrder,
      paymentStatus: 'PAID',
      paidAmount: 30000,
      grandTotal: 30000,
    });
    expect(paidOrder.paymentStatusText).toBe('LUNAS');
    expect(paidOrder.remainingBalance).toBe(0);
    expect(paidOrder.isPaid).toBe(true);
  });
});
