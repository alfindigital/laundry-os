/**
 * Shift Reconciliation & Drawer Domain Logic
 */

export interface ShiftDifferenceResult {
  difference: number;
  status: 'BALANCED' | 'SURPLUS' | 'SHORTAGE';
}

export interface CashPaymentAggregation {
  cashTotal: number;
  qrisTotal: number;
  transferTotal: number;
  nonCashTotal: number;
}

export function calculateExpectedCash(
  startCash: number,
  cashCollected: number,
  cashOut: number = 0
): number {
  if (startCash < 0) {
    throw new Error('Start cash cannot be negative');
  }
  if (cashCollected < 0) {
    throw new Error('Cash collected cannot be negative');
  }
  if (cashOut < 0) {
    throw new Error('Cash out cannot be negative');
  }

  return startCash + cashCollected - cashOut;
}

export function calculateShiftDifference(
  actualCash: number,
  expectedCash: number
): ShiftDifferenceResult {
  const difference = actualCash - expectedCash;

  let status: 'BALANCED' | 'SURPLUS' | 'SHORTAGE';
  if (difference === 0) {
    status = 'BALANCED';
  } else if (difference > 0) {
    status = 'SURPLUS';
  } else {
    status = 'SHORTAGE';
  }

  return {
    difference,
    status,
  };
}

export function aggregateCashPayments(
  payments: Array<{ amount: number; paymentMethod: 'CASH' | 'QRIS' | 'TRANSFER' }>
): CashPaymentAggregation {
  let cashTotal = 0;
  let qrisTotal = 0;
  let transferTotal = 0;

  for (const p of payments) {
    if (p.paymentMethod === 'CASH') {
      cashTotal += p.amount;
    } else if (p.paymentMethod === 'QRIS') {
      qrisTotal += p.amount;
    } else if (p.paymentMethod === 'TRANSFER') {
      transferTotal += p.amount;
    }
  }

  return {
    cashTotal,
    qrisTotal,
    transferTotal,
    nonCashTotal: qrisTotal + transferTotal,
  };
}

/**
 * Returns true if the payment method is non-cash (QRIS or TRANSFER).
 * QRIS and TRANSFER payments are strictly excluded from drawer cash reconciliation.
 */
export function isNonCashPayment(method: string): boolean {
  return method === 'QRIS' || method === 'TRANSFER';
}

/**
 * Returns true if the payment method is cash.
 */
export function isCashPayment(method: string): boolean {
  return method === 'CASH';
}

/**
 * Domain error classes for Shift Management
 */
export class ShiftDomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ShiftDomainError';
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class ShiftAlreadyOpenError extends ShiftDomainError {
  constructor(message: string = 'Kasir atau outlet sudah memiliki shift yang masih aktif') {
    super(message);
    this.name = 'ShiftAlreadyOpenError';
  }
}

export class ShiftAlreadyClosedError extends ShiftDomainError {
  constructor(message: string = 'Shift kasir sudah ditutup') {
    super(message);
    this.name = 'ShiftAlreadyClosedError';
  }
}

export class ShiftNotFoundError extends ShiftDomainError {
  constructor(message: string = 'Shift tidak ditemukan') {
    super(message);
    this.name = 'ShiftNotFoundError';
  }
}

