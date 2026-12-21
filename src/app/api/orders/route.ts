import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { orders, customers, outlets, users } from '@/db/schema';
import { createOrder, getOrderById } from '@/services/order.service';
import { createOrderSchema } from '@/domain/validation';
import { buildDepositReceiptMessage, buildWhatsAppIntentUrl } from '@/adapters/whatsapp';
import { desc, isNull, eq } from 'drizzle-orm';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const list = await db.query.orders.findMany({
      where: isNull(orders.deletedAt),
      with: {
        customer: true,
        items: {
          with: {
            service: true,
          },
        },
      },
      orderBy: [desc(orders.createdAt)],
    });

    return NextResponse.json({ success: true, data: list });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    // Fallback to default outlet if none provided in body
    if (!body.outletId) {
      const defaultOutlet = await db.select().from(outlets).limit(1).all()[0];
      if (defaultOutlet) {
        body.outletId = defaultOutlet.id;
      }
    }

    const validated = createOrderSchema.parse(body);
    const outletId = validated.outletId;

    // Get active cashier user or fallback to default
    let createdById = body.createdById || body.cashierId;
    if (createdById) {
      const existingUser = await db.select().from(users).where(eq(users.id, createdById)).limit(1).all()[0];
      if (!existingUser) {
        const defaultUser = await db.select().from(users).limit(1).all()[0];
        createdById = defaultUser ? defaultUser.id : 'default-cashier';
      }
    } else {
      const defaultUser = await db.select().from(users).limit(1).all()[0];
      createdById = defaultUser ? defaultUser.id : 'default-cashier';
    }

    const newOrder = await createOrder(
      {
        ...validated,
        outletId,
      },
      createdById,
      db
    );

    // Fetch outlet for WhatsApp formatting
    const outlet = await db.select().from(outlets).where(eq(outlets.id, outletId)).limit(1).all()[0];

    const receiptMsg = buildDepositReceiptMessage(
      {
        ...newOrder,
        customerName: newOrder.customer?.name || validated.customerName,
        createdAt: new Date(newOrder.createdAt).toLocaleString('id-ID'),
        estimateCompletionAt: new Date(newOrder.estimateCompletionAt).toLocaleString('id-ID'),
        items: (newOrder.items || []).map((i) => ({
          serviceName: i.service?.name || 'Layanan',
          quantity: i.quantity,
          unitType: i.service?.unitType || 'KG',
          totalPrice: i.totalPrice,
        })),
      },
      outlet || { name: 'Laundry Contoh', address: 'Kota Contoh', phone: '08123456789' }
    );

    const whatsappUrl = buildWhatsAppIntentUrl(validated.customerPhone, receiptMsg);

    return NextResponse.json({
      success: true,
      data: newOrder,
      whatsapp: {
        message: receiptMsg,
        intentUrl: whatsappUrl,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
