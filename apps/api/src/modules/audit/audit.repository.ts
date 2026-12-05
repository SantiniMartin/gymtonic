import type { AuditLog, Prisma } from '@prisma/client';
import { prisma } from '../../db/prisma.js';

/** Datos necesarios para registrar una acción en el log de auditoría. */
export interface CreateAuditLogData {
  /** Quién hizo la acción. null si la hizo el sistema. */
  actorId: string | null;
  /** Qué se hizo, en MAYÚSCULAS con guion bajo. Ej: USER_ROLE_CHANGED */
  action: string;
  /** Sobre qué tipo de dato (nombre del modelo). Ej: User */
  entity: string;
  /** Id del registro afectado (texto libre, no necesariamente UUID). */
  entityId?: string;
  /** Qué cambió. Formato acordado: { before, after }. Nunca incluir contraseñas ni hashes. */
  diff?: Prisma.InputJsonValue;
}

/** Una acción administrativa con actor y registro específico para auditoría transaccional. */
export interface AuditEntry {
  /** Quién hizo la acción (id del admin). */
  actorId: string;
  /** Qué hizo, en MAYÚSCULAS: "USER_CREATED", "USER_ROLE_CHANGED"... */
  action: string;
  /** Sobre qué tipo de registro: "User", "MembershipPrice"... */
  entity: string;
  /** Sobre cuál registro. */
  entityId: string;
  /** Qué cambió: { before: {...}, after: {...} }. Nunca incluir contraseñas ni hashes. */
  diff?: Prisma.InputJsonValue;
}

/** Filtros opcionales para listar el log. */
export interface AuditLogFilters {
  entity?: string;
  actorId?: string;
  from?: Date;
  to?: Date;
}

/**
 * Repository de auditoría: único lugar donde se consulta la tabla AuditLog.
 */
export class AuditRepository {
  create(data: CreateAuditLogData, tx: Prisma.TransactionClient = prisma): Promise<AuditLog> {
    return tx.auditLog.create({ data });
  }

  /**
   * Registra una acción administrativa; acepta el cliente de una transacción (`tx`)
   * para guardar la acción y su auditoría de forma atómica.
   */
  async record(entry: AuditEntry, tx: Prisma.TransactionClient = prisma): Promise<void> {
    await this.create(entry, tx);
  }

  /** Arma el filtro: solo incluye las condiciones que realmente se enviaron. */
  private buildWhere(filters: AuditLogFilters): Prisma.AuditLogWhereInput {
    return {
      ...(filters.entity && { entity: filters.entity }),
      ...(filters.actorId && { actorId: filters.actorId }),
      ...((filters.from || filters.to) && {
        createdAt: {
          ...(filters.from && { gte: filters.from }),
          ...(filters.to && { lte: filters.to }),
        },
      }),
    };
  }

  async findPaged(options: {
    filters: AuditLogFilters;
    skip: number;
    take: number;
  }): Promise<{ items: AuditLog[]; total: number }> {
    const where = this.buildWhere(options.filters);
    const [items, total] = await prisma.$transaction([
      prisma.auditLog.findMany({
        where,
        // Lo más reciente primero; el id desempata registros con la misma fecha.
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: options.skip,
        take: options.take,
      }),
      prisma.auditLog.count({ where }),
    ]);
    return { items, total };
  }
}

export const auditRepository = new AuditRepository();
