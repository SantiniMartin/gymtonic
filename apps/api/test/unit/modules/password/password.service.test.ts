import crypto from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../../../../src/lib/logger.js';
import { sendPasswordResetEmail } from '../../../../src/lib/mailer.js';
import { hashPassword, verifyPassword } from '../../../../src/lib/password.js';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  ResetPasswordDto,
} from '../../../../src/modules/password/password.dto.js';
import { passwordRepository } from '../../../../src/modules/password/password.repository.js';
import { passwordService } from '../../../../src/modules/password/password.service.js';

// Todo lo externo va simulado: el servicio se prueba sin base de datos, SMTP ni argon2.
vi.mock('../../../../src/modules/password/password.repository.js', () => ({
  passwordRepository: {
    findActiveUserByEmail: vi.fn(),
    findActiveUserById: vi.fn(),
    createResetToken: vi.fn(),
    resetPassword: vi.fn(),
    changePassword: vi.fn(),
  },
}));
vi.mock('../../../../src/lib/mailer.js', () => ({ sendPasswordResetEmail: vi.fn() }));
vi.mock('../../../../src/lib/password.js', () => ({
  hashPassword: vi.fn(),
  verifyPassword: vi.fn(),
}));
vi.mock('../../../../src/lib/logger.js', () => ({ logger: { error: vi.fn() } }));

const USER_ID = '3f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

const juan = {
  id: USER_ID,
  email: 'juan.perez@gymtonic.local',
  passwordHash: 'hash-actual',
  firstName: 'Juan',
  lastName: 'Pérez',
  status: 'ACTIVE',
  deletedAt: null,
};

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

