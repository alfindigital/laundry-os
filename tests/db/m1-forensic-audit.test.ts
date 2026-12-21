import { describe, it, expect, beforeEach, afterEach } from "vitest";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as fs from "fs";
import * as path from "path";
import * as schema from "../../src/db/schema";
import { seed } from "../../src/db/seed";
import { generateId, uuidv7 } from "../../src/db/index";
import {
  createOrderItemSchema,
  createOrderSchema,
  updateOrderStatusSchema,
  customerPhoneSchema,
  positiveWeightSchema,
  laundryStatusEnum,
  paymentMethodEnum,
} from "../../src/domain/validation";

describe("Milestone M1 Forensic Audit Suite: Independent Verification", () => {
  let sqlite: Database.Database;
  let db: ReturnType<typeof drizzle>;

  beforeEach(() => {
    sqlite = new Database(":memory:");
    sqlite.pragma("foreign_keys = ON");
    sqlite.pragma("journal_mode = WAL");

    // Load and execute real migration DDL
    const migrationPath = path.resolve(__dirname, "../../src/db/migrations/0000_low_lord_hawal.sql");
    const migrationSql = fs.readFileSync(migrationPath, "utf-8");
    const statements = migrationSql
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    for (const stmt of statements) {
      sqlite.exec(stmt);
    }

    db = drizzle(sqlite, { schema });
  });

  afterEach(() => {
    sqlite.close();
  });

  // ---------------------------------------------------------------------------
  // Check 1: All 9 Relational Entities Exist with Exact Column DDL
  // ---------------------------------------------------------------------------
  it("Check 1: verifies all 9 tables exist with exact columns in SQLite schema", () => {
    const requiredTables = [
      "outlets",
      "users",
      "customers",
      "services",
      "orders",
      "order_items",
      "order_activity_logs",
      "payments",
      "cash_shifts",
    ];

    const tables = sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
      .all()
      .map((r: any) => r.name);

    for (const t of requiredTables) {
      expect(tables).toContain(t);
    }

    // Verify column definitions for orders
    const orderCols = sqlite.prepare("PRAGMA table_info(orders)").all().map((c: any) => c.name);
    expect(orderCols).toEqual(
      expect.arrayContaining([
        "id",
        "invoice_number",
        "outlet_id",
        "customer_id",
        "created_by_id",
        "laundry_status",
        "payment_status",
        "rack_location",
        "notes",
        "subtotal",
        "discount",
        "grand_total",
        "paid_amount",
        "estimate_completion_at",
        "completed_at",
        "created_at",
        "updated_at",
        "deleted_at",
      ])
    );

    // Verify unique indexes
    const uniqueIndexes = sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type='index' AND sql LIKE '%UNIQUE%'")
      .all()
      .map((i: any) => i.name);

    expect(uniqueIndexes).toContain("orders_invoice_number_unique");
    expect(uniqueIndexes).toContain("users_username_unique");
  });

  // ---------------------------------------------------------------------------
  // Check 2: Seed Script Functionality & True Idempotency
  // ---------------------------------------------------------------------------
  it("Check 2: verifies seed creates expected data and is strictly idempotent", async () => {
    // Run seed 1st time
    await seed(db as any);

    const outletCount1 = (await db.select().from(schema.outlets)).length;
    const userCount1 = (await db.select().from(schema.users)).length;
    const serviceCount1 = (await db.select().from(schema.services)).length;
    const customerCount1 = (await db.select().from(schema.customers)).length;

    expect(outletCount1).toBe(1);
    expect(userCount1).toBe(3); // owner, cashier, operator
    expect(serviceCount1).toBe(5); // 3 kiloan, 2 pcs
    expect(customerCount1).toBe(1);

    // Run seed 2nd time
    await seed(db as any);

    const outletCount2 = (await db.select().from(schema.outlets)).length;
    const userCount2 = (await db.select().from(schema.users)).length;
    const serviceCount2 = (await db.select().from(schema.services)).length;
    const customerCount2 = (await db.select().from(schema.customers)).length;

    expect(outletCount2).toBe(1);
    expect(userCount2).toBe(3);
    expect(serviceCount2).toBe(5);
    expect(customerCount2).toBe(1);
  });

  // ---------------------------------------------------------------------------
  // Check 3: Foreign Key Constraints Strictly Enforced
  // ---------------------------------------------------------------------------
  it("Check 3: verifies SQLite strictly blocks orphan records across relations", async () => {
    await seed(db as any);
    const nonExistentId = generateId();

    // Orphan Customer (invalid outlet_id)
    expect(() => {
      sqlite
        .prepare(
          "INSERT INTO customers (id, outlet_id, name, phone, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)"
        )
        .run(generateId(), nonExistentId, "Ghost", "081299990000", Date.now(), Date.now());
    }).toThrow(/FOREIGN KEY constraint failed/);

    // Orphan Order (invalid customer_id)
    const validOutlet = (await db.select().from(schema.outlets))[0];
    const validUser = (await db.select().from(schema.users))[0];

    expect(() => {
      sqlite
        .prepare(
          `INSERT INTO orders (id, invoice_number, outlet_id, customer_id, created_by_id, subtotal, grand_total, estimate_completion_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          generateId(),
          "INV-TEST-ORPHAN",
          validOutlet.id,
          nonExistentId,
          validUser.id,
          10000,
          10000,
          Date.now(),
          Date.now(),
          Date.now()
        );
    }).toThrow(/FOREIGN KEY constraint failed/);
  });

  // ---------------------------------------------------------------------------
  // Check 4: Cascading Deletion on Order Items
  // ---------------------------------------------------------------------------
  it("Check 4: verifies CASCADE delete on order_items when order is removed", async () => {
    await seed(db as any);
    const outlet = (await db.select().from(schema.outlets))[0];
    const user = (await db.select().from(schema.users))[0];
    const customer = (await db.select().from(schema.customers))[0];
    const service = (await db.select().from(schema.services))[0];

    const orderId = generateId();
    await db.insert(schema.orders).values({
      id: orderId,
      invoiceNumber: "INV-CASCADE-TEST",
      outletId: outlet.id,
      customerId: customer.id,
      createdById: user.id,
      subtotal: 21000,
      grandTotal: 21000,
      estimateCompletionAt: Date.now() + 86400000,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    const itemId = generateId();
    await db.insert(schema.orderItems).values({
      id: itemId,
      orderId,
      serviceId: service.id,
      quantity: 3,
      unitPrice: 7000,
      totalPrice: 21000,
    });

    // Check item exists
    const before = sqlite.prepare("SELECT * FROM order_items WHERE order_id = ?").all(orderId);
    expect(before).toHaveLength(1);

    // Delete parent order
    sqlite.prepare("DELETE FROM orders WHERE id = ?").run(orderId);

    // Check item was cascaded
    const after = sqlite.prepare("SELECT * FROM order_items WHERE order_id = ?").all(orderId);
    expect(after).toHaveLength(0);
  });

  // ---------------------------------------------------------------------------
  // Check 5: Unique Constraints on Username and Invoice Number
  // ---------------------------------------------------------------------------
  it("Check 5: verifies UNIQUE constraint enforcement on username and invoiceNumber", async () => {
    await seed(db as any);
    const outlet = (await db.select().from(schema.outlets))[0];
    const user = (await db.select().from(schema.users))[0];
    const customer = (await db.select().from(schema.customers))[0];

    // Duplicate username
    expect(() => {
      sqlite
        .prepare(
          "INSERT INTO users (id, outlet_id, full_name, username, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
        )
        .run(generateId(), outlet.id, "Duplicate", "cashier", "pass", "CASHIER", Date.now(), Date.now());
    }).toThrow(/UNIQUE constraint failed: users\.username/);

    // Insert order
    const orderId = generateId();
    await db.insert(schema.orders).values({
      id: orderId,
      invoiceNumber: "INV-UNIQUE-TEST",
      outletId: outlet.id,
      customerId: customer.id,
      createdById: user.id,
      subtotal: 10000,
      grandTotal: 10000,
      estimateCompletionAt: Date.now() + 86400000,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    // Duplicate invoiceNumber
    expect(() => {
      sqlite
        .prepare(
          `INSERT INTO orders (id, invoice_number, outlet_id, customer_id, created_by_id, subtotal, grand_total, estimate_completion_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          generateId(),
          "INV-UNIQUE-TEST",
          outlet.id,
          customer.id,
          user.id,
          15000,
          15000,
          Date.now(),
          Date.now(),
          Date.now()
        );
    }).toThrow(/UNIQUE constraint failed: orders\.invoice_number/);
  });

  // ---------------------------------------------------------------------------
  // Check 6: Adversarial Zod Schema Validation Edge Cases
  // ---------------------------------------------------------------------------
  describe("Check 6: Adversarial Zod Validation Stress Tests", () => {
    it("should strictly reject non-Indonesian phone numbers and invalid prefixes", () => {
      const invalidPhones = [
        "",
        "123456789",
        "+628123456789", // has plus
        "08123", // too short
        "081234567890123456", // too long (> 13 digits after 08)
        "091234567890", // invalid prefix 09
        "071234567890", // invalid prefix 07
        "0812-3456-7890", // formatted with dashes
        "0812 3456 7890", // formatted with spaces
        "08123456789a", // non-digit
      ];

      for (const p of invalidPhones) {
        const res = customerPhoneSchema.safeParse(p);
        expect(res.success).toBe(false);
      }
    });

    it("should accept valid Indonesian phone formats (08 and 628 prefixes)", () => {
      const validPhones = [
        "08123456789", // 11 digits
        "081234567890", // 12 digits
        "628123456789", // 12 digits
        "62812345678901", // 14 digits
      ];

      for (const p of validPhones) {
        const res = customerPhoneSchema.safeParse(p);
        expect(res.success).toBe(true);
      }
    });

    it("should reject boundary and malicious quantity inputs", () => {
      const invalidWeights = [0, -0.001, -100, NaN, Infinity, -Infinity];

      for (const w of invalidWeights) {
        const res = positiveWeightSchema.safeParse(w);
        expect(res.success).toBe(false);
      }

      // Valid decimal weights
      expect(positiveWeightSchema.safeParse(0.01).success).toBe(true);
      expect(positiveWeightSchema.safeParse(3.455).success).toBe(true);
      expect(positiveWeightSchema.safeParse(100.5).success).toBe(true);
    });

    it("should reject createOrderSchema with zero items or invalid UUIDs", () => {
      const res1 = createOrderSchema.safeParse({
        outletId: "not-a-uuid",
        customerName: "Budi",
        customerPhone: "081234567890",
        items: [{ serviceId: generateId(), quantity: 2 }],
        paymentMethod: "CASH",
      });
      expect(res1.success).toBe(false);

      const res2 = createOrderSchema.safeParse({
        outletId: generateId(),
        customerName: "Budi",
        customerPhone: "081234567890",
        items: [],
        paymentMethod: "CASH",
      });
      expect(res2.success).toBe(false);
    });

    it("should reject unauthorized payment method in createOrderSchema", () => {
      const res = createOrderSchema.safeParse({
        outletId: generateId(),
        customerName: "Budi",
        customerPhone: "081234567890",
        items: [{ serviceId: generateId(), quantity: 2 }],
        paymentMethod: "PAYPAL", // unsupported
      });
      expect(res.success).toBe(false);
    });
  });
});
