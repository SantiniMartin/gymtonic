import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ChangeTrainerDto } from '../../../../src/modules/members/members.dto.js';
import { memberRepository } from '../../../../src/modules/members/members.repository.js';
import { memberService } from '../../../../src/modules/members/members.service.js';
import { trainerRepository } from '../../../../src/modules/trainers/trainers.repository.js';

vi.mock('../../../../src/modules/members/members.repository.js', () => ({
  memberRepository: { findTrainerAssignment: vi.fn(), changeTrainer: vi.fn() },
}));
vi.mock('../../../../src/modules/trainers/trainers.repository.js', () => ({
  trainerRepository: { findActiveById: vi.fn() },
}));

const MEMBER_ID = '33333333-3333-4333-8333-333333333333';
const OLD_TRAINER_ID = '11111111-1111-4111-8111-111111111111';
const NEW_TRAINER_ID = '22222222-2222-4222-8222-222222222222';

const diego = {
  id: NEW_TRAINER_ID,
  firstName: 'Diego',
  lastName: 'Ruiz',
  trainerProfile: { specialty: 'Cardio', bio: null, availability: [] },
};

const dto = ChangeTrainerDto.fromBody({ trainerId: NEW_TRAINER_ID });

describe('MemberService.changeTrainer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(trainerRepository.findActiveById).mockResolvedValue(diego as never);
    vi.mocked(memberRepository.findTrainerAssignment).mockResolvedValue({
      trainerId: OLD_TRAINER_ID,
    });
    vi.mocked(memberRepository.changeTrainer).mockResolvedValue({ deactivatedRoutines: 2 });
  });

  it('cambia de entrenador y devuelve sus datos públicos', async () => {
    const result = await memberService.changeTrainer(MEMBER_ID, dto);

    expect(memberRepository.changeTrainer).toHaveBeenCalledWith(MEMBER_ID, NEW_TRAINER_ID);
    expect(result.fullName).toBe('Diego Ruiz');
  });

  it('también funciona si el alumno todavía no tenía entrenador', async () => {
    vi.mocked(memberRepository.findTrainerAssignment).mockResolvedValue({ trainerId: null });

    await memberService.changeTrainer(MEMBER_ID, dto);

    expect(memberRepository.changeTrainer).toHaveBeenCalledWith(MEMBER_ID, NEW_TRAINER_ID);
  });

  it('si elige al mismo entrenador que ya tiene, no cambia nada', async () => {
    vi.mocked(memberRepository.findTrainerAssignment).mockResolvedValue({
      trainerId: NEW_TRAINER_ID,
    });

    const result = await memberService.changeTrainer(MEMBER_ID, dto);

    expect(memberRepository.changeTrainer).not.toHaveBeenCalled();
    expect(result.id).toBe(NEW_TRAINER_ID);
  });

  it('lanza 404 si el entrenador no existe o no está activo', async () => {
    vi.mocked(trainerRepository.findActiveById).mockResolvedValue(null);

    await expect(memberService.changeTrainer(MEMBER_ID, dto)).rejects.toMatchObject({
      status: 404,
    });
    expect(memberRepository.changeTrainer).not.toHaveBeenCalled();
  });

  it('lanza 404 si el alumno no existe', async () => {
    vi.mocked(memberRepository.findTrainerAssignment).mockResolvedValue(null);

    await expect(memberService.changeTrainer(MEMBER_ID, dto)).rejects.toMatchObject({
      status: 404,
    });
    expect(memberRepository.changeTrainer).not.toHaveBeenCalled();
  });
});
