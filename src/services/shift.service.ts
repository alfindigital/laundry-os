import { eq, and, isNull, desc, gte, lte, or } from 'drizzle-orm';
import { db as defaultDb, generateId } from '../db/index';
import {
  cashShifts,
  payments,
  type CashShift,
  type Payment,
} from '../db/schema';
import {
  calculateExpectedCash,
  calculateShiftDifference,
  aggregateCashPayments,
  ShiftAlreadyOpenError,
  ShiftAlreadyClosedError,
  ShiftNotFoundError,
  type CashPaymentAggregation,
} from '../domain/shift';

export type DbType = typeof defaultDb;

export interface OpenShiftInput {
  outletId: string;
  cashierId: string;
  startCash: number;
  notes?: string | null;
  openedAt?: number | string | Date;
  returnExistingIfExists?: boolean;
}

export interface GetCurrentOpenShiftInput {
  outletId?: string;
  cashierId?: string;
}

export interface CurrentOpenShiftResult extends CashShift {
  shift: CashShift;
  cashCollected: number;
  cashTotal: number;
  qrisTotal: number;
  transferTotal: number;
  nonCashTotal: number;
  currentExpectedCash: number;
  payments: Payment[];
  aggregation: CashPaymentAggregation;
}

export interface CloseShiftInput {
  shiftId: string;
  actualCash: number;
  notes?: string | null;
  cashOut?: number;
}

export interface ShiftSummarySnapshot {
  startCash: number;
  cashCollected: number;
  cashOut: number;
  expectedCash: number;
  actualCash: number;
  difference: number;
  status: 'BALANCED' | 'SURPLUS' | 'SHORTAGE';
}

export interface CloseShiftResult extends CashShift {
  shift: CashShift;
  cashCollected: number;
  cashTotal: number;
  qrisTotal: number;
  transferTotal: number;
  nonCashTotal: number;
  cashOut: number;
  status: 'BALANCED' | 'SURPLUS' | 'SHORTAGE';
  payments: Payment[];
  summary: ShiftSummarySnapshot;
}

export interface ShiftSummaryResult {
  shift: CashShift;
  shiftId: string;
  outletId: string;
  cashierId: string;
  openedAt: number;
  closedAt: number | null;
  startCash: number;
  cashCollected: number;
  cashTotal: number;
  qrisTotal: number;
  transferTotal: number;
  nonCashTotal: number;
  cashOut: number;
  expectedCash: number;
  actualCash: number | null;
  difference: number | null;
  status: 'BALANCED' | 'SURPLUS' | 'SHORTAGE' | 'OPEN';
  isBalanced: boolean | null;
  hasDiscrepancy: boolean | null;
  notes: string | null;
  payments: Payment[];
  aggregation: CashPaymentAggregation;
  summary: {
    startCash: number;
    cashCollected: number;
    cashOut: number;
    expectedCash: number;
    actualCash: number | null;
    difference: number | null;
    status: 'BALANCED' | 'SURPLUS' | 'SHORTAGE' | 'OPEN';
  };
}


/**
 * Opens a new cashier shift after checking if the cashier or outlet has an active open shift.
 */
export async function openShift(
  outletIdOrInput: string | OpenShiftInput,
  cashierIdOrDb?: string | DbType,
  startCashParam?: number,
  notesParam?: string | null,
  databaseParam?: DbType
): Promise<CashShift> {
  let outletId: string;
  let cashierId: string;
  let startCash: number;
  let notes: string | null = null;
  let openedAt: number | string | Date | undefined;
  let returnExistingIfExists = false;
  let database: DbType = defaultDb;

  if (typeof outletIdOrInput === 'object') {
    outletId = outletIdOrInput.outletId;
    cashierId = outletIdOrInput.cashierId;
    startCash = outletIdOrInput.startCash;
    notes = outletIdOrInput.notes ?? null;
    openedAt = outletIdOrInput.openedAt;
    returnExistingIfExists = outletIdOrInput.returnExistingIfExists ?? false;
    database = (cashierIdOrDb as DbType) ?? defaultDb;
  } else {
    outletId = outletIdOrInput;
    cashierId = cashierIdOrDb as string;
    startCash = startCashParam ?? 0;
    notes = notesParam ?? null;
    database = databaseParam ?? defaultDb;
  }

  if (startCash < 0) {
    throw new Error('Start cash cannot be negative');
  }

  // Check if cashier or outlet already has an open shift (closedAt is null)
  const existingShift = database
    .select()
    .from(cashShifts)
    .where(
      and(
        isNull(cashShifts.closedAt),
        or(
          eq(cashShifts.cashierId, cashierId),
          eq(cashShifts.outletId, outletId)
        )
      )
    )
    .limit(1)
    .all()[0];

  if (existingShift) {
    if (returnExistingIfExists) {
      return existingShift;
    }
    throw new ShiftAlreadyOpenError(
      `Shift kasir masih aktif untuk kasir '${cashierId}' atau outlet '${outletId}'. Tutup shift terlebih dahulu.`
    );
  }

  const shiftId = generateId();
  const openedAtTimestamp = openedAt != null
    ? (typeof openedAt === 'number' ? openedAt : new Date(openedAt).getTime())
    : Date.now();

  database
    .insert(cashShifts)
    .values({
      id: shiftId,
      outletId,
      cashierId,
      openedAt: openedAtTimestamp,
      closedAt: null,
      startCash,
      expectedCash: null,
      actualCash: null,
      difference: null,
      notes,
    })
    .run();

  const createdShift = database
    .select()
    .from(cashShifts)
    .where(eq(cashShifts.id, shiftId))
    .limit(1)
    .all()[0];

  return createdShift;
}

