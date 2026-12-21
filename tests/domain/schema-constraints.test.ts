import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "../../src/db/schema";
import { eq } from "drizzle-orm";
import fs from "fs";
import path from "path";
import os from "os";
import { seed } from "../../src/db/seed";
import { uuidv7 } from "uuidv7";

describe("SQLite Database Schema Constraints & Integrity Suite", () => {
  let sqlite: Database.Database;
  let db: ReturnType<typeof drizzle<typeof schema>>;

  // Helper valid IDs for seeded entities
  const testOutletId = uuidv7();
  const testCashierId = uuidv7();
  const testCustomerId = uuidv7();
  const testServiceId = uuidv7();

  beforeEach(() => {
    // Create an isolated in-memory SQLite database
    sqlite = new Database(":memory:");
    sqlite.pragma("journal_mode = WAL");
    sqlite.pragma("foreign_keys = ON");

    // Execute the exact production migration DDL
    const migrationPath = path.resolve(
      __dirname,
      "../../src/db/migrations/0000_low_lord_hawal.sql"
    );
    const ddl = fs.readFileSync(migrationPath, "utf-8");
    const statements = ddl.split("--> statement-breakpoint");

    for (const stmt of statements) {
      const cleanStmt = stmt.trim();
      if (cleanStmt) {
        sqlite.exec(cleanStmt);
      }
    }

    db = drizzle(sqlite, { schema });

    const now = Date.now();

    // Insert baseline valid parents
    sqlite
      .prepare(
        `INSERT INTO outlets (id, name, address, phone, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        testOutletId,
        "Outlet Test Central",
        "Jl. Percobaan No. 1",
        "081200000001",
        now,
        now
      );

    sqlite
      .prepare(
        `INSERT INTO users (id, outlet_id, full_name, username, password_hash, role, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        testCashierId,
        testOutletId,
        "Kasir Utama",
        "cashier_baseline",
        "hash_pwd",
        "CASHIER",
        now,
        now
      );

    sqlite
      .prepare(
        `INSERT INTO customers (id, outlet_id, name, phone, address, total_orders, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        testCustomerId,
        testOutletId,
        "Pelanggan Setia",
        "081299999999",
        "Jl. Mawar 4",
        0,
        now,
        now
      );

    sqlite
      .prepare(
        `INSERT INTO services (id, outlet_id, name, unit_type, price_per_unit, min_unit, duration_hours, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        testServiceId,
        testOutletId,
        "Cuci Komplit Reguler",
        "KG",
        7000,
        3.0,
        48,
        1,
        now,
        now
      );
  });

  afterEach(() => {
    sqlite.close();
  });

  // =========================================================================
  // 1. UNIQUE Constraints
  // =========================================================================
  describe("UNIQUE Constraints Enforcement", () => {
    describe("users.username UNIQUE", () => {
      it("should prevent duplicate username insertion via raw SQL", () => {
        const now = Date.now();
        expect(() => {
          sqlite
            .prepare(
              `INSERT INTO users (id, outlet_id, full_name, username, password_hash, role, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              uuidv7(),
              testOutletId,
              "Second User",
              "cashier_baseline", // Duplicate username
              "hash2",
              "CASHIER",
              now,
              now
            );
        }).toThrow(/UNIQUE constraint failed: users\.username/);
      });

      it("should prevent duplicate username insertion via Drizzle ORM", async () => {
        const now = Date.now();
        await expect(
          db.insert(schema.users).values({
            id: uuidv7(),
            outletId: testOutletId,
            fullName: "Another Cashier",
            username: "cashier_baseline", // Duplicate
            passwordHash: "secret",
            role: "CASHIER",
            createdAt: now,
            updatedAt: now,
          })
        ).rejects.toThrow(/UNIQUE constraint failed: users\.username/);
      });
    });

    describe("orders.invoice_number UNIQUE", () => {
      const firstOrderId = uuidv7();
      const invoiceNumber = "INV-260905-888";

      beforeEach(() => {
        const now = Date.now();
        sqlite
          .prepare(
            `INSERT INTO orders (id, invoice_number, outlet_id, customer_id, created_by_id,
                                 laundry_status, payment_status, subtotal, grand_total,
                                 estimate_completion_at, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            firstOrderId,
            invoiceNumber,
            testOutletId,
            testCustomerId,
            testCashierId,
            "RECEIVED",
            "UNPAID",
            21000,
            21000,
            now + 172800000,
            now,
            now
          );
      });

      it("should prevent duplicate invoice_number via raw SQL", () => {
        const now = Date.now();
        expect(() => {
          sqlite
            .prepare(
              `INSERT INTO orders (id, invoice_number, outlet_id, customer_id, created_by_id,
                                   laundry_status, payment_status, subtotal, grand_total,
                                   estimate_completion_at, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              uuidv7(),
              invoiceNumber, // Duplicate invoice number!
              testOutletId,
              testCustomerId,
              testCashierId,
              "RECEIVED",
              "UNPAID",
              30000,
              30000,
              now + 172800000,
              now,
              now
            );
        }).toThrow(/UNIQUE constraint failed: orders\.invoice_number/);
      });

      it("should prevent duplicate invoice_number via Drizzle ORM", async () => {
        const now = Date.now();
        await expect(
          db.insert(schema.orders).values({
            id: uuidv7(),
            invoiceNumber: invoiceNumber, // Duplicate!
            outletId: testOutletId,
            customerId: testCustomerId,
            createdById: testCashierId,
            subtotal: 50000,
            grandTotal: 50000,
            estimateCompletionAt: now + 172800000,
            createdAt: now,
            updatedAt: now,
          })
        ).rejects.toThrow(/UNIQUE constraint failed: orders\.invoice_number/);
      });
    });
  });

  // =========================================================================
  // 2. FOREIGN KEY Constraints
  // =========================================================================
  describe("FOREIGN KEY Constraints Enforcement", () => {
    const fakeId = "00000000-0000-0000-0000-000000000000";

    it("should reject user with invalid outlet_id", () => {
      const now = Date.now();
      expect(() => {
        sqlite
          .prepare(
            `INSERT INTO users (id, outlet_id, full_name, username, password_hash, role, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            uuidv7(),
            fakeId,
            "Fake User",
            "fake_user",
            "pwd",
            "CASHIER",
            now,
            now
          );
      }).toThrow(/FOREIGN KEY constraint failed/);
    });

    it("should reject customer with invalid outlet_id", () => {
      const now = Date.now();
      expect(() => {
        sqlite
          .prepare(
            `INSERT INTO customers (id, outlet_id, name, phone, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(uuidv7(), fakeId, "Bad Cust", "081234567890", now, now);
      }).toThrow(/FOREIGN KEY constraint failed/);
    });

    it("should reject service with invalid outlet_id", () => {
      const now = Date.now();
      expect(() => {
        sqlite
          .prepare(
            `INSERT INTO services (id, outlet_id, name, unit_type, price_per_unit, duration_hours, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(uuidv7(), fakeId, "Bad Service", "KG", 10000, 24, now, now);
      }).toThrow(/FOREIGN KEY constraint failed/);
    });

    it("should reject order with invalid outlet_id", () => {
      const now = Date.now();
      expect(() => {
        sqlite
          .prepare(
            `INSERT INTO orders (id, invoice_number, outlet_id, customer_id, created_by_id,
                                 subtotal, grand_total, estimate_completion_at, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            uuidv7(),
            "INV-FAIL-1",
            fakeId,
            testCustomerId,
            testCashierId,
            10000,
            10000,
            now,
            now,
            now
          );
      }).toThrow(/FOREIGN KEY constraint failed/);
    });

    it("should reject order with invalid customer_id", () => {
      const now = Date.now();
      expect(() => {
        sqlite
          .prepare(
            `INSERT INTO orders (id, invoice_number, outlet_id, customer_id, created_by_id,
                                 subtotal, grand_total, estimate_completion_at, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            uuidv7(),
            "INV-FAIL-2",
            testOutletId,
            fakeId,
            testCashierId,
            10000,
            10000,
            now,
            now,
            now
          );
      }).toThrow(/FOREIGN KEY constraint failed/);
    });

    it("should reject order with invalid created_by_id", () => {
      const now = Date.now();
      expect(() => {
        sqlite
          .prepare(
            `INSERT INTO orders (id, invoice_number, outlet_id, customer_id, created_by_id,
                                 subtotal, grand_total, estimate_completion_at, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            uuidv7(),
            "INV-FAIL-3",
            testOutletId,
            testCustomerId,
            fakeId,
            10000,
            10000,
            now,
            now,
            now
          );
      }).toThrow(/FOREIGN KEY constraint failed/);
    });

    it("should reject order_item with invalid order_id", () => {
      expect(() => {
        sqlite
          .prepare(
            `INSERT INTO order_items (id, order_id, service_id, quantity, unit_price, total_price)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(uuidv7(), fakeId, testServiceId, 3.5, 7000, 24500);
      }).toThrow(/FOREIGN KEY constraint failed/);
    });

    it("should reject order_item with invalid service_id", () => {
      // First create a valid order
      const validOrderId = uuidv7();
      const now = Date.now();
      sqlite
        .prepare(
          `INSERT INTO orders (id, invoice_number, outlet_id, customer_id, created_by_id,
                               subtotal, grand_total, estimate_completion_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          validOrderId,
          "INV-TEST-ITEM",
          testOutletId,
          testCustomerId,
          testCashierId,
          10000,
          10000,
          now,
          now,
          now
        );

      expect(() => {
        sqlite
          .prepare(
            `INSERT INTO order_items (id, order_id, service_id, quantity, unit_price, total_price)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(uuidv7(), validOrderId, fakeId, 3.5, 7000, 24500);
      }).toThrow(/FOREIGN KEY constraint failed/);
    });

    it("should reject payment with invalid order_id", () => {
      const now = Date.now();
      expect(() => {
        sqlite
          .prepare(
            `INSERT INTO payments (id, order_id, cashier_id, amount, payment_method, paid_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(uuidv7(), fakeId, testCashierId, 25000, "CASH", now);
      }).toThrow(/FOREIGN KEY constraint failed/);
    });

    it("should reject payment with invalid cashier_id", () => {
      const validOrderId = uuidv7();
      const now = Date.now();
      sqlite
        .prepare(
          `INSERT INTO orders (id, invoice_number, outlet_id, customer_id, created_by_id,
                               subtotal, grand_total, estimate_completion_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          validOrderId,
          "INV-TEST-PAY",
          testOutletId,
          testCustomerId,
          testCashierId,
          10000,
          10000,
          now,
          now,
          now
        );

      expect(() => {
        sqlite
          .prepare(
            `INSERT INTO payments (id, order_id, cashier_id, amount, payment_method, paid_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(uuidv7(), validOrderId, fakeId, 25000, "CASH", now);
      }).toThrow(/FOREIGN KEY constraint failed/);
    });

    it("should reject cash_shifts with invalid outlet_id or cashier_id", () => {
      const now = Date.now();
      expect(() => {
        sqlite
          .prepare(
            `INSERT INTO cash_shifts (id, outlet_id, cashier_id, opened_at, start_cash)
             VALUES (?, ?, ?, ?, ?)`
          )
          .run(uuidv7(), fakeId, testCashierId, now, 100000);
      }).toThrow(/FOREIGN KEY constraint failed/);

      expect(() => {
        sqlite
          .prepare(
            `INSERT INTO cash_shifts (id, outlet_id, cashier_id, opened_at, start_cash)
             VALUES (?, ?, ?, ?, ?)`
          )
          .run(uuidv7(), testOutletId, fakeId, now, 100000);
      }).toThrow(/FOREIGN KEY constraint failed/);
    });
  });

  // =========================================================================
  // 3. Cascade Deletion Behavior (orders -> order_items)
  // =========================================================================
  describe("Cascade Delete on order_items", () => {
    it("should automatically delete child order_items when parent order is deleted", () => {
      const orderId = uuidv7();
      const item1Id = uuidv7();
      const item2Id = uuidv7();
      const now = Date.now();

      // Insert parent order
      sqlite
        .prepare(
          `INSERT INTO orders (id, invoice_number, outlet_id, customer_id, created_by_id,
                               subtotal, grand_total, estimate_completion_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          orderId,
          "INV-CASCADE-001",
          testOutletId,
          testCustomerId,
          testCashierId,
          35000,
          35000,
          now,
          now,
          now
        );

      // Insert two child items
      sqlite
        .prepare(
          `INSERT INTO order_items (id, order_id, service_id, quantity, unit_price, total_price)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(item1Id, orderId, testServiceId, 3.0, 7000, 21000);

      sqlite
        .prepare(
          `INSERT INTO order_items (id, order_id, service_id, quantity, unit_price, total_price)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(item2Id, orderId, testServiceId, 2.0, 7000, 14000);

      // Confirm items exist
      const beforeCount = sqlite
        .prepare(`SELECT COUNT(*) as cnt FROM order_items WHERE order_id = ?`)
        .get(orderId) as { cnt: number };
      expect(beforeCount.cnt).toBe(2);

      // Delete parent order
      sqlite.prepare(`DELETE FROM orders WHERE id = ?`).run(orderId);

      // Confirm child items were CASCADE DELETED
      const afterCount = sqlite
        .prepare(`SELECT COUNT(*) as cnt FROM order_items WHERE order_id = ?`)
        .get(orderId) as { cnt: number };
      expect(afterCount.cnt).toBe(0);
    });
  });

  // =========================================================================
  // 4. FK Restrict / Protection against deleting Order with Payments
  // =========================================================================
  describe("FK Restrict on orders with payments", () => {
    it("should prevent deleting an order if payments exist (NO ACTION / RESTRICT)", () => {
      const orderId = uuidv7();
      const paymentId = uuidv7();
      const now = Date.now();

      // Insert parent order
      sqlite
        .prepare(
          `INSERT INTO orders (id, invoice_number, outlet_id, customer_id, created_by_id,
                               subtotal, grand_total, estimate_completion_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          orderId,
          "INV-PAY-RESTRICT",
          testOutletId,
          testCustomerId,
          testCashierId,
          20000,
          20000,
          now,
          now,
          now
        );

      // Insert payment referencing order
      sqlite
        .prepare(
          `INSERT INTO payments (id, order_id, cashier_id, amount, payment_method, paid_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(paymentId, orderId, testCashierId, 20000, "CASH", now);

      // Attempting to delete order should fail due to FK protection
      expect(() => {
        sqlite.prepare(`DELETE FROM orders WHERE id = ?`).run(orderId);
      }).toThrow(/FOREIGN KEY constraint failed/);
    });
  });

  // =========================================================================
  // 5. NOT NULL Constraints Enforcement
  // =========================================================================
  describe("NOT NULL Constraints Enforcement", () => {
    it("should reject outlet without required name", () => {
      const now = Date.now();
      expect(() => {
        sqlite
          .prepare(
            `INSERT INTO outlets (id, address, phone, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?)`
          )
          .run(uuidv7(), "Jl. Test", "081234567890", now, now);
      }).toThrow(/NOT NULL constraint failed: outlets\.name/);
    });

    it("should reject user without required password_hash or role", () => {
      const now = Date.now();
      expect(() => {
        sqlite
          .prepare(
            `INSERT INTO users (id, outlet_id, full_name, username, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(uuidv7(), testOutletId, "No Hash User", "no_hash", now, now);
      }).toThrow(/NOT NULL constraint failed/);
    });

    it("should reject order without required subtotal or grand_total", () => {
      const now = Date.now();
      expect(() => {
        sqlite
          .prepare(
            `INSERT INTO orders (id, invoice_number, outlet_id, customer_id, created_by_id,
                                 estimate_completion_at, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            uuidv7(),
            "INV-NO-TOTALS",
            testOutletId,
            testCustomerId,
            testCashierId,
            now,
            now,
            now
          );
      }).toThrow(/NOT NULL constraint failed/);
    });
  });

  // =========================================================================
  // 6. Seeded Database File (built from migration + seed script, dummy data)
  // =========================================================================
  describe("Seeded database file verification", () => {
    let tmpDir: string;
    let seededPath: string;

    beforeEach(async () => {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "laundryos-seed-"));
      seededPath = path.join(tmpDir, "seeded.db");
      const seedClient = new Database(seededPath);
      seedClient.pragma("foreign_keys = ON");
      const ddl = fs.readFileSync(
        path.resolve(__dirname, "../../src/db/migrations/0000_low_lord_hawal.sql"),
        "utf-8"
      );
      for (const stmt of ddl.split("--> statement-breakpoint")) {
        if (stmt.trim()) seedClient.exec(stmt.trim());
      }
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      try {
        await seed(drizzle(seedClient, { schema }) as any);
      } finally {
        logSpy.mockRestore();
        seedClient.close();
      }
    });

    afterEach(() => {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    });

    it("should contain all 9 required tables and 2 unique indexes", () => {
      const liveSqlite = new Database(seededPath);
      try {
        const tables = liveSqlite
          .prepare(
            `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`
          )
          .all()
          .map((r: any) => r.name);

        const expectedTables = [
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

        expectedTables.forEach((tbl) => {
          expect(tables).toContain(tbl);
        });

        const indexes = liveSqlite
          .prepare(`SELECT name FROM sqlite_master WHERE type = 'index'`)
          .all()
          .map((r: any) => r.name);

        expect(indexes).toContain("users_username_unique");
        expect(indexes).toContain("orders_invoice_number_unique");
      } finally {
        liveSqlite.close();
      }
    });

    it("should contain seeded records matching specification", () => {
      const liveSqlite = new Database(seededPath);
      try {
        const outletCount = liveSqlite
          .prepare(`SELECT count(*) as count FROM outlets`)
          .get() as { count: number };
        expect(outletCount.count).toBeGreaterThanOrEqual(1);

        const usersList = liveSqlite
          .prepare(`SELECT username, role FROM users`)
          .all() as { username: string; role: string }[];
        const usernames = usersList.map((u) => u.username);
        expect(usernames).toContain("owner");
        expect(usernames).toContain("cashier");
        expect(usernames).toContain("operator");

        const servicesList = liveSqlite
          .prepare(`SELECT name FROM services`)
          .all();
        expect(servicesList.length).toBeGreaterThanOrEqual(4);

        const customerCount = liveSqlite
          .prepare(`SELECT count(*) as count FROM customers`)
          .get() as { count: number };
        expect(customerCount.count).toBeGreaterThanOrEqual(1);
      } finally {
        liveSqlite.close();
      }
    });

    it("should reject inserting duplicate username", () => {
      const liveSqlite = new Database(seededPath);
      liveSqlite.pragma("foreign_keys = ON");
      const outlet = liveSqlite
        .prepare(`SELECT id FROM outlets LIMIT 1`)
        .get() as { id: string };
      const now = Date.now();

      try {
        expect(() => {
          liveSqlite
            .prepare(
              `INSERT INTO users (id, outlet_id, full_name, username, password_hash, role, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(uuidv7(), outlet.id, "Duplicate Cashier", "cashier", "pwd", "CASHIER", now, now);
        }).toThrow(/UNIQUE constraint failed: users\.username/);
      } finally {
        liveSqlite.close();
      }
    });

    it("should reject inserting invalid foreign key", () => {
      const liveSqlite = new Database(seededPath);
      liveSqlite.pragma("foreign_keys = ON");
      const now = Date.now();

      try {
        expect(() => {
          liveSqlite
            .prepare(
              `INSERT INTO customers (id, outlet_id, name, phone, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?)`
            )
            .run(uuidv7(), "non-existent-outlet-uuid", "Ghost Customer", "0812-0000-0001", now, now);
        }).toThrow(/FOREIGN KEY constraint failed/);
      } finally {
        liveSqlite.close();
      }
    });
  });
});
