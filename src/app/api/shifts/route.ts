import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { cashShifts, users, outlets, payments } from '@/db/schema';
import { calculateExpectedCash, calculateShiftDifference, aggregateCashPayments } from '@/domain/shift';
import { desc, eq, isNull } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const currentShift = await db
      .select()
      .from(cashShifts)
      .where(isNull(cashShifts.closedAt))
      .orderBy(desc(cashShifts.openedAt))
      .limit(1)
      .all()[0];

    const pastShifts = await db
      .select()
      .from(cashShifts)
      .orderBy(desc(cashShifts.openedAt))
      .limit(10)
      .all();

    return NextResponse.json({
      success: true,
      currentShift: currentShift || null,
      history: pastShifts,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action } = body;

    const defaultOutlet = await db.select().from(outlets).limit(1).all()[0];
    const defaultUser = await db.select().from(users).limit(1).all()[0];

    let outletId = body.outletId;
    if (outletId) {
      const existingOutlet = await db.select().from(outlets).where(eq(outlets.id, outletId)).limit(1).all()[0];
      if (!existingOutlet) {
        outletId = defaultOutlet ? defaultOutlet.id : 'default-outlet';
      }
    } else {
      outletId = defaultOutlet ? defaultOutlet.id : 'default-outlet';
    }

    let cashierId = body.cashierId;
    if (cashierId) {
      const existingCashier = await db.select().from(users).where(eq(users.id, cashierId)).limit(1).all()[0];
      if (!existingCashier) {
        cashierId = defaultUser ? defaultUser.id : 'default-cashier';
      }
    } else {
      cashierId = defaultUser ? defaultUser.id : 'default-cashier';
    }

    if (action === 'OPEN') {
      const startCash = Number(body.startCash) || 0;

      // Check if there is already an open shift
      const existing = await db
        .select()
        .from(cashShifts)
        .where(isNull(cashShifts.closedAt))
        .limit(1)
        .all()[0];

      if (existing) {
        return NextResponse.json(
          { success: false, error: 'Shift kasir sudah aktif dibuka!' },
          { status: 400 }
        );
      }

      const shiftId = uuidv7();
      await db.insert(cashShifts).values({
        id: shiftId,
        outletId,
        cashierId,
        openedAt: Date.now(),
        startCash,
      });

      return NextResponse.json({
        success: true,
        message: 'Shift kasir berhasil dibuka',
        shiftId,
      });
    }

    if (action === 'CLOSE') {
      const activeShift = await db
        .select()
        .from(cashShifts)
        .where(isNull(cashShifts.closedAt))
        .limit(1)
        .all()[0];

      if (!activeShift) {
        return NextResponse.json(
          { success: false, error: 'Tidak ada shift kasir yang aktif untuk ditutup!' },
          { status: 400 }
        );
      }

      const actualCash = Number(body.actualCash) || 0;
      const cashOut = Number(body.cashOut) || 0;

      // Calculate total cash payments made since shift opened
      const shiftPayments = await db
        .select()
        .from(payments)
        .where(eq(payments.cashierId, activeShift.cashierId))
        .all();

      const filteredPayments = shiftPayments.filter(
        (p) => p.paidAt >= activeShift.openedAt
      );

      const { cashTotal } = aggregateCashPayments(filteredPayments as any);
      const expectedCash = calculateExpectedCash(activeShift.startCash, cashTotal, cashOut);
      const { difference, status } = calculateShiftDifference(actualCash, expectedCash);

      await db
        .update(cashShifts)
        .set({
          closedAt: Date.now(),
          expectedCash,
          actualCash,
          difference,
          notes: body.notes || `Tutup Shift: ${status} (Selisih: Rp${difference})`,
        })
        .where(eq(cashShifts.id, activeShift.id));

      return NextResponse.json({
        success: true,
        message: `Shift kasir berhasil ditutup. Status: ${status}`,
        summary: {
          startCash: activeShift.startCash,
          cashCollected: cashTotal,
          cashOut,
          expectedCash,
          actualCash,
          difference,
          status,
        },
      });
    }

    return NextResponse.json({ success: false, error: 'Aksi tidak valid' }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
