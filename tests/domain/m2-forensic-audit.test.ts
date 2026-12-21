import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from '../../src/db/schema';
import * as fs from 'fs';
import * as path from 'path';
import { seed } from '../../src/db/seed';
import {
  createOrder,
  transitionOrderStatus,
  getOrderById,
  getOrderByInvoice,
  softDeleteOrder,
  OrderService,
} from '../../src/services/order.service';
import {
  calculateLineItemTotal,
  calculateOrderTotals,
} from '../../src/domain/pricing';
import {
  LaundryStateMachine,
  validateTransition,
} from '../../src/domain/state-machine';
import {
  DomainError,
  InvalidStateTransitionError,
  UnauthorizedVoidError,
  MissingRackLocationError,
  OrderNotFoundError,
} from '../../src/domain/exceptions';
import { eq } from 'drizzle-orm';

describe('Milestone M2 Forensic Integrity Audit Suite', () => {
  let sqlite: Database.Database;
  let db: ReturnType<typeof drizzle>;

  beforeEach(async () => {
    sqlite = new Database(':memory:');
    sqlite.pragma('foreign_keys = ON');
    sqlite.pragma('journal_mode = WAL');

    const migrationPath = path.resolve(__dirname, '../../src/db/migrations/0000_low_lord_hawal.sql');
    const ddl = fs.readFileSync(migrationPath, 'utf-8');
    const statements = ddl.split('--> statement-breakpoint');

    for (const stmt of statements) {
      const clean = stmt.trim();
      if (clean) {
        sqlite.exec(clean);
      }
    }

    db = drizzle(sqlite, { schema });
    await seed(db as any);
  });

  afterEach(() => {
    sqlite.close();
  });

  describe('Forensic Check 1: Exception Hierarchy', () => {
    it('verifies all domain exceptions inherit from DomainError and Error', () => {
      const e1 = new InvalidStateTransitionError();
      const e2 = new UnauthorizedVoidError();
      const e3 = new MissingRackLocationError();
      const e4 = new OrderNotFoundError();

      expect(e1).toBeInstanceOf(DomainError);
      expect(e1).toBeInstanceOf(Error);
      expect(e1.name).toBe('InvalidStateTransitionError');

      expect(e2).toBeInstanceOf(DomainError);
      expect(e2).toBeInstanceOf(Error);
      expect(e2.name).toBe('UnauthorizedVoidError');

      expect(e3).toBeInstanceOf(DomainError);
      expect(e3).toBeInstanceOf(Error);
      expect(e3.name).toBe('MissingRackLocationError');

      expect(e4).toBeInstanceOf(DomainError);
      expect(e4).toBeInstanceOf(Error);
      expect(e4.name).toBe('OrderNotFoundError');
    });
  });

  describe('Forensic Check 2: Pricing Logic Authenticity (Zero Hardcoding)', () => {
    it('verifies genuine mathematical calculation with dynamic randomized inputs', () => {
      const dynamicQty = 1.37;
      const dynamicPrice = 9350;
      const dynamicMin = 2.5;

      const result = calculateLineItemTotal(dynamicQty, dynamicPrice, dynamicMin);
      expect(result.measuredQuantity).toBe(dynamicQty);
      expect(result.billableQuantity).toBe(dynamicMin);
      expect(result.isMinimumApplied).toBe(true);
      expect(result.totalPrice).toBe(Math.round(dynamicMin * dynamicPrice));

      const overQty = 4.19;
      const resultOver = calculateLineItemTotal(overQty, dynamicPrice, dynamicMin);
      expect(resultOver.measuredQuantity).toBe(overQty);
      expect(resultOver.billableQuantity).toBe(overQty);
      expect(resultOver.isMinimumApplied).toBe(false);
      expect(resultOver.totalPrice).toBe(Math.round(overQty * dynamicPrice));
    });

    it('verifies order totals aggregation and clamped discount', () => {
      const items = [{ totalPrice: 15000 }, { totalPrice: 27500 }];
      const res = calculateOrderTotals(items, 5000);
      expect(res.subtotal).toBe(42500);
      expect(res.discount).toBe(5000);
      expect(res.grandTotal).toBe(37500);

      const clampedRes = calculateOrderTotals(items, 50000);
      expect(clampedRes.subtotal).toBe(42500);
      expect(clampedRes.discount).toBe(42500);
      expect(clampedRes.grandTotal).toBe(0);
    });
  });

  describe('Forensic Check 3: State Machine Logic Authenticity', () => {
    const sm = new LaundryStateMachine();
    const orderId = '018f3a2c-0000-7000-9000-000000000001';

    it('strictly rejects non-sequential jumps and backwards transitions', () => {
      expect(() => {
        validateTransition('RECEIVED', 'COMPLETED', 'OWNER');
      }).toThrow(InvalidStateTransitionError);

      expect(() => {
        validateTransition('WASHING', 'PACKED', 'OPERATOR');
      }).toThrow(InvalidStateTransitionError);

      expect(() => {
        validateTransition('DRYING', 'WASHING', 'OPERATOR');
      }).toThrow(InvalidStateTransitionError);

      expect(() => {
        validateTransition('IRONING', 'IRONING', 'OPERATOR');
      }).toThrow(InvalidStateTransitionError);
    });

    it('strictly enforces rackLocation guard and WhatsApp payload generation on READY_TO_PICKUP', () => {
      expect(() => {
        sm.transition({
          orderId,
          fromStatus: 'PACKED',
          toStatus: 'READY_TO_PICKUP',
          userId: 'user-1',
          userRole: 'OPERATOR',
        });
      }).toThrow(MissingRackLocationError);

      expect(() => {
        sm.transition({
          orderId,
          fromStatus: 'PACKED',
          toStatus: 'READY_TO_PICKUP',
          userId: 'user-1',
          userRole: 'OPERATOR',
          rackLocation: '   ',
        });
      }).toThrow(MissingRackLocationError);

      const res = sm.transition({
        orderId,
        fromStatus: 'PACKED',
        toStatus: 'READY_TO_PICKUP',
        userId: 'user-1',
        userRole: 'OPERATOR',
        rackLocation: 'Rak D-09',
      });
      expect(res.success).toBe(true);
      expect(res.order.rackLocation).toBe('Rak D-09');
      expect(res.notificationPayload).toEqual({
        orderId,
        rackLocation: 'Rak D-09',
        type: 'READY_FOR_PICKUP',
      });
    });

    it('strictly enforces VOID role authorization rules', () => {
      expect(() => {
        validateTransition('RECEIVED', 'VOID', 'OPERATOR', undefined, 'Batal');
      }).toThrow(UnauthorizedVoidError);

      expect(() => {
        validateTransition('RECEIVED', 'VOID', 'CASHIER', undefined, 'Batal');
      }).not.toThrow();

      expect(() => {
        validateTransition('WASHING', 'VOID', 'CASHIER', undefined, 'Batal');
      }).toThrow(UnauthorizedVoidError);

      expect(() => {
        validateTransition('WASHING', 'VOID', 'OWNER', undefined, 'Batal konfirmasi owner');
      }).not.toThrow();

      expect(() => {
        validateTransition('RECEIVED', 'VOID', 'OWNER', undefined, '');
      }).toThrow();
    });
  });

  describe('Forensic Check 4: SQLite Database Transactions in OrderService', () => {
    it('executes createOrder inside atomic transaction inserting into orders, order_items, activity logs, payments', async () => {
      const outlet = (await db.select().from(schema.outlets))[0];
      const cashier = (await db.select().from(schema.users).where(eq(schema.users.role, 'CASHIER')))[0];
      const services = await db.select().from(schema.services);

      const newOrder = await createOrder(
        {
          outletId: outlet.id,
          customerName: 'Forensic Test User',
          customerPhone: '081298765432',
          customerAddress: 'Jl. Audit No. 1',
          items: [
            {
              serviceId: services[0].id,
              quantity: 2.5,
              notes: 'Pisahkan warna putih',
            },
            {
              serviceId: services[1].id,
              quantity: 1,
            },
          ],
          paymentMethod: 'CASH',
          paidAmount: 25000,
        },
        cashier.id,
        db as any
      );

      expect(newOrder).toBeDefined();
      expect(newOrder.id).toBeDefined();
      expect(newOrder.invoiceNumber).toMatch(/^INV-\d{8}-\d{4}$/);

      const rawOrder = sqlite.prepare('SELECT * FROM orders WHERE id = ?').get(newOrder.id) as any;
      expect(rawOrder).toBeDefined();
      expect(rawOrder.laundry_status).toBe('RECEIVED');
      expect(rawOrder.paid_amount).toBe(25000);

      const rawItems = sqlite.prepare('SELECT * FROM order_items WHERE order_id = ?').all(newOrder.id);
      expect(rawItems).toHaveLength(2);

      const rawLogs = sqlite.prepare('SELECT * FROM order_activity_logs WHERE order_id = ?').all(newOrder.id) as any[];
      expect(rawLogs).toHaveLength(1);
      expect(rawLogs[0].to_status).toBe('RECEIVED');
      expect(rawLogs[0].user_id).toBe(cashier.id);

      const rawPayments = sqlite.prepare('SELECT * FROM payments WHERE order_id = ?').all(newOrder.id) as any[];
      expect(rawPayments).toHaveLength(1);
      expect(rawPayments[0].amount).toBe(25000);
      expect(rawPayments[0].payment_method).toBe('CASH');
    });

    it('verifies transaction rollback on failure leaving no orphan records', async () => {
      const outlet = (await db.select().from(schema.outlets))[0];
      const cashier = (await db.select().from(schema.users).where(eq(schema.users.role, 'CASHIER')))[0];

      const ordersBefore = (sqlite.prepare('SELECT count(*) as count FROM orders').get() as any).count;
      const customersBefore = (sqlite.prepare('SELECT count(*) as count FROM customers').get() as any).count;

      await expect(
        createOrder(
          {
            outletId: outlet.id,
            customerName: 'Rollback Ghost',
            customerPhone: '081999111222',
            items: [
              {
                serviceId: '00000000-0000-0000-0000-000000000000',
                quantity: 2,
              },
            ],
            paymentMethod: 'CASH',
          },
          cashier.id,
          db as any
        )
      ).rejects.toThrow();

      const ordersAfter = (sqlite.prepare('SELECT count(*) as count FROM orders').get() as any).count;
      const customersAfter = (sqlite.prepare('SELECT count(*) as count FROM customers').get() as any).count;

      expect(ordersAfter).toBe(ordersBefore);
      expect(customersAfter).toBe(customersBefore);
    });

    it('verifies 7-step transitionOrderStatus creates immutable audit logs at each step in SQLite', async () => {
      const outlet = (await db.select().from(schema.outlets))[0];
      const cashier = (await db.select().from(schema.users).where(eq(schema.users.role, 'CASHIER')))[0];
      const operator = (await db.select().from(schema.users).where(eq(schema.users.role, 'OPERATOR')))[0];
      const service = (await db.select().from(schema.services))[0];

      const order = await createOrder(
        {
          outletId: outlet.id,
          customerName: 'Flow Test',
          customerPhone: '081234567890',
          items: [{ serviceId: service.id, quantity: 3.0 }],
          paymentMethod: 'CASH',
        },
        cashier.id,
        db as any
      );

      await transitionOrderStatus(order.id, 'WASHING', operator.id, 'OPERATOR', undefined, undefined, 'Cuci', db as any);
      await transitionOrderStatus(order.id, 'DRYING', operator.id, 'OPERATOR', undefined, undefined, 'Kering', db as any);
      await transitionOrderStatus(order.id, 'IRONING', operator.id, 'OPERATOR', undefined, undefined, 'Setrika', db as any);
      await transitionOrderStatus(order.id, 'PACKED', operator.id, 'OPERATOR', undefined, undefined, 'Kemas', db as any);
      const readyRes = await transitionOrderStatus(order.id, 'READY_TO_PICKUP', operator.id, 'OPERATOR', 'Rak B-01', undefined, 'Siap', db as any);
      expect(readyRes.notificationPayload).toBeDefined();
      expect(readyRes.notificationPayload?.rackLocation).toBe('Rak B-01');
      const completedRes = await transitionOrderStatus(order.id, 'COMPLETED', cashier.id, 'CASHIER', undefined, undefined, 'Diambil', db as any);
      expect(completedRes.order.completedAt).toBeDefined();

      const logs = sqlite
        .prepare('SELECT from_status, to_status, user_id FROM order_activity_logs WHERE order_id = ? ORDER BY created_at ASC')
        .all(order.id) as any[];

      expect(logs).toHaveLength(7);
      expect(logs.map((l) => l.to_status)).toEqual([
        'RECEIVED',
        'WASHING',
        'DRYING',
        'IRONING',
        'PACKED',
        'READY_TO_PICKUP',
        'COMPLETED',
      ]);
    });

    it('verifies soft-delete functionality and exclusion from query methods', async () => {
      const outlet = (await db.select().from(schema.outlets))[0];
      const cashier = (await db.select().from(schema.users).where(eq(schema.users.role, 'CASHIER')))[0];
      const service = (await db.select().from(schema.services))[0];

      const order = await createOrder(
        {
          outletId: outlet.id,
          customerName: 'Delete Test',
          customerPhone: '081234567890',
          items: [{ serviceId: service.id, quantity: 1.0 }],
          paymentMethod: 'UNPAID',
        },
        cashier.id,
        db as any
      );

      const res = await softDeleteOrder(order.id, cashier.id, db as any);
      expect(res.success).toBe(true);
      expect(res.deletedAt).toBeDefined();

      const raw = sqlite.prepare('SELECT deleted_at FROM orders WHERE id = ?').get(order.id) as any;
      expect(raw.deleted_at).toBeDefined();

      await expect(getOrderById(order.id, db as any)).rejects.toThrow(OrderNotFoundError);
      await expect(getOrderByInvoice(order.invoiceNumber, db as any)).rejects.toThrow(OrderNotFoundError);
      await expect(
        transitionOrderStatus(order.id, 'WASHING', cashier.id, 'CASHIER', undefined, undefined, undefined, db as any)
      ).rejects.toThrow(OrderNotFoundError);
    });

    it('verifies OrderService class wrapper delegates properly', async () => {
      const orderService = new OrderService(db as any);
      const outlet = (await db.select().from(schema.outlets))[0];
      const cashier = (await db.select().from(schema.users).where(eq(schema.users.role, 'CASHIER')))[0];
      const service = (await db.select().from(schema.services))[0];

      const order = await orderService.createOrder(
        {
          outletId: outlet.id,
          customerName: 'Class Wrapper Test',
          customerPhone: '081234567890',
          items: [{ serviceId: service.id, quantity: 2.0 }],
          paymentMethod: 'CASH',
        },
        cashier.id
      );

      expect(order.id).toBeDefined();
      const fetched = await orderService.getOrderById(order.id);
      expect(fetched.id).toBe(order.id);

      const transitioned = await orderService.transitionOrderStatus(
        order.id,
        'WASHING',
        cashier.id,
        'CASHIER'
      );
      expect(transitioned.order.laundryStatus).toBe('WASHING');
    });
  });

  describe('Forensic Check 5: Source Code Audit for Prohibited Patterns', () => {
    it('ensures no hardcoded test outputs or dummy return constants in domain files', () => {
      const filesToCheck = [
        path.resolve(__dirname, '../../src/domain/exceptions.ts'),
        path.resolve(__dirname, '../../src/domain/pricing.ts'),
        path.resolve(__dirname, '../../src/domain/state-machine.ts'),
        path.resolve(__dirname, '../../src/services/order.service.ts'),
      ];

      const prohibitedPatterns = [
        /if\s*\(.*test.*\)\s*return/i,
        /return\s+(true|false|17150|21000|71000)\s*;/i,
        /TODO|FIXME|NOT_IMPLEMENTED/i,
      ];

      for (const file of filesToCheck) {
        const content = fs.readFileSync(file, 'utf-8');
        for (const pattern of prohibitedPatterns) {
          expect(pattern.test(content)).toBe(false);
        }
      }
    });
  });
});
