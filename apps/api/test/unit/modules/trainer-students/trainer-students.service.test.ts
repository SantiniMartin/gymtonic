import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ListStudentsQueryDto } from '../../../../src/modules/trainer-students/trainer-students.dto.js';
import type {
  StudentDetailEntity,
  StudentListEntity,
} from '../../../../src/modules/trainer-students/trainer-students.dto.js';
import { trainerStudentRepository } from '../../../../src/modules/trainer-students/trainer-students.repository.js';
import { trainerStudentService } from '../../../../src/modules/trainer-students/trainer-students.service.js';

// Reemplazamos el repository: el servicio se prueba sin base de datos.
vi.mock('../../../../src/modules/trainer-students/trainer-students.repository.js', () => ({
  trainerStudentRepository: { findStudents: vi.fn(), findStudentDetail: vi.fn() },
}));

const TRAINER_ID = '9a8b7c6d-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const STUDENT_ID = '3f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const OTHER_ID = '5d4c3b2a-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

const user = {
  firstName: 'Juan',
  lastName: 'Pérez',
  email: 'juan.perez@gymtonic.local',
  phone: null,
};

const listItem: StudentListEntity = {
  userId: STUDENT_ID,
  user,
  routines: [{ id: 'r-1', name: 'Fuerza A' }],
  accessLogs: [{ scannedAt: new Date('2026-11-20T10:30:00.000Z') }],
  _count: { invoices: 1 },
};

const detail: StudentDetailEntity = {
  userId: STUDENT_ID,
  birthDate: null,
  membershipStartDate: new Date('2026-01-15T00:00:00.000Z'),
  user,
  schedules: [],
  progress: [],
  routines: [],
  accessLogs: [],
  _count: { invoices: 0 },
};

describe('TrainerStudentService', () => {
  beforeEach(() => vi.clearAllMocks());

  describe('list', () => {
    it('pide al repository solo los alumnos del entrenador, con paginación y búsqueda', async () => {
      vi.mocked(trainerStudentRepository.findStudents).mockResolvedValue({
        items: [listItem],
        total: 1,
      });

      const result = await trainerStudentService.list(
        TRAINER_ID,
        ListStudentsQueryDto.fromQuery({ search: 'juan', page: '2', pageSize: '5' }),
      );

      expect(trainerStudentRepository.findStudents).toHaveBeenCalledWith({
        trainerId: TRAINER_ID,
        search: 'juan',
        skip: 5,
        take: 5,
      });
      expect(result.total).toBe(1);
      expect(result.page).toBe(2);
      expect(result.pageSize).toBe(5);
    });

    it('convierte cada alumno a DTO con su estado de cuota', async () => {
      vi.mocked(trainerStudentRepository.findStudents).mockResolvedValue({
        items: [listItem],
        total: 1,
      });

      const result = await trainerStudentService.list(
        TRAINER_ID,
        ListStudentsQueryDto.fromQuery({}),
      );

      expect(result.items[0]).toMatchObject({
        id: STUDENT_ID,
        fullName: 'Juan Pérez',
        feeStatus: 'IN_DEBT',
        overdueInvoices: 1,
        activeRoutine: { id: 'r-1', name: 'Fuerza A' },
        lastAccessAt: '2026-11-20T10:30:00.000Z',
      });
      expect(result.items[0]).not.toHaveProperty('userId');
    });

    it('devuelve una lista vacía si el entrenador no tiene alumnos', async () => {
      vi.mocked(trainerStudentRepository.findStudents).mockResolvedValue({ items: [], total: 0 });

      const result = await trainerStudentService.list(
        TRAINER_ID,
        ListStudentsQueryDto.fromQuery({}),
      );

      expect(result).toEqual({ items: [], total: 0, page: 1, pageSize: 20 });
    });
  });

  describe('getById', () => {
    it('busca el alumno por id y por entrenador a la vez, y lo convierte a DTO', async () => {
      vi.mocked(trainerStudentRepository.findStudentDetail).mockResolvedValue(detail);

      const result = await trainerStudentService.getById(TRAINER_ID, STUDENT_ID);

      expect(trainerStudentRepository.findStudentDetail).toHaveBeenCalledWith(
        TRAINER_ID,
        STUDENT_ID,
      );
      expect(result.id).toBe(STUDENT_ID);
      expect(result.fullName).toBe('Juan Pérez');
      expect(result.feeStatus).toBe('UP_TO_DATE');
    });

    it('lanza 404 si el alumno no existe, fue eliminado o es de otro entrenador', async () => {
      vi.mocked(trainerStudentRepository.findStudentDetail).mockResolvedValue(null);

      await expect(trainerStudentService.getById(TRAINER_ID, OTHER_ID)).rejects.toMatchObject({
        status: 404,
      });
      expect(trainerStudentRepository.findStudentDetail).toHaveBeenCalledWith(TRAINER_ID, OTHER_ID);
    });
  });
});
