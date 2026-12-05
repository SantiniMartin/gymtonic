import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CreateProgressEntryDto,
  ListProgressQueryDto,
  UpdateProfileDto,
  UpdateProgressEntryDto,
} from '../../../../src/modules/progress/progress.dto.js';
import { progressRepository } from '../../../../src/modules/progress/progress.repository.js';
import { progressService } from '../../../../src/modules/progress/progress.service.js';

// Reemplazamos el repository: el servicio se prueba sin base de datos.
vi.mock('../../../../src/modules/progress/progress.repository.js', () => ({
  progressRepository: {
    findByMember: vi.fn(),
    findOwned: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    findProfile: vi.fn(),
    updateBirthDate: vi.fn(),
  },
}));

const MEMBER_ID = '9a8b7c6d-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const ENTRY_ID = '3f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const OTHER_ID = '5d4c3b2a-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

const BIRTH_DATE = new Date('1995-04-12T00:00:00.000Z');

function entity(overrides: Record<string, unknown> = {}) {
  return {
    id: ENTRY_ID,
    memberId: MEMBER_ID,
    date: new Date('2026-06-01T00:00:00.000Z'),
    weightKg: { toNumber: () => 78.5 },
    heightCm: { toNumber: () => 176 },
    age: 31,
    notes: null,
    createdAt: new Date('2026-06-01T10:00:00.000Z'),
    ...overrides,
  };
}

