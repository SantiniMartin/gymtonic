import { describe, expect, it } from 'vitest';
import { UpdateUserRoleDto } from '../../../../src/modules/users/users.dto.js';

function errorOf(fn: () => unknown): { status?: number; details?: string[] } | undefined {
  try {
    fn();
  } catch (error) {
    return error as { status?: number; details?: string[] };
  }
  return undefined;
}

describe('UpdateUserRoleDto', () => {
  it.each(['MEMBER', 'TRAINER', 'ADMIN'])('acepta el rol %s', (role) => {
    expect(UpdateUserRoleDto.fromBody({ role }).role).toBe(role);
  });

  it('rechaza un rol inválido', () => {
    const error = errorOf(() => UpdateUserRoleDto.fromBody({ role: 'SUPERUSER' }));

    expect(error?.status).toBe(400);
    expect(error?.details).toHaveLength(1);
  });

  it('rechaza un rol en minúsculas', () => {
    expect(errorOf(() => UpdateUserRoleDto.fromBody({ role: 'admin' }))?.status).toBe(400);
  });

  it('rechaza un body sin role', () => {
    expect(errorOf(() => UpdateUserRoleDto.fromBody({}))?.status).toBe(400);
  });

  it('rechaza un body que no es un objeto', () => {
    expect(errorOf(() => UpdateUserRoleDto.fromBody(undefined))?.status).toBe(400);
  });
});
