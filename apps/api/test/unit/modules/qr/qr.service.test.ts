import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signQrToken } from '../../../../src/lib/qr-token.js';
import { qrRepository } from '../../../../src/modules/qr/qr.repository.js';
import { qrService } from '../../../../src/modules/qr/qr.service.js';

// Reemplazamos el repository: estos tests prueban la lógica, no la base.
vi.mock('../../../../src/modules/qr/qr.repository.js', () => ({
  qrRepository: {
    findSecret: vi.fn(),
    rotateSecret: vi.fn(),
  },
}));

const MEMBER_ID = '9a8b7c6d-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const SECRET = 'secreto-original';

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-05T12:00:00.000Z'));
  vi.mocked(qrRepository.findSecret).mockResolvedValue({ qrSecret: SECRET });
});

afterEach(() => vi.useRealTimers());

describe('QrService.verify', () => {
  it('acepta un token vigente y devuelve el id del alumno', async () => {
    const token = signQrToken(MEMBER_ID, SECRET);

    await expect(qrService.verify(token)).resolves.toBe(MEMBER_ID);
  });

  it('sigue valiendo justo antes de cumplirse los 60 segundos', async () => {
    const token = signQrToken(MEMBER_ID, SECRET);
    vi.advanceTimersByTime(59_000);

    await expect(qrService.verify(token)).resolves.toBe(MEMBER_ID);
  });

  it('rechaza un token vencido', async () => {
    const token = signQrToken(MEMBER_ID, SECRET);
    vi.advanceTimersByTime(61_000);

    await expect(qrService.verify(token)).rejects.toMatchObject({ status: 401 });
  });

  it('rechaza un token firmado con un secreto que ya fue rotado', async () => {
    const token = signQrToken(MEMBER_ID, SECRET);
    // Después de rotar, el repository devuelve el secreto nuevo.
    vi.mocked(qrRepository.findSecret).mockResolvedValue({ qrSecret: 'secreto-rotado' });

    await expect(qrService.verify(token)).rejects.toMatchObject({ status: 401 });
  });

  it('rechaza un texto que no es un token', async () => {
    await expect(qrService.verify('esto-no-es-un-token')).rejects.toMatchObject({
      status: 401,
    });
    expect(qrRepository.findSecret).not.toHaveBeenCalled();
  });

  it('rechaza un token de un alumno que ya no existe', async () => {
    const token = signQrToken(MEMBER_ID, SECRET);
    vi.mocked(qrRepository.findSecret).mockResolvedValue(null);

    await expect(qrService.verify(token)).rejects.toMatchObject({ status: 401 });
  });
});
