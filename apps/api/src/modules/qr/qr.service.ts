import crypto from 'node:crypto';
import { HttpError } from '../../lib/http-error.js';
import {
  QR_TOKEN_TTL_SECONDS,
  readQrSubject,
  signQrToken,
  verifyQrToken,
} from '../../lib/qr-token.js';
import { QrTokenResponseDto } from './qr.dto.js';
import { qrRepository } from './qr.repository.js';

export class QrService {
  /** Emite un token de QR de corta duración para el alumno logueado. */
  async issue(memberId: string): Promise<QrTokenResponseDto> {
    const profile = await qrRepository.findSecret(memberId);
    if (!profile) throw HttpError.notFound('Perfil de alumno no encontrado');

    const token = signQrToken(memberId, profile.qrSecret);
    return QrTokenResponseDto.create(token, QR_TOKEN_TTL_SECONDS);
  }

  /** Rota el secreto del alumno: los QR emitidos antes dejan de ser válidos. */
  async rotate(memberId: string, actorId: string): Promise<void> {
    const profile = await qrRepository.findSecret(memberId);
    if (!profile) throw HttpError.notFound('Alumno no encontrado');

    await qrRepository.rotateSecret(memberId, crypto.randomBytes(32).toString('hex'), actorId);
  }

  /**
   * Valida un token de QR y devuelve el id del alumno.
   * Responde 401 si el token es ilegible, venció o se firmó con un secreto que ya fue rotado.
   */
  async verify(token: string): Promise<string> {
    const memberId = readQrSubject(token);

    const profile = await qrRepository.findSecret(memberId);
    if (!profile) throw HttpError.unauthorized('QR inválido');

    return verifyQrToken(token, profile.qrSecret).sub;
  }
}

export const qrService = new QrService();
