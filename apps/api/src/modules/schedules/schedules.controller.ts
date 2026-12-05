import type { Request, Response } from 'express';
import { CreateScheduleDto, ScheduleIdParamsDto, UpdateScheduleDto } from './schedules.dto.js';
import { scheduleService } from './schedules.service.js';

export class ScheduleController {
  list = async (req: Request, res: Response) => {
    const schedules = await scheduleService.listMine(req.user!.id);
    res.json(schedules);
  };

  create = async (req: Request, res: Response) => {
    const dto = CreateScheduleDto.fromBody(req.body);
    const schedule = await scheduleService.create(req.user!.id, dto);
    res.status(201).json(schedule);
  };

  update = async (req: Request, res: Response) => {
    const { id } = ScheduleIdParamsDto.fromParams(req.params);
    const dto = UpdateScheduleDto.fromBody(req.body);
    const schedule = await scheduleService.update(req.user!.id, id, dto);
    res.json(schedule);
  };

  delete = async (req: Request, res: Response) => {
    const { id } = ScheduleIdParamsDto.fromParams(req.params);
    await scheduleService.delete(req.user!.id, id);
    res.status(204).send();
  };
}

export const scheduleController = new ScheduleController();
