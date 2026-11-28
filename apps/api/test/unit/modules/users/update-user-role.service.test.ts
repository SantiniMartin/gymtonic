import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UpdateUserRoleDto } from '../../../../src/modules/users/users.dto.js';
import { userRepository } from '../../../../src/modules/users/users.repository.js';
import { userService } from '../../../../src/modules/users/users.service.js';

// Reemplazamos el repository: el servicio se prueba sin base de datos.
vi.mock('../../../../src/modules/users/users.repository.js', () => ({
  userRepository: { updateRole: vi.fn() },
}));

const USER_ID = '3f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const ACTOR_ID = '9a8b7c6d-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

const trainer = {
  id: USER_ID,
  email: 'ana.perez@gymtonic.local',
  passwordHash: 'hash-secreto',
  firstName: 'Ana',
  lastName: 'Pérez',
  phone: null,
  role: 'TRAINER',
  status: 'ACTIVE',
  createdAt: new Date('2026-11-01T10:00:00.000Z'),
  updatedAt: new Date('2026-11-02T10:00:00.000Z'),
  deletedAt: null,
};

const toTrainer = UpdateUserRoleDto.fromBody({ role: 'TRAINER' });
const toMember = UpdateUserRoleDto.fromBody({ role: 'MEMBER' });
const toAdmin = UpdateUserRoleDto.fromBody({ role: 'ADMIN' });

describe('UserService.updateRole', () => {
  beforeEach(() => vi.clearAllMocks());

  it('cambia el rol y no expone passwordHash ni deletedAt', async () => {
    vi.mocked(userRepository.updateRole).mockResolvedValue(trainer as never);

    const result = await userService.updateRole(USER_ID, toTrainer, ACTOR_ID);

    expect(userRepository.updateRole).toHaveBeenCalledWith(USER_ID, 'TRAINER', ACTOR_ID);
    expect(result.role).toBe('TRAINER');
    expect(result).not.toHaveProperty('passwordHash');
    expect(result).not.toHaveProperty('deletedAt');
  });

  it('lanza 404 si el usuario no existe o fue eliminado', async () => {
    vi.mocked(userRepository.updateRole).mockResolvedValue(null);

    await expect(userService.updateRole(USER_ID, toTrainer, ACTOR_ID)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('lanza 403 si un admin intenta quitarse su propio rol y no escribe nada', async () => {
    await expect(userService.updateRole(ACTOR_ID, toMember, ACTOR_ID)).rejects.toMatchObject({
      status: 403,
    });
    expect(userRepository.updateRole).not.toHaveBeenCalled();
  });

  it('permite que un admin se "cambie" a ADMIN (queda igual)', async () => {
    vi.mocked(userRepository.updateRole).mockResolvedValue({
      ...trainer,
      id: ACTOR_ID,
      role: 'ADMIN',
    } as never);

    await expect(userService.updateRole(ACTOR_ID, toAdmin, ACTOR_ID)).resolves.toBeDefined();
    expect(userRepository.updateRole).toHaveBeenCalledWith(ACTOR_ID, 'ADMIN', ACTOR_ID);
  });

  it('permite que un admin cambie el rol de otro admin', async () => {
    vi.mocked(userRepository.updateRole).mockResolvedValue({ ...trainer, role: 'MEMBER' } as never);

    await expect(userService.updateRole(USER_ID, toMember, ACTOR_ID)).resolves.toBeDefined();
  });
});
