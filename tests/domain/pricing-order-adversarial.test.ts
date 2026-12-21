import { describe, it, expect, beforeEach, afterEach } from "vitest";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { eq, and, isNull, isNotNull } from "drizzle-orm";
import * as fs from "fs";
import * as path from "path";
import { generateId } from "../../src/db/index";
import * as schema from "../../src/db/schema";
import {
  outlets,
  users,
  customers,
  services,
  orders,
  orderItems,
  orderActivityLogs,
  payments,
  cashShifts,
} from "../../src/db/schema";
import {
  calculateLineItemTotal,
  calculateOrderTotals,
} from "../../src/domain/pricing";
import {
  createOrder,
  transitionOrderStatus,
  getOrderById,
  getOrderByInvoice,
  softDeleteOrder,
} from "../../src/services/order.service";
import {
  InvalidStateTransitionError,
  UnauthorizedVoidError,
  OrderNotFoundError,
  MissingRackLocationError,
} from "../../src/domain/exceptions";
import { createOrderSchema } from "../../src/domain/validation";

describe("Milestone M2 Adversarial Challenge: Pricing & Order Service", () => {
  // =========================================================================
  // 1. FLOATING-POINT DECIMAL WEIGHTS & MINIMUM UNIT THRESHOLDS
  // =========================================================================
  describe("1. Floating-Point Decimal Weights & Thresholds", () => {
    describe("Decimal weights calculations (0.001, 1.999, 2.45, 1000.55)", () => {
      it("should handle tiny decimal weight (0.001 kg) with default minUnit (1.0 kg)", () => {
        // 0.001 < 1.0 -> min applied -> billable = 1.0, totalPrice = 1.0 * 7000 = 7000
        const result = calculateLineItemTotal(0.001, 7000, 1.0);
        expect(result.measuredQuantity).toBe(0.001);
        expect(result.billableQuantity).toBe(1.0);
        expect(result.totalPrice).toBe(7000);
        expect(result.isMinimumApplied).toBe(true);
      });

      it("should handle tiny decimal weight (0.001 kg) when minUnit is smaller (0.0005 kg)", () => {
        // 0.001 > 0.0005 -> no min applied -> billable = 0.001, totalPrice = Math.round(0.001 * 7000) = 7
        const result = calculateLineItemTotal(0.001, 7000, 0.0005);
        expect(result.measuredQuantity).toBe(0.001);
        expect(result.billableQuantity).toBe(0.001);
        expect(result.totalPrice).toBe(7);
        expect(result.isMinimumApplied).toBe(false);
      });

      it("should handle weight just below integer threshold (1.999 kg) with minUnit = 1.0", () => {
        // 1.999 * 7000 = 13993
        const result = calculateLineItemTotal(1.999, 7000, 1.0);
        expect(result.measuredQuantity).toBe(1.999);
        expect(result.billableQuantity).toBe(1.999);
        expect(result.totalPrice).toBe(13993);
        expect(result.isMinimumApplied).toBe(false);
      });

      it("should handle weight just below integer threshold (1.999 kg) when minUnit = 2.0", () => {
        // 1.999 < 2.0 -> min applied -> billable = 2.0, totalPrice = 2.0 * 7000 = 14000
        const result = calculateLineItemTotal(1.999, 7000, 2.0);
        expect(result.measuredQuantity).toBe(1.999);
        expect(result.billableQuantity).toBe(2.0);
        expect(result.totalPrice).toBe(14000);
        expect(result.isMinimumApplied).toBe(true);
      });

      it("should calculate typical 2-decimal weight (2.45 kg) with minUnit = 1.0", () => {
        // 2.45 * 7000 = 17150
        const result = calculateLineItemTotal(2.45, 7000, 1.0);
        expect(result.measuredQuantity).toBe(2.45);
        expect(result.billableQuantity).toBe(2.45);
        expect(result.totalPrice).toBe(17150);
        expect(result.isMinimumApplied).toBe(false);
      });

      it("should calculate large commercial order weight (1000.55 kg) with minUnit = 1.0", () => {
        // 1000.55 * 7000 = 7003850
        const result = calculateLineItemTotal(1000.55, 7000, 1.0);
        expect(result.measuredQuantity).toBe(1000.55);
        expect(result.billableQuantity).toBe(1000.55);
        expect(result.totalPrice).toBe(7003850);
        expect(result.isMinimumApplied).toBe(false);
      });

      it("should handle micro-weights (1e-6 kg) correctly clamping to minUnit", () => {
        const result = calculateLineItemTotal(0.000001, 8000, 3.0);
        expect(result.measuredQuantity).toBe(0.000001);
        expect(result.billableQuantity).toBe(3.0);
        expect(result.totalPrice).toBe(24000);
        expect(result.isMinimumApplied).toBe(true);
      });

      it("should avoid floating point precision artifacts (e.g. 0.29 * 10000)", () => {
        // In JS: 0.29 * 10000 = 2899.9999999999995 -> Math.round gives 2900
        const result = calculateLineItemTotal(0.29, 10000, 0.1);
        expect(result.totalPrice).toBe(2900);
        expect(Number.isInteger(result.totalPrice)).toBe(true);
      });

      it("should avoid floating point precision artifacts for 1.14 * 7000", () => {
        // In JS: 1.14 * 7000 = 7980.000000000001 -> Math.round gives 7980
        const result = calculateLineItemTotal(1.14, 7000, 1.0);
        expect(result.totalPrice).toBe(7980);
        expect(Number.isInteger(result.totalPrice)).toBe(true);
      });
    });

    describe("Zero, negative, and invalid weights", () => {
      it("should throw error on exact zero weight (0)", () => {
        expect(() => calculateLineItemTotal(0, 7000, 1.0)).toThrow(
          "Quantity must be greater than zero"
        );
      });

      it("should throw error on negative weight (-0.001)", () => {
        expect(() => calculateLineItemTotal(-0.001, 7000, 1.0)).toThrow(
          "Quantity must be greater than zero"
        );
      });

      it("should throw error on negative integer weight (-5)", () => {
        expect(() => calculateLineItemTotal(-5, 7000, 1.0)).toThrow(
          "Quantity must be greater than zero"
        );
      });

      it("should throw error on NaN quantity", () => {
        expect(() => calculateLineItemTotal(NaN, 7000, 1.0)).toThrow(
          "Quantity must be greater than zero"
        );
      });

      it("should throw error on non-number quantities", () => {
        expect(() => calculateLineItemTotal("2.5" as any, 7000, 1.0)).toThrow(
          "Quantity must be greater than zero"
        );
        expect(() => calculateLineItemTotal(null as any, 7000, 1.0)).toThrow(
          "Quantity must be greater than zero"
        );
        expect(() => calculateLineItemTotal(undefined as any, 7000, 1.0)).toThrow(
          "Quantity must be greater than zero"
        );
      });
    });

    describe("Weights below minUnit vs above minUnit boundary behavior", () => {
      const minUnit = 3.0;
      const unitPrice = 10000;

      it("should apply minimum when weight is epsilon below minUnit (2.999999)", () => {
        const result = calculateLineItemTotal(2.999999, unitPrice, minUnit);
        expect(result.billableQuantity).toBe(minUnit);
        expect(result.totalPrice).toBe(30000);
        expect(result.isMinimumApplied).toBe(true);
      });

      it("should NOT apply minimum when weight equals minUnit exactly (3.0)", () => {
        const result = calculateLineItemTotal(3.0, unitPrice, minUnit);
        expect(result.billableQuantity).toBe(3.0);
        expect(result.totalPrice).toBe(30000);
        expect(result.isMinimumApplied).toBe(false);
      });

      it("should NOT apply minimum when weight is epsilon above minUnit (3.000001)", () => {
        const result = calculateLineItemTotal(3.000001, unitPrice, minUnit);
        expect(result.billableQuantity).toBe(3.000001);
        expect(result.totalPrice).toBe(30000); // 3.000001 * 10000 = 30000.01 -> rounds to 30000
        expect(result.isMinimumApplied).toBe(false);
      });

      it("should safely fall back to 1.0 when minUnit is invalid (0, negative, NaN)", () => {
        // minUnit = 0
        const res0 = calculateLineItemTotal(0.5, 7000, 0);
        expect(res0.billableQuantity).toBe(1.0);
        expect(res0.isMinimumApplied).toBe(true);

        // minUnit = -2
        const resNeg = calculateLineItemTotal(0.5, 7000, -2);
        expect(resNeg.billableQuantity).toBe(1.0);
        expect(resNeg.isMinimumApplied).toBe(true);

        // minUnit = NaN
        const resNaN = calculateLineItemTotal(0.5, 7000, NaN);
        expect(resNaN.billableQuantity).toBe(1.0);
        expect(resNaN.isMinimumApplied).toBe(true);
      });
    });
  });

  // =========================================================================
  // 2. DISCOUNT EDGE CASES
  // =========================================================================
  describe("2. Discount Edge Cases (calculateOrderTotals)", () => {
    it("should clamp discount to subtotal when discount > subtotal (discount capping)", () => {
      const items = [{ totalPrice: 40000 }, { totalPrice: 10000 }];
      // Subtotal = 50,000; Discount = 75,000 (exceeds subtotal by 25,000)
      const result = calculateOrderTotals(items, 75000);

      expect(result.subtotal).toBe(50000);
      expect(result.discount).toBe(50000); // Clamped to subtotal
      expect(result.grandTotal).toBe(0); // Never negative!
    });

    it("should clamp negative discount to 0 and not increase grandTotal", () => {
      const items = [{ totalPrice: 50000 }];
      // Subtotal = 50,000; Negative discount = -10,000
      const result = calculateOrderTotals(items, -10000);

      expect(result.subtotal).toBe(50000);
      expect(result.discount).toBe(0); // Clamped to 0
      expect(result.grandTotal).toBe(50000); // Does NOT become 60,000!
    });

    it("should handle negative zero (-0) discount identically to 0", () => {
      const items = [{ totalPrice: 30000 }];
      const result = calculateOrderTotals(items, -0);

      expect(result.subtotal).toBe(30000);
      expect(result.discount).toBe(0);
      expect(result.grandTotal).toBe(30000);
    });

    it("should handle boundary discount = exactly subtotal", () => {
      const items = [{ totalPrice: 25000 }];
      const result = calculateOrderTotals(items, 25000);

      expect(result.subtotal).toBe(25000);
      expect(result.discount).toBe(25000);
      expect(result.grandTotal).toBe(0);
    });

    it("should handle boundary discount = subtotal - 1", () => {
      const items = [{ totalPrice: 25000 }];
      const result = calculateOrderTotals(items, 24999);

      expect(result.subtotal).toBe(25000);
      expect(result.discount).toBe(24999);
      expect(result.grandTotal).toBe(1);
    });

    it("should handle discount = 0", () => {
      const items = [{ totalPrice: 25000 }];
      const result = calculateOrderTotals(items, 0);

      expect(result.subtotal).toBe(25000);
      expect(result.discount).toBe(0);
      expect(result.grandTotal).toBe(25000);
    });

    it("should handle empty items array with positive discount", () => {
      const result = calculateOrderTotals([], 10000);

      expect(result.subtotal).toBe(0);
      expect(result.discount).toBe(0);
      expect(result.grandTotal).toBe(0);
    });

    it("should handle massive discount exceeding billion IDR", () => {
      const items = [{ totalPrice: 50000 }];
      const result = calculateOrderTotals(items, 999999999999);

      expect(result.subtotal).toBe(50000);
      expect(result.discount).toBe(50000);
      expect(result.grandTotal).toBe(0);
    });
  });

  // =========================================================================
  // 3. ORDER SERVICE CONCURRENCY & SOFT-DELETE EXCLUSION
  // =========================================================================
  describe("3. Order Service Concurrency & Soft-Delete Exclusion", () => {
    let sqliteClient: Database.Database;
    let testDb: ReturnType<typeof drizzle>;
    let outletId: string;
    let ownerId: string;
    let cashierId: string;
    let operatorId: string;
    let customerId: string;
    let service1Id: string;
    let service2Id: string;

    beforeEach(() => {
      // In-memory SQLite isolated database
      sqliteClient = new Database(":memory:");
      sqliteClient.pragma("foreign_keys = ON");

      // Apply migrations
      const migrationSqlPath = path.resolve(
        __dirname,
        "../../src/db/migrations/0000_low_lord_hawal.sql"
      );
      const migrationSql = fs.readFileSync(migrationSqlPath, "utf-8");
      const statements = migrationSql
        .split("--> statement-breakpoint")
        .map((s) => s.trim())
        .filter((s) => s.length > 0);

      for (const stmt of statements) {
        sqliteClient.exec(stmt);
      }

      testDb = drizzle(sqliteClient, { schema });

      // Seed baseline entities
      const now = Date.now();
      outletId = generateId();
      sqliteClient
        .prepare(
          "INSERT INTO outlets (id, name, address, phone, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)"
        )
        .run(outletId, "Test Outlet", "Jl. Test 123", "081234567890", now, now);

      ownerId = generateId();
      sqliteClient
        .prepare(
          "INSERT INTO users (id, outlet_id, full_name, username, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
        )
        .run(ownerId, outletId, "Test Owner", "owner_user", "hash", "OWNER", now, now);

      cashierId = generateId();
      sqliteClient
        .prepare(
          "INSERT INTO users (id, outlet_id, full_name, username, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
        )
        .run(cashierId, outletId, "Test Cashier", "cashier_user", "hash", "CASHIER", now, now);

      operatorId = generateId();
      sqliteClient
        .prepare(
          "INSERT INTO users (id, outlet_id, full_name, username, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
        )
        .run(operatorId, outletId, "Test Operator", "operator_user", "hash", "OPERATOR", now, now);

      customerId = generateId();
      sqliteClient
        .prepare(
          "INSERT INTO customers (id, outlet_id, name, phone, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)"
        )
        .run(customerId, outletId, "Pelanggan Setia", "081234567891", now, now);

      service1Id = generateId();
      sqliteClient
        .prepare(
          "INSERT INTO services (id, outlet_id, name, unit_type, price_per_unit, min_unit, duration_hours, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
        )
        .run(service1Id, outletId, "Cuci Komplit", "KG", 7000, 3.0, 48, 1, now, now);

      service2Id = generateId();
      sqliteClient
        .prepare(
          "INSERT INTO services (id, outlet_id, name, unit_type, price_per_unit, min_unit, duration_hours, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
        )
        .run(service2Id, outletId, "Bedcover", "PCS", 25000, 1.0, 24, 1, now, now);
    });

    afterEach(() => {
      sqliteClient.close();
    });

    // -----------------------------------------------------------------------
    // A. Soft-Deleted Order Exclusion
    // -----------------------------------------------------------------------
    describe("Soft-Deleted Order Exclusion Across Order Service Methods", () => {
      it("should reject getOrderById on soft-deleted order with OrderNotFoundError", async () => {
        const order = await createOrder(
          {
            outletId,
            customerName: "Budi",
            customerPhone: "081234567891",
            items: [{ serviceId: service1Id, quantity: 4.0 }],
            paymentMethod: "CASH",
            paidAmount: 28000,
          },
          cashierId,
          testDb as any
        );

        // Active lookup succeeds
        const activeOrder = await getOrderById(order.id, testDb as any);
        expect(activeOrder.id).toBe(order.id);

        // Soft delete the order
        const deleteRes = await softDeleteOrder(order.id, cashierId, testDb as any);
        expect(deleteRes.success).toBe(true);

        // getOrderById MUST throw OrderNotFoundError
        await expect(getOrderById(order.id, testDb as any)).rejects.toThrow(
          OrderNotFoundError
        );
      });

      it("should reject getOrderByInvoice on soft-deleted order with OrderNotFoundError", async () => {
        const order = await createOrder(
          {
            outletId,
            customerName: "Budi",
            customerPhone: "081234567891",
            items: [{ serviceId: service1Id, quantity: 4.0 }],
            paymentMethod: "CASH",
            paidAmount: 28000,
          },
          cashierId,
          testDb as any
        );

        // Soft delete
        await softDeleteOrder(order.id, cashierId, testDb as any);

        // getOrderByInvoice MUST throw OrderNotFoundError
        await expect(getOrderByInvoice(order.invoiceNumber, testDb as any)).rejects.toThrow(
          OrderNotFoundError
        );
      });

      it("should reject transitionOrderStatus on soft-deleted order with OrderNotFoundError", async () => {
        const order = await createOrder(
          {
            outletId,
            customerName: "Budi",
            customerPhone: "081234567891",
            items: [{ serviceId: service1Id, quantity: 4.0 }],
            paymentMethod: "CASH",
            paidAmount: 28000,
          },
          cashierId,
          testDb as any
        );

        // Soft delete
        await softDeleteOrder(order.id, cashierId, testDb as any);

        // Transition attempt MUST fail with OrderNotFoundError
        await expect(
          transitionOrderStatus(
            order.id,
            "WASHING",
            operatorId,
            "OPERATOR",
            undefined,
            undefined,
            undefined,
            testDb as any
          )
        ).rejects.toThrow(OrderNotFoundError);
      });

      it("should reject subsequent softDeleteOrder on already soft-deleted order", async () => {
        const order = await createOrder(
          {
            outletId,
            customerName: "Budi",
            customerPhone: "081234567891",
            items: [{ serviceId: service1Id, quantity: 4.0 }],
            paymentMethod: "CASH",
            paidAmount: 28000,
          },
          cashierId,
          testDb as any
        );

        // First soft delete succeeds
        await softDeleteOrder(order.id, cashierId, testDb as any);

        // Second soft delete must throw OrderNotFoundError
        await expect(
          softDeleteOrder(order.id, cashierId, testDb as any)
        ).rejects.toThrow(OrderNotFoundError);
      });

      it("should preserve child records (items, logs, payments) upon soft delete", async () => {
        const order = await createOrder(
          {
            outletId,
            customerName: "Budi",
            customerPhone: "081234567891",
            items: [{ serviceId: service1Id, quantity: 4.0 }],
            paymentMethod: "CASH",
            paidAmount: 28000,
          },
          cashierId,
          testDb as any
        );

        await softDeleteOrder(order.id, cashierId, testDb as any);

        // Directly query SQLite to verify child records remain intact
        const items = sqliteClient
          .prepare("SELECT * FROM order_items WHERE order_id = ?")
          .all(order.id);
        expect(items.length).toBe(1);

        const logs = sqliteClient
          .prepare("SELECT * FROM order_activity_logs WHERE order_id = ?")
          .all(order.id);
        // Initial RECEIVED log + soft delete log
        expect(logs.length).toBe(2);

        const pays = sqliteClient
          .prepare("SELECT * FROM payments WHERE order_id = ?")
          .all(order.id);
        expect(pays.length).toBe(1);
      });

      it("should generate next invoice sequence without collision when previous order was soft-deleted", async () => {
        const order1 = await createOrder(
          {
            outletId,
            customerName: "Budi 1",
            customerPhone: "081234567891",
            items: [{ serviceId: service1Id, quantity: 3.0 }],
            paymentMethod: "UNPAID",
          },
          cashierId,
          testDb as any
        );

        // Soft delete order 1
        await softDeleteOrder(order1.id, cashierId, testDb as any);

        // Create order 2
        const order2 = await createOrder(
          {
            outletId,
            customerName: "Budi 2",
            customerPhone: "081234567891",
            items: [{ serviceId: service1Id, quantity: 3.0 }],
            paymentMethod: "UNPAID",
          },
          cashierId,
          testDb as any
        );

        // Ensure order 2 has a distinct, incremented invoice number
        expect(order2.invoiceNumber).not.toBe(order1.invoiceNumber);
        expect(order2.id).not.toBe(order1.id);
      });
    });

    // -----------------------------------------------------------------------
    // B. Concurrent State Transitions
    // -----------------------------------------------------------------------
    describe("Concurrent State Transitions & Race Conditions", () => {
      it("should handle concurrent transitions to the same state: exactly 1 succeeds and 1 fails", async () => {
        const order = await createOrder(
          {
            outletId,
            customerName: "Budi Concurrency",
            customerPhone: "081234567891",
            items: [{ serviceId: service1Id, quantity: 3.5 }],
            paymentMethod: "CASH",
            paidAmount: 24500,
          },
          cashierId,
          testDb as any
        );

        expect(order.laundryStatus).toBe("RECEIVED");

        // Fire 2 concurrent requests trying to transition RECEIVED -> WASHING
        const [res1, res2] = await Promise.allSettled([
          transitionOrderStatus(
            order.id,
            "WASHING",
            operatorId,
            "OPERATOR",
            undefined,
            undefined,
            "Operasi 1",
            testDb as any
          ),
          transitionOrderStatus(
            order.id,
            "WASHING",
            operatorId,
            "OPERATOR",
            undefined,
            undefined,
            "Operasi 2",
            testDb as any
          ),
        ]);

        // Exactly one must be fulfilled, one rejected
        const successes = [res1, res2].filter((r) => r.status === "fulfilled");
        const failures = [res1, res2].filter((r) => r.status === "rejected");

        expect(successes).toHaveLength(1);
        expect(failures).toHaveLength(1);

        // Failure must be an InvalidStateTransitionError because order is already in WASHING
        if (failures[0].status === "rejected") {
          expect(failures[0].reason).toBeInstanceOf(InvalidStateTransitionError);
        }

        // Final order state must be WASHING
        const updated = await getOrderById(order.id, testDb as any);
        expect(updated.laundryStatus).toBe("WASHING");

        // Activity logs must contain exactly 2 entries (initial RECEIVED + 1 WASHING transition)
        const logs = sqliteClient
          .prepare("SELECT * FROM order_activity_logs WHERE order_id = ? ORDER BY created_at ASC")
          .all(order.id);
        expect(logs).toHaveLength(2);
      });

      it("should handle race between WASHING transition and unauthorized CASHIER VOID", async () => {
        const order = await createOrder(
          {
            outletId,
            customerName: "Budi Race",
            customerPhone: "081234567891",
            items: [{ serviceId: service1Id, quantity: 3.5 }],
            paymentMethod: "CASH",
            paidAmount: 24500,
          },
          cashierId,
          testDb as any
        );

        // Operator begins WASHING
        await transitionOrderStatus(
          order.id,
          "WASHING",
          operatorId,
          "OPERATOR",
          undefined,
          undefined,
          undefined,
          testDb as any
        );

        // Cashier attempts to VOID while order is in WASHING -> must fail with UnauthorizedVoidError!
        await expect(
          transitionOrderStatus(
            order.id,
            "VOID",
            cashierId,
            "CASHIER",
            undefined,
            "Pelanggan minta batal",
            undefined,
            testDb as any
          )
        ).rejects.toThrow(UnauthorizedVoidError);

        // But OWNER can VOID at WASHING
        const voidRes = await transitionOrderStatus(
          order.id,
          "VOID",
          ownerId,
          "OWNER",
          undefined,
          "Disetujui Owner",
          undefined,
          testDb as any
        );
        expect(voidRes.success).toBe(true);
        expect(voidRes.order.laundryStatus).toBe("VOID");
      });

      it("should handle concurrent transition and soft delete safely", async () => {
        const order = await createOrder(
          {
            outletId,
            customerName: "Budi Delete Race",
            customerPhone: "081234567891",
            items: [{ serviceId: service1Id, quantity: 3.5 }],
            paymentMethod: "CASH",
            paidAmount: 24500,
          },
          cashierId,
          testDb as any
        );

        // Execute soft delete first
        await softDeleteOrder(order.id, cashierId, testDb as any);

        // Subsequent transition must be rejected with OrderNotFoundError
        await expect(
          transitionOrderStatus(
            order.id,
            "WASHING",
            operatorId,
            "OPERATOR",
            undefined,
            undefined,
            undefined,
            testDb as any
          )
        ).rejects.toThrow(OrderNotFoundError);
      });

      it("should handle 10 parallel transition requests on the same order with strict integrity", async () => {
        const order = await createOrder(
          {
            outletId,
            customerName: "Budi Stress 10",
            customerPhone: "081234567891",
            items: [{ serviceId: service1Id, quantity: 3.0 }],
            paymentMethod: "CASH",
            paidAmount: 21000,
          },
          cashierId,
          testDb as any
        );

        // 10 concurrent requests to advance to WASHING
        const promises = Array.from({ length: 10 }, (_, i) =>
          transitionOrderStatus(
            order.id,
            "WASHING",
            operatorId,
            "OPERATOR",
            undefined,
            undefined,
            `Worker ${i}`,
            testDb as any
          )
        );

        const results = await Promise.allSettled(promises);
        const successes = results.filter((r) => r.status === "fulfilled");
        const failures = results.filter((r) => r.status === "rejected");

        expect(successes).toHaveLength(1);
        expect(failures).toHaveLength(9);

        // All 9 failures must be InvalidStateTransitionError
        for (const failure of failures) {
          if (failure.status === "rejected") {
            expect(failure.reason).toBeInstanceOf(InvalidStateTransitionError);
          }
        }

        // Database must remain clean: 1 order, status WASHING, exactly 2 activity logs
        const finalOrder = sqliteClient
          .prepare("SELECT laundry_status FROM orders WHERE id = ?")
          .get(order.id) as any;
        expect(finalOrder.laundry_status).toBe("WASHING");

        const logs = sqliteClient
          .prepare("SELECT * FROM order_activity_logs WHERE order_id = ?")
          .all(order.id);
        expect(logs).toHaveLength(2);
      });
    });
  });
});
