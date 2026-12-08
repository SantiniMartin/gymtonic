import { AccessResult, InvoiceStatus, UserStatus } from '@prisma/client';
import { HttpError } from '../../lib/http-error.js';
import type { PaginatedResponseDto } from '../../lib/pagination.js';
import { qrService } from '../qr/qr.service.js';
import {
  AccessLogItemResponseDto,
  ListAccessLogsQueryDto,
  ScanAccessResponseDto,
  ScanQrDto,
} from './access.dto.js';
import { accessRepository } from './access.repository.js';
import { ACCESS_SCAN_DEDUPE_SECONDS, evaluateAccess } from './access.rules.js';

function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export class AccessService {
  /**
   * Valida el QR escaneado en recepción, evalúa reglas de morosidad, evita dobles
   * registros en pocos segundos y guarda el ingreso en `AccessLog`.
   */
  async scan(dto: ScanQrDto, now: Date = new Date()): Promise<ScanAccessResponseDto> {
    const memberId = await qrService.verify(dto.token);

    const member = await accessRepository.findMemberWithUnpaidInvoices(memberId);
    if (!member) throw HttpError.notFound('Alumno no encontrado');

    const today = startOfUtcDay(now);

    let result: AccessResult;
    let reason: string;
    let warning: string | null = null;
    let unpaidInvoices = 0;
    let nextDueDate: Date | null = null;

    if (member.user.status !== UserStatus.ACTIVE) {
      result = AccessResult.DENIED;
      reason = 'Usuario inactivo — acercate a mesa de entrada';
    } else {
      for (const inv of member.invoices) {
        if (inv.status === InvoiceStatus.OVERDUE || inv.dueDate < today) {
          unpaidInvoices += 1;
        } else if (!nextDueDate || inv.dueDate < nextDueDate) {
          nextDueDate = inv.dueDate;
        }
      }

      const evaluation = evaluateAccess(unpaidInvoices, nextDueDate, today);
      result = evaluation.result;
      reason = evaluation.reason;
      warning = evaluation.warning;
    }

    // Deduplicación: si el mismo alumno escanea de nuevo en pocos segundos con igual resultado, no duplica el log.
    const dedupeSince = new Date(now.getTime() - ACCESS_SCAN_DEDUPE_SECONDS * 1000);
    const recent = await accessRepository.findRecentLog(memberId, dedupeSince);

    let logId: string;
    let scannedAt: Date;
    let duplicate = false;

    if (recent && recent.result === result) {
      logId = recent.id;
      scannedAt = recent.scannedAt;
      duplicate = true;
    } else {
      const created = await accessRepository.createLog({
        memberId,
        result,
        reason,
        unpaidInvoices,
        scannedAt: now,
      });
      logId = created.id;
      scannedAt = created.scannedAt;
    }

    return new ScanAccessResponseDto(
      logId,
      result,
      reason,
      warning,
      unpaidInvoices,
      nextDueDate ? nextDueDate.toISOString().slice(0, 10) : null,
      scannedAt.toISOString(),
      duplicate,
      {
        id: member.user.id,
        firstName: member.user.firstName,
        lastName: member.user.lastName,
        email: member.user.email,
      },
    );
  }

  /** Listado paginado de ingresos con filtros por fecha, resultado y alumno. */
  async listLogs(
    query: ListAccessLogsQueryDto,
  ): Promise<PaginatedResponseDto<AccessLogItemResponseDto>> {
    const { items, total } = await accessRepository.findLogsPaged({
      from: query.from,
      to: query.to,
      result: query.result,
      memberId: query.memberId,
      skip: query.pagination.skip,
      take: query.pagination.pageSize,
    });

    return {
      items: items.map(AccessLogItemResponseDto.fromEntity),
      total,
      page: query.pagination.page,
      pageSize: query.pagination.pageSize,
    };
  }
}

export const accessService = new AccessService();
