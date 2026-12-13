import { Role } from '@prisma/client';
import { signAccessToken } from '../../../src/lib/jwt.js';
import {
  createAdmin,
  createMember,
  createTrainer,
  type CreateMemberInput,
  type CreateTrainerInput,
  type CreateUserInput,
} from './factories.js';

export function tokenForUser(user: { id: string; role: Role }): string {
  return signAccessToken({ id: user.id, role: user.role });
}

export function authHeaderFor(user: { id: string; role: Role }): string {
  return `Bearer ${tokenForUser(user)}`;
}

export async function createAuthenticatedMember(input: CreateMemberInput = {}) {
  const { user, profile } = await createMember(input);
  const token = tokenForUser(user);
  return { user, profile, token, authHeader: `Bearer ${token}` };
}

export async function createAuthenticatedTrainer(input: CreateTrainerInput = {}) {
  const { user, profile } = await createTrainer(input);
  const token = tokenForUser(user);
  return { user, profile, token, authHeader: `Bearer ${token}` };
}

export async function createAuthenticatedAdmin(input: CreateUserInput = {}) {
  const user = await createAdmin(input);
  const token = tokenForUser(user);
  return { user, token, authHeader: `Bearer ${token}` };
}

/** Crea un usuario persistido en DB y su Bearer token para cada rol (ADMIN, TRAINER, MEMBER). */
export async function createTokensByRole() {
  const [admin, trainer, member] = await Promise.all([
    createAuthenticatedAdmin(),
    createAuthenticatedTrainer(),
    createAuthenticatedMember(),
  ]);
  return { admin, trainer, member };
}
