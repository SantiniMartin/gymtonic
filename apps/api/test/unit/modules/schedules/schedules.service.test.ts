import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CreateScheduleDto,
  UpdateScheduleDto,
} from '../../../../src/modules/schedules/schedules.dto.js';
import { scheduleRepository } from '../../../../src/modules/schedules/schedules.repository.js';
import { scheduleService } from '../../../../src/modules/schedules/schedules.service.js';

// Reemplazamos el repository: el servicio se prueba sin base de datos.
vi.mock('../../../../src/modules/schedules/schedules.repository.js', () => ({
  scheduleRepository: {
    findByMember: vi.fn(),
    findOwned: vi.fn(),
    findOverlapping: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
}));

const MEMBER_ID = '9a8b7c6d-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const SCHEDULE_ID = '3f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const OTHER_ID = '5d4c3b2a-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

const monday = {
  id: SCHEDULE_ID,
  memberId: MEMBER_ID,
  dayOfWeek: 1,
  startTime: '08:00',
  endTime: '09:30',
  createdAt: new Date('2026-11-01T10:00:00.000Z'),
  updatedAt: new Date('2026-11-01T10:00:00.000Z'),
};

const body = { dayOfWeek: 1, startTime: '08:00', endTime: '09:30' };

describe('ScheduleService', () => {
  beforeEach(() => vi.clearAllMocks());

  describe('listMine', () => {
    it('lista solo los horarios del alumno y los convierte a DTO', async () => {
      vi.mocked(scheduleRepository.findByMember).mockResolvedValue([monday] as never);

      const result = await scheduleService.listMine(MEMBER_ID);

      expect(scheduleRepository.findByMember).toHaveBeenCalledWith(MEMBER_ID);
      expect(result).toEqual([
        { id: SCHEDULE_ID, dayOfWeek: 1, startTime: '08:00', endTime: '09:30' },
      ]);
      expect(result[0]).not.toHaveProperty('memberId');
    });

    it('devuelve una lista vacía si no tiene horarios', async () => {
      vi.mocked(scheduleRepository.findByMember).mockResolvedValue([]);

      await expect(scheduleService.listMine(MEMBER_ID)).resolves.toEqual([]);
    });
  });

  describe('create', () => {
    const dto = CreateScheduleDto.fromBody(body);

    it('crea el horario para el alumno logueado', async () => {
      vi.mocked(scheduleRepository.findOverlapping).mockResolvedValue(null);
      vi.mocked(scheduleRepository.create).mockResolvedValue(monday as never);

      const result = await scheduleService.create(MEMBER_ID, dto);

      expect(scheduleRepository.findOverlapping).toHaveBeenCalledWith(MEMBER_ID, dto);
      expect(scheduleRepository.create).toHaveBeenCalledWith(MEMBER_ID, dto);
      expect(result.id).toBe(SCHEDULE_ID);
      expect(result).not.toHaveProperty('memberId');
    });

    it('lanza 409 si se superpone con otro horario y no guarda nada', async () => {
      vi.mocked(scheduleRepository.findOverlapping).mockResolvedValue(monday as never);

      await expect(scheduleService.create(MEMBER_ID, dto)).rejects.toMatchObject({ status: 409 });
      expect(scheduleRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    const dto = UpdateScheduleDto.fromBody({ ...body, startTime: '09:00', endTime: '10:30' });
    const updated = { ...monday, startTime: '09:00', endTime: '10:30' };

    it('actualiza el horario y excluye al propio horario de la búsqueda de superposición', async () => {
      vi.mocked(scheduleRepository.findOwned).mockResolvedValue(monday as never);
      vi.mocked(scheduleRepository.findOverlapping).mockResolvedValue(null);
      vi.mocked(scheduleRepository.update).mockResolvedValue(updated as never);

      const result = await scheduleService.update(MEMBER_ID, SCHEDULE_ID, dto);

      expect(scheduleRepository.findOwned).toHaveBeenCalledWith(SCHEDULE_ID, MEMBER_ID);
      expect(scheduleRepository.findOverlapping).toHaveBeenCalledWith(MEMBER_ID, dto, SCHEDULE_ID);
      expect(scheduleRepository.update).toHaveBeenCalledWith(SCHEDULE_ID, dto);
      expect(result.startTime).toBe('09:00');
      expect(result.endTime).toBe('10:30');
    });

    it('lanza 404 si el horario no existe o es de otro alumno, sin chequear nada más', async () => {
      vi.mocked(scheduleRepository.findOwned).mockResolvedValue(null);

      await expect(scheduleService.update(MEMBER_ID, OTHER_ID, dto)).rejects.toMatchObject({
        status: 404,
      });
      expect(scheduleRepository.findOverlapping).not.toHaveBeenCalled();
      expect(scheduleRepository.update).not.toHaveBeenCalled();
    });

    it('lanza 409 si el nuevo horario se superpone con otro y no guarda nada', async () => {
      vi.mocked(scheduleRepository.findOwned).mockResolvedValue(monday as never);
      vi.mocked(scheduleRepository.findOverlapping).mockResolvedValue({
        ...monday,
        id: OTHER_ID,
      } as never);

      await expect(scheduleService.update(MEMBER_ID, SCHEDULE_ID, dto)).rejects.toMatchObject({
        status: 409,
      });
      expect(scheduleRepository.update).not.toHaveBeenCalled();
    });
  });

  describe('delete', () => {
    it('elimina el horario del alumno', async () => {
      vi.mocked(scheduleRepository.findOwned).mockResolvedValue(monday as never);
      vi.mocked(scheduleRepository.delete).mockResolvedValue(undefined);

      await expect(scheduleService.delete(MEMBER_ID, SCHEDULE_ID)).resolves.toBeUndefined();

      expect(scheduleRepository.findOwned).toHaveBeenCalledWith(SCHEDULE_ID, MEMBER_ID);
      expect(scheduleRepository.delete).toHaveBeenCalledWith(SCHEDULE_ID);
    });

    it('lanza 404 si el horario no existe o es de otro alumno y no borra nada', async () => {
      vi.mocked(scheduleRepository.findOwned).mockResolvedValue(null);

      await expect(scheduleService.delete(MEMBER_ID, OTHER_ID)).rejects.toMatchObject({
        status: 404,
      });
      expect(scheduleRepository.delete).not.toHaveBeenCalled();
    });
  });
});
