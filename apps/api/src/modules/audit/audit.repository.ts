import type { Prisma } from '@prisma/client';
import { prisma } from '../../db/prisma.js';

/** Una acción administrativa a registrar en `AuditLog`. */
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

/**
 * Repository de auditoría.
 * `record` recibe opcionalmente el cliente de una transacción (`tx`): así la acción y su
 * registro de auditoría se guardan juntos o no se guarda ninguno.
 *
 * El listado para el admin (`GET /api/admin/audit-logs`) se agrega en el issue #7.
 */
export class AuditRepository {
  async record(entry: AuditEntry, tx: Prisma.TransactionClient = prisma): Promise<void> {
    await tx.auditLog.create({ data: entry });
  }
}

export const auditRepository = new AuditRepository();
