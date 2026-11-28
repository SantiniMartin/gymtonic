import { beforeEach, describe, expect, it, vi } from 'vitest';
import { userRepository } from '../../../../src/modules/users/users.repository.js';
import { userService } from '../../../../src/modules/users/users.service.js';

// Reemplazamos el repository: el servicio se prueba sin base de datos.
vi.mock('../../../../src/modules/users/users.repository.js', () => ({
  userRepository: { softDelete: vi.fn() },
}));

const USER_ID = '3f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const ACTOR_ID = '9a8b7c6d-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

const deleted = {
  id: USER_ID,
  email: 'ana.perez@gymtonic.local',
  passwordHash: 'hash-secreto',
  firstName: 'Ana',
  lastName: 'Pérez',
  phone: null,
  role: 'MEMBER',
  status: 'ACTIVE',
  createdAt: new Date('2026-11-01T10:00:00.000Z'),
  updatedAt: new Date('2026-11-02T10:00:00.000Z'),
  deletedAt: new Date('2026-11-02T10:00:00.000Z'),
};

describe('UserService.delete', () => {
  beforeEach(() => vi.clearAllMocks());

  it('elimina al usuario pasando el id del actor para la auditoría', async () => {
    vi.mocked(userRepository.softDelete).mockResolvedValue(deleted as never);

    await expect(userService.delete(USER_ID, ACTOR_ID)).resolves.toBeUndefined();
    expect(userRepository.softDelete).toHaveBeenCalledWith(USER_ID, ACTOR_ID);
  });

  it('lanza 404 si el usuario no existe o ya estaba eliminado', async () => {
    vi.mocked(userRepository.softDelete).mockResolvedValue(null);

    await expect(userService.delete(USER_ID, ACTOR_ID)).rejects.toMatchObject({ status: 404 });
  });

  it('lanza 403 si un admin intenta eliminar su propia cuenta y no escribe nada', async () => {
    await expect(userService.delete(ACTOR_ID, ACTOR_ID)).rejects.toMatchObject({ status: 403 });
    expect(userRepository.softDelete).not.toHaveBeenCalled();
  });
});
