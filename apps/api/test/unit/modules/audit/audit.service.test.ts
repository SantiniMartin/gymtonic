import type { AuditLog } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ListAuditLogsQueryDto } from '../../../../src/modules/audit/audit.dto.js';
import { auditRepository } from '../../../../src/modules/audit/audit.repository.js';
import { auditService } from '../../../../src/modules/audit/audit.service.js';

// Reemplazamos el repository por funciones simuladas: el servicio se prueba sin base de datos.
vi.mock('../../../../src/modules/audit/audit.repository.js', () => ({
  auditRepository: { create: vi.fn(), findPaged: vi.fn() },
}));

const ACTOR_ID = '3f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

const entry: AuditLog = {
  id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
  actorId: ACTOR_ID,
  action: 'USER_ROLE_CHANGED',
  entity: 'User',
  entityId: 'abc',
  diff: { before: { role: 'MEMBER' }, after: { role: 'TRAINER' } },
  createdAt: new Date('2026-11-30T12:00:00.000Z'),
};

describe('AuditService', () => {
  beforeEach(() => vi.clearAllMocks());

  it('log guarda la acción con todos sus datos', async () => {
    const diff = { before: { role: 'MEMBER' }, after: { role: 'TRAINER' } };

    await auditService.log(ACTOR_ID, 'USER_ROLE_CHANGED', 'User', 'abc', diff);

    expect(auditRepository.create).toHaveBeenCalledWith({
      actorId: ACTOR_ID,
      action: 'USER_ROLE_CHANGED',
      entity: 'User',
      entityId: 'abc',
      diff,
    });
  });

  it('log permite acciones del sistema, sin actor ni diff', async () => {
    await auditService.log(null, 'SYSTEM_TASK', 'Invoice');

    expect(auditRepository.create).toHaveBeenCalledWith({
      actorId: null,
      action: 'SYSTEM_TASK',
      entity: 'Invoice',
      entityId: undefined,
      diff: undefined,
    });
  });

  it('log propaga el error si falla el repository', async () => {
    vi.mocked(auditRepository.create).mockRejectedValue(new Error('db caída'));

    await expect(auditService.log(ACTOR_ID, 'X', 'User')).rejects.toThrow('db caída');
  });

  it('list pasa los filtros y la paginación, y convierte a DTO', async () => {
    vi.mocked(auditRepository.findPaged).mockResolvedValue({ items: [entry], total: 1 });

    const result = await auditService.list(
      ListAuditLogsQueryDto.fromQuery({ entity: 'User', page: '2', pageSize: '5' }),
    );

    expect(auditRepository.findPaged).toHaveBeenCalledWith({
      filters: { entity: 'User', actorId: undefined, from: undefined, to: undefined },
      skip: 5,
      take: 5,
    });
    expect(result.total).toBe(1);
    expect(result.page).toBe(2);
    expect(result.pageSize).toBe(5);
    expect(result.items[0]?.createdAt).toBe('2026-11-30T12:00:00.000Z');
  });
});