describe('ProgressService', () => {
  beforeEach(() => vi.clearAllMocks());

  describe('list', () => {
    it('pide la serie del alumno con el rango y la convierte a DTO con el IMC', async () => {
      vi.mocked(progressRepository.findByMember).mockResolvedValue([entity()] as never);
      const query = ListProgressQueryDto.fromQuery({ from: '2026-01-01', to: '2026-12-01' });

      const result = await progressService.list(MEMBER_ID, query);

      expect(progressRepository.findByMember).toHaveBeenCalledWith({
        memberId: MEMBER_ID,
        from: query.from,
        to: query.to,
      });
      expect(result).toEqual([
        {
          id: ENTRY_ID,
          date: '2026-06-01',
          weightKg: 78.5,
          heightCm: 176,
          age: 31,
          bmi: 25.3,
          notes: null,
        },
      ]);
      expect(result[0]).not.toHaveProperty('memberId');
    });

    it('sin rango no filtra por fechas', async () => {
      vi.mocked(progressRepository.findByMember).mockResolvedValue([]);

      const result = await progressService.list(MEMBER_ID, ListProgressQueryDto.fromQuery({}));

      expect(result).toEqual([]);
      expect(progressRepository.findByMember).toHaveBeenCalledWith({
        memberId: MEMBER_ID,
        from: undefined,
        to: undefined,
      });
    });
  });

  describe('create', () => {
    const dto = CreateProgressEntryDto.fromBody({
      date: '2026-06-01',
      weightKg: 78.5,
      heightCm: 176,
    });

    it('calcula la edad a la fecha del registro y la guarda', async () => {
      vi.mocked(progressRepository.findProfile).mockResolvedValue({ birthDate: BIRTH_DATE });
      vi.mocked(progressRepository.create).mockResolvedValue(entity() as never);

      const result = await progressService.create(MEMBER_ID, dto);

      expect(progressRepository.create).toHaveBeenCalledWith(MEMBER_ID, {
        date: dto.date,
        weightKg: 78.5,
        heightCm: 176,
        age: 31,
        notes: null,
      });
      expect(result.bmi).toBe(25.3);
    });

    it('la edad es la de la fecha del registro, no la de hoy', async () => {
      vi.mocked(progressRepository.findProfile).mockResolvedValue({ birthDate: BIRTH_DATE });
      vi.mocked(progressRepository.create).mockResolvedValue(entity() as never);

      await progressService.create(
        MEMBER_ID,
        CreateProgressEntryDto.fromBody({ date: '2020-06-01', weightKg: 70 }),
      );

      const [, data] = vi.mocked(progressRepository.create).mock.calls[0]!;
      expect(data.age).toBe(25);
    });

    it('si el alumno no cargó su fecha de nacimiento, la edad queda vacía', async () => {
      vi.mocked(progressRepository.findProfile).mockResolvedValue({ birthDate: null });
      vi.mocked(progressRepository.create).mockResolvedValue(entity({ age: null }) as never);

      await progressService.create(MEMBER_ID, dto);

      const [, data] = vi.mocked(progressRepository.create).mock.calls[0]!;
      expect(data.age).toBeNull();
    });

    it('lanza 404 si el alumno no tiene perfil y no guarda nada', async () => {
      vi.mocked(progressRepository.findProfile).mockResolvedValue(null);

      await expect(progressService.create(MEMBER_ID, dto)).rejects.toMatchObject({ status: 404 });
      expect(progressRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    const current = entity({ date: new Date('2026-04-11T00:00:00.000Z'), age: 30 });

    it('si no viene fecha, conserva la del registro y recalcula la edad con ella', async () => {
      vi.mocked(progressRepository.findOwned).mockResolvedValue(current as never);
      vi.mocked(progressRepository.findProfile).mockResolvedValue({ birthDate: BIRTH_DATE });
      vi.mocked(progressRepository.update).mockResolvedValue(entity({ age: 30 }) as never);

      await progressService.update(
        MEMBER_ID,
        ENTRY_ID,
        UpdateProgressEntryDto.fromBody({ weightKg: 80, heightCm: 176 }),
      );

      expect(progressRepository.findOwned).toHaveBeenCalledWith(ENTRY_ID, MEMBER_ID);
      const [id, data] = vi.mocked(progressRepository.update).mock.calls[0]!;
      expect(id).toBe(ENTRY_ID);
      expect(data).toEqual({ weightKg: 80, heightCm: 176, age: 30, notes: null });
      expect(data).not.toHaveProperty('date');
    });

    it('si viene una fecha nueva, la guarda y recalcula la edad con ella', async () => {
      vi.mocked(progressRepository.findOwned).mockResolvedValue(current as never);
      vi.mocked(progressRepository.findProfile).mockResolvedValue({ birthDate: BIRTH_DATE });
      vi.mocked(progressRepository.update).mockResolvedValue(entity() as never);
      const dto = UpdateProgressEntryDto.fromBody({ date: '2026-06-01', weightKg: 80 });

      const result = await progressService.update(MEMBER_ID, ENTRY_ID, dto);

      const [, data] = vi.mocked(progressRepository.update).mock.calls[0]!;
      expect(data.date).toBe(dto.date);
      expect(data.age).toBe(31);
      expect(result).not.toHaveProperty('memberId');
    });

    it('lanza 404 si el registro no existe o es de otro alumno, sin tocar nada más', async () => {
      vi.mocked(progressRepository.findOwned).mockResolvedValue(null);

      await expect(
        progressService.update(
          MEMBER_ID,
          OTHER_ID,
          UpdateProgressEntryDto.fromBody({ weightKg: 80 }),
        ),
      ).rejects.toMatchObject({ status: 404 });
      expect(progressRepository.findProfile).not.toHaveBeenCalled();
      expect(progressRepository.update).not.toHaveBeenCalled();
    });

    it('lanza 404 si el alumno no tiene perfil y no guarda nada', async () => {
      vi.mocked(progressRepository.findOwned).mockResolvedValue(current as never);
      vi.mocked(progressRepository.findProfile).mockResolvedValue(null);

      await expect(
        progressService.update(
          MEMBER_ID,
          ENTRY_ID,
          UpdateProgressEntryDto.fromBody({ weightKg: 80 }),
        ),
      ).rejects.toMatchObject({ status: 404 });
      expect(progressRepository.update).not.toHaveBeenCalled();
    });
  });

  describe('delete', () => {
    it('elimina el registro del alumno', async () => {
      vi.mocked(progressRepository.findOwned).mockResolvedValue(entity() as never);
      vi.mocked(progressRepository.delete).mockResolvedValue(undefined);

      await expect(progressService.delete(MEMBER_ID, ENTRY_ID)).resolves.toBeUndefined();

      expect(progressRepository.findOwned).toHaveBeenCalledWith(ENTRY_ID, MEMBER_ID);
      expect(progressRepository.delete).toHaveBeenCalledWith(ENTRY_ID);
    });

    it('lanza 404 si el registro no existe o es de otro alumno y no borra nada', async () => {
      vi.mocked(progressRepository.findOwned).mockResolvedValue(null);

      await expect(progressService.delete(MEMBER_ID, OTHER_ID)).rejects.toMatchObject({
        status: 404,
      });
      expect(progressRepository.delete).not.toHaveBeenCalled();
    });
  });

  describe('updateProfile', () => {
    it('guarda la fecha de nacimiento y la devuelve como texto', async () => {
      const dto = UpdateProfileDto.fromBody({ birthDate: '1995-04-12' });
      vi.mocked(progressRepository.findProfile).mockResolvedValue({ birthDate: null });
      vi.mocked(progressRepository.updateBirthDate).mockResolvedValue({ birthDate: BIRTH_DATE });

      const result = await progressService.updateProfile(MEMBER_ID, dto);

      expect(progressRepository.updateBirthDate).toHaveBeenCalledWith(MEMBER_ID, dto.birthDate);
      expect(result).toEqual({ birthDate: '1995-04-12' });
    });

    it('permite borrar la fecha de nacimiento', async () => {
      vi.mocked(progressRepository.findProfile).mockResolvedValue({ birthDate: BIRTH_DATE });
      vi.mocked(progressRepository.updateBirthDate).mockResolvedValue({ birthDate: null });

      const result = await progressService.updateProfile(
        MEMBER_ID,
        UpdateProfileDto.fromBody({ birthDate: null }),
      );

      expect(progressRepository.updateBirthDate).toHaveBeenCalledWith(MEMBER_ID, null);
      expect(result).toEqual({ birthDate: null });
    });

    it('no modifica la edad de los registros ya cargados (es un dato fijo)', async () => {
      vi.mocked(progressRepository.findProfile).mockResolvedValue({ birthDate: null });
      vi.mocked(progressRepository.updateBirthDate).mockResolvedValue({ birthDate: BIRTH_DATE });

      await progressService.updateProfile(
        MEMBER_ID,
        UpdateProfileDto.fromBody({ birthDate: '1995-04-12' }),
      );

      expect(progressRepository.update).not.toHaveBeenCalled();
    });

    it('lanza 404 si el alumno no tiene perfil y no guarda nada', async () => {
      vi.mocked(progressRepository.findProfile).mockResolvedValue(null);

      await expect(
        progressService.updateProfile(MEMBER_ID, UpdateProfileDto.fromBody({ birthDate: null })),
      ).rejects.toMatchObject({ status: 404 });
      expect(progressRepository.updateBirthDate).not.toHaveBeenCalled();
    });
  });
});
