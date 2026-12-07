import type { AuditLog } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { HttpError } from '../../../../src/lib/http-error.js';
import {
  AuditLogResponseDto,
  ListAuditLogsQueryDto,
} from '../../../../src/modules/audit/audit.dto.js';

const ACTOR_ID = '3f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

/** Ejecuta la función y devuelve el HttpError que lanzó (falla si no lanzó nada). */
function captureHttpError(fn: () => unknown): HttpError {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(HttpError);
    return err as HttpError;
  }
  throw new Error('debería lanzar un HttpError');
}

describe('ListAuditLogsQueryDto', () => {
  it('usa valores por defecto', () => {
    const dto = ListAuditLogsQueryDto.fromQuery({});
    expect(dto.entity).toBeUndefined();
    expect(dto.actorId).toBeUndefined();
    expect(dto.from).toBeUndefined();
    expect(dto.to).toBeUndefined();
    expect(dto.pagination.page).toBe(1);
    expect(dto.pagination.pageSize).toBe(20);
  });

  it('convierte los filtros del query string', () => {
    const dto = ListAuditLogsQueryDto.fromQuery({
      entity: '  User ',
      actorId: ACTOR_ID,
      from: '2026-11-01',
      to: '2026-11-30',
      page: '2',
      pageSize: '10',
    });

    expect(dto.entity).toBe('User');
    expect(dto.actorId).toBe(ACTOR_ID);
    expect(dto.pagination.skip).toBe(10);
  });

  it('si "to" viene sin hora, incluye el día completo', () => {
    const dto = ListAuditLogsQueryDto.fromQuery({ from: '2026-11-01', to: '2026-11-30' });
    expect(dto.from).toEqual(new Date('2026-11-01T00:00:00.000Z'));
    expect(dto.to).toEqual(new Date('2026-11-30T23:59:59.999Z'));
  });

  it('acepta fechas ISO completas', () => {
    const dto = ListAuditLogsQueryDto.fromQuery({ from: '2026-11-01T10:30:00.000Z' });
    expect(dto.from).toEqual(new Date('2026-11-01T10:30:00.000Z'));
  });

  it('ignora los filtros vacíos', () => {
    const dto = ListAuditLogsQueryDto.fromQuery({ entity: '', actorId: '', from: '', to: '' });
    expect(dto.entity).toBeUndefined();
    expect(dto.actorId).toBeUndefined();
    expect(dto.from).toBeUndefined();
    expect(dto.to).toBeUndefined();
  });

  it('rechaza un actorId que no es UUID', () => {
    const error = captureHttpError(() => ListAuditLogsQueryDto.fromQuery({ actorId: 'hola' }));
    expect(error.status).toBe(400);
    expect(error.details).toContain('actorId: debe ser un UUID válido');
  });

  it('rechaza fechas inválidas', () => {
    const error = captureHttpError(() =>
      ListAuditLogsQueryDto.fromQuery({ from: 'ayer', to: '2026-13-45' }),
    );
    expect(error.status).toBe(400);
    expect(error.details).toHaveLength(2);
  });

  it('rechaza un rango donde "from" es posterior a "to"', () => {
    const error = captureHttpError(() =>
      ListAuditLogsQueryDto.fromQuery({ from: '2026-12-01', to: '2026-11-01' }),
    );
    expect(error.status).toBe(400);
    expect(error.details).toContain('from: no puede ser posterior a to');
  });

  it('junta todos los errores de los filtros', () => {
    const error = captureHttpError(() =>
      ListAuditLogsQueryDto.fromQuery({ actorId: 'hola', from: 'ayer' }),
    );
    expect(error.details).toHaveLength(2);
  });

  it('rechaza una paginación inválida', () => {
    const error = captureHttpError(() => ListAuditLogsQueryDto.fromQuery({ page: 'abc' }));
    expect(error.status).toBe(400);
  });
});

describe('AuditLogResponseDto', () => {
  it('convierte la fecha a texto ISO y conserva el diff', () => {
    const entity: AuditLog = {
      id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
      actorId: ACTOR_ID,
      action: 'USER_ROLE_CHANGED',
      entity: 'User',
      entityId: 'abc',
      diff: { before: { role: 'MEMBER' }, after: { role: 'TRAINER' } },
      createdAt: new Date('2026-11-30T12:00:00.000Z'),
    };

    const dto = AuditLogResponseDto.fromEntity(entity);

    expect(dto).toEqual({
      id: entity.id,
      actorId: ACTOR_ID,
      action: 'USER_ROLE_CHANGED',
      entity: 'User',
      entityId: 'abc',
      diff: { before: { role: 'MEMBER' }, after: { role: 'TRAINER' } },
      createdAt: '2026-11-30T12:00:00.000Z',
    });
  });

  it('acepta registros sin actor, sin entityId y sin diff', () => {
    const entity: AuditLog = {
      id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
      actorId: null,
      action: 'SYSTEM_TASK',
      entity: 'Invoice',
      entityId: null,
      diff: null,
      createdAt: new Date('2026-11-30T12:00:00.000Z'),
    };

    const dto = AuditLogResponseDto.fromEntity(entity);

    expect(dto.actorId).toBeNull();
    expect(dto.entityId).toBeNull();
    expect(dto.diff).toBeNull();
  });
});