/**
 * Fetches active shift and aggregates cash payments and non-cash payments made since shift opened.
 */
export async function getCurrentOpenShift(
  outletIdOrInput?: string | GetCurrentOpenShiftInput,
  cashierIdOrDb?: string | DbType,
  databaseParam?: DbType
): Promise<CurrentOpenShiftResult | null> {
  let outletId: string | undefined;
  let cashierId: string | undefined;
  let database: DbType = defaultDb;

  if (typeof outletIdOrInput === 'object') {
    outletId = outletIdOrInput.outletId;
    cashierId = outletIdOrInput.cashierId;
    database = (cashierIdOrDb as DbType) ?? defaultDb;
  } else {
    outletId = outletIdOrInput;
    if (typeof cashierIdOrDb === 'string') {
      cashierId = cashierIdOrDb;
      database = databaseParam ?? defaultDb;
    } else if (cashierIdOrDb) {
      database = cashierIdOrDb;
    }
  }

  const conditions = [isNull(cashShifts.closedAt)];
  if (cashierId) {
    conditions.push(eq(cashShifts.cashierId, cashierId));
  }
  if (outletId) {
    conditions.push(eq(cashShifts.outletId, outletId));
  }

  const activeShift = database
    .select()
    .from(cashShifts)
    .where(and(...conditions))
    .orderBy(desc(cashShifts.openedAt))
    .limit(1)
    .all()[0];

  if (!activeShift) {
    return null;
  }

  // Aggregate payments during open shift window
  const shiftPayments = database
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.cashierId, activeShift.cashierId),
        gte(payments.paidAt, activeShift.openedAt)
      )
    )
    .all();


  const aggregation = aggregateCashPayments(
    shiftPayments.map((p) => ({
      amount: p.amount,
      paymentMethod: p.paymentMethod as 'CASH' | 'QRIS' | 'TRANSFER',
    }))
  );

  const currentExpectedCash = calculateExpectedCash(
    activeShift.startCash,
    aggregation.cashTotal,
    0
  );

  return {
    ...activeShift,
    shift: activeShift,
    cashCollected: aggregation.cashTotal,
    cashTotal: aggregation.cashTotal,
    qrisTotal: aggregation.qrisTotal,
    transferTotal: aggregation.transferTotal,
    nonCashTotal: aggregation.nonCashTotal,
    currentExpectedCash,
    expectedCash: currentExpectedCash,
    payments: shiftPayments,
    aggregation,
  };
}

/**
 * Closes an active cashier shift and reconciles physical drawer cash with expected system cash
 * inside an atomic SQLite transaction.
 */
