import { prisma } from '../../db/prisma.js';

export class QrRepository {
  /** Secreto de QR del alumno, o null si el usuario no tiene perfil de alumno. */
  findSecret(memberId: string): Promise<{ qrSecret: string } | null> {
    return prisma.memberProfile.findUnique({
      where: { userId: memberId },
      select: { qrSecret: true },
    });
  }

  /** Reemplaza el secreto: todos los QR emitidos antes dejan de ser válidos. */
  rotateSecret(memberId: string, qrSecret: string): Promise<{ qrSecret: string }> {
    return prisma.memberProfile.update({
      where: { userId: memberId },
      data: { qrSecret },
      select: { qrSecret: true },
    });
  }
}

export const qrRepository = new QrRepository();
