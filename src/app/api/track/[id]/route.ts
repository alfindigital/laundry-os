import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { orders, customers, outlets } from '@/db/schema';
import { serializePublicTrackingData } from '@/services/public.service';
import { eq, or, isNull, and } from 'drizzle-orm';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const order = await db.query.orders.findFirst({
      where: and(
        or(eq(orders.id, id), eq(orders.invoiceNumber, id)),
        isNull(orders.deletedAt)
      ),
      with: {
        customer: true,
        items: {
          with: {
            service: true,
          },
        },
      },
    });

    if (!order) {
      return NextResponse.json(
        { success: false, error: 'Pesanan tidak ditemukan' },
        { status: 404 }
      );
    }

    const outlet = await db
      .select()
      .from(outlets)
      .where(eq(outlets.id, order.outletId))
      .limit(1)
      .all()[0];

    const sanitized = serializePublicTrackingData({
      ...order,
      createdAt: new Date(order.createdAt).toLocaleString('id-ID'),
      estimateCompletionAt: new Date(order.estimateCompletionAt).toLocaleString('id-ID'),
      outlet,
      items: (order.items || []).map((item) => ({
        id: item.id,
        serviceName: item.service?.name || 'Layanan',
        quantity: item.quantity,
        unitType: item.service?.unitType || 'KG',
        totalPrice: item.totalPrice,
      })),
    });

    return NextResponse.json({ success: true, data: sanitized });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
