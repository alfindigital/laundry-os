import { eq, and, isNull, like } from 'drizzle-orm';
import { db as defaultDb, generateId } from '../db/index';
import {
  orders,
  orderItems,
  orderActivityLogs,
  customers,
  services,
  payments,
  type Order,
  type PaymentStatus,
} from '../db/schema';
import { createOrderSchema, type CreateOrderInput } from '../domain/validation';
import { calculateLineItemTotal, calculateOrderTotals } from '../domain/pricing';
import {
  validateTransition,
  type LaundryStatus,
  type UserRole,
  type TransitionResult,
  type WhatsAppNotificationPayload,
} from '../domain/state-machine';
import { OrderNotFoundError } from '../domain/exceptions';

export type DbType = typeof defaultDb;

/**
 * Creates a new laundry order along with its customer (if new), items, initial activity log,
 * and optional initial payment within an atomic SQLite transaction.
 */
export async function createOrder(
  input: CreateOrderInput,
  createdById: string,
  database: DbType = defaultDb
) {
  // Validate input via Zod schema
  const validated = createOrderSchema.parse(input);
  const now = Date.now();

  const { orderId } = database.transaction((tx) => {
    // 1. Resolve or create customer
    const existingCustomer = tx
      .select()
      .from(customers)
      .where(
        and(
          eq(customers.outletId, validated.outletId),
          eq(customers.phone, validated.customerPhone)
        )
      )
      .limit(1)
      .all()[0];

    let customerId: string;
    if (existingCustomer) {
      customerId = existingCustomer.id;
      tx.update(customers)
        .set({
          name: validated.customerName,
          address: validated.customerAddress ?? existingCustomer.address,
          totalOrders: (existingCustomer.totalOrders ?? 0) + 1,
          updatedAt: now,
        })
        .where(eq(customers.id, customerId))
        .run();
    } else {
      customerId = generateId();
      tx.insert(customers)
        .values({
          id: customerId,
          outletId: validated.outletId,
          name: validated.customerName,
          phone: validated.customerPhone,
          address: validated.customerAddress ?? null,
          totalOrders: 1,
          createdAt: now,
          updatedAt: now,
        })
        .run();
    }

    // 2. Fetch services and calculate line item totals
    const calculatedItems = validated.items.map((item) => {
      const serviceRecord = tx
        .select()
        .from(services)
        .where(eq(services.id, item.serviceId))
        .limit(1)
        .all()[0];

      if (!serviceRecord) {
        throw new Error(`Layanan dengan ID '${item.serviceId}' tidak ditemukan`);
      }

      const calc = calculateLineItemTotal(
        item.quantity,
        serviceRecord.pricePerUnit,
        serviceRecord.minUnit ?? 1.0
      );

      return {
        service: serviceRecord,
        notes: item.notes,
        calculation: calc,
      };
    });

    // 3. Calculate order totals
    const discount = (validated as any).discount ?? 0;
    const totals = calculateOrderTotals(
      calculatedItems.map((ci) => ({ totalPrice: ci.calculation.totalPrice })),
      discount
    );

    // 4. Determine initial payment status
    const paidAmount = validated.paidAmount ?? 0;
    let paymentStatus: PaymentStatus = 'UNPAID';
    if (totals.grandTotal === 0) {
      paymentStatus = 'PAID';
    } else if (paidAmount >= totals.grandTotal) {
      paymentStatus = 'PAID';
    } else if (paidAmount > 0) {
      paymentStatus = 'PARTIAL';
    }

    // 5. Estimate completion time based on maximum service duration
    const maxDurationHours = Math.max(
      ...calculatedItems.map((ci) => ci.service.durationHours || 24),
      24
    );
    const estimateCompletionAt = now + maxDurationHours * 3600 * 1000;

    // 6. Generate sequential and unique invoice number (INV-YYYYMMDD-XXXX)
    const yyyy = new Date(now).getFullYear();
    const mm = String(new Date(now).getMonth() + 1).padStart(2, '0');
    const dd = String(new Date(now).getDate()).padStart(2, '0');
    const datePrefix = `${yyyy}${mm}${dd}`;

    const existingToday = tx
      .select({ invoiceNumber: orders.invoiceNumber })
      .from(orders)
      .where(like(orders.invoiceNumber, `INV-${datePrefix}-%`))
      .all();

    let seq = existingToday.length + 1;
    let invoiceNumber = (input as any).invoiceNumber ?? `INV-${datePrefix}-${String(seq).padStart(4, '0')}`;
    while (existingToday.some((o) => o.invoiceNumber === invoiceNumber)) {
      seq++;
      invoiceNumber = `INV-${datePrefix}-${String(seq).padStart(4, '0')}`;
    }

    // 7. Insert order
    const newOrderId = generateId();
    tx.insert(orders)
      .values({
        id: newOrderId,
        invoiceNumber,
        outletId: validated.outletId,
        customerId,
        createdById,
        laundryStatus: 'RECEIVED',
        paymentStatus,
        rackLocation: validated.rackLocation ?? null,
        notes: validated.notes ?? null,
        subtotal: totals.subtotal,
        discount: totals.discount,
        grandTotal: totals.grandTotal,
        paidAmount,
        estimateCompletionAt,
        completedAt: null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      })
      .run();

    // 8. Insert order items
    for (const ci of calculatedItems) {
      tx.insert(orderItems)
        .values({
          id: generateId(),
          orderId: newOrderId,
          serviceId: ci.service.id,
          quantity: ci.calculation.measuredQuantity,
          unitPrice: ci.calculation.unitPrice,
          totalPrice: ci.calculation.totalPrice,
          notes: ci.notes ?? null,
        })
        .run();
    }

    // 9. Insert initial activity log (RECEIVED)
    tx.insert(orderActivityLogs)
      .values({
        id: generateId(),
        orderId: newOrderId,
        userId: createdById,
        fromStatus: null,
        toStatus: 'RECEIVED',
        notes: validated.notes ?? 'Pesanan diterima di kasir',
        createdAt: now,
      })
      .run();

    // 10. Record payment if initial deposit or payment was provided
    if (paidAmount > 0 && validated.paymentMethod !== 'UNPAID') {
      tx.insert(payments)
        .values({
          id: generateId(),
          orderId: newOrderId,
          cashierId: createdById,
          amount: paidAmount,
          paymentMethod: validated.paymentMethod,
          paidAt: now,
        })
        .run();
    }

    return { orderId: newOrderId };
  });

  // Return the full created order with relations
  return await getOrderById(orderId, database);
}

