import crypto from 'node:crypto';
import { AUTH_CONFIG } from '../../config/auth.js';
import { HttpError } from '../../lib/http-error.js';
import { logger } from '../../lib/logger.js';
import { sendPasswordResetEmail } from '../../lib/mailer.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import type { ChangePasswordDto, ForgotPasswordDto, ResetPasswordDto } from './password.dto.js';
import { passwordRepository } from './password.repository.js';

/** Hash SHA-256 del token de reseteo: es lo único que se guarda en la base. */
function hashResetToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export class PasswordService {
  /**
   * Pedido de "olvidé mi contraseña". No devuelve nada y no espera el resultado:
   * el trabajo corre en segundo plano para que ni el tiempo de respuesta ni un fallo
   * del SMTP delaten si el email existe.
   */
  forgotPassword(dto: ForgotPasswordDto): void {
    void this.issueResetLink(dto.email).catch((err: unknown) => {
      logger.error({ err }, 'No se pudo procesar el pedido de reseteo de contraseña');
    });
  }

  /** Si el email corresponde a un usuario activo, guarda un token nuevo y le manda el link. */
  async issueResetLink(email: string): Promise<void> {
    const user = await passwordRepository.findActiveUserByEmail(email);
    if (!user) return;

    const token = crypto.randomBytes(32).toString('hex');
    const ttlSeconds = AUTH_CONFIG.PASSWORD_RESET_TOKEN_TTL_SECONDS;

    await passwordRepository.createResetToken({
      userId: user.id,
      tokenHash: hashResetToken(token),
      expiresAt: new Date(Date.now() + ttlSeconds * 1000),
    });

    await sendPasswordResetEmail({
      to: user.email,
      firstName: user.firstName,
      token,
      expiresInMinutes: Math.round(ttlSeconds / 60),
    });
  }

  /** Restablece la contraseña con el token del mail. Token inválido, usado o vencido → 400. */
  async resetPassword(dto: ResetPasswordDto): Promise<void> {
    const passwordHash = await hashPassword(dto.newPassword);

    const done = await passwordRepository.resetPassword({
      tokenHash: hashResetToken(dto.token),
      passwordHash,
    });
    if (!done) throw HttpError.badRequest('El enlace es inválido o venció');
  }

  /** Cambia la contraseña del usuario logueado y cierra todas sus sesiones. */
  async changePassword(userId: string, dto: ChangePasswordDto): Promise<void> {
    const user = await passwordRepository.findActiveUserById(userId);
    if (!user) throw HttpError.unauthorized();

    const matches = await verifyPassword(user.passwordHash, dto.currentPassword);
    if (!matches) throw HttpError.badRequest('La contraseña actual es incorrecta');

    const passwordHash = await hashPassword(dto.newPassword);
    await passwordRepository.changePassword(user.id, passwordHash);
  }
}

export const passwordService = new PasswordService();
