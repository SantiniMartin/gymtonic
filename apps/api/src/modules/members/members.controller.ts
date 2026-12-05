import type { Request, Response } from 'express';
import { ChangeTrainerDto, CompleteOnboardingDto } from './members.dto.js';
import { memberService } from './members.service.js';

export class MemberController {
  getOnboarding = async (req: Request, res: Response) => {
    const onboarding = await memberService.getOnboarding(req.user!.id);
    res.json(onboarding);
  };

  completeOnboarding = async (req: Request, res: Response) => {
    const dto = CompleteOnboardingDto.fromBody(req.body);
    const onboarding = await memberService.completeOnboarding(req.user!.id, dto);
    res.json(onboarding);
  };

  changeTrainer = async (req: Request, res: Response) => {
    const dto = ChangeTrainerDto.fromBody(req.body);
    const trainer = await memberService.changeTrainer(req.user!.id, dto);
    res.json(trainer);
  };
}

export const memberController = new MemberController();