/**
 * Transitions order status through the strict state machine and writes an immutable audit log.
 */
export async function transitionOrderStatus(
  orderId: string,
  targetStatus: LaundryStatus,
  userId: string,
  userRole: UserRole,
  rackLocation?: string,
  voidReason?: string,
  notes?: string,
  database: DbType = defaultDb
): Promise<TransitionResult & { order: Order }> {
  const now = Date.now();

  return database.transaction((tx) => {
    // 1. Fetch active order (respecting soft-delete)
    const existingOrder = tx
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), isNull(orders.deletedAt)))
      .limit(1)
      .all()[0];

    if (!existingOrder) {
      throw new OrderNotFoundError(
        `Pesanan dengan ID '${orderId}' tidak ditemukan atau telah dihapus`
      );
    }

    // 2. Validate transition rules
    validateTransition(
      existingOrder.laundryStatus as LaundryStatus,
      targetStatus,
      userRole,
      rackLocation,
      voidReason
    );

    // 3. Update order
    const trimmedRack = rackLocation ? rackLocation.trim() : undefined;
    const updatePayload: Partial<typeof orders.$inferInsert> = {
      laundryStatus: targetStatus,
      updatedAt: now,
    };

    if (trimmedRack) {
      updatePayload.rackLocation = trimmedRack;
    }

    if (targetStatus === 'COMPLETED') {
      updatePayload.completedAt = now;
    }

    tx.update(orders)
      .set(updatePayload)
      .where(eq(orders.id, orderId))
      .run();

    // 4. Insert immutable activity log
    let activityNotes: string | null = notes ?? null;
    if (voidReason) {
      activityNotes = notes ? `${voidReason} - ${notes}` : voidReason;
    }

    const logId = generateId();
    tx.insert(orderActivityLogs)
      .values({
        id: logId,
        orderId,
        userId,
        fromStatus: existingOrder.laundryStatus,
        toStatus: targetStatus,
        notes: activityNotes,
        createdAt: now,
      })
      .run();

    // 5. Fetch updated order
    const updatedOrder = tx
      .select()
      .from(orders)
      .where(eq(orders.id, orderId))
      .limit(1)
      .all()[0]!;

    let notificationPayload: WhatsAppNotificationPayload | undefined;
    if (targetStatus === 'READY_TO_PICKUP') {
      notificationPayload = {
        orderId,
        rackLocation: (trimmedRack ?? updatedOrder.rackLocation) || '',
        type: 'READY_FOR_PICKUP',
      };
    }

    return {
      success: true,
      order: updatedOrder,
      activityLog: {
        id: logId,
        orderId,
        userId,
        fromStatus: existingOrder.laundryStatus as LaundryStatus,
        toStatus: targetStatus,
        notes: activityNotes,
        createdAt: now,
      },
      notificationPayload,
    };
  });
}

