import { describe, it, expect, beforeEach, afterEach } from "vitest";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { eq, isNull, isNotNull } from "drizzle-orm";
import * as fs from "fs";
import * as path from "path";
import { generateId, uuidv7 } from "../../src/db/index";
import * as schema from "../../src/db/schema";
import { outlets, users, customers, services, orders, orderItems, payments, cashShifts } from "../../src/db/schema";

describe("Milestone M1 Adversarial Suite: UUIDv7 & Soft-Delete", () => {
  // ---------------------------------------------------------------------------
  // 1. UUIDv7 Generation, Format, Monotonicity, and Uniqueness
  // ---------------------------------------------------------------------------
  describe("UUIDv7 Specification & Stress Testing", () => {
    const UUIDV7_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

    it("should conform strictly to RFC 9562 UUIDv7 format (canonical 8-4-4-4-12 hex)", () => {
      const sampleSize = 1000;
      for (let i = 0; i < sampleSize; i++) {
        const id = generateId();
        expect(id).toMatch(UUIDV7_REGEX);
        expect(id.length).toBe(36);
        expect(id.charAt(8)).toBe("-");
        expect(id.charAt(13)).toBe("-");
        expect(id.charAt(18)).toBe("-");
        expect(id.charAt(23)).toBe("-");
        // Version nibble (bits 48-51) must be 7
        expect(id.charAt(14)).toBe("7");
        // Variant nibble (bits 64-65) must be 10xx (8, 9, a, or b)
        expect(["8", "9", "a", "b"]).toContain(id.charAt(19));
      }
    });

    it("should encode valid Unix epoch timestamp within the high 48 bits", () => {
      const beforeMs = Date.now();
      const id = generateId();
      const afterMs = Date.now();

      // Extract 48-bit timestamp from the first 12 hex characters
      const hexTime = id.substring(0, 8) + id.substring(9, 13);
      const extractedMs = parseInt(hexTime, 16);

      // Extracted timestamp should fall within [beforeMs - 50, afterMs + 50]
      expect(extractedMs).toBeGreaterThanOrEqual(beforeMs - 50);
      expect(extractedMs).toBeLessThanOrEqual(afterMs + 50);
    });

    it("should guarantee strict lexicographical monotonicity in a tight synchronous loop (10,000 IDs)", () => {
      const count = 10000;
      const ids: string[] = new Array(count);

      for (let i = 0; i < count; i++) {
        ids[i] = generateId();
      }

      for (let i = 0; i < count - 1; i++) {
        const current = ids[i];
        const next = ids[i + 1];

        // Lexicographical comparison must be strictly increasing: current < next
        const comparison = current.localeCompare(next);
        expect(comparison).toBeLessThan(0);
      }
    });

    it("should guarantee strict monotonicity across time delays", async () => {
      const ids: string[] = [];
      for (let i = 0; i < 10; i++) {
        ids.push(generateId());
        await new Promise((resolve) => setTimeout(resolve, 3));
      }

      for (let i = 0; i < ids.length - 1; i++) {
        expect(ids[i].localeCompare(ids[i + 1])).toBeLessThan(0);

        // Check timestamp parts
        const time1 = parseInt(ids[i].substring(0, 8) + ids[i].substring(9, 13), 16);
        const time2 = parseInt(ids[i + 1].substring(0, 8) + ids[i + 1].substring(9, 13), 16);
        expect(time2).toBeGreaterThanOrEqual(time1);
      }
    });

    it("should generate 20,000 completely unique IDs without collisions across concurrent generators", async () => {
      const workers = 4;
      const idsPerWorker = 5000;
      const totalExpected = workers * idsPerWorker;

      const tasks = Array.from({ length: workers }, async () => {
        const workerIds: string[] = [];
        for (let i = 0; i < idsPerWorker; i++) {
          workerIds.push(generateId());
          if (i % 1000 === 0) {
            await new Promise((resolve) => setImmediate(resolve));
          }
        }
        return workerIds;
      });

      const results = await Promise.all(tasks);
      const allIds = results.flat();
      const uniqueSet = new Set(allIds);

      expect(allIds.length).toBe(totalExpected);
      expect(uniqueSet.size).toBe(totalExpected);
    });
  });

  // ---------------------------------------------------------------------------
  // 2. Database Integration & Ordering with SQLite B-Trees
  // ---------------------------------------------------------------------------
  describe("SQLite Primary Key Indexing & Ordering with UUIDv7", () => {
    let sqliteClient: Database.Database;
    let testDb: ReturnType<typeof drizzle>;

    beforeEach(() => {
      sqliteClient = new Database(":memory:");
      sqliteClient.pragma("foreign_keys = ON");

      // Execute migration DDL to set up fresh schema
      const migrationSqlPath = path.resolve(__dirname, "../../src/db/migrations/0000_low_lord_hawal.sql");
      const migrationSql = fs.readFileSync(migrationSqlPath, "utf-8");

      // Split statements on Drizzle statement-breakpoint
      const statements = migrationSql
        .split("--> statement-breakpoint")
        .map((s) => s.trim())
        .filter((s) => s.length > 0);

      for (const stmt of statements) {
        sqliteClient.exec(stmt);
      }

      testDb = drizzle(sqliteClient, { schema });
    });

    afterEach(() => {
      sqliteClient.close();
    });

    it("should preserve chronological generation order when querying ORDER BY id ASC in SQLite", async () => {
      const generatedIds: string[] = [];
      const now = Date.now();

      for (let i = 0; i < 100; i++) {
        const id = generateId();
        generatedIds.push(id);
        await testDb.insert(outlets).values({
          id,
          name: `Outlet ${i}`,
          address: `Address ${i}`,
          phone: `081234567${String(i).padStart(3, "0")}`,
          createdAt: now + i,
          updatedAt: now + i,
        });
      }

      const rows = await testDb.select({ id: outlets.id }).from(outlets).orderBy(outlets.id);
      const dbIds = rows.map((r) => r.id);

      expect(dbIds).toEqual(generatedIds);
    });

    it("should enforce foreign key constraint checks on UUIDv7 foreign keys", async () => {
      const invalidOutletId = generateId(); // Non-existent outlet ID

      expect(() => {
        sqliteClient
          .prepare(
            `INSERT INTO customers (id, outlet_id, name, phone, created_at, updated_at) 
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(generateId(), invalidOutletId, "Test Customer", "0811111111", Date.now(), Date.now());
      }).toThrow(/FOREIGN KEY constraint failed/);
    });
  });

  // ---------------------------------------------------------------------------
  // 3. Soft-Delete Behavior & Query Patterns
  // ---------------------------------------------------------------------------
  describe("Soft-Delete Behavior & Filtering Patterns", () => {
    let sqliteClient: Database.Database;
    let testDb: ReturnType<typeof drizzle>;
    let outletId: string;
    let cashierId: string;
    let customerId: string;
    let serviceId: string;

    beforeEach(async () => {
      sqliteClient = new Database(":memory:");
      sqliteClient.pragma("foreign_keys = ON");

      const migrationSqlPath = path.resolve(__dirname, "../../src/db/migrations/0000_low_lord_hawal.sql");
      const migrationSql = fs.readFileSync(migrationSqlPath, "utf-8");

      const statements = migrationSql
        .split("--> statement-breakpoint")
        .map((s) => s.trim())
        .filter((s) => s.length > 0);

      for (const stmt of statements) {
        sqliteClient.exec(stmt);
      }

      testDb = drizzle(sqliteClient, { schema });

      // Seed baseline parent records
      const now = Date.now();
      outletId = generateId();
      await testDb.insert(outlets).values({
        id: outletId,
        name: "Test Outlet SoftDelete",
        address: "Test Address",
        phone: "081234567890",
        createdAt: now,
        updatedAt: now,
      });

      cashierId = generateId();
      await testDb.insert(users).values({
        id: cashierId,
        outletId,
        fullName: "Test Cashier",
        username: "testcashier",
        passwordHash: "hash123",
        role: "CASHIER",
        createdAt: now,
        updatedAt: now,
      });

      customerId = generateId();
      await testDb.insert(customers).values({
        id: customerId,
        outletId,
        name: "Test Customer",
        phone: "081299998888",
        createdAt: now,
        updatedAt: now,
      });

      serviceId = generateId();
      await testDb.insert(services).values({
        id: serviceId,
        outletId,
        name: "Cuci Reguler",
        unitType: "KG",
        pricePerUnit: 7000,
        durationHours: 48,
        createdAt: now,
        updatedAt: now,
      });
    });

    afterEach(() => {
      sqliteClient.close();
    });

    it("should initialize orders with deletedAt = null by default", async () => {
      const orderId = generateId();
      const now = Date.now();

      await testDb.insert(orders).values({
        id: orderId,
        invoiceNumber: "INV-260905-0001",
        outletId,
        customerId,
        createdById: cashierId,
        subtotal: 21000,
        grandTotal: 21000,
        estimateCompletionAt: now + 48 * 3600 * 1000,
        createdAt: now,
        updatedAt: now,
      });

      const fetched = await testDb.select().from(orders).where(eq(orders.id, orderId));
      expect(fetched).toHaveLength(1);
      expect(fetched[0].deletedAt).toBeNull();
    });

    it("should accurately distinguish active vs soft-deleted records via query patterns", async () => {
      const now = Date.now();

      // Create 3 active orders
      const orderIds: string[] = [];
      for (let i = 1; i <= 3; i++) {
        const id = generateId();
        orderIds.push(id);
        await testDb.insert(orders).values({
          id,
          invoiceNumber: `INV-260905-000${i}`,
          outletId,
          customerId,
          createdById: cashierId,
          subtotal: 10000 * i,
          grandTotal: 10000 * i,
          estimateCompletionAt: now + 48 * 3600 * 1000,
          createdAt: now,
          updatedAt: now,
        });
      }

      // Verify all 3 are active
      let activeOrders = await testDb.select().from(orders).where(isNull(orders.deletedAt));
      expect(activeOrders).toHaveLength(3);

      let deletedOrders = await testDb.select().from(orders).where(isNotNull(orders.deletedAt));
      expect(deletedOrders).toHaveLength(0);

      // Soft-delete order #2
      const softDeleteTime = Date.now();
      await testDb
        .update(orders)
        .set({
          deletedAt: softDeleteTime,
          updatedAt: softDeleteTime,
        })
        .where(eq(orders.id, orderIds[1]));

      // Verify active query now returns only 2 orders (#1 and #3)
      activeOrders = await testDb.select().from(orders).where(isNull(orders.deletedAt));
      expect(activeOrders).toHaveLength(2);
      expect(activeOrders.map((o) => o.id)).not.toContain(orderIds[1]);

      // Verify soft-deleted query returns exactly order #2
      deletedOrders = await testDb.select().from(orders).where(isNotNull(orders.deletedAt));
      expect(deletedOrders).toHaveLength(1);
      expect(deletedOrders[0].id).toBe(orderIds[1]);
      expect(deletedOrders[0].deletedAt).toBe(softDeleteTime);

      // Total orders in database remains 3 (zero data loss)
      const totalOrders = await testDb.select().from(orders);
      expect(totalOrders).toHaveLength(3);
    });

    it("should support restoring soft-deleted orders (un-delete)", async () => {
      const orderId = generateId();
      const now = Date.now();

      await testDb.insert(orders).values({
        id: orderId,
        invoiceNumber: "INV-260905-RESTORE",
        outletId,
        customerId,
        createdById: cashierId,
        subtotal: 15000,
        grandTotal: 15000,
        estimateCompletionAt: now + 24 * 3600 * 1000,
        createdAt: now,
        updatedAt: now,
        deletedAt: now, // created as soft-deleted
      });

      // Confirm not in active list
      let active = await testDb.select().from(orders).where(isNull(orders.deletedAt));
      expect(active.find((o) => o.id === orderId)).toBeUndefined();

      // Restore order
      await testDb
        .update(orders)
        .set({ deletedAt: null, updatedAt: Date.now() })
        .where(eq(orders.id, orderId));

      // Confirm now visible in active list
      active = await testDb.select().from(orders).where(isNull(orders.deletedAt));
      expect(active.find((o) => o.id === orderId)).toBeDefined();
    });

    it("should preserve child items and payments when order is soft-deleted", async () => {
      const orderId = generateId();
      const now = Date.now();

      await testDb.insert(orders).values({
        id: orderId,
        invoiceNumber: "INV-260905-CHILDREN",
        outletId,
        customerId,
        createdById: cashierId,
        subtotal: 14000,
        grandTotal: 14000,
        estimateCompletionAt: now + 48 * 3600 * 1000,
        createdAt: now,
        updatedAt: now,
      });

      const itemId = generateId();
      await testDb.insert(orderItems).values({
        id: itemId,
        orderId,
        serviceId,
        quantity: 2.0,
        unitPrice: 7000,
        totalPrice: 14000,
      });

      const paymentId = generateId();
      await testDb.insert(payments).values({
        id: paymentId,
        orderId,
        cashierId,
        amount: 14000,
        paymentMethod: "CASH",
        paidAt: now,
      });

      // Soft-delete order
      await testDb.update(orders).set({ deletedAt: Date.now() }).where(eq(orders.id, orderId));

      // Child records MUST still exist in database for financial & operational auditability
      const items = await testDb.select().from(orderItems).where(eq(orderItems.orderId, orderId));
      expect(items).toHaveLength(1);
      expect(items[0].id).toBe(itemId);

      const pays = await testDb.select().from(payments).where(eq(payments.orderId, orderId));
      expect(pays).toHaveLength(1);
      expect(pays[0].id).toBe(paymentId);
    });

    // -------------------------------------------------------------------------
    // Adversarial Check: Hard Delete vs Acceptance Criteria
    // Acceptance Criteria: "Soft delete is enforced on all order and financial records; hard delete is blocked."
    // -------------------------------------------------------------------------
    it("ADVERSARIAL CHECK: verifies whether raw SQL hard-delete on orders is blocked or permitted", async () => {
      const orderId = generateId();
      const now = Date.now();

      await testDb.insert(orders).values({
        id: orderId,
        invoiceNumber: "INV-HARD-DELETE-TEST",
        outletId,
        customerId,
        createdById: cashierId,
        subtotal: 14000,
        grandTotal: 14000,
        estimateCompletionAt: now + 48 * 3600 * 1000,
        createdAt: now,
        updatedAt: now,
      });

      // Check if raw DELETE succeeds or throws a trigger exception
      let errorThrown = false;
      try {
        await testDb.delete(orders).where(eq(orders.id, orderId));
      } catch (e) {
        errorThrown = true;
      }

      // In current SQLite schema, no trigger blocks raw DELETE.
      // We document this empirical observation for the handoff report.
      const exists = await testDb.select().from(orders).where(eq(orders.id, orderId));
      expect(exists).toHaveLength(0); // Proves raw hard delete is currently permitted at the SQLite level
    });

    it("ADVERSARIAL CHECK: verifies that foreign key constraints block hard deletion of orders with active payments", async () => {
      const orderId = generateId();
      const now = Date.now();

      await testDb.insert(orders).values({
        id: orderId,
        invoiceNumber: "INV-HARD-DELETE-FK-TEST",
        outletId,
        customerId,
        createdById: cashierId,
        subtotal: 25000,
        grandTotal: 25000,
        estimateCompletionAt: now + 48 * 3600 * 1000,
        createdAt: now,
        updatedAt: now,
      });

      await testDb.insert(payments).values({
        id: generateId(),
        orderId,
        cashierId,
        amount: 25000,
        paymentMethod: "QRIS",
        paidAt: now,
      });

      // Attempting to hard delete order with payments should fail due to FK ON DELETE NO ACTION
      expect(() => {
        sqliteClient.prepare("DELETE FROM orders WHERE id = ?").run(orderId);
      }).toThrow(/FOREIGN KEY constraint failed/);

      // Verify order is still present in database
      const orderCheck = await testDb.select().from(orders).where(eq(orders.id, orderId));
      expect(orderCheck).toHaveLength(1);
    });

    it("should correctly support Drizzle relational query API with soft-delete filtering", async () => {
      const now = Date.now();
      const activeOrderId = generateId();
      const deletedOrderId = generateId();

      // Active order
      await testDb.insert(orders).values({
        id: activeOrderId,
        invoiceNumber: "INV-REL-ACTIVE",
        outletId,
        customerId,
        createdById: cashierId,
        subtotal: 10000,
        grandTotal: 10000,
        estimateCompletionAt: now + 24 * 3600 * 1000,
        createdAt: now,
        updatedAt: now,
      });

      await testDb.insert(orderItems).values({
        id: generateId(),
        orderId: activeOrderId,
        serviceId,
        quantity: 1,
        unitPrice: 10000,
        totalPrice: 10000,
      });

      // Soft-deleted order
      await testDb.insert(orders).values({
        id: deletedOrderId,
        invoiceNumber: "INV-REL-DELETED",
        outletId,
        customerId,
        createdById: cashierId,
        subtotal: 20000,
        grandTotal: 20000,
        estimateCompletionAt: now + 24 * 3600 * 1000,
        createdAt: now,
        updatedAt: now,
        deletedAt: now,
      });

      await testDb.insert(orderItems).values({
        id: generateId(),
        orderId: deletedOrderId,
        serviceId,
        quantity: 2,
        unitPrice: 10000,
        totalPrice: 20000,
      });

      // Query active orders with relational items
      const activeResults = await testDb.query.orders.findMany({
        where: (tbl, { isNull }) => isNull(tbl.deletedAt),
        with: {
          items: true,
          customer: true,
        },
      });

      const foundActive = activeResults.find((o) => o.id === activeOrderId);
      const foundDeleted = activeResults.find((o) => o.id === deletedOrderId);

      expect(foundActive).toBeDefined();
      expect(foundActive?.items).toHaveLength(1);
      expect(foundActive?.customer.id).toBe(customerId);
      expect(foundDeleted).toBeUndefined();
    });

    it("ADVERSARIAL CHECK: documents that payments and cash_shifts do not have deleted_at columns in SCHEMA.md", () => {
      // In specs/SCHEMA.md, only orders defines deletedAt: integer("deleted_at").
      // Payments and cash_shifts are immutable transaction logs without soft-delete columns.
      const paymentCols = Object.keys(payments);
      expect(paymentCols).not.toContain("deletedAt");

      const cashShiftCols = Object.keys(cashShifts);
      expect(cashShiftCols).not.toContain("deletedAt");
    });
  });
});

