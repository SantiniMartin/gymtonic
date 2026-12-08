import type { Prisma } from '@prisma/client';
import type { PaginatedResponseDto } from '../../lib/pagination.js';
import { AuditLogResponseDto, type ListAuditLogsQueryDto } from './audit.dto.js';
import { auditRepository } from './audit.repository.js';

export class AuditService {
  async log(
    actorId: string | null,
    action: string,
    entity: string,
    entityId?: string,
    diff?: Prisma.InputJsonValue,
  ): Promise<void> {
    await auditRepository.create({ actorId, action, entity, entityId, diff });
  }

  /** Listado paginado y filtrable para el admin. */
  async list(query: ListAuditLogsQueryDto): Promise<PaginatedResponseDto<AuditLogResponseDto>> {
    const { items, total } = await auditRepository.findPaged({
      filters: {
        entity: query.entity,
        actorId: query.actorId,
        from: query.from,
        to: query.to,
      },
      skip: query.pagination.skip,
      take: query.pagination.pageSize,
    });

    return {
      items: items.map(AuditLogResponseDto.fromEntity),
      total,
      page: query.pagination.page,
      pageSize: query.pagination.pageSize,
    };
  }
}

export const auditService = new AuditService();