/**
 * Retrieves an active order by its primary ID, filtering out soft-deleted records.
 */
export async function getOrderById(orderId: string, database: DbType = defaultDb) {
  const order = await database.query.orders.findFirst({
    where: and(eq(orders.id, orderId), isNull(orders.deletedAt)),
    with: {
      customer: true,
      items: {
        with: {
          service: true,
        },
      },
      activityLogs: true,
      payments: true,
    },
  });

  if (!order) {
    throw new OrderNotFoundError(
      `Pesanan dengan ID '${orderId}' tidak ditemukan atau telah dihapus`
    );
  }

  return order;
}

/**
 * Retrieves an active order by its unique invoice number, filtering out soft-deleted records.
 */
export async function getOrderByInvoice(invoiceNumber: string, database: DbType = defaultDb) {
  const order = await database.query.orders.findFirst({
    where: and(eq(orders.invoiceNumber, invoiceNumber), isNull(orders.deletedAt)),
    with: {
      customer: true,
      items: {
        with: {
          service: true,
        },
      },
      activityLogs: true,
      payments: true,
    },
  });

  if (!order) {
    throw new OrderNotFoundError(
      `Pesanan dengan nomor nota '${invoiceNumber}' tidak ditemukan atau telah dihapus`
    );
  }

  return order;
}

/**
 * Soft-deletes an order by setting its deletedAt timestamp.
 */
export async function softDeleteOrder(
  orderId: string,
  userId?: string,
  database: DbType = defaultDb
) {
  const now = Date.now();

  return database.transaction((tx) => {
    const existingOrder = tx
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), isNull(orders.deletedAt)))
      .limit(1)
      .all()[0];

    if (!existingOrder) {
      throw new OrderNotFoundError(
        `Pesanan dengan ID '${orderId}' tidak ditemukan atau telah dihapus`
      );
    }

    tx.update(orders)
      .set({
        deletedAt: now,
        updatedAt: now,
      })
      .where(eq(orders.id, orderId))
      .run();

    if (userId) {
      tx.insert(orderActivityLogs)
        .values({
          id: generateId(),
          orderId,
          userId,
          fromStatus: existingOrder.laundryStatus,
          toStatus: existingOrder.laundryStatus,
          notes: 'Pesanan dihapus (soft delete)',
          createdAt: now,
        })
        .run();
    }

    return {
      success: true,
      orderId,
      deletedAt: now,
    };
  });
}

/**
 * Class-based wrapper around Order service operations for dependency injection.
 */
export class OrderService {
  constructor(private database: DbType = defaultDb) {}

  createOrder(input: CreateOrderInput, createdById: string) {
    return createOrder(input, createdById, this.database);
  }

  transitionOrderStatus(
    orderId: string,
    targetStatus: LaundryStatus,
    userId: string,
    userRole: UserRole,
    rackLocation?: string,
    voidReason?: string,
    notes?: string
  ) {
    return transitionOrderStatus(
      orderId,
      targetStatus,
      userId,
      userRole,
      rackLocation,
      voidReason,
      notes,
      this.database
    );
  }

  getOrderById(orderId: string) {
    return getOrderById(orderId, this.database);
  }

  getOrderByInvoice(invoiceNumber: string) {
    return getOrderByInvoice(invoiceNumber, this.database);
  }

  softDeleteOrder(orderId: string, userId?: string) {
    return softDeleteOrder(orderId, userId, this.database);
  }
}
