import { describe, expect, it } from 'vitest';
import { UpdateUserStatusDto } from '../../../../src/modules/users/users.dto.js';

function errorOf(fn: () => unknown): { status?: number; details?: string[] } | undefined {
  try {
    fn();
  } catch (error) {
    return error as { status?: number; details?: string[] };
  }
  return undefined;
}

describe('UpdateUserStatusDto', () => {
  it('acepta ACTIVE', () => {
    expect(UpdateUserStatusDto.fromBody({ status: 'ACTIVE' }).status).toBe('ACTIVE');
  });

  it('acepta INACTIVE', () => {
    expect(UpdateUserStatusDto.fromBody({ status: 'INACTIVE' }).status).toBe('INACTIVE');
  });

  it('rechaza un estado inválido', () => {
    const error = errorOf(() => UpdateUserStatusDto.fromBody({ status: 'SUSPENDED' }));

    expect(error?.status).toBe(400);
    expect(error?.details).toHaveLength(1);
  });

  it('rechaza un estado en minúsculas', () => {
    expect(errorOf(() => UpdateUserStatusDto.fromBody({ status: 'active' }))?.status).toBe(400);
  });

  it('rechaza un body sin status', () => {
    expect(errorOf(() => UpdateUserStatusDto.fromBody({}))?.status).toBe(400);
  });

  it('rechaza un body que no es un objeto', () => {
    expect(errorOf(() => UpdateUserStatusDto.fromBody(undefined))?.status).toBe(400);
  });
});
