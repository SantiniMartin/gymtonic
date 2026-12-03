import type { Request, Response } from 'express';
import { ChangeTrainerDto } from './members.dto.js';
import { memberService } from './members.service.js';

export class MemberController {
  changeTrainer = async (req: Request, res: Response) => {
    const dto = ChangeTrainerDto.fromBody(req.body);
    const trainer = await memberService.changeTrainer(req.user!.id, dto);
    res.json(trainer);
  };
}

export const memberController = new MemberController();
