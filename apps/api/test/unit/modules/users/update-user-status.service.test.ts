import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UpdateUserStatusDto } from '../../../../src/modules/users/users.dto.js';
import { userRepository } from '../../../../src/modules/users/users.repository.js';
import { userService } from '../../../../src/modules/users/users.service.js';

// Reemplazamos el repository: el servicio se prueba sin base de datos.
vi.mock('../../../../src/modules/users/users.repository.js', () => ({
  userRepository: { updateStatus: vi.fn() },
}));

const USER_ID = '3f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const ACTOR_ID = '9a8b7c6d-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

const inactive = {
  id: USER_ID,
  email: 'ana.perez@gymtonic.local',
  passwordHash: 'hash-secreto',
  firstName: 'Ana',
  lastName: 'Pérez',
  phone: null,
  role: 'MEMBER',
  status: 'INACTIVE',
  createdAt: new Date('2026-11-01T10:00:00.000Z'),
  updatedAt: new Date('2026-11-01T10:00:00.000Z'),
  deletedAt: null,
};

const deactivate = UpdateUserStatusDto.fromBody({ status: 'INACTIVE' });
const activate = UpdateUserStatusDto.fromBody({ status: 'ACTIVE' });

describe('UserService.updateStatus', () => {
  beforeEach(() => vi.clearAllMocks());

  it('cambia el estado y no expone passwordHash ni deletedAt', async () => {
    vi.mocked(userRepository.updateStatus).mockResolvedValue(inactive as never);

    const result = await userService.updateStatus(USER_ID, deactivate, ACTOR_ID);

    expect(userRepository.updateStatus).toHaveBeenCalledWith(USER_ID, 'INACTIVE', ACTOR_ID);
    expect(result.status).toBe('INACTIVE');
    expect(result).not.toHaveProperty('passwordHash');
    expect(result).not.toHaveProperty('deletedAt');
  });

  it('lanza 404 si el usuario no existe o fue eliminado', async () => {
    vi.mocked(userRepository.updateStatus).mockResolvedValue(null);

    await expect(userService.updateStatus(USER_ID, deactivate, ACTOR_ID)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('lanza 403 si un admin intenta desactivar su propia cuenta y no escribe nada', async () => {
    await expect(userService.updateStatus(ACTOR_ID, deactivate, ACTOR_ID)).rejects.toMatchObject({
      status: 403,
    });
    expect(userRepository.updateStatus).not.toHaveBeenCalled();
  });

  it('permite que un admin reactive su propia cuenta', async () => {
    vi.mocked(userRepository.updateStatus).mockResolvedValue({
      ...inactive,
      id: ACTOR_ID,
      status: 'ACTIVE',
    } as never);

    await expect(userService.updateStatus(ACTOR_ID, activate, ACTOR_ID)).resolves.toBeDefined();
    expect(userRepository.updateStatus).toHaveBeenCalledWith(ACTOR_ID, 'ACTIVE', ACTOR_ID);
  });
});