export async function closeShift(
  shiftIdOrInput: string | CloseShiftInput,
  actualCashOrDb?: number | DbType,
  notesParam?: string | null,
  cashOutParam?: number,
  databaseParam?: DbType
): Promise<CloseShiftResult> {
  let shiftId: string;
  let actualCash: number;
  let notes: string | null = null;
  let cashOut: number = 0;
  let database: DbType = defaultDb;

  if (typeof shiftIdOrInput === 'object') {
    shiftId = shiftIdOrInput.shiftId;
    actualCash = shiftIdOrInput.actualCash;
    notes = shiftIdOrInput.notes ?? null;
    cashOut = shiftIdOrInput.cashOut ?? 0;
    database = (actualCashOrDb as DbType) ?? defaultDb;
  } else {
    shiftId = shiftIdOrInput;
    actualCash = typeof actualCashOrDb === 'number' ? actualCashOrDb : 0;
    notes = notesParam ?? null;
    cashOut = cashOutParam ?? 0;
    database = databaseParam ?? defaultDb;
  }

  if (actualCash < 0) {
    throw new Error('Actual cash cannot be negative');
  }
  if (cashOut < 0) {
    throw new Error('Cash out cannot be negative');
  }

  // Fetch shift first
  const existing = database
    .select()
    .from(cashShifts)
    .where(eq(cashShifts.id, shiftId))
    .limit(1)
    .all()[0];

  if (!existing) {
    throw new ShiftNotFoundError(`Shift dengan ID '${shiftId}' tidak ditemukan`);
  }

  if (existing.closedAt !== null) {
    throw new ShiftAlreadyClosedError(`Shift kasir '${shiftId}' sudah ditutup sebelumnya`);
  }

  const closeTimestamp = Date.now();

  // Aggregate payments during shift window
  const shiftPayments = database
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.cashierId, existing.cashierId),
        gte(payments.paidAt, existing.openedAt),
        lte(payments.paidAt, closeTimestamp)
      )
    )
    .all();

  const aggregation = aggregateCashPayments(
    shiftPayments.map((p) => ({
      amount: p.amount,
      paymentMethod: p.paymentMethod as 'CASH' | 'QRIS' | 'TRANSFER',
    }))
  );

  const expectedCash = calculateExpectedCash(
    existing.startCash,
    aggregation.cashTotal,
    cashOut
  );

  const { difference, status } = calculateShiftDifference(actualCash, expectedCash);

  const finalNotes = notes ?? `Tutup Shift: ${status} (Selisih: Rp${difference})`;

  // Execute atomic SQLite transaction
  const updatedShift = database.transaction((tx) => {
    // Re-verify shift state inside transaction to prevent race conditions
    const locked = tx
      .select()
      .from(cashShifts)
      .where(eq(cashShifts.id, shiftId))
      .limit(1)
      .all()[0];

    if (!locked) {
      throw new ShiftNotFoundError(`Shift dengan ID '${shiftId}' tidak ditemukan`);
    }
    if (locked.closedAt !== null) {
      throw new ShiftAlreadyClosedError(`Shift kasir '${shiftId}' sudah ditutup sebelumnya`);
    }

    tx.update(cashShifts)
      .set({
        closedAt: closeTimestamp,
        expectedCash,
        actualCash,
        difference,
        notes: finalNotes,
      })
      .where(eq(cashShifts.id, shiftId))
      .run();

    return tx
      .select()
      .from(cashShifts)
      .where(eq(cashShifts.id, shiftId))
      .limit(1)
      .all()[0];
  });

  return {
    ...updatedShift,
    shift: updatedShift,
    cashCollected: aggregation.cashTotal,
    cashTotal: aggregation.cashTotal,
    qrisTotal: aggregation.qrisTotal,
    transferTotal: aggregation.transferTotal,
    nonCashTotal: aggregation.nonCashTotal,
    cashOut,
    status,
    payments: shiftPayments,
    summary: {
      startCash: updatedShift.startCash,
      cashCollected: aggregation.cashTotal,
      cashOut,
      expectedCash,
      actualCash,
      difference,
      status,
    },
  };
}

/**
 * Returns complete shift audit data with cash breakdown, expected vs actual, and discrepancy status.
 */
