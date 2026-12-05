import { HttpError } from '../../lib/http-error.js';
import { isUuid } from '../../lib/validators.js';

/** Parámetro :id (alumno) de POST /api/admin/members/:id/qr/rotate */
export class MemberIdParamsDto {
  constructor(public readonly id: string) {}

  static fromParams(params: Record<string, unknown>): MemberIdParamsDto {
    if (!isUuid(params.id)) throw HttpError.validation(['id: debe ser un UUID válido']);
    return new MemberIdParamsDto(params.id);
  }
}

/** Respuesta de GET /api/me/qr: el token que la PWA dibuja como código QR. */
export class QrTokenResponseDto {
  constructor(
    public readonly token: string,
    public readonly expiresAt: string,
    public readonly expiresInSeconds: number,
  ) {}

  static create(token: string, ttlSeconds: number, now = new Date()): QrTokenResponseDto {
    const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);
    return new QrTokenResponseDto(token, expiresAt.toISOString(), ttlSeconds);
  }
}
