import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { transitionOrderStatus, getOrderById } from '@/services/order.service';
import { updateOrderStatusSchema } from '@/domain/validation';
import { buildReadyForPickupMessage, buildWhatsAppIntentUrl } from '@/adapters/whatsapp';
import { outlets, users } from '@/db/schema';
import { eq } from 'drizzle-orm';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const validated = updateOrderStatusSchema.parse(body);

    const defaultUser = await db.select().from(users).limit(1).all()[0];
    const userId = defaultUser ? defaultUser.id : 'default-operator';
    const userRole = (defaultUser?.role as any) || 'OPERATOR';

    const result = await transitionOrderStatus(
      id,
      validated.toStatus as any,
      userId,
      userRole,
      validated.rackLocation,
      validated.voidReason,
      body.notes,
      db
    );

    let whatsapp: any = null;
    if (validated.toStatus === 'READY_TO_PICKUP') {
      const fullOrder = await getOrderById(id, db);
      const outlet = await db
        .select()
        .from(outlets)
        .where(eq(outlets.id, fullOrder.outletId))
        .limit(1)
        .all()[0];

      const pickupMsg = buildReadyForPickupMessage(
        {
          ...fullOrder,
          customerName: fullOrder.customer?.name || 'Pelanggan',
        },
        outlet || { name: 'Laundry Contoh', phone: '08123456789' }
      );

      if (fullOrder.customer?.phone) {
        whatsapp = {
          message: pickupMsg,
          intentUrl: buildWhatsAppIntentUrl(fullOrder.customer.phone, pickupMsg),
        };
      }
    }

    return NextResponse.json({
      success: true,
      data: result.order,
      whatsapp,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
