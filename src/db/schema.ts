import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";
import { relations } from "drizzle-orm";

// -----------------------------------------------------------------------------
// Enums & Types
// -----------------------------------------------------------------------------
export const userRoles = ["OWNER", "CASHIER", "OPERATOR"] as const;
export type UserRole = (typeof userRoles)[number];

export const unitTypes = ["KG", "PCS", "METER"] as const;
export type UnitType = (typeof unitTypes)[number];

export const laundryStatuses = [
  "RECEIVED",
  "WASHING",
  "DRYING",
  "IRONING",
  "PACKED",
  "READY_TO_PICKUP",
  "COMPLETED",
  "VOID",
] as const;
export type LaundryStatus = (typeof laundryStatuses)[number];

export const paymentStatuses = ["UNPAID", "PARTIAL", "PAID"] as const;
export type PaymentStatus = (typeof paymentStatuses)[number];

export const paymentMethods = ["CASH", "QRIS", "TRANSFER"] as const;
export type PaymentMethod = (typeof paymentMethods)[number];

// -----------------------------------------------------------------------------
// 1. OUTLETS (Profil Usaha & Cabang)
// -----------------------------------------------------------------------------
export const outlets = sqliteTable("outlets", {
  id: text("id").primaryKey(), // UUIDv7
  name: text("name").notNull(), // Contoh: "Laundry Contoh"
  address: text("address").notNull(),
  phone: text("phone").notNull(), // Nomor WhatsApp outlet
  receiptFooter: text("receipt_footer").default("Terima kasih atas kepercayaan Anda!"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

// -----------------------------------------------------------------------------
// 2. USERS (Owner & Kasir/Operator)
// -----------------------------------------------------------------------------
export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  outletId: text("outlet_id").references(() => outlets.id),
  fullName: text("full_name").notNull(),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: userRoles }).notNull(),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

// -----------------------------------------------------------------------------
// 3. CUSTOMERS (Data Pelanggan)
// -----------------------------------------------------------------------------
export const customers = sqliteTable("customers", {
  id: text("id").primaryKey(),
  outletId: text("outlet_id").references(() => outlets.id).notNull(),
  name: text("name").notNull(),
  phone: text("phone").notNull(), // Format standard: 62812xxxx
  address: text("address"),
  totalOrders: integer("total_orders").default(0),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

// -----------------------------------------------------------------------------
// 4. SERVICES (Katalog Layanan Kiloan & Satuan)
// -----------------------------------------------------------------------------
export const services = sqliteTable("services", {
  id: text("id").primaryKey(),
  outletId: text("outlet_id").references(() => outlets.id).notNull(),
  name: text("name").notNull(), // "Cuci Komplit Reguler (2 Hari)", "Cuci Kilat 6 Jam", "Bedcover Besar"
  unitType: text("unit_type", { enum: unitTypes }).notNull(),
  pricePerUnit: integer("price_per_unit").notNull(), // Harga dalam Rupiah (contoh: 7000)
  minUnit: real("min_unit").default(1.0), // Minimal berat kg (contoh: 3.0 kg)
  durationHours: integer("duration_hours").notNull(), // Durasi pengerjaan dalam jam
  isActive: integer("is_active", { mode: "boolean" }).default(true),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

// -----------------------------------------------------------------------------
// 5. ORDERS (Header Transaksi Cucian)
// -----------------------------------------------------------------------------
export const orders = sqliteTable("orders", {
  id: text("id").primaryKey(),
  invoiceNumber: text("invoice_number").notNull().unique(), // Contoh: "INV-260905-001"
  outletId: text("outlet_id").references(() => outlets.id).notNull(),
  customerId: text("customer_id").references(() => customers.id).notNull(),
  createdById: text("created_by_id").references(() => users.id).notNull(),

  // Status Alur Cucian
  laundryStatus: text("laundry_status", { enum: laundryStatuses })
    .default("RECEIVED")
    .notNull(),

  // Status Pembayaran
  paymentStatus: text("payment_status", { enum: paymentStatuses })
    .default("UNPAID")
    .notNull(),

  rackLocation: text("rack_location"), // Posisi lemari/rak setelah packing, contoh: "Rak B-04"
  notes: text("notes"), // Catatan khusus (misal: baju putih jangan dicampur, ada noda kopi)

  subtotal: integer("subtotal").notNull(), // Total harga kotor
  discount: integer("discount").default(0),
  grandTotal: integer("grand_total").notNull(), // Total tagihan final
  paidAmount: integer("paid_amount").default(0), // Jumlah uang yang sudah disetor

  estimateCompletionAt: integer("estimate_completion_at").notNull(),
  completedAt: integer("completed_at"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
  deletedAt: integer("deleted_at"),
});

// -----------------------------------------------------------------------------
// 6. ORDER_ITEMS (Rincian Item / Timbangan Cucian)
// -----------------------------------------------------------------------------
export const orderItems = sqliteTable("order_items", {
  id: text("id").primaryKey(),
  orderId: text("order_id")
    .references(() => orders.id, { onDelete: "cascade" })
    .notNull(),
  serviceId: text("service_id").references(() => services.id).notNull(),
  quantity: real("quantity").notNull(), // Berat kg (misal: 3.45) atau jumlah pcs (misal: 2)
  unitPrice: integer("unit_price").notNull(),
  totalPrice: integer("total_price").notNull(),
  notes: text("notes"),
});

// -----------------------------------------------------------------------------
// 7. ORDER_ACTIVITY_LOGS (Audit Trail Perubahan Status Cucian)
// -----------------------------------------------------------------------------
export const orderActivityLogs = sqliteTable("order_activity_logs", {
  id: text("id").primaryKey(),
  orderId: text("order_id").references(() => orders.id).notNull(),
  userId: text("user_id").references(() => users.id).notNull(),
  fromStatus: text("from_status"),
  toStatus: text("to_status").notNull(),
  notes: text("notes"),
  createdAt: integer("created_at").notNull(),
});

// -----------------------------------------------------------------------------
// 8. PAYMENTS (Catatan Pembayaran)
// -----------------------------------------------------------------------------
export const payments = sqliteTable("payments", {
  id: text("id").primaryKey(),
  orderId: text("order_id").references(() => orders.id).notNull(),
  cashierId: text("cashier_id").references(() => users.id).notNull(),
  amount: integer("amount").notNull(),
  paymentMethod: text("payment_method", { enum: paymentMethods }).notNull(),
  paidAt: integer("paid_at").notNull(),
});

// -----------------------------------------------------------------------------
// 9. CASH_SHIFTS (Rekonsiliasi Kas Harian Kasir)
// -----------------------------------------------------------------------------
export const cashShifts = sqliteTable("cash_shifts", {
  id: text("id").primaryKey(),
  outletId: text("outlet_id").references(() => outlets.id).notNull(),
  cashierId: text("cashier_id").references(() => users.id).notNull(),
  openedAt: integer("opened_at").notNull(),
  closedAt: integer("closed_at"),
  startCash: integer("start_cash").notNull(), // Modal awal uang kembalian
  expectedCash: integer("expected_cash"), // startCash + total penerimaan tunai shift ini
  actualCash: integer("actual_cash"), // Jumlah uang fisik saat dihitung tutup kasir
  difference: integer("difference"), // actualCash - expectedCash (selisih lebih/kurang)
  notes: text("notes"),
});

// -----------------------------------------------------------------------------
// Drizzle Relations
// -----------------------------------------------------------------------------
export const outletsRelations = relations(outlets, ({ many }) => ({
  users: many(users),
  customers: many(customers),
  services: many(services),
  orders: many(orders),
  cashShifts: many(cashShifts),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  outlet: one(outlets, {
    fields: [users.outletId],
    references: [outlets.id],
  }),
  orders: many(orders),
  payments: many(payments),
  cashShifts: many(cashShifts),
  activityLogs: many(orderActivityLogs),
}));

export const customersRelations = relations(customers, ({ one, many }) => ({
  outlet: one(outlets, {
    fields: [customers.outletId],
    references: [outlets.id],
  }),
  orders: many(orders),
}));

export const servicesRelations = relations(services, ({ one, many }) => ({
  outlet: one(outlets, {
    fields: [services.outletId],
    references: [outlets.id],
  }),
  orderItems: many(orderItems),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  outlet: one(outlets, {
    fields: [orders.outletId],
    references: [outlets.id],
  }),
  customer: one(customers, {
    fields: [orders.customerId],
    references: [customers.id],
  }),
  createdBy: one(users, {
    fields: [orders.createdById],
    references: [users.id],
  }),
  items: many(orderItems),
  activityLogs: many(orderActivityLogs),
  payments: many(payments),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
  service: one(services, {
    fields: [orderItems.serviceId],
    references: [services.id],
  }),
}));

export const orderActivityLogsRelations = relations(orderActivityLogs, ({ one }) => ({
  order: one(orders, {
    fields: [orderActivityLogs.orderId],
    references: [orders.id],
  }),
  user: one(users, {
    fields: [orderActivityLogs.userId],
    references: [users.id],
  }),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  order: one(orders, {
    fields: [payments.orderId],
    references: [orders.id],
  }),
  cashier: one(users, {
    fields: [payments.cashierId],
    references: [users.id],
  }),
}));

export const cashShiftsRelations = relations(cashShifts, ({ one }) => ({
  outlet: one(outlets, {
    fields: [cashShifts.outletId],
    references: [outlets.id],
  }),
  cashier: one(users, {
    fields: [cashShifts.cashierId],
    references: [users.id],
  }),
}));

// -----------------------------------------------------------------------------
// Inferred TypeScript Model Types
// -----------------------------------------------------------------------------
export type Outlet = typeof outlets.$inferSelect;
export type NewOutlet = typeof outlets.$inferInsert;

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

export type Customer = typeof customers.$inferSelect;
export type NewCustomer = typeof customers.$inferInsert;

export type Service = typeof services.$inferSelect;
export type NewService = typeof services.$inferInsert;

export type Order = typeof orders.$inferSelect;
export type NewOrder = typeof orders.$inferInsert;

export type OrderItem = typeof orderItems.$inferSelect;
export type NewOrderItem = typeof orderItems.$inferInsert;

export type OrderActivityLog = typeof orderActivityLogs.$inferSelect;
export type NewOrderActivityLog = typeof orderActivityLogs.$inferInsert;

export type Payment = typeof payments.$inferSelect;
export type NewPayment = typeof payments.$inferInsert;

export type CashShift = typeof cashShifts.$inferSelect;
export type NewCashShift = typeof cashShifts.$inferInsert;
