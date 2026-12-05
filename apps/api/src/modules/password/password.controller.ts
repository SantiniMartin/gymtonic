import type { CookieOptions, Request, Response } from 'express';
import { AUTH_CONFIG } from '../../config/auth.js';
import { env } from '../../config/env.js';
import { ChangePasswordDto, ForgotPasswordDto, ResetPasswordDto } from './password.dto.js';
import { passwordService } from './password.service.js';

/** Mismas opciones con las que auth.controller emite la cookie, para poder borrarla. */
function clearRefreshCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: AUTH_CONFIG.REFRESH_COOKIE_PATH,
  };
}

export class PasswordController {
  /** Responde siempre lo mismo, exista o no el email. */
  forgotPassword = (req: Request, res: Response) => {
    const dto = ForgotPasswordDto.fromBody(req.body);
    passwordService.forgotPassword(dto);
    res.status(202).json({
      message: 'Si el email está registrado, te enviamos un enlace para restablecer la contraseña',
    });
  };

  resetPassword = async (req: Request, res: Response) => {
    const dto = ResetPasswordDto.fromBody(req.body);
    await passwordService.resetPassword(dto);
    res.clearCookie(AUTH_CONFIG.REFRESH_COOKIE_NAME, clearRefreshCookieOptions());
    res.status(204).send();
  };

  changePassword = async (req: Request, res: Response) => {
    const dto = ChangePasswordDto.fromBody(req.body);
    await passwordService.changePassword(req.user!.id, dto);
    res.clearCookie(AUTH_CONFIG.REFRESH_COOKIE_NAME, clearRefreshCookieOptions());
    res.status(204).send();
  };
}

export const passwordController = new PasswordController();
