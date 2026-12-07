import type { AuditLog, Prisma } from '@prisma/client';
import { HttpError } from '../../lib/http-error.js';
import { PaginationDto } from '../../lib/pagination.js';
import { isUuid } from '../../lib/validators.js';

// ───────────────────────── DTOs de entrada ─────────────────────────

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Convierte "2026-11-30" o una fecha ISO completa en Date.
 * Si viene solo el día: `from` toma el inicio del día y `to` el final,
 * para que el rango incluya el día completo. Si la fecha es inválida,
 * devuelve un Date inválido (se detecta con Number.isNaN(date.getTime())).
 */
function parseDate(value: string, isEnd: boolean): Date {
  if (DATE_ONLY.test(value)) {
    return new Date(isEnd ? `${value}T23:59:59.999Z` : `${value}T00:00:00.000Z`);
  }
  return new Date(value);
}

/** GET /api/admin/audit-logs?entity=&actorId=&from=&to=&page=&pageSize= */
export class ListAuditLogsQueryDto {
  constructor(
    public readonly entity: string | undefined,
    public readonly actorId: string | undefined,
    public readonly from: Date | undefined,
    public readonly to: Date | undefined,
    public readonly pagination: PaginationDto,
  ) {}

  static fromQuery(query: Record<string, unknown>): ListAuditLogsQueryDto {
    const errors: string[] = [];

    // Un filtro vacío (?entity=) se trata como "no enviado".
    const entity = typeof query.entity === 'string' ? query.entity.trim() : '';
    const actorId = typeof query.actorId === 'string' ? query.actorId.trim() : '';
    const fromRaw = typeof query.from === 'string' ? query.from.trim() : '';
    const toRaw = typeof query.to === 'string' ? query.to.trim() : '';

    if (actorId && !isUuid(actorId)) errors.push('actorId: debe ser un UUID válido');

    const from = fromRaw ? parseDate(fromRaw, false) : undefined;
    const to = toRaw ? parseDate(toRaw, true) : undefined;

    if (from && Number.isNaN(from.getTime())) {
      errors.push('from: debe ser una fecha válida (YYYY-MM-DD o ISO 8601)');
    }
    if (to && Number.isNaN(to.getTime())) {
      errors.push('to: debe ser una fecha válida (YYYY-MM-DD o ISO 8601)');
    }
    if (from && to && from > to) errors.push('from: no puede ser posterior a to');

    if (errors.length > 0) throw HttpError.validation(errors);

    // PaginationDto valida page y pageSize (lanza 400 si son inválidos)
    const pagination = PaginationDto.fromQuery(query);

    return new ListAuditLogsQueryDto(
      entity || undefined,
      actorId || undefined,
      from,
      to,
      pagination,
    );
  }
}

// ───────────────────────── DTOs de salida ─────────────────────────

/** Un registro de auditoría tal como lo ve el admin. */
export class AuditLogResponseDto {
  constructor(
    public readonly id: string,
    public readonly actorId: string | null,
    public readonly action: string,
    public readonly entity: string,
    public readonly entityId: string | null,
    public readonly diff: Prisma.JsonValue | null,
    public readonly createdAt: string,
  ) {}

  static fromEntity(log: AuditLog): AuditLogResponseDto {
    return new AuditLogResponseDto(
      log.id,
      log.actorId,
      log.action,
      log.entity,
      log.entityId,
      log.diff,
      log.createdAt.toISOString(),
    );
  }
}
