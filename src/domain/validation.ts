import { z } from "zod";

// -----------------------------------------------------------------------------
// Component / Primitive Schemas
// -----------------------------------------------------------------------------

export const customerPhoneSchema = z.string().regex(/^(08|628)[0-9]{8,13}$/, {
  message: "Format nomor WhatsApp tidak valid (contoh: 08123456789 atau 628123456789)",
});

export const positiveWeightSchema = z.number().positive({
  message: "Berat/Qty harus lebih dari 0",
});

export const laundryStatusEnum = z.enum([
  "RECEIVED",
  "WASHING",
  "DRYING",
  "IRONING",
  "PACKED",
  "READY_TO_PICKUP",
  "COMPLETED",
  "VOID",
]);

export const paymentMethodEnum = z.enum(["CASH", "QRIS", "UNPAID"]);

export const userRoleEnum = z.enum(["OWNER", "CASHIER", "OPERATOR"]);

export const unitTypeEnum = z.enum(["KG", "PCS", "METER"]);

// -----------------------------------------------------------------------------
// Validasi Form Input Pesanan Baru
// -----------------------------------------------------------------------------

export const createOrderItemSchema = z.object({
  serviceId: z.string().uuid({ message: "ID layanan harus berformat UUID" }),
  quantity: positiveWeightSchema,
  notes: z.string().optional(),
});

export const createOrderSchema = z.object({
  outletId: z.string().uuid({ message: "ID outlet harus berformat UUID" }),
  customerName: z.string().min(2, { message: "Nama pelanggan minimal 2 karakter" }),
  customerPhone: customerPhoneSchema,
  customerAddress: z.string().optional(),
  items: z.array(createOrderItemSchema).min(1, { message: "Minimal pilih 1 layanan cucian" }),
  rackLocation: z.string().optional(),
  notes: z.string().optional(),
  paymentMethod: paymentMethodEnum,
  paidAmount: z.number().nonnegative({ message: "Jumlah bayar tidak boleh negatif" }).default(0),
});

// -----------------------------------------------------------------------------
// Validasi Update Status Cucian
// -----------------------------------------------------------------------------

export const updateOrderStatusSchema = z.object({
  toStatus: laundryStatusEnum,
  rackLocation: z.string().optional(), // Wajib jika toStatus === 'READY_TO_PICKUP'
  voidReason: z.string().optional(), // Wajib jika toStatus === 'VOID'
});

// -----------------------------------------------------------------------------
// Types inferred from Schemas
// -----------------------------------------------------------------------------

export type CreateOrderItemInput = z.infer<typeof createOrderItemSchema>;
export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusSchema>;
