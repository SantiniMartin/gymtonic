import type { Request, Response } from 'express';
import { CACHE_CONTROL, sendCachedJson } from '../../lib/http-cache.js';
import {
  CreateRoutineCheckDto,
  CreateRoutineChecksBatchDto,
  CreateTrainerRoutineDto,
  HistoryQueryDto,
  ListTrainerRoutinesQueryDto,
  RoutineIdParamsDto,
  UpdateTrainerRoutineDto,
} from './routines.dto.js';
import { routineService } from './routines.service.js';
import { routinePdfFileName, writeRoutinePdf } from './routines.pdf.js';

export class RoutineController {
  list = async (req: Request, res: Response) => {
    const routines = await routineService.list(req.user!.id);
    sendCachedJson(req, res, routines, CACHE_CONTROL.ROUTINES);
  };

  getById = async (req: Request, res: Response) => {
    const { id } = RoutineIdParamsDto.fromParams(req.params);
    const routine = await routineService.getById(req.user!.id, id);
    sendCachedJson(req, res, routine, CACHE_CONTROL.ROUTINES);
  };

  createCheck = async (req: Request, res: Response) => {
    const dto = CreateRoutineCheckDto.fromBody(req.body);
    const { check, created } = await routineService.createCheck(req.user!.id, dto);
    // 201 si se creó; 200 si el clientId ya existía y se devolvió el check anterior.
    res.status(created ? 201 : 200).json(check);
  };

  createChecksBatch = async (req: Request, res: Response) => {
    const dto = CreateRoutineChecksBatchDto.fromBody(req.body);
    const result = await routineService.createChecksBatch(req.user!.id, dto);
    // 201 si al menos un check del lote fue nuevo; 200 si todo el lote ya estaba sincronizado.
    res.status(result.createdCount > 0 ? 201 : 200).json(result);
  };

  deleteCheck = async (req: Request, res: Response) => {
    const { id } = RoutineIdParamsDto.fromParams(req.params);
    await routineService.deleteCheck(req.user!.id, id);
    res.status(204).send();
  };

  history = async (req: Request, res: Response) => {
    const query = HistoryQueryDto.fromQuery(req.query);
    const history = await routineService.history(req.user!.id, query);
    sendCachedJson(req, res, history, CACHE_CONTROL.ROUTINES);
  };

  private sendPdf = async (res: Response, routine: Parameters<typeof writeRoutinePdf>[0]) => {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${routinePdfFileName(routine)}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    await writeRoutinePdf(routine, res);
  };

  memberPdf = async (req: Request, res: Response) => {
    const { id } = RoutineIdParamsDto.fromParams(req.params);
    const routine = await routineService.getPdfForMember(req.user!.id, id);
    await this.sendPdf(res, routine);
  };

  trainerPdf = async (req: Request, res: Response) => {
    const { id } = RoutineIdParamsDto.fromParams(req.params);
    const routine = await routineService.getPdfForTrainer(req.user!.id, id);
    await this.sendPdf(res, routine);
  };

  trainerList = async (req: Request, res: Response) => {
    const query = ListTrainerRoutinesQueryDto.fromQuery(req.query);
    const routines = await routineService.listForTrainer(req.user!.id, query);
    sendCachedJson(req, res, routines, CACHE_CONTROL.ROUTINES);
  };

  trainerGetById = async (req: Request, res: Response) => {
    const { id } = RoutineIdParamsDto.fromParams(req.params);
    const routine = await routineService.getForTrainer(req.user!.id, id);
    sendCachedJson(req, res, routine, CACHE_CONTROL.ROUTINES);
  };

  trainerCreate = async (req: Request, res: Response) => {
    const dto = CreateTrainerRoutineDto.fromBody(req.body);
    const routine = await routineService.createForTrainer(req.user!.id, dto);
    res.status(201).json(routine);
  };

  trainerUpdate = async (req: Request, res: Response) => {
    const { id } = RoutineIdParamsDto.fromParams(req.params);
    const dto = UpdateTrainerRoutineDto.fromBody(req.body);
    const routine = await routineService.updateForTrainer(req.user!.id, id, dto);
    res.json(routine);
  };

  trainerDelete = async (req: Request, res: Response) => {
    const { id } = RoutineIdParamsDto.fromParams(req.params);
    await routineService.deleteForTrainer(req.user!.id, id);
    res.status(204).send();
  };
}

export const routineController = new RoutineController();
