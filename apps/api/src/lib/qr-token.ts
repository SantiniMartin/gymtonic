import jwt from 'jsonwebtoken';
import { HttpError } from './http-error.js';

/** Vigencia del token del QR: corta, para que una captura de pantalla no sirva. */
export const QR_TOKEN_TTL_SECONDS = 60;

export interface QrTokenPayload {
  sub: string;
  type: 'qr';
}

/** Firma el token del QR con el secreto propio del alumno. */
export function signQrToken(memberId: string, qrSecret: string): string {
  const payload: QrTokenPayload = { sub: memberId, type: 'qr' };
  return jwt.sign(payload, qrSecret, {
    algorithm: 'HS256',
    expiresIn: QR_TOKEN_TTL_SECONDS,
  });
}

/**
 * Lee a qué alumno dice pertenecer el token, SIN validar la firma.
 * Sirve solo para buscar el qrSecret de ese alumno; después hay que llamar a verifyQrToken.
 */
export function readQrSubject(token: string): string {
  const decoded = jwt.decode(token);
  if (
    typeof decoded !== 'object' ||
    decoded === null ||
    decoded.type !== 'qr' ||
    typeof decoded.sub !== 'string'
  ) {
    throw HttpError.unauthorized('QR inválido');
  }
  return decoded.sub;
}

/** Verifica firma y vigencia con el qrSecret actual; lanza 401 si venció o el secreto fue rotado. */
export function verifyQrToken(token: string, qrSecret: string): QrTokenPayload {
  try {
    const decoded = jwt.verify(token, qrSecret, { algorithms: ['HS256'] });
    if (
      typeof decoded !== 'object' ||
      decoded === null ||
      decoded.type !== 'qr' ||
      typeof decoded.sub !== 'string'
    ) {
      throw HttpError.unauthorized('QR inválido');
    }
    return { sub: decoded.sub, type: 'qr' };
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw HttpError.unauthorized('QR inválido o vencido');
  }
}
