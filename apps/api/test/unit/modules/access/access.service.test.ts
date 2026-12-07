import { AccessResult, InvoiceStatus, UserStatus } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../../../src/lib/http-error.js';
import {
  ListAccessLogsQueryDto,
  ScanQrDto,
} from '../../../../src/modules/access/access.dto.js';
import { accessRepository } from '../../../../src/modules/access/access.repository.js';
import { accessService } from '../../../../src/modules/access/access.service.js';
import { qrService } from '../../../../src/modules/qr/qr.service.js';

vi.mock('../../../../src/modules/qr/qr.service.js', () => ({
  qrService: {
    verify: vi.fn(),
  },
}));

vi.mock('../../../../src/modules/access/access.repository.js', () => ({
  accessRepository: {
    findMemberWithUnpaidInvoices: vi.fn(),
    findRecentLog: vi.fn(),
    createLog: vi.fn(),
    findLogsPaged: vi.fn(),
  },
}));

const MEMBER_ID = '22222222-2222-4222-8222-222222222222';
const NOW = new Date('2026-12-07T15:00:00.000Z');

function makeMember(
  invoices: Array<{ id: string; status: InvoiceStatus; dueDate: Date }>,
  status: UserStatus = UserStatus.ACTIVE,
) {
  return {
    userId: MEMBER_ID,
    user: {
      id: MEMBER_ID,
      firstName: 'Juan',
      lastName: 'Perez',
      email: 'juan.perez@gymtonic.local',
      status,
    },
    invoices,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('AccessService.scan', () => {
  it('propaga 401 si el QR es inválido o venció', async () => {
    vi.mocked(qrService.verify).mockRejectedValue(HttpError.unauthorized('QR inválido o vencido'));

    await expect(
      accessService.scan(ScanQrDto.fromBody({ token: 'bad-token' }), NOW),
    ).rejects.toMatchObject({ status: 401 });
    expect(accessRepository.createLog).not.toHaveBeenCalled();
  });

  it('permite ingreso (ALLOWED) al alumno al día y crea el log', async () => {
    vi.mocked(qrService.verify).mockResolvedValue(MEMBER_ID);
    vi.mocked(accessRepository.findMemberWithUnpaidInvoices).mockResolvedValue(
      makeMember([
        { id: 'i1', status: InvoiceStatus.PENDING, dueDate: new Date('2026-12-25T00:00:00.000Z') },
      ]) as never,
    );
    vi.mocked(accessRepository.findRecentLog).mockResolvedValue(null);
    vi.mocked(accessRepository.createLog).mockResolvedValue({
      id: 'log-1',
      memberId: MEMBER_ID,
      result: AccessResult.ALLOWED,
      reason: 'Al día',
      unpaidInvoices: 0,
      scannedAt: NOW,
    });

    const res = await accessService.scan(ScanQrDto.fromBody({ token: 'ok' }), NOW);

    expect(res).toMatchObject({
      id: 'log-1',
      result: AccessResult.ALLOWED,
      warning: null,
      unpaidInvoices: 0,
      nextDueDate: '2026-12-25',
      duplicate: false,
    });
    expect(accessRepository.createLog).toHaveBeenCalledTimes(1);
  });

  it('deniega acceso (DENIED) con 2 cuotas impagas', async () => {
    vi.mocked(qrService.verify).mockResolvedValue(MEMBER_ID);
    vi.mocked(accessRepository.findMemberWithUnpaidInvoices).mockResolvedValue(
      makeMember([
        { id: 'i1', status: InvoiceStatus.OVERDUE, dueDate: new Date('2026-10-15T00:00:00.000Z') },
        { id: 'i2', status: InvoiceStatus.OVERDUE, dueDate: new Date('2026-11-15T00:00:00.000Z') },
      ]) as never,
    );
    vi.mocked(accessRepository.findRecentLog).mockResolvedValue(null);
    vi.mocked(accessRepository.createLog).mockResolvedValue({
      id: 'log-2',
      memberId: MEMBER_ID,
      result: AccessResult.DENIED,
      reason: 'Adeuda 2 o más cuotas — acercate a mesa de entrada',
      unpaidInvoices: 2,
      scannedAt: NOW,
    });

    const res = await accessService.scan(ScanQrDto.fromBody({ token: 'ok' }), NOW);

    expect(res.result).toBe(AccessResult.DENIED);
    expect(res.unpaidInvoices).toBe(2);
    expect(res.duplicate).toBe(false);
  });

  it('evita doble registro si el mismo alumno escanea de nuevo en pocos segundos con igual resultado', async () => {
    const prevTime = new Date(NOW.getTime() - 5000);
    vi.mocked(qrService.verify).mockResolvedValue(MEMBER_ID);
    vi.mocked(accessRepository.findMemberWithUnpaidInvoices).mockResolvedValue(
      makeMember([]) as never,
    );
    vi.mocked(accessRepository.findRecentLog).mockResolvedValue({
      id: 'log-prev',
      memberId: MEMBER_ID,
      result: AccessResult.ALLOWED,
      reason: 'Al día',
      unpaidInvoices: 0,
      scannedAt: prevTime,
    });

    const res = await accessService.scan(ScanQrDto.fromBody({ token: 'ok' }), NOW);

    expect(res.id).toBe('log-prev');
    expect(res.duplicate).toBe(true);
    expect(accessRepository.createLog).not.toHaveBeenCalled();
  });

  it('registra un nuevo log si cambió el resultado dentro de la ventana (ej. pagó y pasó de DENIED a ALLOWED)', async () => {
    const prevTime = new Date(NOW.getTime() - 10_000);
    vi.mocked(qrService.verify).mockResolvedValue(MEMBER_ID);
    vi.mocked(accessRepository.findMemberWithUnpaidInvoices).mockResolvedValue(
      makeMember([]) as never,
    );
    vi.mocked(accessRepository.findRecentLog).mockResolvedValue({
      id: 'log-denied',
      memberId: MEMBER_ID,
      result: AccessResult.DENIED,
      reason: 'Adeuda 2 o más cuotas',
      unpaidInvoices: 2,
      scannedAt: prevTime,
    });
    vi.mocked(accessRepository.createLog).mockResolvedValue({
      id: 'log-allowed',
      memberId: MEMBER_ID,
      result: AccessResult.ALLOWED,
      reason: 'Al día',
      unpaidInvoices: 0,
      scannedAt: NOW,
    });

    const res = await accessService.scan(ScanQrDto.fromBody({ token: 'ok' }), NOW);

    expect(res.id).toBe('log-allowed');
    expect(res.result).toBe(AccessResult.ALLOWED);
    expect(res.duplicate).toBe(false);
    expect(accessRepository.createLog).toHaveBeenCalledTimes(1);
  });

  it('deniega acceso si el usuario está INACTIVE', async () => {
    vi.mocked(qrService.verify).mockResolvedValue(MEMBER_ID);
    vi.mocked(accessRepository.findMemberWithUnpaidInvoices).mockResolvedValue(
      makeMember([], UserStatus.INACTIVE) as never,
    );
    vi.mocked(accessRepository.findRecentLog).mockResolvedValue(null);
    vi.mocked(accessRepository.createLog).mockResolvedValue({
      id: 'log-inactivo',
      memberId: MEMBER_ID,
      result: AccessResult.DENIED,
      reason: 'Usuario inactivo — acercate a mesa de entrada',
      unpaidInvoices: 0,
      scannedAt: NOW,
    });

    const res = await accessService.scan(ScanQrDto.fromBody({ token: 'ok' }), NOW);
    expect(res.result).toBe(AccessResult.DENIED);
  });
});

describe('AccessService.listLogs', () => {
  it('devuelve logs paginados con datos del alumno', async () => {
    vi.mocked(accessRepository.findLogsPaged).mockResolvedValue({
      items: [
        {
          id: 'log-1',
          memberId: MEMBER_ID,
          result: AccessResult.WARNED,
          reason: 'Adeuda 1 cuota',
          unpaidInvoices: 1,
          scannedAt: NOW,
          member: {
            user: {
              id: MEMBER_ID,
              firstName: 'Martin',
              lastName: 'Diaz',
              email: 'martin.diaz@gymtonic.local',
            },
          },
        } as never,
      ],
      total: 1,
    });

    const res = await accessService.listLogs(
      ListAccessLogsQueryDto.fromQuery({ result: AccessResult.WARNED }),
    );
    expect(res.total).toBe(1);
    expect(res.items[0]).toMatchObject({
      id: 'log-1',
      result: AccessResult.WARNED,
      unpaidInvoices: 1,
      member: { email: 'martin.diaz@gymtonic.local' },
    });
  });
});
