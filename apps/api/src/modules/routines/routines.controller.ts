import type { Request, Response } from 'express';
import {
  CreateRoutineCheckDto,
  HistoryQueryDto,
  RoutineIdParamsDto,
} from './routines.dto.js';
import { routineService } from './routines.service.js';

export class RoutineController {
  list = async (req: Request, res: Response) => {
    const routines = await routineService.list(req.user!.id);
    res.json(routines);
  };

  getById = async (req: Request, res: Response) => {
    const { id } = RoutineIdParamsDto.fromParams(req.params);
    const routine = await routineService.getById(req.user!.id, id);
    res.json(routine);
  };

  createCheck = async (req: Request, res: Response) => {
    const dto = CreateRoutineCheckDto.fromBody(req.body);
    const { check, created } = await routineService.createCheck(req.user!.id, dto);
    // 201 si se creó; 200 si el clientId ya existía y se devolvió el check anterior.
    res.status(created ? 201 : 200).json(check);
  };

  deleteCheck = async (req: Request, res: Response) => {
    const { id } = RoutineIdParamsDto.fromParams(req.params);
    await routineService.deleteCheck(req.user!.id, id);
    res.status(204).send();
  };

  history = async (req: Request, res: Response) => {
    const query = HistoryQueryDto.fromQuery(req.query);
    const history = await routineService.history(req.user!.id, query);
    res.json(history);
  };
}

export const routineController = new RoutineController();