import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CompleteOnboardingDto } from '../../../../src/modules/members/members.dto.js';
import { memberRepository } from '../../../../src/modules/members/members.repository.js';
import { memberService } from '../../../../src/modules/members/members.service.js';
import { trainerRepository } from '../../../../src/modules/trainers/trainers.repository.js';

vi.mock('../../../../src/modules/members/members.repository.js', () => ({
  memberRepository: {
    findOnboardingStatus: vi.fn(),
    findOnboardingProfile: vi.fn(),
    completeOnboarding: vi.fn(),
  },
}));

vi.mock('../../../../src/modules/trainers/trainers.repository.js', () => ({
  trainerRepository: { findActiveById: vi.fn() },
}));

const MEMBER_ID = '33333333-3333-4333-8333-333333333333';
const TRAINER_ID = '11111111-1111-4111-8111-111111111111';

const laura = {
  id: TRAINER_ID,
  firstName: 'Laura',
  lastName: 'Gómez',
  role: 'TRAINER',
  status: 'ACTIVE',
  deletedAt: null,
  trainerProfile: {
    specialty: 'Hipertrofia y fuerza',
    bio: null,
    availability: [{ dayOfWeek: 1, startTime: '07:00', endTime: '13:00' }],
  },
};

const savedSchedules = [
  {
    id: '44444444-4444-4444-8444-444444444444',
    memberId: MEMBER_ID,
    dayOfWeek: 1,
    startTime: '08:00',
    endTime: '09:30',
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  {
    id: '55555555-5555-4555-8555-555555555555',
    memberId: MEMBER_ID,
    dayOfWeek: 3,
    startTime: '08:00',
    endTime: '09:30',
    createdAt: new Date(),
    updatedAt: new Date(),
  },
];

describe('MemberService.getOnboarding', () => {
  beforeEach(() => vi.clearAllMocks());

  it('devuelve el estado pendiente para un alumno nuevo', async () => {
    vi.mocked(memberRepository.findOnboardingProfile).mockResolvedValue({
      userId: MEMBER_ID,
      onboardingCompleted: false,
      trainer: null,
      schedules: [],
    } as never);

    const result = await memberService.getOnboarding(MEMBER_ID);

    expect(result).toEqual({
      onboardingCompleted: false,
      trainer: null,
      schedules: [],
    });
  });

  it('devuelve trainer y horarios cuando ya completó el onboarding', async () => {
    vi.mocked(memberRepository.findOnboardingProfile).mockResolvedValue({
      userId: MEMBER_ID,
      onboardingCompleted: true,
      trainer: laura,
      schedules: savedSchedules,
    } as never);

    const result = await memberService.getOnboarding(MEMBER_ID);

    expect(result.onboardingCompleted).toBe(true);
    expect(result.trainer?.fullName).toBe('Laura Gómez');
    expect(result.schedules).toHaveLength(2);
  });

  it('oculta el entrenador si quedó inactivo o eliminado', async () => {
    vi.mocked(memberRepository.findOnboardingProfile).mockResolvedValue({
      userId: MEMBER_ID,
      onboardingCompleted: true,
      trainer: { ...laura, status: 'INACTIVE' },
      schedules: savedSchedules,
    } as never);

    const result = await memberService.getOnboarding(MEMBER_ID);

    expect(result.trainer).toBeNull();
  });

  it('lanza 404 si el alumno no existe', async () => {
    vi.mocked(memberRepository.findOnboardingProfile).mockResolvedValue(null);

    await expect(memberService.getOnboarding(MEMBER_ID)).rejects.toMatchObject({ status: 404 });
  });
});

describe('MemberService.completeOnboarding', () => {
  const validDto = CompleteOnboardingDto.fromBody({
    trainerId: TRAINER_ID,
    schedules: [
      { dayOfWeek: 1, startTime: '08:00', endTime: '09:30' },
      { dayOfWeek: 3, startTime: '08:00', endTime: '09:30' },
    ],
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(memberRepository.findOnboardingStatus).mockResolvedValue({
      onboardingCompleted: false,
    });
    vi.mocked(trainerRepository.findActiveById).mockResolvedValue(laura as never);
    vi.mocked(memberRepository.completeOnboarding).mockResolvedValue(savedSchedules as never);
  });

  it('guarda horarios, asigna entrenador y marca onboardingCompleted = true', async () => {
    const result = await memberService.completeOnboarding(MEMBER_ID, validDto);

    expect(trainerRepository.findActiveById).toHaveBeenCalledWith(TRAINER_ID);
    expect(memberRepository.completeOnboarding).toHaveBeenCalledWith(
      MEMBER_ID,
      TRAINER_ID,
      validDto.schedules,
    );
    expect(result.onboardingCompleted).toBe(true);
    expect(result.trainer?.id).toBe(TRAINER_ID);
    expect(result.schedules).toHaveLength(2);
  });

  it('permite horarios pegados en el mismo día (08:00-09:00 y 09:00-10:00)', async () => {
    const contiguousDto = CompleteOnboardingDto.fromBody({
      trainerId: TRAINER_ID,
      schedules: [
        { dayOfWeek: 1, startTime: '09:00', endTime: '10:00' },
        { dayOfWeek: 1, startTime: '08:00', endTime: '09:00' },
      ],
    });

    await memberService.completeOnboarding(MEMBER_ID, contiguousDto);

    expect(memberRepository.completeOnboarding).toHaveBeenCalledOnce();
  });

  it('lanza 409 si los horarios enviados se superponen en el mismo día', async () => {
    const overlappingDto = CompleteOnboardingDto.fromBody({
      trainerId: TRAINER_ID,
      schedules: [
        { dayOfWeek: 1, startTime: '08:00', endTime: '09:30' },
        { dayOfWeek: 1, startTime: '09:00', endTime: '10:30' },
      ],
    });

    await expect(memberService.completeOnboarding(MEMBER_ID, overlappingDto)).rejects.toMatchObject(
      { status: 409, code: 'CONFLICT' },
    );
    expect(memberRepository.completeOnboarding).not.toHaveBeenCalled();
  });

  it('lanza 409 si el onboarding ya fue completado', async () => {
    vi.mocked(memberRepository.findOnboardingStatus).mockResolvedValue({
      onboardingCompleted: true,
    });

    await expect(memberService.completeOnboarding(MEMBER_ID, validDto)).rejects.toMatchObject({
      status: 409,
      code: 'CONFLICT',
    });
    expect(memberRepository.completeOnboarding).not.toHaveBeenCalled();
  });

  it('lanza 404 si el entrenador no existe, está inactivo o no tiene rol TRAINER', async () => {
    vi.mocked(trainerRepository.findActiveById).mockResolvedValue(null);

    await expect(memberService.completeOnboarding(MEMBER_ID, validDto)).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
    });
    expect(memberRepository.completeOnboarding).not.toHaveBeenCalled();
  });

  it('lanza 404 si el alumno no existe', async () => {
    vi.mocked(memberRepository.findOnboardingStatus).mockResolvedValue(null);

    await expect(memberService.completeOnboarding(MEMBER_ID, validDto)).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
    });
    expect(memberRepository.completeOnboarding).not.toHaveBeenCalled();
  });
});
