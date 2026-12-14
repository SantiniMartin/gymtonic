import type { Request, Response } from 'express';
import {
  AdminListShiftsQueryDto,
  CreateShiftDto,
  ListShiftsQueryDto,
  ShiftIdParamsDto,
  UpdateShiftDto,
} from './shifts.dto.js';
import { shiftService } from './shifts.service.js';

export class ShiftController {
  checkIn = async (req: Request, res: Response) => {
    const shift = await shiftService.checkIn(req.user!.id);
    res.status(201).json(shift);
  };

  checkOut = async (req: Request, res: Response) => {
    const shift = await shiftService.checkOut(req.user!.id);
    res.json(shift);
  };

  list = async (req: Request, res: Response) => {
    const query = ListShiftsQueryDto.fromQuery(req.query);
    const shifts = await shiftService.list(req.user!.id, query);
    res.json(shifts);
  };

  listForAdmin = async (req: Request, res: Response) => {
    const { trainerId, range } = AdminListShiftsQueryDto.fromQuery(req.query);
    const shifts = await shiftService.list(trainerId, range);
    res.json(shifts);
  };

  createManual = async (req: Request, res: Response) => {
    const dto = CreateShiftDto.fromBody(req.body);
    const shift = await shiftService.createManual(req.user!.id, dto);
    res.status(201).json(shift);
  };

  correct = async (req: Request, res: Response) => {
    const { id } = ShiftIdParamsDto.fromParams(req.params);
    const dto = UpdateShiftDto.fromBody(req.body);
    const shift = await shiftService.correct(req.user!.id, id, dto);
    res.json(shift);
  };
}

export const shiftController = new ShiftController();
