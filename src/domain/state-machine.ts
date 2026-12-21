import {
  InvalidStateTransitionError,
  UnauthorizedVoidError,
  MissingRackLocationError,
} from './exceptions';

export type LaundryStatus =
  | 'RECEIVED'
  | 'WASHING'
  | 'DRYING'
  | 'IRONING'
  | 'PACKED'
  | 'READY_TO_PICKUP'
  | 'COMPLETED'
  | 'VOID';

export type UserRole = 'OWNER' | 'CASHIER' | 'OPERATOR';

export interface TransitionRequest {
  orderId: string;
  fromStatus: LaundryStatus;
  toStatus: LaundryStatus;
  userId: string;
  userRole: UserRole;
  rackLocation?: string;
  voidReason?: string;
  notes?: string;
}

export interface WhatsAppNotificationPayload {
  orderId: string;
  rackLocation: string;
  type: 'READY_FOR_PICKUP';
}

export interface TransitionResult {
  success: boolean;
  order: {
    id: string;
    laundryStatus: LaundryStatus;
    rackLocation?: string | null;
    completedAt?: number | null;
    [key: string]: any;
  };
  activityLog: {
    id?: string;
    orderId: string;
    userId: string;
    fromStatus: LaundryStatus | null;
    toStatus: LaundryStatus;
    notes: string | null;
    createdAt?: number;
    [key: string]: any;
  };
  notificationPayload?: WhatsAppNotificationPayload;
}

export const LIFECYCLE_STEPS: readonly LaundryStatus[] = [
  'RECEIVED',
  'WASHING',
  'DRYING',
  'IRONING',
  'PACKED',
  'READY_TO_PICKUP',
  'COMPLETED',
] as const;

/**
 * Returns the immediate next valid lifecycle status, or null if terminal/void.
 */
export function getNextValidStatus(currentStatus: LaundryStatus): LaundryStatus | null {
  const currentIndex = LIFECYCLE_STEPS.indexOf(currentStatus);
  if (currentIndex === -1 || currentIndex >= LIFECYCLE_STEPS.length - 1) {
    return null;
  }
  return LIFECYCLE_STEPS[currentIndex + 1];
}

/**
 * Validates a laundry order status transition according to production state machine rules.
 * Throws InvalidStateTransitionError, UnauthorizedVoidError, or MissingRackLocationError on violation.
 */
export function validateTransition(
  currentStatus: LaundryStatus,
  targetStatus: LaundryStatus,
  userRole: UserRole,
  rackLocation?: string,
  voidReason?: string
): void {
  // Disallow transitions out of terminal states
  if (currentStatus === 'COMPLETED' || currentStatus === 'VOID') {
    throw new InvalidStateTransitionError(
      `Cannot transition out of terminal state '${currentStatus}'`
    );
  }

  // Disallow transition to the exact same status
  if (currentStatus === targetStatus) {
    throw new InvalidStateTransitionError(
      `Status is already '${currentStatus}'`
    );
  }

  // Handling VOID transition
  if (targetStatus === 'VOID') {
    // voidReason must be a non-empty string
    if (!voidReason || typeof voidReason !== 'string' || voidReason.trim().length === 0) {
      throw new Error('Alasan pembatalan (voidReason) wajib diisi untuk membatalkan pesanan');
    }

    if (currentStatus === 'RECEIVED') {
      // CASHIER and OWNER are allowed to VOID at RECEIVED; OPERATOR is rejected
      if (userRole !== 'CASHIER' && userRole !== 'OWNER') {
        throw new UnauthorizedVoidError(
          `Role '${userRole}' tidak berhak membatalkan pesanan pada tahap '${currentStatus}'`
        );
      }
    } else {
      // For WASHING, DRYING, IRONING, PACKED, READY_TO_PICKUP: ONLY OWNER is authorized
      if (userRole !== 'OWNER') {
        throw new UnauthorizedVoidError(
          `Hanya OWNER yang berhak membatalkan cucian pada tahap '${currentStatus}'`
        );
      }
    }

    return;
  }

  // Handling normal lifecycle transitions
  const currentIndex = LIFECYCLE_STEPS.indexOf(currentStatus);
  const targetIndex = LIFECYCLE_STEPS.indexOf(targetStatus);

  if (currentIndex === -1 || targetIndex === -1) {
    throw new InvalidStateTransitionError(
      `Status tidak dikenal: '${currentStatus}' -> '${targetStatus}'`
    );
  }

  // Enforce strictly sequential transitions (step by step)
  if (targetIndex !== currentIndex + 1) {
    throw new InvalidStateTransitionError(
      `Transisi ilegal dari '${currentStatus}' ke '${targetStatus}'. Alur harus berurutan.`
    );
  }

  // Enforce rackLocation guard when entering READY_TO_PICKUP
  if (targetStatus === 'READY_TO_PICKUP') {
    if (!rackLocation || typeof rackLocation !== 'string' || rackLocation.trim().length === 0) {
      throw new MissingRackLocationError(
        'Lokasi rak (rackLocation) wajib diisi saat mengubah status ke READY_TO_PICKUP'
      );
    }
  }
}

/**
 * LaundryStateMachine class encapsulating state transitions and event emission.
 */
export class LaundryStateMachine {
  validate(request: TransitionRequest): void {
    validateTransition(
      request.fromStatus,
      request.toStatus,
      request.userRole,
      request.rackLocation,
      request.voidReason
    );
  }

  getNextStatus(currentStatus: LaundryStatus): LaundryStatus | null {
    return getNextValidStatus(currentStatus);
  }

  transition(request: TransitionRequest): TransitionResult {
    this.validate(request);

    let activityNotes: string | null = null;
    if (request.voidReason) {
      activityNotes = request.notes
        ? `${request.voidReason} - ${request.notes}`
        : request.voidReason;
    } else if (request.notes) {
      activityNotes = request.notes;
    }

    const trimmedRack = request.rackLocation ? request.rackLocation.trim() : undefined;

    const order: TransitionResult['order'] = {
      id: request.orderId,
      laundryStatus: request.toStatus,
    };

    if (trimmedRack) {
      order.rackLocation = trimmedRack;
    }

    if (request.toStatus === 'COMPLETED') {
      order.completedAt = Date.now();
    }

    const activityLog: TransitionResult['activityLog'] = {
      orderId: request.orderId,
      userId: request.userId,
      fromStatus: request.fromStatus,
      toStatus: request.toStatus,
      notes: activityNotes,
      createdAt: Date.now(),
    };

    let notificationPayload: WhatsAppNotificationPayload | undefined;
    if (request.toStatus === 'READY_TO_PICKUP' && trimmedRack) {
      notificationPayload = {
        orderId: request.orderId,
        rackLocation: trimmedRack,
        type: 'READY_FOR_PICKUP',
      };
    }

    return {
      success: true,
      order,
      activityLog,
      notificationPayload,
    };
  }
}
