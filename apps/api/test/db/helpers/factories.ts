import {
  InvoiceStatus,
  NotificationChannel,
  NotificationType,
  PayrollStatus,
  Role,
  UserStatus,
} from '@prisma/client';
import { prisma } from '../../../src/db/prisma.js';

let seq = 0;
function nextSeq(): number {
  seq += 1;
  return seq;
}

const DUMMY_PASSWORD_HASH = '$argon2id$v=19$m=65536,t=3,p=4$dummyhashforintegrationtests';

export interface CreateUserInput {
  email?: string;
  passwordHash?: string;
  firstName?: string;
  lastName?: string;
  phone?: string | null;
  role?: Role;
  status?: UserStatus;
  deletedAt?: Date | null;
}

export async function createUser(input: CreateUserInput = {}) {
  const n = nextSeq();
  return prisma.user.create({
    data: {
      email: input.email ?? `user-${n}@gymtonic.test`,
      passwordHash: input.passwordHash ?? DUMMY_PASSWORD_HASH,
      firstName: input.firstName ?? `Nombre${n}`,
      lastName: input.lastName ?? `Apellido${n}`,
      phone: input.phone ?? null,
      role: input.role ?? Role.MEMBER,
      status: input.status ?? UserStatus.ACTIVE,
      deletedAt: input.deletedAt ?? null,
    },
  });
}

export interface CreateMemberInput extends CreateUserInput {
  birthDate?: Date | null;
  trainerId?: string | null;
  qrSecret?: string;
  onboardingCompleted?: boolean;
  membershipStartDate?: Date;
}

export async function createMember(input: CreateMemberInput = {}) {
  const n = nextSeq();
  const user = await createUser({
    ...input,
    email: input.email ?? `member-${n}@gymtonic.test`,
    role: Role.MEMBER,
  });

  const profile = await prisma.memberProfile.create({
    data: {
      userId: user.id,
      birthDate: input.birthDate ?? null,
      trainerId: input.trainerId ?? null,
      onboardingCompleted: input.onboardingCompleted ?? true,
      membershipStartDate: input.membershipStartDate ?? new Date(Date.UTC(2026, 0, 1)),
      ...(input.qrSecret ? { qrSecret: input.qrSecret } : {}),
    },
  });

  return { user, profile };
}

export interface CreateTrainerInput extends CreateUserInput {
  hourlyRate?: number;
  perStudentRate?: number;
  specialty?: string | null;
  bio?: string | null;
}

export async function createTrainer(input: CreateTrainerInput = {}) {
  const n = nextSeq();
  const user = await createUser({
    ...input,
    email: input.email ?? `trainer-${n}@gymtonic.test`,
    role: Role.TRAINER,
  });

  const profile = await prisma.trainerProfile.create({
    data: {
      userId: user.id,
      hourlyRate: input.hourlyRate ?? 1000,
      perStudentRate: input.perStudentRate ?? 500,
      specialty: input.specialty ?? null,
      bio: input.bio ?? null,
    },
  });

  return { user, profile };
}

export async function createAdmin(input: CreateUserInput = {}) {
  const n = nextSeq();
  return createUser({
    ...input,
    email: input.email ?? `admin-${n}@gymtonic.test`,
    role: Role.ADMIN,
  });
}

export interface CreateInvoiceInput {
  period?: string;
  amount?: number;
  dueDate?: Date;
  status?: InvoiceStatus;
  paidAt?: Date | null;
}

export async function createInvoice(memberId: string, input: CreateInvoiceInput = {}) {
  const n = nextSeq();
  const year = 2020 + Math.floor(n / 12);
  const month = String((n % 12) + 1).padStart(2, '0');

  return prisma.invoice.create({
    data: {
      memberId,
      period: input.period ?? `${year}-${month}`,
      amount: input.amount ?? 30000,
      dueDate: input.dueDate ?? new Date(),
      status: input.status ?? InvoiceStatus.PENDING,
      paidAt: input.paidAt ?? null,
    },
  });
}

export interface CreateShiftInput {
  checkIn: Date;
  checkOut?: Date | null;
  durationMinutes?: number | null;
}

export async function createShift(trainerId: string, input: CreateShiftInput) {
  const durationMinutes =
    input.durationMinutes !== undefined
      ? input.durationMinutes
      : input.checkOut
        ? Math.round((input.checkOut.getTime() - input.checkIn.getTime()) / 60000)
        : null;

  return prisma.trainerShift.create({
    data: {
      trainerId,
      checkIn: input.checkIn,
      checkOut: input.checkOut ?? null,
      durationMinutes,
    },
  });
}

export interface CreatePayrollInput {
  period: string;
  hoursWorked?: number;
  studentsCount?: number;
  hoursAmount?: number;
  studentsAmount?: number;
  total?: number;
  status?: PayrollStatus;
  paidAt?: Date | null;
}

export async function createPayroll(trainerId: string, input: CreatePayrollInput) {
  return prisma.payroll.create({
    data: {
      trainerId,
      period: input.period,
      hoursWorked: input.hoursWorked ?? 2,
      studentsCount: input.studentsCount ?? 1,
      hoursAmount: input.hoursAmount ?? 2000,
      studentsAmount: input.studentsAmount ?? 500,
      total: input.total ?? 2500,
      status: input.status ?? PayrollStatus.PENDING,
      paidAt: input.paidAt ?? null,
    },
  });
}

export interface CreateNotificationInput {
  type?: NotificationType;
  channel?: NotificationChannel;
  title?: string;
  body?: string;
  dedupeKey?: string | null;
  readAt?: Date | null;
}

export async function createNotification(userId: string, input: CreateNotificationInput = {}) {
  return prisma.notification.create({
    data: {
      userId,
      type: input.type ?? NotificationType.DUE_SOON,
      channel: input.channel ?? NotificationChannel.IN_APP,
      title: input.title ?? 'Aviso de prueba',
      body: input.body ?? 'Contenido de prueba',
      dedupeKey: input.dedupeKey ?? null,
      readAt: input.readAt ?? null,
    },
  });
}
