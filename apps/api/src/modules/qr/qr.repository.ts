import { prisma } from '../../db/prisma.js';
import { auditRepository } from '../audit/audit.repository.js';

export class QrRepository {
  /** Secreto de QR del alumno, o null si el usuario no tiene perfil de alumno. */
  findSecret(memberId: string): Promise<{ qrSecret: string } | null> {
    return prisma.memberProfile.findUnique({
      where: { userId: memberId },
      select: { qrSecret: true },
    });
  }

  /**
   * Reemplaza el secreto (todos los QR emitidos antes dejan de ser válidos) y deja la traza de
   * auditoría en la misma transacción. El secreto nunca se audita.
   */
  async rotateSecret(memberId: string, qrSecret: string, actorId: string): Promise<void> {
    await prisma.$transaction(async (tx) => {
      await tx.memberProfile.update({ where: { userId: memberId }, data: { qrSecret } });
      await auditRepository.record(
        { actorId, action: 'MEMBER_QR_ROTATED', entity: 'User', entityId: memberId },
        tx,
      );
    });
  }
}

export const qrRepository = new QrRepository();