export async function getShiftSummary(
  shiftId: string,
  database: DbType = defaultDb
): Promise<ShiftSummaryResult> {
  const shift = database
    .select()
    .from(cashShifts)
    .where(eq(cashShifts.id, shiftId))
    .limit(1)
    .all()[0];

  if (!shift) {
    throw new ShiftNotFoundError(`Shift dengan ID '${shiftId}' tidak ditemukan`);
  }

  const endTime = shift.closedAt ?? Date.now();

  const shiftPayments = database
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.cashierId, shift.cashierId),
        gte(payments.paidAt, shift.openedAt),
        lte(payments.paidAt, endTime)
      )
    )
    .all();

  const aggregation = aggregateCashPayments(
    shiftPayments.map((p) => ({
      amount: p.amount,
      paymentMethod: p.paymentMethod as 'CASH' | 'QRIS' | 'TRANSFER',
    }))
  );

  let expectedCash: number;
  const actualCash: number | null = shift.actualCash;
  let difference: number | null = shift.difference;
  let status: 'BALANCED' | 'SURPLUS' | 'SHORTAGE' | 'OPEN';
  let cashOut = 0;

  if (shift.closedAt !== null && shift.expectedCash !== null) {
    expectedCash = shift.expectedCash;
    cashOut = Math.max(0, shift.startCash + aggregation.cashTotal - expectedCash);
    const diffCalc = calculateShiftDifference(actualCash ?? 0, expectedCash);
    status = diffCalc.status;
    difference = diffCalc.difference;
  } else {
    expectedCash = calculateExpectedCash(shift.startCash, aggregation.cashTotal, 0);
    status = 'OPEN';
  }

  const isBalanced = shift.closedAt !== null ? difference === 0 : null;
  const hasDiscrepancy = shift.closedAt !== null ? difference !== 0 : null;

  return {
    shift,
    shiftId: shift.id,
    outletId: shift.outletId,
    cashierId: shift.cashierId,
    openedAt: shift.openedAt,
    closedAt: shift.closedAt,
    startCash: shift.startCash,
    cashCollected: aggregation.cashTotal,
    cashTotal: aggregation.cashTotal,
    qrisTotal: aggregation.qrisTotal,
    transferTotal: aggregation.transferTotal,
    nonCashTotal: aggregation.nonCashTotal,
    cashOut,
    expectedCash,
    actualCash,
    difference,
    status,
    isBalanced,
    hasDiscrepancy,
    notes: shift.notes,
    payments: shiftPayments,
    aggregation,
    summary: {
      startCash: shift.startCash,
      cashCollected: aggregation.cashTotal,
      cashOut,
      expectedCash,
      actualCash,
      difference,
      status,
    },
  };
}


/**
 * Fetches a shift by ID.
 */
export async function getShiftById(
  shiftId: string,
  database: DbType = defaultDb
): Promise<CashShift | null> {
  const shift = database
    .select()
    .from(cashShifts)
    .where(eq(cashShifts.id, shiftId))
    .limit(1)
    .all()[0];

  return shift ?? null;
}

/**
 * Lists cash shifts with optional filtering by outlet or cashier.
 */
export async function listShifts(
  options?: { outletId?: string; cashierId?: string; limit?: number },
  database: DbType = defaultDb
): Promise<CashShift[]> {
  const conditions = [];
  if (options?.outletId) {
    conditions.push(eq(cashShifts.outletId, options.outletId));
  }
  if (options?.cashierId) {
    conditions.push(eq(cashShifts.cashierId, options.cashierId));
  }

  let query = database
    .select()
    .from(cashShifts)
    .orderBy(desc(cashShifts.openedAt));

  if (conditions.length > 0) {
    query = (query as any).where(and(...conditions));
  }

  if (options?.limit) {
    query = (query as any).limit(options.limit);
  }

  return query.all();
}

/**
 * Service Class wrapper for ShiftService to support dependency injection and OOP usage patterns.
 */
export class ShiftService {
  constructor(private db: DbType = defaultDb) {}

  async openShift(
    outletIdOrInput: string | OpenShiftInput,
    cashierId?: string,
    startCash?: number,
    notes?: string | null
  ) {
    if (typeof outletIdOrInput === 'object') {
      return openShift(outletIdOrInput, this.db);
    }
    return openShift(outletIdOrInput, cashierId, startCash, notes, this.db);
  }

  async getCurrentOpenShift(
    outletIdOrInput?: string | GetCurrentOpenShiftInput,
    cashierId?: string
  ) {
    if (typeof outletIdOrInput === 'object') {
      return getCurrentOpenShift(outletIdOrInput, this.db);
    }
    return getCurrentOpenShift(outletIdOrInput, cashierId, this.db);
  }

  async closeShift(
    shiftIdOrInput: string | CloseShiftInput,
    actualCash?: number,
    notes?: string | null,
    cashOut?: number
  ) {
    if (typeof shiftIdOrInput === 'object') {
      return closeShift(shiftIdOrInput, this.db);
    }
    return closeShift(shiftIdOrInput, actualCash, notes, cashOut, this.db);
  }


  async getShiftSummary(shiftId: string) {
    return getShiftSummary(shiftId, this.db);
  }

  async getShiftById(shiftId: string) {
    return getShiftById(shiftId, this.db);
  }

  async listShifts(options?: { outletId?: string; cashierId?: string; limit?: number }) {
    return listShifts(options, this.db);
  }
}

export const shiftService = new ShiftService();
