import { AUTH_CONFIG } from '../../config/auth.js';
import { HttpError } from '../../lib/http-error.js';
import { isEmail, isNonEmptyString } from '../../lib/validators.js';

const { PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH } = AUTH_CONFIG;

/** Valida una contraseña nueva y agrega el error al arreglo si no cumple. */
function validateNewPassword(value: unknown, field: string, errors: string[]): void {
  if (typeof value !== 'string' || value.length < PASSWORD_MIN_LENGTH) {
    errors.push(`${field}: debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres`);
  } else if (value.length > PASSWORD_MAX_LENGTH) {
    errors.push(`${field}: no puede superar los ${PASSWORD_MAX_LENGTH} caracteres`);
  }
}

/** POST /api/auth/forgot-password */
export class ForgotPasswordDto {
  constructor(public readonly email: string) {}

  static fromBody(body: any): ForgotPasswordDto {
    if (!isEmail(body?.email)) {
      throw HttpError.validation(['email: debe ser un email válido']);
    }
    return new ForgotPasswordDto(body.email.trim().toLowerCase());
  }
}

/** POST /api/auth/reset-password */
export class ResetPasswordDto {
  constructor(
    public readonly token: string,
    public readonly newPassword: string,
  ) {}

  static fromBody(body: any): ResetPasswordDto {
    const errors: string[] = [];

    if (!isNonEmptyString(body?.token) || body.token.length > 256) {
      errors.push('token: inválido');
    }
    validateNewPassword(body?.newPassword, 'newPassword', errors);

    if (errors.length > 0) throw HttpError.validation(errors);
    return new ResetPasswordDto(body.token.trim(), body.newPassword);
  }
}

/** PATCH /api/auth/password */
export class ChangePasswordDto {
  constructor(
    public readonly currentPassword: string,
    public readonly newPassword: string,
  ) {}

  static fromBody(body: any): ChangePasswordDto {
    const errors: string[] = [];

    if (
      typeof body?.currentPassword !== 'string' ||
      body.currentPassword.length === 0 ||
      body.currentPassword.length > PASSWORD_MAX_LENGTH
    ) {
      errors.push('currentPassword: es obligatorio');
    }
    validateNewPassword(body?.newPassword, 'newPassword', errors);
    if (errors.length === 0 && body.newPassword === body.currentPassword) {
      errors.push('newPassword: debe ser distinta de la actual');
    }

    if (errors.length > 0) throw HttpError.validation(errors);
    return new ChangePasswordDto(body.currentPassword, body.newPassword);
  }
}
