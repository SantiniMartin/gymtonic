import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ChangeRoleDto,
  ChangeStatusDto,
  CreateUserDto,
  UpdateUserDto,
  type UserWithProfiles,
} from '../../../../src/modules/users/users.dto.js';
import { userRepository } from '../../../../src/modules/users/users.repository.js';
import { userService } from '../../../../src/modules/users/users.service.js';

// El servicio se prueba sin base de datos: el repository y el hash son simulados.
vi.mock('../../../../src/modules/users/users.repository.js', () => ({
  userRepository: {
    findMany: vi.fn(),
    findById: vi.fn(),
    findByEmail: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    changeRole: vi.fn(),
    changeStatus: vi.fn(),
    softDelete: vi.fn(),
  },
}));
vi.mock('../../../../src/lib/password.js', () => ({
  hashPassword: vi.fn(async (plain: string) => `hash(${plain})`),
}));

const ADMIN_ID = '00000000-0000-4000-8000-000000000001';
const USER_ID = '00000000-0000-4000-8000-000000000002';
const OTHER_TRAINER_ID = '00000000-0000-4000-8000-000000000003';

/** Arma un usuario como lo devuelve el repository. */
function buildUser(overrides: Partial<UserWithProfiles> = {}): UserWithProfiles {
  return {
    id: USER_ID,
    email: 'laura@gym.com',
    passwordHash: 'hash',
    firstName: 'Laura',
    lastName: 'Gómez',
    phone: null,
    role: 'TRAINER',
    status: 'ACTIVE',
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    deletedAt: null,
    memberProfile: null,
    trainerProfile: {
      userId: USER_ID,
      hourlyRate: new Prisma.Decimal(1000),
      perStudentRate: new Prisma.Decimal(500),
      specialty: 'Fuerza',
      bio: null,
      availability: [],
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    },
    _count: { students: 3 },
    ...overrides,
  };
}

