import { describe, it, expect, beforeEach } from 'vitest';
import { 
  LaundryStateMachine, 
  TransitionRequest, 
  LaundryStatus 
} from '../../src/domain/state-machine';
import { 
  InvalidStateTransitionError, 
  UnauthorizedVoidError, 
  MissingRackLocationError 
} from '../../src/domain/exceptions';

describe('Laundry State Machine (Tier 1, 2, 3)', () => {
  let stateMachine: LaundryStateMachine;
  const orderId = '018f3a2c-4b5d-7a8e-9f0a-1b2c3d4e5f70';
  const cashierId = 'user-cashier-001';
  const operatorId = 'user-operator-002';
  const ownerId = 'user-owner-003';

  beforeEach(() => {
    stateMachine = new LaundryStateMachine();
  });

  describe('Tier 1: 7-Step Sequential Lifecycle (Happy Path)', () => {
    it('should transition sequentially: RECEIVED -> WASHING', () => {
      const request: TransitionRequest = {
        orderId,
        fromStatus: 'RECEIVED',
        toStatus: 'WASHING',
        userId: operatorId,
        userRole: 'OPERATOR',
        notes: 'Mulai cuci mesin #3',
      };
      const result = stateMachine.transition(request);
      expect(result.success).toBe(true);
      expect(result.order.laundryStatus).toBe('WASHING');
      expect(result.activityLog.fromStatus).toBe('RECEIVED');
      expect(result.activityLog.toStatus).toBe('WASHING');
      expect(result.activityLog.userId).toBe(operatorId);
      expect(result.activityLog.notes).toBe('Mulai cuci mesin #3');
    });

    it('should transition sequentially: WASHING -> DRYING', () => {
      const request: TransitionRequest = {
        orderId,
        fromStatus: 'WASHING',
        toStatus: 'DRYING',
        userId: operatorId,
        userRole: 'OPERATOR',
      };
      const result = stateMachine.transition(request);
      expect(result.success).toBe(true);
      expect(result.order.laundryStatus).toBe('DRYING');
    });

    it('should transition sequentially: DRYING -> IRONING', () => {
      const request: TransitionRequest = {
        orderId,
        fromStatus: 'DRYING',
        toStatus: 'IRONING',
        userId: operatorId,
        userRole: 'OPERATOR',
      };
      const result = stateMachine.transition(request);
      expect(result.success).toBe(true);
      expect(result.order.laundryStatus).toBe('IRONING');
    });

    it('should transition sequentially: IRONING -> PACKED', () => {
      const request: TransitionRequest = {
        orderId,
        fromStatus: 'IRONING',
        toStatus: 'PACKED',
        userId: operatorId,
        userRole: 'OPERATOR',
      };
      const result = stateMachine.transition(request);
      expect(result.success).toBe(true);
      expect(result.order.laundryStatus).toBe('PACKED');
    });

    it('should transition sequentially: PACKED -> READY_TO_PICKUP with valid rackLocation', () => {
      const request: TransitionRequest = {
        orderId,
        fromStatus: 'PACKED',
        toStatus: 'READY_TO_PICKUP',
        userId: operatorId,
        userRole: 'OPERATOR',
        rackLocation: 'Rak B-04',
      };
      const result = stateMachine.transition(request);
      expect(result.success).toBe(true);
      expect(result.order.laundryStatus).toBe('READY_TO_PICKUP');
      expect(result.order.rackLocation).toBe('Rak B-04');
      // Should generate notification payload
      expect(result.notificationPayload).toBeDefined();
      expect(result.notificationPayload?.rackLocation).toBe('Rak B-04');
    });

    it('should transition sequentially: READY_TO_PICKUP -> COMPLETED', () => {
      const request: TransitionRequest = {
        orderId,
        fromStatus: 'READY_TO_PICKUP',
        toStatus: 'COMPLETED',
        userId: cashierId,
        userRole: 'CASHIER',
        notes: 'Diambil oleh pelanggan dan lunas',
      };
      const result = stateMachine.transition(request);
      expect(result.success).toBe(true);
      expect(result.order.laundryStatus).toBe('COMPLETED');
    });

    it('should complete all 7 steps in end-to-end chain', () => {
      const steps: { from: LaundryStatus; to: LaundryStatus; rack?: string }[] = [
        { from: 'RECEIVED', to: 'WASHING' },
        { from: 'WASHING', to: 'DRYING' },
        { from: 'DRYING', to: 'IRONING' },
        { from: 'IRONING', to: 'PACKED' },
        { from: 'PACKED', to: 'READY_TO_PICKUP', rack: 'Rak A-01' },
        { from: 'READY_TO_PICKUP', to: 'COMPLETED' },
      ];

      steps.forEach((step) => {
        const res = stateMachine.transition({
          orderId,
          fromStatus: step.from,
          toStatus: step.to,
          userId: operatorId,
          userRole: 'OPERATOR',
          rackLocation: step.rack,
        });
        expect(res.success).toBe(true);
        expect(res.order.laundryStatus).toBe(step.to);
      });
    });
  });

  describe('Tier 2: Illegal Status Jumps & Regressions (Boundary & Corner)', () => {
    it('should throw InvalidStateTransitionError when skipping from RECEIVED to COMPLETED', () => {
      expect(() => {
        stateMachine.transition({
          orderId,
          fromStatus: 'RECEIVED',
          toStatus: 'COMPLETED',
          userId: cashierId,
          userRole: 'CASHIER',
        });
      }).toThrow(InvalidStateTransitionError);
    });

    it('should throw InvalidStateTransitionError when skipping from WASHING to PACKED', () => {
      expect(() => {
        stateMachine.transition({
          orderId,
          fromStatus: 'WASHING',
          toStatus: 'PACKED',
          userId: operatorId,
          userRole: 'OPERATOR',
        });
      }).toThrow(InvalidStateTransitionError);
    });

    it('should throw InvalidStateTransitionError on backward transition (e.g. DRYING -> WASHING)', () => {
      expect(() => {
        stateMachine.transition({
          orderId,
          fromStatus: 'DRYING',
          toStatus: 'WASHING',
          userId: operatorId,
          userRole: 'OPERATOR',
        });
      }).toThrow(InvalidStateTransitionError);
    });

    it('should throw InvalidStateTransitionError when transitioning out of COMPLETED (terminal state)', () => {
      expect(() => {
        stateMachine.transition({
          orderId,
          fromStatus: 'COMPLETED',
          toStatus: 'RECEIVED',
          userId: ownerId,
          userRole: 'OWNER',
        });
      }).toThrow(InvalidStateTransitionError);
    });

    it('should throw InvalidStateTransitionError when transitioning out of VOID (terminal state)', () => {
      expect(() => {
        stateMachine.transition({
          orderId,
          fromStatus: 'VOID',
          toStatus: 'RECEIVED',
          userId: ownerId,
          userRole: 'OWNER',
        });
      }).toThrow(InvalidStateTransitionError);
    });

    it('should throw when transitioning to identical status (e.g. WASHING -> WASHING)', () => {
      expect(() => {
        stateMachine.transition({
          orderId,
          fromStatus: 'WASHING',
          toStatus: 'WASHING',
          userId: operatorId,
          userRole: 'OPERATOR',
        });
      }).toThrow(InvalidStateTransitionError);
    });
  });

  describe('Tier 2: Rack Location Guard on READY_TO_PICKUP', () => {
    it('should throw MissingRackLocationError or InvalidStateTransitionError when rackLocation is undefined', () => {
      expect(() => {
        stateMachine.transition({
          orderId,
          fromStatus: 'PACKED',
          toStatus: 'READY_TO_PICKUP',
          userId: operatorId,
          userRole: 'OPERATOR',
        });
      }).toThrow();
    });

    it('should throw when rackLocation is an empty string', () => {
      expect(() => {
        stateMachine.transition({
          orderId,
          fromStatus: 'PACKED',
          toStatus: 'READY_TO_PICKUP',
          userId: operatorId,
          userRole: 'OPERATOR',
          rackLocation: '',
        });
      }).toThrow();
    });

    it('should throw when rackLocation is whitespace only', () => {
      expect(() => {
        stateMachine.transition({
          orderId,
          fromStatus: 'PACKED',
          toStatus: 'READY_TO_PICKUP',
          userId: operatorId,
          userRole: 'OPERATOR',
          rackLocation: '   ',
        });
      }).toThrow();
    });
  });

  describe('Tier 2 & 3: VOID Authorization Rules & Audit Trail', () => {
    it('should allow CASHIER to VOID an order at RECEIVED with voidReason', () => {
      const result = stateMachine.transition({
        orderId,
        fromStatus: 'RECEIVED',
        toStatus: 'VOID',
        userId: cashierId,
        userRole: 'CASHIER',
        voidReason: 'Pelanggan membatalkan sebelum proses',
      });
      expect(result.success).toBe(true);
      expect(result.order.laundryStatus).toBe('VOID');
      expect(result.activityLog.toStatus).toBe('VOID');
      expect(result.activityLog.notes).toContain('Pelanggan membatalkan');
    });

    it('should allow OWNER to VOID an order at RECEIVED with voidReason', () => {
      const result = stateMachine.transition({
        orderId,
        fromStatus: 'RECEIVED',
        toStatus: 'VOID',
        userId: ownerId,
        userRole: 'OWNER',
        voidReason: 'Salah input berat',
      });
      expect(result.success).toBe(true);
      expect(result.order.laundryStatus).toBe('VOID');
    });

    it('should REJECT OPERATOR attempting to VOID an order at RECEIVED', () => {
      expect(() => {
        stateMachine.transition({
          orderId,
          fromStatus: 'RECEIVED',
          toStatus: 'VOID',
          userId: operatorId,
          userRole: 'OPERATOR',
          voidReason: 'Operator coba void',
        });
      }).toThrow();
    });

    it('should REJECT CASHIER attempting to VOID an order at WASHING', () => {
      expect(() => {
        stateMachine.transition({
          orderId,
          fromStatus: 'WASHING',
          toStatus: 'VOID',
          userId: cashierId,
          userRole: 'CASHIER',
          voidReason: 'Baju luntur mau dibatalkan',
        });
      }).toThrow(UnauthorizedVoidError);
    });

    it('should REJECT CASHIER attempting to VOID an order at DRYING or PACKED', () => {
      expect(() => {
        stateMachine.transition({
          orderId,
          fromStatus: 'PACKED',
          toStatus: 'VOID',
          userId: cashierId,
          userRole: 'CASHIER',
          voidReason: 'Batal di packing',
        });
      }).toThrow(UnauthorizedVoidError);
    });

    it('should ALLOW OWNER to VOID an order at WASHING with voidReason', () => {
      const result = stateMachine.transition({
        orderId,
        fromStatus: 'WASHING',
        toStatus: 'VOID',
        userId: ownerId,
        userRole: 'OWNER',
        voidReason: 'Kain rusak parah sebelum dicuci, konfirmasi owner',
      });
      expect(result.success).toBe(true);
      expect(result.order.laundryStatus).toBe('VOID');
    });

    it('should ALLOW OWNER to VOID an order at READY_TO_PICKUP with voidReason', () => {
      const result = stateMachine.transition({
        orderId,
        fromStatus: 'READY_TO_PICKUP',
        toStatus: 'VOID',
        userId: ownerId,
        userRole: 'OWNER',
        voidReason: 'Baju terbakar saat setrika, ganti rugi owner',
      });
      expect(result.success).toBe(true);
      expect(result.order.laundryStatus).toBe('VOID');
    });

    it('should REJECT VOID attempt without voidReason even for OWNER', () => {
      expect(() => {
        stateMachine.transition({
          orderId,
          fromStatus: 'RECEIVED',
          toStatus: 'VOID',
          userId: ownerId,
          userRole: 'OWNER',
        });
      }).toThrow();
    });

    it('should REJECT VOID attempt on an already COMPLETED order', () => {
      expect(() => {
        stateMachine.transition({
          orderId,
          fromStatus: 'COMPLETED',
          toStatus: 'VOID',
          userId: ownerId,
          userRole: 'OWNER',
          voidReason: 'Coba void yang sudah diambil',
        });
      }).toThrow(InvalidStateTransitionError);
    });
  });
});
