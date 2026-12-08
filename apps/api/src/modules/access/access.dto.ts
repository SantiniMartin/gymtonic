import { AccessResult } from '@prisma/client';
import { HttpError } from '../../lib/http-error.js';
import { PaginationDto } from '../../lib/pagination.js';
import { isNonEmptyString, isOneOf, isUuid } from '../../lib/validators.js';
import { parseDateOnly } from '../progress/progress.dto.js';
import type { AccessLogWithMember } from './access.repository.js';

const ACCESS_RESULTS = [AccessResult.ALLOWED, AccessResult.WARNED, AccessResult.DENIED] as const;
const MAX_QR_TOKEN_LENGTH = 2048;

/** POST /api/access/scan */
export class ScanQrDto {
  constructor(public readonly token: string) {}

  static fromBody(body: any): ScanQrDto {
    const raw = isNonEmptyString(body?.token) ? body.token.trim() : '';
    if (!raw || raw.length > MAX_QR_TOKEN_LENGTH) {
      throw HttpError.validation(['token: es obligatorio']);
    }
    return new ScanQrDto(raw);
  }
}

/** GET /api/admin/access-logs?from=&to=&result=&memberId=&page=&pageSize= */
export class ListAccessLogsQueryDto {
  constructor(
    public readonly pagination: PaginationDto,
    public readonly from?: Date,
    public readonly to?: Date,
    public readonly result?: AccessResult,
    public readonly memberId?: string,
  ) {}

  static fromQuery(query: Record<string, unknown>): ListAccessLogsQueryDto {
    const errors: string[] = [];

    let from: Date | undefined;
    if (query.from !== undefined && query.from !== '') {
      from = parseDateOnly(query.from) ?? undefined;
      if (!from) errors.push('from: formato YYYY-MM-DD');
    }

    let to: Date | undefined;
    if (query.to !== undefined && query.to !== '') {
      to = parseDateOnly(query.to) ?? undefined;
      if (!to) errors.push('to: formato YYYY-MM-DD');
    }

    if (from && to && from > to) {
      errors.push('from: no puede ser posterior a to');
    }

    let result: AccessResult | undefined;
    if (query.result !== undefined && query.result !== '') {
      if (isOneOf(query.result, ACCESS_RESULTS)) {
        result = query.result;
      } else {
        errors.push(`result: debe ser uno de ${ACCESS_RESULTS.join(', ')}`);
      }
    }

    let memberId: string | undefined;
    if (query.memberId !== undefined && query.memberId !== '') {
      if (isUuid(query.memberId)) memberId = query.memberId;
      else errors.push('memberId: debe ser un UUID válido');
    }

    let pagination: PaginationDto | undefined;
    try {
      pagination = PaginationDto.fromQuery(query);
    } catch (err) {
      if (err instanceof HttpError && Array.isArray(err.details)) {
        errors.push(...(err.details as string[]));
      } else {
        throw err;
      }
    }

    if (errors.length > 0 || !pagination) throw HttpError.validation(errors);
    return new ListAccessLogsQueryDto(pagination, from, to, result, memberId);
  }
}

export interface AccessMemberSummary {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

export class ScanAccessResponseDto {
  constructor(
    public readonly id: string,
    public readonly result: AccessResult,
    public readonly reason: string | null,
    public readonly warning: string | null,
    public readonly unpaidInvoices: number,
    public readonly nextDueDate: string | null,
    public readonly scannedAt: string,
    public readonly duplicate: boolean,
    public readonly member: AccessMemberSummary,
  ) {}
}

export class AccessLogItemResponseDto {
  constructor(
    public readonly id: string,
    public readonly result: AccessResult,
    public readonly reason: string | null,
    public readonly unpaidInvoices: number,
    public readonly scannedAt: string,
    public readonly member: AccessMemberSummary,
  ) {}

  static fromEntity(log: AccessLogWithMember): AccessLogItemResponseDto {
    return new AccessLogItemResponseDto(
      log.id,
      log.result,
      log.reason,
      log.unpaidInvoices,
      log.scannedAt.toISOString(),
      {
        id: log.member.user.id,
        firstName: log.member.user.firstName,
        lastName: log.member.user.lastName,
        email: log.member.user.email,
      },
    );
  }
}
