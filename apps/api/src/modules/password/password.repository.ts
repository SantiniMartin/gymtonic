import { UserStatus } from '@prisma/client';
import type { User } from '@prisma/client';
import { prisma } from '../../db/prisma.js';

export class PasswordRepository {
  /** Devuelve el usuario si está activo y no fue eliminado; si no, null. */
  findActiveUserByEmail(email: string): Promise<User | null> {
    return prisma.user.findFirst({
      where: { email, status: UserStatus.ACTIVE, deletedAt: null },
    });
  }

  /** Devuelve el usuario (con su hash actual) si está activo y no fue eliminado. */
  findActiveUserById(id: string): Promise<User | null> {
    return prisma.user.findFirst({
      where: { id, status: UserStatus.ACTIVE, deletedAt: null },
    });
  }

  /**
   * Guarda un token de reseteo nuevo e invalida los anteriores sin usar del mismo usuario,
   * para que solo sirva el último link enviado. Se guarda el hash, nunca el token.
   */
  async createResetToken(data: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void> {
    await prisma.$transaction([
      prisma.passwordResetToken.updateMany({
        where: { userId: data.userId, usedAt: null },
        data: { usedAt: new Date() },
      }),
      prisma.passwordResetToken.create({ data }),
    ]);
  }

  /**
   * Consume el token de reseteo y cambia la contraseña en una transacción:
   * - el token se marca como usado solo si seguía sin usar y sin vencer, así dos pedidos
   *   en paralelo con el mismo token no pueden usarlo los dos;
   * - se revocan todos los refresh tokens del usuario y los otros links pendientes.
   * Devuelve false si el token no existe, ya se usó, venció o el usuario ya no está activo.
   */
  async resetPassword(params: { tokenHash: string; passwordHash: string }): Promise<boolean> {
    return prisma.$transaction(async (tx) => {
      const token = await tx.passwordResetToken.findUnique({
        where: { tokenHash: params.tokenHash },
      });
      if (!token) return false;

      const user = await tx.user.findFirst({
        where: { id: token.userId, status: UserStatus.ACTIVE, deletedAt: null },
        select: { id: true },
      });
      if (!user) return false;

      const now = new Date();
      const consumed = await tx.passwordResetToken.updateMany({
        where: { id: token.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (consumed.count === 0) return false;

      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash: params.passwordHash },
      });
      await tx.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: now },
      });

      return true;
    });
  }

  /**
   * Cambia la contraseña del usuario logueado, revoca todos sus refresh tokens
   * y anula los links de reseteo pendientes, todo en una transacción.
   */
  async changePassword(userId: string, passwordHash: string): Promise<void> {
    const now = new Date();
    await prisma.$transaction([
      prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
      prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      }),
      prisma.passwordResetToken.updateMany({
        where: { userId, usedAt: null },
        data: { usedAt: now },
      }),
    ]);
  }
}

export const passwordRepository = new PasswordRepository();