describe('UserService', () => {
  beforeEach(() => vi.clearAllMocks());

  describe('create', () => {
    const dto = CreateUserDto.fromBody({
      email: 'nuevo@gym.com',
      password: 'secreta123',
      firstName: 'Nuevo',
      lastName: 'Alumno',
    });

    it('hashea la contraseña y no la guarda en la auditoría', async () => {
      vi.mocked(userRepository.findByEmail).mockResolvedValue(null);
      vi.mocked(userRepository.create).mockResolvedValue(buildUser());

      await userService.create(ADMIN_ID, dto);

      const [data, audit] = vi.mocked(userRepository.create).mock.calls[0]!;
      expect(data.passwordHash).toBe('hash(secreta123)');
      expect(JSON.stringify(audit)).not.toContain('secreta123');
      expect(audit).toMatchObject({ actorId: ADMIN_ID, action: 'USER_CREATED' });
    });

    it('email duplicado → 409', async () => {
      vi.mocked(userRepository.findByEmail).mockResolvedValue({ id: 'otro' });
      await expect(userService.create(ADMIN_ID, dto)).rejects.toMatchObject({ status: 409 });
      expect(userRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('audita solo los campos que cambiaron', async () => {
      const user = buildUser();
      vi.mocked(userRepository.findById).mockResolvedValue(user);
      vi.mocked(userRepository.update).mockResolvedValue(user);

      await userService.update(
        ADMIN_ID,
        USER_ID,
        UpdateUserDto.fromBody({
          email: user.email,
          firstName: 'Laura',
          lastName: 'Gómez',
          phone: '123',
        }),
      );

      expect(vi.mocked(userRepository.update).mock.calls[0]![2].diff).toEqual({
        before: { phone: null },
        after: { phone: '123' },
      });
      expect(userRepository.findByEmail).not.toHaveBeenCalled(); // el email no cambió
    });

    it('si no cambió nada, no escribe', async () => {
      const user = buildUser();
      vi.mocked(userRepository.findById).mockResolvedValue(user);
      const { email, firstName, lastName, phone } = user;
      await userService.update(
        ADMIN_ID,
        USER_ID,
        // Tarifas iguales a las guardadas (Decimal en la base): tampoco son un cambio.
        UpdateUserDto.fromBody({
          email,
          firstName,
          lastName,
          phone,
          trainerProfile: { hourlyRate: 1000, perStudentRate: 500, specialty: 'Fuerza' },
        }),
      );
      expect(userRepository.update).not.toHaveBeenCalled();
    });

    const body = {
      email: 'laura@gym.com',
      firstName: 'Laura',
      lastName: 'Gómez',
      trainerProfile: { hourlyRate: 5500, bio: '  Profe  ', specialty: '' },
    };

    it('guarda el perfil del entrenador y audita solo lo que cambió', async () => {
      vi.mocked(userRepository.findById).mockResolvedValue(buildUser());
      vi.mocked(userRepository.update).mockResolvedValue(buildUser());

      await userService.update(ADMIN_ID, USER_ID, UpdateUserDto.fromBody(body));

      const [, , audit, profile] = vi.mocked(userRepository.update).mock.calls[0]!;
      expect(profile).toEqual({ hourlyRate: 5500, bio: 'Profe', specialty: null });
      expect(audit.diff).toEqual({
        before: { hourlyRate: 1000, bio: null, specialty: 'Fuerza' },
        after: { hourlyRate: 5500, bio: 'Profe', specialty: null },
      });
    });

    it('rechaza el perfil de entrenador en otro rol y tarifas negativas', async () => {
      vi.mocked(userRepository.findById).mockResolvedValue(buildUser({ role: 'MEMBER' }));
      await expect(
        userService.update(ADMIN_ID, USER_ID, UpdateUserDto.fromBody(body)),
      ).rejects.toMatchObject({ status: 400 });
      expect(userRepository.update).not.toHaveBeenCalled();

      expect(() =>
        UpdateUserDto.fromBody({ ...body, trainerProfile: { hourlyRate: -1 } }),
      ).toThrow();
    });
  });

  describe('disponibilidad en sala', () => {
    const slot = (dayOfWeek: number, startTime: string, endTime: string) => ({
      dayOfWeek,
      startTime,
      endTime,
    });
    const body = (availability: unknown) => ({
      email: 'laura@gym.com',
      firstName: 'Laura',
      lastName: 'Gómez',
      trainerProfile: { availability },
    });

    it('guarda las franjas ordenadas y las audita', async () => {
      vi.mocked(userRepository.findById).mockResolvedValue(buildUser());
      vi.mocked(userRepository.update).mockResolvedValue(buildUser());

      const dto = UpdateUserDto.fromBody(
        body([slot(2, '16:00', '21:00'), slot(1, '16:00', '21:00')]),
      );
      await userService.update(ADMIN_ID, USER_ID, dto);

      const sorted = [slot(1, '16:00', '21:00'), slot(2, '16:00', '21:00')];
      const [, , audit, profile] = vi.mocked(userRepository.update).mock.calls[0]!;
      expect(profile).toEqual({ availability: sorted });
      expect(audit.diff).toEqual({
        before: { availability: [] },
        after: { availability: sorted },
      });
    });

    it('si no cambia, no escribe ni audita', async () => {
      vi.mocked(userRepository.findById).mockResolvedValue(buildUser());

      await userService.update(ADMIN_ID, USER_ID, UpdateUserDto.fromBody(body([])));

      expect(userRepository.update).not.toHaveBeenCalled();
    });

    it.each([
      ['no es una lista', 'lunes'],
      ['día inválido', [slot(7, '16:00', '21:00')]],
      ['fin anterior al inicio', [slot(1, '21:00', '16:00')]],
      ['superpuestas', [slot(1, '16:00', '19:00'), slot(1, '18:00', '21:00')]],
      ['contiguas', [slot(1, '16:00', '18:00'), slot(1, '18:00', '21:00')]],
    ])('rechaza franjas: %s', (_nombre, availability) => {
      expect(() => UpdateUserDto.fromBody(body(availability))).toThrow();
    });
  });

  describe('changeRole', () => {
    it('el admin no puede cambiarse su propio rol → 403', async () => {
      await expect(
        userService.changeRole(ADMIN_ID, ADMIN_ID, ChangeRoleDto.fromBody({ role: 'MEMBER' })),
      ).rejects.toMatchObject({ status: 403 });
    });

    it('mismo rol → 409', async () => {
      vi.mocked(userRepository.findById).mockResolvedValue(buildUser());
      await expect(
        userService.changeRole(ADMIN_ID, USER_ID, ChangeRoleDto.fromBody({ role: 'TRAINER' })),
      ).rejects.toMatchObject({ status: 409 });
    });

    it('un entrenador que deja de serlo pasa sus alumnos a otro entrenador activo', async () => {
      const user = buildUser();
      vi.mocked(userRepository.findById)
        .mockResolvedValueOnce(user)
        .mockResolvedValueOnce(buildUser({ id: OTHER_TRAINER_ID }));
      vi.mocked(userRepository.changeRole).mockResolvedValue(buildUser({ role: 'MEMBER' }));

      await userService.changeRole(
        ADMIN_ID,
        USER_ID,
        ChangeRoleDto.fromBody({ role: 'MEMBER', reassignStudentsTo: OTHER_TRAINER_ID }),
      );

      const [, newRole, reassignTo, audit] = vi.mocked(userRepository.changeRole).mock.calls[0]!;
      expect(newRole).toBe('MEMBER');
      expect(reassignTo).toBe(OTHER_TRAINER_ID);
      expect(audit.diff).toMatchObject({
        releasedStudents: { studentsCount: 3, reassignedTo: OTHER_TRAINER_ID },
      });
    });

    it('no se pueden reasignar alumnos a alguien que no es entrenador activo → 400', async () => {
      vi.mocked(userRepository.findById)
        .mockResolvedValueOnce(buildUser())
        .mockResolvedValueOnce(buildUser({ id: OTHER_TRAINER_ID, status: 'INACTIVE' }));

      await expect(
        userService.changeRole(
          ADMIN_ID,
          USER_ID,
          ChangeRoleDto.fromBody({ role: 'MEMBER', reassignStudentsTo: OTHER_TRAINER_ID }),
        ),
      ).rejects.toMatchObject({ status: 400 });
      expect(userRepository.changeRole).not.toHaveBeenCalled();
    });
  });

  describe('changeStatus y remove', () => {
    it('el admin no puede desactivarse ni eliminarse → 403', async () => {
      await expect(
        userService.changeStatus(
          ADMIN_ID,
          ADMIN_ID,
          ChangeStatusDto.fromBody({ status: 'INACTIVE' }),
        ),
      ).rejects.toMatchObject({ status: 403 });
      await expect(userService.remove(ADMIN_ID, ADMIN_ID)).rejects.toMatchObject({ status: 403 });
    });

    it('usuario inexistente o eliminado → 404', async () => {
      vi.mocked(userRepository.findById).mockResolvedValue(null);
      await expect(userService.remove(ADMIN_ID, USER_ID)).rejects.toMatchObject({ status: 404 });
    });

    it('remove hace baja lógica y la audita', async () => {
      const user = buildUser();
      vi.mocked(userRepository.findById).mockResolvedValue(user);
      await userService.remove(ADMIN_ID, USER_ID);
      expect(userRepository.softDelete).toHaveBeenCalledWith(
        user,
        expect.objectContaining({ actorId: ADMIN_ID, action: 'USER_DELETED' }),
        null,
      );
    });

    const target = () => buildUser({ id: OTHER_TRAINER_ID });
    const findEither = async (id: string) => (id === OTHER_TRAINER_ID ? target() : buildUser());

    it('al desactivar un entrenador puede transferir sus alumnos', async () => {
      vi.mocked(userRepository.findById).mockImplementation(findEither);
      vi.mocked(userRepository.changeStatus).mockResolvedValue(buildUser({ status: 'INACTIVE' }));

      await userService.changeStatus(
        ADMIN_ID,
        USER_ID,
        ChangeStatusDto.fromBody({ status: 'INACTIVE', reassignStudentsTo: OTHER_TRAINER_ID }),
      );

      const [, , audit, release] = vi.mocked(userRepository.changeStatus).mock.calls[0]!;
      expect(release?.reassignTo).toBe(OTHER_TRAINER_ID);
      expect(audit.diff).toMatchObject({
        releasedStudents: { studentsCount: 3, reassignedTo: OTHER_TRAINER_ID },
      });
    });

    it('al dar de baja un entrenador puede transferir sus alumnos', async () => {
      vi.mocked(userRepository.findById).mockImplementation(findEither);

      await userService.remove(ADMIN_ID, USER_ID, OTHER_TRAINER_ID);

      expect(vi.mocked(userRepository.softDelete).mock.calls[0]![2]).toBe(OTHER_TRAINER_ID);
    });
  });
});
