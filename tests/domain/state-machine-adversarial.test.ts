import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { eq, isNull } from 'drizzle-orm';
import * as fs from 'fs';
import * as path from 'path';

import {
  LaundryStateMachine,
  validateTransition,
  type LaundryStatus,
  type UserRole,
  type TransitionRequest,
  LIFECYCLE_STEPS,
} from '../../src/domain/state-machine';
import {
  InvalidStateTransitionError,
  UnauthorizedVoidError,
  MissingRackLocationError,
  DomainError,
} from '../../src/domain/exceptions';
import {
  createOrder,
  transitionOrderStatus,
  getOrderById,
  type DbType,
} from '../../src/services/order.service';
import * as schema from '../../src/db/schema';
import { generateId } from '../../src/db/index';

describe('Milestone M2 Adversarial Challenge: State Machine & Transition Rules', () => {
  const ALL_STATUSES: readonly LaundryStatus[] = [
    'RECEIVED',
    'WASHING',
    'DRYING',
    'IRONING',
    'PACKED',
    'READY_TO_PICKUP',
    'COMPLETED',
    'VOID',
  ] as const;

  const orderId = '01918a1a-3e04-7a11-8975-9e6b4f738a01';
  const cashierId = '01918a1a-3e04-7a11-8975-9e6b4f738a02';
  const operatorId = '01918a1a-3e04-7a11-8975-9e6b4f738a03';
  const ownerId = '01918a1a-3e04-7a11-8975-9e6b4f738a04';

  let stateMachine: LaundryStateMachine;

  beforeEach(() => {
    stateMachine = new LaundryStateMachine();
  });

  // =========================================================================
  // Challenge 1: Full 8x8 Transition Matrix Verification (64 Pairs)
  // =========================================================================
  describe('Challenge 1: Exhaustive 8x8 Transition Matrix', () => {
    // Valid 7-step sequential transitions
    const validSequentialTransitions = new Set<string>([
      'RECEIVED->WASHING',
      'WASHING->DRYING',
      'DRYING->IRONING',
      'IRONING->PACKED',
      'PACKED->READY_TO_PICKUP',
      'READY_TO_PICKUP->COMPLETED',
    ]);

    // Valid VOID transitions (allowed for OWNER with voidReason)
    const validVoidTransitions = new Set<string>([
      'RECEIVED->VOID',
      'WASHING->VOID',
      'DRYING->VOID',
      'IRONING->VOID',
      'PACKED->VOID',
      'READY_TO_PICKUP->VOID',
    ]);

    it('verifies that total 8x8 combinations equals exactly 64 pairs', () => {
      let totalPairs = 0;
      for (const from of ALL_STATUSES) {
        for (const to of ALL_STATUSES) {
          totalPairs++;
        }
      }
      expect(totalPairs).toBe(64);
      expect(validSequentialTransitions.size).toBe(6);
      expect(validVoidTransitions.size).toBe(6);
      // 64 total - 6 sequential - 6 void = 52 structurally illegal transitions
      expect(64 - validSequentialTransitions.size - validVoidTransitions.size).toBe(52);
    });

    // Run tests for all 64 pairs
    ALL_STATUSES.forEach((fromStatus) => {
      ALL_STATUSES.forEach((toStatus) => {
        const pairKey = `${fromStatus}->${toStatus}`;

        if (validSequentialTransitions.has(pairKey)) {
          it(`[LEGAL LIFECYCLE] ${pairKey} should succeed with valid parameters`, () => {
            const req: TransitionRequest = {
              orderId,
              fromStatus,
              toStatus,
              userId: operatorId,
              userRole: 'OPERATOR',
              rackLocation: toStatus === 'READY_TO_PICKUP' ? 'Rak A-01' : undefined,
            };

            expect(() => stateMachine.validate(req)).not.toThrow();
            const res = stateMachine.transition(req);
            expect(res.success).toBe(true);
            expect(res.order.laundryStatus).toBe(toStatus);
          });
        } else if (validVoidTransitions.has(pairKey)) {
          it(`[LEGAL VOID] ${pairKey} should succeed for OWNER with voidReason`, () => {
            const req: TransitionRequest = {
              orderId,
              fromStatus,
              toStatus,
              userId: ownerId,
              userRole: 'OWNER',
              voidReason: 'Pembatalan resmi oleh pemilik',
            };

            expect(() => stateMachine.validate(req)).not.toThrow();
            const res = stateMachine.transition(req);
            expect(res.success).toBe(true);
            expect(res.order.laundryStatus).toBe('VOID');
          });
        } else {
          // ILLEGAL TRANSITION: Must throw InvalidStateTransitionError
          it(`[ILLEGAL TRANSITION] ${pairKey} MUST throw InvalidStateTransitionError`, () => {
            const req: TransitionRequest = {
              orderId,
              fromStatus,
              toStatus,
              userId: ownerId,
              userRole: 'OWNER',
              rackLocation: 'Rak Temp-99',
              voidReason: 'Mencoba transisi tidak valid',
            };

            // Must throw InvalidStateTransitionError specifically (and inherit DomainError)
            expect(() => stateMachine.validate(req)).toThrow(InvalidStateTransitionError);
            try {
              stateMachine.validate(req);
              expect.unreachable(`Expected ${pairKey} to throw InvalidStateTransitionError`);
            } catch (err: any) {
              expect(err).toBeInstanceOf(InvalidStateTransitionError);
              expect(err).toBeInstanceOf(DomainError);
            }
          });
        }
      });
    });

    // Breakdown sub-suites for deeper forensic classification of the 52 illegal pairs
    describe('Forensic Breakdown of Illegal Transitions', () => {
      it('should reject all 8 transitions originating from terminal state COMPLETED', () => {
        ALL_STATUSES.forEach((target) => {
          expect(() => {
            validateTransition('COMPLETED', target, 'OWNER', 'Rak A', 'Batal');
          }).toThrow(InvalidStateTransitionError);
        });
      });

      it('should reject all 8 transitions originating from terminal state VOID', () => {
        ALL_STATUSES.forEach((target) => {
          expect(() => {
            validateTransition('VOID', target, 'OWNER', 'Rak A', 'Batal');
          }).toThrow(InvalidStateTransitionError);
        });
      });

      it('should reject identical state transitions (from == to) for all 8 statuses', () => {
        ALL_STATUSES.forEach((status) => {
          expect(() => {
            validateTransition(status, status, 'OWNER', 'Rak A', 'Batal');
          }).toThrow(InvalidStateTransitionError);
        });
      });

      it('should reject all 15 backward regressions (e.g. DRYING -> WASHING)', () => {
        const backwards: [LaundryStatus, LaundryStatus][] = [
          ['WASHING', 'RECEIVED'],
          ['DRYING', 'RECEIVED'],
          ['DRYING', 'WASHING'],
          ['IRONING', 'RECEIVED'],
          ['IRONING', 'WASHING'],
          ['IRONING', 'DRYING'],
          ['PACKED', 'RECEIVED'],
          ['PACKED', 'WASHING'],
          ['PACKED', 'DRYING'],
          ['PACKED', 'IRONING'],
          ['READY_TO_PICKUP', 'RECEIVED'],
          ['READY_TO_PICKUP', 'WASHING'],
          ['READY_TO_PICKUP', 'DRYING'],
          ['READY_TO_PICKUP', 'IRONING'],
          ['READY_TO_PICKUP', 'PACKED'],
        ];

        expect(backwards.length).toBe(15);
        backwards.forEach(([from, to]) => {
          expect(() => {
            validateTransition(from, to, 'OWNER');
          }).toThrow(InvalidStateTransitionError);
        });
      });

      it('should reject all 15 skip-ahead jumps (e.g. RECEIVED -> COMPLETED)', () => {
        const skips: [LaundryStatus, LaundryStatus][] = [
          ['RECEIVED', 'DRYING'],
          ['RECEIVED', 'IRONING'],
          ['RECEIVED', 'PACKED'],
          ['RECEIVED', 'READY_TO_PICKUP'],
          ['RECEIVED', 'COMPLETED'],
          ['WASHING', 'IRONING'],
          ['WASHING', 'PACKED'],
          ['WASHING', 'READY_TO_PICKUP'],
          ['WASHING', 'COMPLETED'],
          ['DRYING', 'PACKED'],
          ['DRYING', 'READY_TO_PICKUP'],
          ['DRYING', 'COMPLETED'],
          ['IRONING', 'READY_TO_PICKUP'],
          ['IRONING', 'COMPLETED'],
          ['PACKED', 'COMPLETED'],
        ];

        expect(skips.length).toBe(15);
        skips.forEach(([from, to]) => {
          expect(() => {
            validateTransition(from, to, 'OWNER', 'Rak A');
          }).toThrow(InvalidStateTransitionError);
        });
      });
    });
  });

  // =========================================================================
  // Challenge 2: Rack Location Guard Stress-Testing (READY_TO_PICKUP)
  // =========================================================================
  describe('Challenge 2: Rack Location Guard on READY_TO_PICKUP', () => {
    const adversarialInvalidRackLocations: { label: string; value: any }[] = [
      { label: 'undefined', value: undefined },
      { label: 'null', value: null },
      { label: 'empty string ""', value: '' },
      { label: 'single space " "', value: ' ' },
      { label: 'multiple spaces "    "', value: '    ' },
      { label: 'tab character "\\t"', value: '\t' },
      { label: 'newline character "\\n"', value: '\n' },
      { label: 'crlf "\\r\\n"', value: '\r\n' },
      { label: 'mixed whitespace " \\t \\n \\r "', value: ' \t \n \r ' },
      { label: 'unicode non-breaking space "\\u00A0"', value: '\u00A0' },
      { label: 'surrounded non-breaking space "  \\u00A0  "', value: '  \u00A0  ' },
      { label: 'number 12345 (type evasion)', value: 12345 },
      { label: 'boolean true (type evasion)', value: true },
      { label: 'empty object {} (type evasion)', value: {} },
      { label: 'empty array [] (type evasion)', value: [] },
    ];

    adversarialInvalidRackLocations.forEach(({ label, value }) => {
      it(`should throw MissingRackLocationError when rackLocation is ${label}`, () => {
        expect(() => {
          validateTransition('PACKED', 'READY_TO_PICKUP', 'OPERATOR', value);
        }).toThrow(MissingRackLocationError);

        expect(() => {
          stateMachine.transition({
            orderId,
            fromStatus: 'PACKED',
            toStatus: 'READY_TO_PICKUP',
            userId: operatorId,
            userRole: 'OPERATOR',
            rackLocation: value,
          });
        }).toThrow(MissingRackLocationError);
      });
    });

    it('should accept valid rackLocation and trim surrounding whitespace', () => {
      const untrimmedRack = '   Rak VIP-07   ';
      const result = stateMachine.transition({
        orderId,
        fromStatus: 'PACKED',
        toStatus: 'READY_TO_PICKUP',
        userId: operatorId,
        userRole: 'OPERATOR',
        rackLocation: untrimmedRack,
      });

      expect(result.success).toBe(true);
      expect(result.order.laundryStatus).toBe('READY_TO_PICKUP');
      expect(result.order.rackLocation).toBe('Rak VIP-07');
      expect(result.notificationPayload).toBeDefined();
      expect(result.notificationPayload?.rackLocation).toBe('Rak VIP-07');
      expect(result.notificationPayload?.type).toBe('READY_FOR_PICKUP');
      expect(result.notificationPayload?.orderId).toBe(orderId);
    });

    it('should throw InvalidStateTransitionError if skipping straight to READY_TO_PICKUP even with valid rackLocation', () => {
      const skipOrigins: LaundryStatus[] = ['RECEIVED', 'WASHING', 'DRYING', 'IRONING'];
      skipOrigins.forEach((from) => {
        expect(() => {
          validateTransition(from, 'READY_TO_PICKUP', 'OPERATOR', 'Rak B-01');
        }).toThrow(InvalidStateTransitionError);
      });
    });
  });

  // =========================================================================
  // Challenge 3: Adversarial VOID Scenarios by User Role
  // =========================================================================
  describe('Challenge 3: Adversarial VOID Scenarios & Role Enforcement', () => {
    describe('CASHIER Role Restrictions', () => {
      it('should ALLOW CASHIER to VOID an order at RECEIVED stage when voidReason is present', () => {
        const res = stateMachine.transition({
          orderId,
          fromStatus: 'RECEIVED',
          toStatus: 'VOID',
          userId: cashierId,
          userRole: 'CASHIER',
          voidReason: 'Pelanggan minta cancel sebelum dicuci',
        });

        expect(res.success).toBe(true);
        expect(res.order.laundryStatus).toBe('VOID');
        expect(res.activityLog.toStatus).toBe('VOID');
        expect(res.activityLog.notes).toContain('Pelanggan minta cancel sebelum dicuci');
      });

      it('should REJECT CASHIER attempting VOID on WASHING stage with UnauthorizedVoidError', () => {
        expect(() => {
          stateMachine.transition({
            orderId,
            fromStatus: 'WASHING',
            toStatus: 'VOID',
            userId: cashierId,
            userRole: 'CASHIER',
            voidReason: 'Kasir coba void baju di mesin',
          });
        }).toThrow(UnauthorizedVoidError);
      });

      it('should REJECT CASHIER attempting VOID on DRYING stage with UnauthorizedVoidError', () => {
        expect(() => {
          stateMachine.transition({
            orderId,
            fromStatus: 'DRYING',
            toStatus: 'VOID',
            userId: cashierId,
            userRole: 'CASHIER',
            voidReason: 'Kasir coba void saat pengeringan',
          });
        }).toThrow(UnauthorizedVoidError);
      });

      it('should REJECT CASHIER attempting VOID on IRONING stage with UnauthorizedVoidError', () => {
        expect(() => {
          stateMachine.transition({
            orderId,
            fromStatus: 'IRONING',
            toStatus: 'VOID',
            userId: cashierId,
            userRole: 'CASHIER',
            voidReason: 'Kasir coba void saat disetrika',
          });
        }).toThrow(UnauthorizedVoidError);
      });

      it('should REJECT CASHIER attempting VOID on PACKED stage with UnauthorizedVoidError', () => {
        expect(() => {
          stateMachine.transition({
            orderId,
            fromStatus: 'PACKED',
            toStatus: 'VOID',
            userId: cashierId,
            userRole: 'CASHIER',
            voidReason: 'Kasir coba void setelah dipacking',
          });
        }).toThrow(UnauthorizedVoidError);
      });

      it('should REJECT CASHIER attempting VOID on READY_TO_PICKUP stage with UnauthorizedVoidError', () => {
        expect(() => {
          stateMachine.transition({
            orderId,
            fromStatus: 'READY_TO_PICKUP',
            toStatus: 'VOID',
            userId: cashierId,
            userRole: 'CASHIER',
            voidReason: 'Kasir coba void baju di rak',
          });
        }).toThrow(UnauthorizedVoidError);
      });

      it('should REJECT CASHIER attempting VOID on COMPLETED stage with InvalidStateTransitionError', () => {
        // Since COMPLETED is terminal, terminal guard fires first with InvalidStateTransitionError
        expect(() => {
          stateMachine.transition({
            orderId,
            fromStatus: 'COMPLETED',
            toStatus: 'VOID',
            userId: cashierId,
            userRole: 'CASHIER',
            voidReason: 'Kasir coba void yang sudah diambil',
          });
        }).toThrow(InvalidStateTransitionError);
      });
    });

    describe('OPERATOR Role Restrictions', () => {
      const operatorRestrictedStatuses: LaundryStatus[] = [
        'RECEIVED',
        'WASHING',
        'DRYING',
        'IRONING',
        'PACKED',
        'READY_TO_PICKUP',
      ];

      operatorRestrictedStatuses.forEach((status) => {
        it(`should REJECT OPERATOR attempting VOID on ${status} with UnauthorizedVoidError`, () => {
          expect(() => {
            stateMachine.transition({
              orderId,
              fromStatus: status,
              toStatus: 'VOID',
              userId: operatorId,
              userRole: 'OPERATOR',
              voidReason: 'Operator coba void',
            });
          }).toThrow(UnauthorizedVoidError);
        });
      });

      it('should REJECT OPERATOR attempting VOID on COMPLETED with InvalidStateTransitionError', () => {
        expect(() => {
          stateMachine.transition({
            orderId,
            fromStatus: 'COMPLETED',
            toStatus: 'VOID',
            userId: operatorId,
            userRole: 'OPERATOR',
            voidReason: 'Operator coba void',
          });
        }).toThrow(InvalidStateTransitionError);
      });
    });

    describe('OWNER Role Permissions & VoidReason Constraints', () => {
      const ownerAuthorizedStatuses: LaundryStatus[] = [
        'RECEIVED',
        'WASHING',
        'DRYING',
        'IRONING',
        'PACKED',
        'READY_TO_PICKUP',
      ];

      ownerAuthorizedStatuses.forEach((status) => {
        it(`should ALLOW OWNER to VOID an order at ${status} when voidReason is provided`, () => {
          const res = stateMachine.transition({
            orderId,
            fromStatus: status,
            toStatus: 'VOID',
            userId: ownerId,
            userRole: 'OWNER',
            voidReason: `Pembatalan darurat oleh Owner pada tahap ${status}`,
          });

          expect(res.success).toBe(true);
          expect(res.order.laundryStatus).toBe('VOID');
        });
      });

      it('should REJECT OWNER attempting VOID on COMPLETED stage with InvalidStateTransitionError', () => {
        expect(() => {
          stateMachine.transition({
            orderId,
            fromStatus: 'COMPLETED',
            toStatus: 'VOID',
            userId: ownerId,
            userRole: 'OWNER',
            voidReason: 'Owner pun tidak bisa void order yang sudah selesai',
          });
        }).toThrow(InvalidStateTransitionError);
      });

      it('should REJECT OWNER attempting VOID on already VOID order with InvalidStateTransitionError', () => {
        expect(() => {
          stateMachine.transition({
            orderId,
            fromStatus: 'VOID',
            toStatus: 'VOID',
            userId: ownerId,
            userRole: 'OWNER',
            voidReason: 'Coba re-void',
          });
        }).toThrow(InvalidStateTransitionError);
      });

      const invalidVoidReasons = [
        { label: 'undefined', value: undefined },
        { label: 'empty string ""', value: '' },
        { label: 'whitespace only "   "', value: '   ' },
        { label: 'tab only "\\t"', value: '\t' },
        { label: 'null', value: null as any },
        { label: 'number 123', value: 123 as any },
      ];

      invalidVoidReasons.forEach(({ label, value }) => {
        it(`should REJECT VOID attempt when voidReason is ${label} even for OWNER`, () => {
          expect(() => {
            stateMachine.transition({
              orderId,
              fromStatus: 'RECEIVED',
              toStatus: 'VOID',
              userId: ownerId,
              userRole: 'OWNER',
              voidReason: value,
            });
          }).toThrow(/voidReason/i);
        });
      });
    });
  });

  // =========================================================================
  // Challenge 4: Database Service Integration (`transitionOrderStatus`)
  // =========================================================================
  describe('Challenge 4: Database Service Atomic Transitions & Audit Trail', () => {
    let sqliteClient: Database.Database;
    let testDb: DbType;

    const testOutletId = '01918a1a-3e04-7a11-8975-9e6b4f738001';
    const testServiceId = '01918a1a-3e04-7a11-8975-9e6b4f738002';
    const testCustomerId = '01918a1a-3e04-7a11-8975-9e6b4f738003';
    const testOrderId = '01918a1a-3e04-7a11-8975-9e6b4f738004';

    beforeEach(() => {
      sqliteClient = new Database(':memory:');
      sqliteClient.pragma('foreign_keys = ON');

      const migrationSqlPath = path.resolve(__dirname, '../../src/db/migrations/0000_low_lord_hawal.sql');
      const migrationSql = fs.readFileSync(migrationSqlPath, 'utf-8');

      const statements = migrationSql
        .split('--> statement-breakpoint')
        .map((s) => s.trim())
        .filter((s) => s.length > 0);

      for (const stmt of statements) {
        sqliteClient.exec(stmt);
      }

      testDb = drizzle(sqliteClient, { schema });

      const now = Date.now();
      testDb.insert(schema.outlets).values({
        id: testOutletId,
        name: 'Laundry Contoh Test',
        address: 'Jl. Uji No. 1',
        phone: '081234567890',
        createdAt: now,
        updatedAt: now,
      }).run();

      testDb.insert(schema.users).values([
        {
          id: cashierId,
          outletId: testOutletId,
          username: 'cashier_test',
          passwordHash: 'hash',
          fullName: 'Kasir Uji',
          role: 'CASHIER',
          createdAt: now,
          updatedAt: now,
        },
        {
          id: operatorId,
          outletId: testOutletId,
          username: 'operator_test',
          passwordHash: 'hash',
          fullName: 'Operator Uji',
          role: 'OPERATOR',
          createdAt: now,
          updatedAt: now,
        },
        {
          id: ownerId,
          outletId: testOutletId,
          username: 'owner_test',
          passwordHash: 'hash',
          fullName: 'Owner Uji',
          role: 'OWNER',
          createdAt: now,
          updatedAt: now,
        },
      ]).run();

      testDb.insert(schema.services).values({
        id: testServiceId,
        outletId: testOutletId,
        name: 'Cuci Komplit Express',
        unitType: 'KG',
        pricePerUnit: 10000,
        minUnit: 2.0,
        durationHours: 24,
        isActive: 1,
        createdAt: now,
        updatedAt: now,
      }).run();

      testDb.insert(schema.customers).values({
        id: testCustomerId,
        outletId: testOutletId,
        name: 'Budi Test',
        phone: '081299998888',
        totalOrders: 1,
        createdAt: now,
        updatedAt: now,
      }).run();

      testDb.insert(schema.orders).values({
        id: testOrderId,
        invoiceNumber: 'INV-20260905-0001',
        outletId: testOutletId,
        customerId: testCustomerId,
        createdById: cashierId,
        laundryStatus: 'RECEIVED',
        paymentStatus: 'UNPAID',
        subtotal: 20000,
        discount: 0,
        grandTotal: 20000,
        paidAmount: 0,
        estimateCompletionAt: now + 86400000,
        createdAt: now,
        updatedAt: now,
      }).run();

      testDb.insert(schema.orderActivityLogs).values({
        id: generateId(),
        orderId: testOrderId,
        userId: cashierId,
        fromStatus: null,
        toStatus: 'RECEIVED',
        notes: 'Order created',
        createdAt: now,
      }).run();
    });

    afterEach(() => {
      sqliteClient.close();
    });

    it('should successfully transition RECEIVED -> WASHING in DB and log audit record', async () => {
      const res = await transitionOrderStatus(
        testOrderId,
        'WASHING',
        operatorId,
        'OPERATOR',
        undefined,
        undefined,
        'Masuk mesin cuci #1',
        testDb
      );

      expect(res.success).toBe(true);
      expect(res.order.laundryStatus).toBe('WASHING');

      // Verify in database
      const orderInDb = testDb.select().from(schema.orders).where(eq(schema.orders.id, testOrderId)).all()[0];
      expect(orderInDb.laundryStatus).toBe('WASHING');

      const logs = testDb
        .select()
        .from(schema.orderActivityLogs)
        .where(eq(schema.orderActivityLogs.orderId, testOrderId))
        .all();
      expect(logs.length).toBe(2); // Initial RECEIVED + new WASHING
      const latestLog = logs[1];
      expect(latestLog.fromStatus).toBe('RECEIVED');
      expect(latestLog.toStatus).toBe('WASHING');
      expect(latestLog.userId).toBe(operatorId);
      expect(latestLog.notes).toBe('Masuk mesin cuci #1');
    });

    it('should reject illegal status jump and rollback (order remains unchanged in DB)', async () => {
      await expect(
        transitionOrderStatus(
          testOrderId,
          'PACKED', // Skipping WASHING, DRYING, IRONING
          operatorId,
          'OPERATOR',
          undefined,
          undefined,
          'Skip jump',
          testDb
        )
      ).rejects.toThrow(InvalidStateTransitionError);

      // Verify status was NOT modified
      const orderInDb = testDb.select().from(schema.orders).where(eq(schema.orders.id, testOrderId)).all()[0];
      expect(orderInDb.laundryStatus).toBe('RECEIVED');

      // Verify no orphan audit log was recorded
      const logs = testDb
        .select()
        .from(schema.orderActivityLogs)
        .where(eq(schema.orderActivityLogs.orderId, testOrderId))
        .all();
      expect(logs.length).toBe(1);
    });

    it('should reject transitioning to READY_TO_PICKUP when rackLocation is whitespace or missing in DB service', async () => {
      // First advance order to PACKED
      await transitionOrderStatus(testOrderId, 'WASHING', operatorId, 'OPERATOR', undefined, undefined, undefined, testDb);
      await transitionOrderStatus(testOrderId, 'DRYING', operatorId, 'OPERATOR', undefined, undefined, undefined, testDb);
      await transitionOrderStatus(testOrderId, 'IRONING', operatorId, 'OPERATOR', undefined, undefined, undefined, testDb);
      await transitionOrderStatus(testOrderId, 'PACKED', operatorId, 'OPERATOR', undefined, undefined, undefined, testDb);

      // Try transition to READY_TO_PICKUP with whitespace rackLocation
      await expect(
        transitionOrderStatus(
          testOrderId,
          'READY_TO_PICKUP',
          operatorId,
          'OPERATOR',
          '    ', // Whitespace
          undefined,
          'Siap diambil',
          testDb
        )
      ).rejects.toThrow(MissingRackLocationError);

      // Verify order is still PACKED
      const orderInDb = testDb.select().from(schema.orders).where(eq(schema.orders.id, testOrderId)).all()[0];
      expect(orderInDb.laundryStatus).toBe('PACKED');
      expect(orderInDb.rackLocation).toBeNull();
    });

    it('should reject CASHIER attempting VOID on in-production order in DB service', async () => {
      // Advance to WASHING
      await transitionOrderStatus(testOrderId, 'WASHING', operatorId, 'OPERATOR', undefined, undefined, undefined, testDb);

      // Cashier attempts VOID
      await expect(
        transitionOrderStatus(
          testOrderId,
          'VOID',
          cashierId,
          'CASHIER',
          undefined,
          'Baju kelunturan',
          undefined,
          testDb
        )
      ).rejects.toThrow(UnauthorizedVoidError);

      // Verify still WASHING
      const orderInDb = testDb.select().from(schema.orders).where(eq(schema.orders.id, testOrderId)).all()[0];
      expect(orderInDb.laundryStatus).toBe('WASHING');
    });

    it('should allow OWNER to VOID in-production order in DB service and write audit trail', async () => {
      // Advance to WASHING
      await transitionOrderStatus(testOrderId, 'WASHING', operatorId, 'OPERATOR', undefined, undefined, undefined, testDb);

      // Owner performs VOID
      const result = await transitionOrderStatus(
        testOrderId,
        'VOID',
        ownerId,
        'OWNER',
        undefined,
        'Kain rusak bawaan pelanggan',
        'Disetujui ganti voucher',
        testDb
      );

      expect(result.success).toBe(true);
      expect(result.order.laundryStatus).toBe('VOID');

      const orderInDb = testDb.select().from(schema.orders).where(eq(schema.orders.id, testOrderId)).all()[0];
      expect(orderInDb.laundryStatus).toBe('VOID');

      const logs = testDb
        .select()
        .from(schema.orderActivityLogs)
        .where(eq(schema.orderActivityLogs.orderId, testOrderId))
        .all();
      const latestLog = logs[logs.length - 1];
      expect(latestLog.toStatus).toBe('VOID');
      expect(latestLog.userId).toBe(ownerId);
      expect(latestLog.notes).toContain('Kain rusak bawaan pelanggan - Disetujui ganti voucher');
    });
  });
});
