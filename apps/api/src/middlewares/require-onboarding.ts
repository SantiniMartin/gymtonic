import type { NextFunction, Request, Response } from 'express';
import { Role } from '@prisma/client';
import { HttpError } from '../lib/http-error.js';
import { memberRepository } from '../modules/members/members.repository.js';

/**
 * Exige que un alumno (`MEMBER`) haya completado el onboarding (`onboardingCompleted = true`).
 * Se usa después de `requireAuth` (y normalmente `requireRole(Role.MEMBER)`).
 * Si todavía no lo completó, responde 403 con código `ONBOARDING_REQUIRED`.
 */
export async function requireOnboarding(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  if (!req.user) throw HttpError.unauthorized();
  if (req.user.role !== Role.MEMBER) {
    next();
    return;
  }

  const status = await memberRepository.findOnboardingStatus(req.user.id);
  if (!status?.onboardingCompleted) {
    throw HttpError.onboardingRequired();
  }

  next();
}
