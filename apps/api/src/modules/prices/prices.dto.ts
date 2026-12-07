import type { MembershipPrice } from '@prisma/client';
import { HttpError } from '../../lib/http-error.js';

// ───────────────────────── DTO de entrada ─────────────────────────

/** Máximo que entra en la columna Decimal(12, 2). */
const MAX_AMOUNT = 9_999_999_999.99;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** Número mayor a 0, con hasta 2 decimales. */
function isValidAmount(value: unknown): value is number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return false;
  if (value <= 0 || value > MAX_AMOUNT) return false;
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
}

/** Convierte "YYYY-MM-DD" en Date (medianoche UTC). Devuelve null si no es una fecha real. */
function parseDateOnly(value: unknown): Date | null {
  if (typeof value !== 'string' || !DATE_ONLY.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return null;
  // Descarta fechas que no existen, como 2026-02-30.
  return date.toISOString().slice(0, 10) === value ? date : null;
}

/** POST /api/admin/prices  →  { "amount": 25000, "validFrom": "2026-12-15" } */
export class CreatePriceDto {
  constructor(
    public readonly amount: number,
    public readonly validFrom: Date,
  ) {}

  static fromBody(body: unknown): CreatePriceDto {
    const data = (body ?? {}) as Record<string, unknown>;
    const errors: string[] = [];

    if (!isValidAmount(data.amount)) {
      errors.push('amount: debe ser un número mayor a 0, con hasta 2 decimales');
    }
    const validFrom = parseDateOnly(data.validFrom);
    if (!validFrom) errors.push('validFrom: debe ser una fecha válida con formato YYYY-MM-DD');

    if (errors.length > 0) throw HttpError.validation(errors);
    return new CreatePriceDto(data.amount as number, validFrom as Date);
  }
}

// ───────────────────────── DTO de salida ─────────────────────────

export class PriceResponseDto {
  constructor(
    public readonly id: string,
    public readonly amount: number,
    public readonly validFrom: string,
    public readonly createdAt: string,
  ) {}

  static fromEntity(price: MembershipPrice): PriceResponseDto {
    return new PriceResponseDto(
      price.id,
      price.amount.toNumber(),
      price.validFrom.toISOString().slice(0, 10),
      price.createdAt.toISOString(),
    );
  }
}
