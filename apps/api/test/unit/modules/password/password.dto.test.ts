import { describe, expect, it } from 'vitest';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  ResetPasswordDto,
} from '../../../../src/modules/password/password.dto.js';

function errorOf(fn: () => unknown): { status?: number; details?: string[] } | undefined {
  try {
    fn();
  } catch (error) {
    return error as { status?: number; details?: string[] };
  }
  return undefined;
}

describe('ForgotPasswordDto', () => {
  it('normaliza el email', () => {
    const dto = ForgotPasswordDto.fromBody({ email: '  Juan.Perez@GymTonic.local ' });
    expect(dto.email).toBe('juan.perez@gymtonic.local');
  });

  it('rechaza un email inválido', () => {
    expect(errorOf(() => ForgotPasswordDto.fromBody({ email: 'no-es-email' }))?.status).toBe(400);
  });

  it('rechaza un body sin email', () => {
    expect(errorOf(() => ForgotPasswordDto.fromBody({}))?.status).toBe(400);
  });

  it('rechaza un body que no es un objeto', () => {
    expect(errorOf(() => ForgotPasswordDto.fromBody(undefined))?.status).toBe(400);
  });
});

describe('ResetPasswordDto', () => {
  const token = 'a'.repeat(64);

  it('acepta un token y una contraseña válidos', () => {
    const dto = ResetPasswordDto.fromBody({ token, newPassword: 'NuevaClave123' });

    expect(dto.token).toBe(token);
    expect(dto.newPassword).toBe('NuevaClave123');
  });

  it('limpia los espacios alrededor del token', () => {
    expect(
      ResetPasswordDto.fromBody({ token: ` ${token} `, newPassword: 'NuevaClave123' }).token,
    ).toBe(token);
  });

  it('acepta una contraseña de exactamente 8 caracteres', () => {
    expect(ResetPasswordDto.fromBody({ token, newPassword: '12345678' }).newPassword).toBe(
      '12345678',
    );
  });

  it('rechaza un body vacío juntando todos los errores', () => {
    const error = errorOf(() => ResetPasswordDto.fromBody({}));

    expect(error?.status).toBe(400);
    expect(error?.details).toHaveLength(2);
  });

  it('rechaza un token vacío o demasiado largo', () => {
    expect(
      errorOf(() => ResetPasswordDto.fromBody({ token: '   ', newPassword: 'NuevaClave123' }))
        ?.status,
    ).toBe(400);
    expect(
      errorOf(() =>
        ResetPasswordDto.fromBody({ token: 'a'.repeat(257), newPassword: 'NuevaClave123' }),
      )?.status,
    ).toBe(400);
  });

  it('rechaza una contraseña corta', () => {
    expect(errorOf(() => ResetPasswordDto.fromBody({ token, newPassword: 'corta' }))?.status).toBe(
      400,
    );
  });

  it('rechaza una contraseña de más de 128 caracteres', () => {
    expect(
      errorOf(() => ResetPasswordDto.fromBody({ token, newPassword: 'a'.repeat(129) }))?.status,
    ).toBe(400);
  });

  it('rechaza un body que no es un objeto', () => {
    expect(errorOf(() => ResetPasswordDto.fromBody(undefined))?.status).toBe(400);
  });
});

describe('ChangePasswordDto', () => {
  it('acepta la contraseña actual y una nueva válida', () => {
    const dto = ChangePasswordDto.fromBody({
      currentPassword: 'ClaveActual1',
      newPassword: 'ClaveNueva123',
    });

    expect(dto.currentPassword).toBe('ClaveActual1');
    expect(dto.newPassword).toBe('ClaveNueva123');
  });

  it('no recorta los espacios de las contraseñas', () => {
    const dto = ChangePasswordDto.fromBody({
      currentPassword: ' actual ',
      newPassword: '  espacios  ',
    });

    expect(dto.currentPassword).toBe(' actual ');
    expect(dto.newPassword).toBe('  espacios  ');
  });

  it('rechaza un body vacío juntando todos los errores', () => {
    const error = errorOf(() => ChangePasswordDto.fromBody({}));

    expect(error?.status).toBe(400);
    expect(error?.details).toHaveLength(2);
  });

  it('rechaza una contraseña nueva corta', () => {
    expect(
      errorOf(() =>
        ChangePasswordDto.fromBody({ currentPassword: 'ClaveActual1', newPassword: 'corta' }),
      )?.status,
    ).toBe(400);
  });

  it('rechaza una contraseña nueva igual a la actual', () => {
    const error = errorOf(() =>
      ChangePasswordDto.fromBody({ currentPassword: 'ClaveActual1', newPassword: 'ClaveActual1' }),
    );

    expect(error?.status).toBe(400);
    expect(error?.details).toHaveLength(1);
  });

  it('rechaza un body que no es un objeto', () => {
    expect(errorOf(() => ChangePasswordDto.fromBody(undefined))?.status).toBe(400);
  });
});
