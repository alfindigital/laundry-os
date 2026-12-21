export class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = this.constructor.name;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class InvalidStateTransitionError extends DomainError {
  constructor(message: string = 'Transisi status cucian tidak valid') {
    super(message);
  }
}

export class UnauthorizedVoidError extends DomainError {
  constructor(message: string = 'Hanya OWNER yang berhak membatalkan cucian pada tahap ini') {
    super(message);
  }
}

export class MissingRackLocationError extends DomainError {
  constructor(message: string = 'Lokasi rak wajib diisi saat cucian siap diambil (READY_TO_PICKUP)') {
    super(message);
  }
}

export class OrderNotFoundError extends DomainError {
  constructor(message: string = 'Pesanan tidak ditemukan atau telah dihapus') {
    super(message);
  }
}
