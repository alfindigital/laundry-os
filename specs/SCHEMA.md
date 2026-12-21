# Database Schema & Entity Relationships — Laundry OS

> **Tujuan:** Menjadi Single Source of Truth (SST) untuk model data relasional Laundry OS. Menetapkan struktur tabel, tipe data presisi, indeks, dan relasi foreign key.

---

## 1. Database Conventions & Standards

- **Naming Conventions:** Plural `snake_case` untuk tabel (`outlets`, `orders`), singular `snake_case` untuk kolom (`order_id`, `created_at`).
- **Primary Keys:** `UUIDv7` (time-sortable string) untuk integritas multi-cabang dan indexing optimal.
- **Audit Columns (Wajib ada di setiap tabel transaksi):**
  - `id`: TEXT PRIMARY KEY (UUIDv7)
  - `created_at`: INTEGER NOT NULL (Unix timestamp / ISO string)
  - `updated_at`: INTEGER NOT NULL
  - `deleted_at`: INTEGER NULL (soft delete untuk audit trail)

---

## 2. Entity Relationship Overview

```text
┌─────────────────┐       1:N       ┌─────────────────┐
│     outlets     │ ──────────────< │      users      │ (Kasir / Operator)
└────────┬────────┘                 └─────────────────┘
         │
         │ 1:N                      ┌─────────────────┐
         ├────────────────────────< │    customers    │
         │                          └────────┬────────┘
         │ 1:N                               │ 1:N
         ├────────────────────────< ┌────────┴────────┐
         │                          │     orders      │
         │                          └────────┬────────┘
         │                                   │ 1:N
         │ 1:N                               ├───< order_items (layanan & berat/qty)
         ├────────────────────────<          ├───< order_activity_logs (riwayat status)
         │  services                         └───< payments (riwayat bayar tunai/QRIS)
         │
         │ 1:N
         └────────────────────────< cash_shifts (rekap kas awal & akhir kasir)
```

---

## 3. Data Dictionary & Table Definitions (Drizzle ORM Format)

```typescript
// 1. OUTLETS (Profil Usaha & Cabang)
export const outlets = sqliteTable("outlets", {
  id: text("id").primaryKey(), // UUIDv7
  name: text("name").notNull(), // Contoh: "Laundry Contoh"
  address: text("address").notNull(),
  phone: text("phone").notNull(), // Nomor WhatsApp outlet
  receiptFooter: text("receipt_footer").default("Terima kasih atas kepercayaan Anda!"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

// 2. USERS (Owner & Kasir/Operator)
export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  outletId: text("outlet_id").references(() => outlets.id),
  fullName: text("full_name").notNull(),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: ["OWNER", "CASHIER", "OPERATOR"] }).notNull(),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

// 3. CUSTOMERS (Data Pelanggan)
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

// 4. SERVICES (Katalog Layanan Kiloan & Satuan)
export const services = sqliteTable("services", {
  id: text("id").primaryKey(),
  outletId: text("outlet_id").references(() => outlets.id).notNull(),
  name: text("name").notNull(), // "Cuci Komplit Reguler (2 Hari)", "Cuci Kilat 6 Jam", "Bedcover Besar"
  unitType: text("unit_type", { enum: ["KG", "PCS", "METER"] }).notNull(),
  pricePerUnit: integer("price_per_unit").notNull(), // Harga dalam Rupiah (contoh: 7000)
  minUnit: real("min_unit").default(1.0), // Minimal berat kg (contoh: 3.0 kg)
  durationHours: integer("duration_hours").notNull(), // Durasi pengerjaan dalam jam
  isActive: integer("is_active", { mode: "boolean" }).default(true),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

// 5. ORDERS (Header Transaksi Cucian)
export const orders = sqliteTable("orders", {
  id: text("id").primaryKey(),
  invoiceNumber: text("invoice_number").notNull().unique(), // Contoh: "INV-260905-001"
  outletId: text("outlet_id").references(() => outlets.id).notNull(),
  customerId: text("customer_id").references(() => customers.id).notNull(),
  createdById: text("created_by_id").references(() => users.id).notNull(),
  
  // Status Alur Cucian
  laundryStatus: text("laundry_status", { 
    enum: ["RECEIVED", "WASHING", "DRYING", "IRONING", "PACKED", "READY_TO_PICKUP", "COMPLETED", "VOID"] 
  }).default("RECEIVED").notNull(),
  
  // Status Pembayaran
  paymentStatus: text("payment_status", { 
    enum: ["UNPAID", "PAID"] 
  }).default("UNPAID").notNull(),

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

// 6. ORDER_ITEMS (Rincian Item / Timbangan Cucian)
export const orderItems = sqliteTable("order_items", {
  id: text("id").primaryKey(),
  orderId: text("order_id").references(() => orders.id, { onDelete: "cascade" }).notNull(),
  serviceId: text("service_id").references(() => services.id).notNull(),
  quantity: real("quantity").notNull(), // Berat kg (misal: 3.45) atau jumlah pcs (misal: 2)
  unitPrice: integer("unit_price").notNull(),
  totalPrice: integer("total_price").notNull(),
  notes: text("notes"),
});

// 7. ORDER_ACTIVITY_LOGS (Audit Trail Perubahan Status Cucian)
export const orderActivityLogs = sqliteTable("order_activity_logs", {
  id: text("id").primaryKey(),
  orderId: text("order_id").references(() => orders.id).notNull(),
  userId: text("user_id").references(() => users.id).notNull(),
  fromStatus: text("from_status").notNull(),
  toStatus: text("to_status").notNull(),
  notes: text("notes"),
  createdAt: integer("created_at").notNull(),
});

// 8. PAYMENTS (Catatan Pembayaran)
export const payments = sqliteTable("payments", {
  id: text("id").primaryKey(),
  orderId: text("order_id").references(() => orders.id).notNull(),
  cashierId: text("cashier_id").references(() => users.id).notNull(),
  amount: integer("amount").notNull(),
  paymentMethod: text("payment_method", { enum: ["CASH", "QRIS", "TRANSFER"] }).notNull(),
  paidAt: integer("paid_at").notNull(),
});

// 9. CASH_SHIFTS (Rekonsiliasi Kas Harian Kasir)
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
```