describe('PasswordService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(hashPassword).mockResolvedValue('hash-nuevo');
    vi.mocked(sendPasswordResetEmail).mockResolvedValue(undefined);
    vi.mocked(passwordRepository.createResetToken).mockResolvedValue(undefined);
    vi.mocked(passwordRepository.changePassword).mockResolvedValue(undefined);
  });

  describe('issueResetLink', () => {
    const email = 'juan.perez@gymtonic.local';

    it('guarda solo el hash del token y manda el token por mail', async () => {
      vi.mocked(passwordRepository.findActiveUserByEmail).mockResolvedValue(juan as never);

      await passwordService.issueResetLink(email);

      const [data] = vi.mocked(passwordRepository.createResetToken).mock.calls[0]!;
      const [mail] = vi.mocked(sendPasswordResetEmail).mock.calls[0]!;

      expect(data.userId).toBe(USER_ID);
      expect(mail.token).toMatch(/^[a-f0-9]{64}$/);
      expect(data.tokenHash).toBe(sha256(mail.token));
      expect(data.tokenHash).not.toBe(mail.token);
    });

    it('el token vence a los 60 minutos y el mail lo informa', async () => {
      vi.mocked(passwordRepository.findActiveUserByEmail).mockResolvedValue(juan as never);

      await passwordService.issueResetLink(email);

      const [data] = vi.mocked(passwordRepository.createResetToken).mock.calls[0]!;
      const [mail] = vi.mocked(sendPasswordResetEmail).mock.calls[0]!;
      const ttlMs = data.expiresAt.getTime() - Date.now();

      expect(ttlMs).toBeGreaterThan(59 * 60 * 1000);
      expect(ttlMs).toBeLessThanOrEqual(60 * 60 * 1000);
      expect(mail.expiresInMinutes).toBe(60);
      expect(mail.to).toBe('juan.perez@gymtonic.local');
      expect(mail.firstName).toBe('Juan');
    });

    it('cada pedido genera un token distinto', async () => {
      vi.mocked(passwordRepository.findActiveUserByEmail).mockResolvedValue(juan as never);

      await passwordService.issueResetLink(email);
      await passwordService.issueResetLink(email);

      const [first] = vi.mocked(sendPasswordResetEmail).mock.calls[0]!;
      const [second] = vi.mocked(sendPasswordResetEmail).mock.calls[1]!;
      expect(first.token).not.toBe(second.token);
    });

    it('si el email no corresponde a un usuario activo, no guarda nada ni manda mail', async () => {
      vi.mocked(passwordRepository.findActiveUserByEmail).mockResolvedValue(null);

      await passwordService.issueResetLink('nadie@gymtonic.local');

      expect(passwordRepository.createResetToken).not.toHaveBeenCalled();
      expect(sendPasswordResetEmail).not.toHaveBeenCalled();
    });
  });

  describe('forgotPassword', () => {
    const dto = ForgotPasswordDto.fromBody({ email: 'juan.perez@gymtonic.local' });

    it('no lanza ni espera: un fallo del mail solo se registra en el log', async () => {
      vi.mocked(passwordRepository.findActiveUserByEmail).mockResolvedValue(juan as never);
      vi.mocked(sendPasswordResetEmail).mockRejectedValue(new Error('SMTP caído'));

      expect(() => passwordService.forgotPassword(dto)).not.toThrow();
      await vi.waitFor(() => expect(logger.error).toHaveBeenCalledOnce());
    });

    it('un fallo de la base tampoco lanza: solo se registra en el log', async () => {
      vi.mocked(passwordRepository.findActiveUserByEmail).mockRejectedValue(new Error('DB caída'));

      expect(() => passwordService.forgotPassword(dto)).not.toThrow();
      await vi.waitFor(() => expect(logger.error).toHaveBeenCalledOnce());
    });

    it('con un usuario activo termina enviando el mail', async () => {
      vi.mocked(passwordRepository.findActiveUserByEmail).mockResolvedValue(juan as never);

      passwordService.forgotPassword(dto);

      await vi.waitFor(() => expect(sendPasswordResetEmail).toHaveBeenCalledOnce());
    });
  });

  describe('resetPassword', () => {
    const token = 'b'.repeat(64);
    const dto = ResetPasswordDto.fromBody({ token, newPassword: 'NuevaClave123' });

    it('hashea la contraseña nueva y consume el token por su hash', async () => {
      vi.mocked(passwordRepository.resetPassword).mockResolvedValue(true);

      await expect(passwordService.resetPassword(dto)).resolves.toBeUndefined();

      expect(hashPassword).toHaveBeenCalledWith('NuevaClave123');
      expect(passwordRepository.resetPassword).toHaveBeenCalledWith({
        tokenHash: sha256(token),
        passwordHash: 'hash-nuevo',
      });
    });

    it('el token en texto plano y la contraseña nunca llegan al repository', async () => {
      vi.mocked(passwordRepository.resetPassword).mockResolvedValue(true);

      await passwordService.resetPassword(dto);

      const [params] = vi.mocked(passwordRepository.resetPassword).mock.calls[0]!;
      const serialized = JSON.stringify(params);
      expect(serialized).not.toContain(token);
      expect(serialized).not.toContain('NuevaClave123');
    });

    it('lanza 400 si el token no existe, ya se usó o venció', async () => {
      vi.mocked(passwordRepository.resetPassword).mockResolvedValue(false);

      await expect(passwordService.resetPassword(dto)).rejects.toMatchObject({ status: 400 });
    });
  });

  describe('changePassword', () => {
    const dto = ChangePasswordDto.fromBody({
      currentPassword: 'ClaveActual1',
      newPassword: 'ClaveNueva123',
    });

    it('verifica la contraseña actual, guarda el hash nuevo y cierra las sesiones', async () => {
      vi.mocked(passwordRepository.findActiveUserById).mockResolvedValue(juan as never);
      vi.mocked(verifyPassword).mockResolvedValue(true);

      await expect(passwordService.changePassword(USER_ID, dto)).resolves.toBeUndefined();

      expect(verifyPassword).toHaveBeenCalledWith('hash-actual', 'ClaveActual1');
      expect(hashPassword).toHaveBeenCalledWith('ClaveNueva123');
      expect(passwordRepository.changePassword).toHaveBeenCalledWith(USER_ID, 'hash-nuevo');
    });

    it('lanza 400 si la contraseña actual es incorrecta y no cambia nada', async () => {
      vi.mocked(passwordRepository.findActiveUserById).mockResolvedValue(juan as never);
      vi.mocked(verifyPassword).mockResolvedValue(false);

      await expect(passwordService.changePassword(USER_ID, dto)).rejects.toMatchObject({
        status: 400,
      });
      expect(hashPassword).not.toHaveBeenCalled();
      expect(passwordRepository.changePassword).not.toHaveBeenCalled();
    });

    it('lanza 401 si el usuario ya no existe o no está activo', async () => {
      vi.mocked(passwordRepository.findActiveUserById).mockResolvedValue(null);

      await expect(passwordService.changePassword(USER_ID, dto)).rejects.toMatchObject({
        status: 401,
      });
      expect(verifyPassword).not.toHaveBeenCalled();
      expect(passwordRepository.changePassword).not.toHaveBeenCalled();
    });
  });
});
