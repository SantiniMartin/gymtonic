import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import { requireOnboarding } from '../../../src/middlewares/require-onboarding.js';
import { memberRepository } from '../../../src/modules/members/members.repository.js';

vi.mock('../../../src/modules/members/members.repository.js', () => ({
  memberRepository: { findOnboardingStatus: vi.fn() },
}));

const res = {} as Response;
const next = vi.fn() as unknown as NextFunction;

function reqWithUser(role?: string, id = 'member-1'): Request {
  return { user: role ? { id, role } : undefined } as unknown as Request;
}

describe('requireOnboarding', () => {
  beforeEach(() => vi.clearAllMocks());

  it('sin usuario autenticado responde 401', async () => {
    await expect(requireOnboarding(reqWithUser(), res, next)).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHORIZED',
    });
    expect(next).not.toHaveBeenCalled();
  });

  it.each(['ADMIN', 'TRAINER'])(
    'deja pasar al rol %s sin consultar perfil de alumno',
    async (role) => {
      await requireOnboarding(reqWithUser(role), res, next);

      expect(memberRepository.findOnboardingStatus).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledOnce();
    },
  );

  it('si el alumno tiene onboardingCompleted = false responde 403 ONBOARDING_REQUIRED', async () => {
    vi.mocked(memberRepository.findOnboardingStatus).mockResolvedValue({
      onboardingCompleted: false,
    });

    await expect(requireOnboarding(reqWithUser('MEMBER'), res, next)).rejects.toMatchObject({
      status: 403,
      code: 'ONBOARDING_REQUIRED',
    });
    expect(next).not.toHaveBeenCalled();
  });

  it('si el alumno no tiene MemberProfile responde 403 ONBOARDING_REQUIRED', async () => {
    vi.mocked(memberRepository.findOnboardingStatus).mockResolvedValue(null);

    await expect(requireOnboarding(reqWithUser('MEMBER'), res, next)).rejects.toMatchObject({
      status: 403,
      code: 'ONBOARDING_REQUIRED',
    });
    expect(next).not.toHaveBeenCalled();
  });

  it('si el alumno completó el onboarding continúa al siguiente middleware', async () => {
    vi.mocked(memberRepository.findOnboardingStatus).mockResolvedValue({
      onboardingCompleted: true,
    });

    await requireOnboarding(reqWithUser('MEMBER', 'member-ok'), res, next);

    expect(memberRepository.findOnboardingStatus).toHaveBeenCalledWith('member-ok');
    expect(next).toHaveBeenCalledOnce();
  });
});
