/**
 * Public Customer Tracking Service & Data Sanitization
 */

export interface PublicTrackingData {
  invoiceNumber: string;
  outletName: string;
  outletPhone?: string;
  outletAddress?: string;
  customerName: string;
  maskedPhone: string;
  laundryStatus: string;
  statusText: string;
  currentStepIndex: number;
  rackLocation: string | null;
  paymentStatus: string;
  paymentStatusText: string;
  isPaid: boolean;
  subtotal: number;
  discount: number;
  grandTotal: number;
  paidAmount: number;
  remainingBalance: number;
  createdAt: string;
  estimateCompletionAt: string;
  items: Array<{
    id?: string;
    serviceName: string;
    quantity: number;
    unitType: string;
    totalPrice: number;
  }>;
}

const STEP_MAPPING: Record<string, { index: number; text: string }> = {
  RECEIVED: { index: 0, text: 'Diterima' },
  WASHING: { index: 1, text: 'Sedang Dicuci' },
  DRYING: { index: 2, text: 'Sedang Dikeringkan' },
  IRONING: { index: 3, text: 'Sedang Disetrika' },
  PACKED: { index: 4, text: 'Sedang Dipacking' },
  READY_TO_PICKUP: { index: 5, text: 'Siap Diambil' },
  COMPLETED: { index: 6, text: 'Selesai' },
  VOID: { index: -1, text: 'Dibatalkan' },
};

function maskPhoneNumber(phone?: string): string {
  if (!phone) return '-';
  const clean = phone.replace(/[\s\-\+]/g, '');
  if (clean.length < 8) return '****';

  const prefix = clean.slice(0, 4);
  const suffix = clean.slice(-4);
  const maskLen = Math.min(6, Math.max(3, clean.length - 8));
  return `${prefix}${'*'.repeat(maskLen)}${suffix}`;
}

export function serializePublicTrackingData(rawOrder: any): PublicTrackingData {
  const statusInfo = STEP_MAPPING[rawOrder.laundryStatus] || { index: 0, text: rawOrder.laundryStatus };

  const isReadyOrCompleted =
    rawOrder.laundryStatus === 'READY_TO_PICKUP' || rawOrder.laundryStatus === 'COMPLETED';

  const isPaid = rawOrder.paymentStatus === 'PAID';
  const grandTotal = rawOrder.grandTotal ?? 0;
  const paidAmount = rawOrder.paidAmount ?? 0;
  const remainingBalance = Math.max(0, grandTotal - paidAmount);

  return {
    invoiceNumber: rawOrder.invoiceNumber,
    outletName: rawOrder.outlet?.name || '',
    outletPhone: rawOrder.outlet?.phone,
    outletAddress: rawOrder.outlet?.address,
    customerName: rawOrder.customer?.name || rawOrder.customerName || '',
    maskedPhone: maskPhoneNumber(rawOrder.customer?.phone || rawOrder.customerPhone),
    laundryStatus: rawOrder.laundryStatus,
    statusText: statusInfo.text,
    currentStepIndex: statusInfo.index,
    rackLocation: isReadyOrCompleted ? (rawOrder.rackLocation || null) : null,
    paymentStatus: rawOrder.paymentStatus,
    paymentStatusText: isPaid ? 'LUNAS' : 'BELUM LUNAS',
    isPaid,
    subtotal: rawOrder.subtotal ?? 0,
    discount: rawOrder.discount ?? 0,
    grandTotal,
    paidAmount,
    remainingBalance,
    createdAt: rawOrder.createdAt,
    estimateCompletionAt: rawOrder.estimateCompletionAt,
    items: (rawOrder.items || []).map((item: any) => ({
      id: item.id,
      serviceName: item.serviceName || item.name || '',
      quantity: item.quantity,
      unitType: item.unitType || 'KG',
      totalPrice: item.totalPrice,
    })),
  };
}
