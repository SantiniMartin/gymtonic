/**
 * Seed de desarrollo. Borra los datos existentes y crea:
 *  - 1 administrador
 *  - 2 entrenadores con tarifa y disponibilidad
 *  - 5 alumnos con horarios, progreso y cuotas en distintos estados:
 *      · al día · vence pronto · adeuda 1 cuota · adeuda 2 cuotas (acceso denegado) · nuevo sin onboarding
 *  - Precio vigente de la mensualidad
 *  - Turnos (ingreso/egreso) de los entrenadores
 *  - Ejercicios en caché (ExerciseCache) y rutinas de ejemplo con checks
 */
import {
  PrismaClient,
  Prisma,
  InvoiceStatus,
  PaymentMethod,
  PaymentStatus,
  Role,
} from '@prisma/client';
import argon2 from 'argon2';

const prisma = new PrismaClient();

const DEFAULT_PASSWORD = process.env.SEED_DEFAULT_PASSWORD ?? 'Gymtonic123';
const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL ?? 'admin@gymtonic.local';
const MONTHLY_FEE = new Prisma.Decimal(30000);

/** Fecha (00:00 UTC) desplazada `days` días desde hoy. */
function daysFromToday(days: number): Date {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

function period(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * Suma meses recortando al último día del mes destino: 31 de dic. − 1 mes = 30 de nov. (y no el
 * 1 de dic., que repetiría el período y rompería la restricción única de facturas).
 */
function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d;
}

async function reset() {
  // Orden inverso a las dependencias.
  await prisma.$transaction([
    prisma.auditLog.deleteMany(),
    prisma.pushSubscription.deleteMany(),
    prisma.notification.deleteMany(),
    prisma.payroll.deleteMany(),
    prisma.trainerShift.deleteMany(),
    prisma.accessLog.deleteMany(),
    prisma.payment.deleteMany(),
    prisma.invoice.deleteMany(),
    prisma.membershipPrice.deleteMany(),
    prisma.routineCheck.deleteMany(),
    prisma.routineExercise.deleteMany(),
    prisma.routineDay.deleteMany(),
    prisma.routine.deleteMany(),
    prisma.exerciseCache.deleteMany(),
    prisma.progressEntry.deleteMany(),
    prisma.schedule.deleteMany(),
    prisma.trainerSchedule.deleteMany(),
    prisma.refreshToken.deleteMany(),
    prisma.memberProfile.deleteMany(),
    prisma.trainerProfile.deleteMany(),
    prisma.user.deleteMany(),
  ]);
}

type InvoicePlan = { monthsAgo: number; paid: boolean };

async function createMember(opts: {
  email: string;
  firstName: string;
  lastName: string;
  birthDate: Date;
  trainerId: string | null;
  onboardingCompleted: boolean;
  /** Día de vencimiento: hoy + este offset (define el `dueDate` de la cuota actual). */
  dueOffsetDays: number;
  invoices: InvoicePlan[];
  passwordHash: string;
  adminId: string;
}) {
  const currentDue = daysFromToday(opts.dueOffsetDays);
  const start = addMonths(currentDue, -Math.max(...opts.invoices.map((i) => i.monthsAgo), 0) - 1);

  const user = await prisma.user.create({
    data: {
      email: opts.email,
      passwordHash: opts.passwordHash,
      firstName: opts.firstName,
      lastName: opts.lastName,
      role: Role.MEMBER,
      memberProfile: {
        create: {
          birthDate: opts.birthDate,
          trainerId: opts.trainerId,
          onboardingCompleted: opts.onboardingCompleted,
          membershipStartDate: start,
        },
      },
    },
  });

  if (opts.onboardingCompleted) {
    await prisma.schedule.createMany({
      data: [
        { memberId: user.id, dayOfWeek: 1, startTime: '08:00', endTime: '09:30' },
        { memberId: user.id, dayOfWeek: 3, startTime: '08:00', endTime: '09:30' },
        { memberId: user.id, dayOfWeek: 5, startTime: '18:00', endTime: '19:30' },
      ],
    });

    // Línea de progreso: un registro por mes en los últimos 4 meses.
    const age = new Date().getUTCFullYear() - opts.birthDate.getUTCFullYear();
    await prisma.progressEntry.createMany({
      data: [3, 2, 1, 0].map((m, idx) => ({
        memberId: user.id,
        date: addMonths(daysFromToday(0), -m),
        weightKg: new Prisma.Decimal(82 - idx * 1.2),
        heightCm: new Prisma.Decimal(175),
        age,
      })),
    });
  }

  for (const inv of opts.invoices) {
    const dueDate = addMonths(currentDue, -inv.monthsAgo);
    const overdue = !inv.paid && dueDate < daysFromToday(0);
    await prisma.invoice.create({
      data: {
        memberId: user.id,
        period: period(dueDate),
        amount: MONTHLY_FEE,
        dueDate,
        status: inv.paid
          ? InvoiceStatus.PAID
          : overdue
            ? InvoiceStatus.OVERDUE
            : InvoiceStatus.PENDING,
        paidAt: inv.paid ? addMonths(dueDate, 0) : null,
        payments: inv.paid
          ? {
              create: {
                method: PaymentMethod.CASH,
                status: PaymentStatus.APPROVED,
                amount: MONTHLY_FEE,
                registeredById: opts.adminId,
              },
            }
          : undefined,
      },
    });
  }

  return user;
}

async function main() {
  console.log('🌱 Reiniciando datos...');
  await reset();

  const passwordHash = await argon2.hash(DEFAULT_PASSWORD);

  // ── Admin ──
  const admin = await prisma.user.create({
    data: {
      email: ADMIN_EMAIL,
      passwordHash,
      firstName: 'Admin',
      lastName: 'Gym Tonic',
      role: Role.ADMIN,
    },
  });

  // ── Precio vigente ──
  await prisma.membershipPrice.createMany({
    data: [
      {
        amount: new Prisma.Decimal(25000),
        validFrom: addMonths(daysFromToday(0), -12),
        createdById: admin.id,
      },
      { amount: MONTHLY_FEE, validFrom: addMonths(daysFromToday(0), -6), createdById: admin.id },
    ],
  });

  // ── Entrenadores ──
  const trainersData = [
    {
      email: 'laura.gomez@gymtonic.local',
      firstName: 'Laura',
      lastName: 'Gómez',
      specialty: 'Hipertrofia y fuerza',
      hourlyRate: 8000,
      perStudentRate: 3000,
      availability: [1, 3, 5].map((d) => ({ dayOfWeek: d, startTime: '07:00', endTime: '13:00' })),
    },
    {
      email: 'diego.ruiz@gymtonic.local',
      firstName: 'Diego',
      lastName: 'Ruiz',
      specialty: 'Funcional y pérdida de peso',
      hourlyRate: 7500,
      perStudentRate: 2500,
      availability: [1, 2, 3, 4, 5].map((d) => ({
        dayOfWeek: d,
        startTime: '15:00',
        endTime: '22:00',
      })),
    },
  ];

  const trainers = [];
  for (const t of trainersData) {
    const user = await prisma.user.create({
      data: {
        email: t.email,
        passwordHash,
        firstName: t.firstName,
        lastName: t.lastName,
        role: Role.TRAINER,
        trainerProfile: {
          create: {
            specialty: t.specialty,
            hourlyRate: new Prisma.Decimal(t.hourlyRate),
            perStudentRate: new Prisma.Decimal(t.perStudentRate),
            availability: { create: t.availability },
          },
        },
      },
    });
    trainers.push(user);

    // Turnos de los últimos 10 días hábiles (4 h cada uno).
    for (let i = 1; i <= 14; i++) {
      const day = daysFromToday(-i);
      if (day.getUTCDay() === 0 || day.getUTCDay() === 6) continue;
      const checkIn = new Date(day);
      checkIn.setUTCHours(t.availability[0]!.startTime === '07:00' ? 10 : 18, 0, 0, 0);
      const checkOut = new Date(checkIn.getTime() + 4 * 60 * 60 * 1000);
      await prisma.trainerShift.create({
        data: { trainerId: user.id, checkIn, checkOut, durationMinutes: 240 },
      });
    }
  }

  const [laura, diego] = trainers as [(typeof trainers)[number], (typeof trainers)[number]];

  // ── Alumnos ──
  const members = [
    {
      email: 'juan.perez@gymtonic.local',
      firstName: 'Juan',
      lastName: 'Pérez',
      birthDate: new Date('1995-04-12'),
      trainerId: laura.id,
      onboardingCompleted: true,
      dueOffsetDays: 20, // al día
      invoices: [
        { monthsAgo: 2, paid: true },
        { monthsAgo: 1, paid: true },
        { monthsAgo: 0, paid: false },
      ],
    },
    {
      email: 'sofia.lopez@gymtonic.local',
      firstName: 'Sofía',
      lastName: 'López',
      birthDate: new Date('1999-09-30'),
      trainerId: laura.id,
      onboardingCompleted: true,
      dueOffsetDays: 3, // vence dentro de los próximos 5 días → aviso
      invoices: [
        { monthsAgo: 1, paid: true },
        { monthsAgo: 0, paid: false },
      ],
    },
    {
      email: 'martin.diaz@gymtonic.local',
      firstName: 'Martín',
      lastName: 'Díaz',
      birthDate: new Date('1988-01-20'),
      trainerId: diego.id,
      onboardingCompleted: true,
      dueOffsetDays: 15, // adeuda 1 cuota (la del mes pasado)
      invoices: [
        { monthsAgo: 2, paid: true },
        { monthsAgo: 1, paid: false },
        { monthsAgo: 0, paid: false },
      ],
    },
    {
      email: 'carla.fernandez@gymtonic.local',
      firstName: 'Carla',
      lastName: 'Fernández',
      birthDate: new Date('1992-06-05'),
      trainerId: diego.id,
      onboardingCompleted: true,
      dueOffsetDays: 10, // adeuda 2 cuotas → acceso denegado
      invoices: [
        { monthsAgo: 2, paid: false },
        { monthsAgo: 1, paid: false },
        { monthsAgo: 0, paid: false },
      ],
    },
    {
      email: 'nuevo.alumno@gymtonic.local',
      firstName: 'Nuevo',
      lastName: 'Alumno',
      birthDate: new Date('2001-11-15'),
      trainerId: null,
      onboardingCompleted: false, // debe elegir horario y entrenador
      dueOffsetDays: 30,
      invoices: [{ monthsAgo: 0, paid: false }],
    },
  ];

  const createdMembers = new Map<string, { id: string }>();
  for (const m of members) {
    const created = await createMember({ ...m, passwordHash, adminId: admin.id });
    createdMembers.set(m.email, created);
  }

  // ── Caché inicial de ejercicios (formato ExerciseDB v1) ──
  const seedExercises = [
    {
      externalId: 'EIeI8Vf',
      name: 'barbell bench press',
      gifUrl: 'https://static.exercisedb.dev/media/EIeI8Vf.gif',
      targetMuscles: ['pectorals'],
      bodyParts: ['chest'],
      equipments: ['barbell'],
      secondaryMuscles: ['triceps', 'deltoids'],
      instructions: [
        'Step:1 Acostate en el banco plano con los pies firmes en el suelo.',
        'Step:2 Bajá la barra de forma controlada hasta la línea media del pecho.',
        'Step:3 Empujá la barra hacia arriba extendiendo los codos sin bloquearlos.',
      ],
    },
    {
      externalId: '4dF3kQp',
      name: 'cable lat pulldown',
      gifUrl: 'https://static.exercisedb.dev/media/4dF3kQp.gif',
      targetMuscles: ['lats'],
      bodyParts: ['back'],
      equipments: ['cable'],
      secondaryMuscles: ['biceps', 'rhomboids'],
      instructions: [
        'Step:1 Sentate frente a la polea alta asegurando los muslos bajo las almohadillas.',
        'Step:2 Tomá la barra con agarre prono un poco más ancho que los hombros.',
        'Step:3 Traccioná la barra hacia la parte superior del pecho retrayendo escápulas.',
      ],
    },
    {
      externalId: '1gF7hJk',
      name: 'barbell full squat',
      gifUrl: 'https://static.exercisedb.dev/media/1gF7hJk.gif',
      targetMuscles: ['quads'],
      bodyParts: ['upper legs'],
      equipments: ['barbell'],
      secondaryMuscles: ['glutes', 'hamstrings', 'abs'],
      instructions: [
        'Step:1 Apoyá la barra sobre los trapecios y separá los pies al ancho de hombros.',
        'Step:2 Descendé flexionando cadera y rodillas manteniendo el torso firme.',
        'Step:3 Subí empujando el piso con toda la planta del pie.',
      ],
    },
    {
      externalId: '8wR2tYu',
      name: 'barbell romanian deadlift',
      gifUrl: 'https://static.exercisedb.dev/media/8wR2tYu.gif',
      targetMuscles: ['hamstrings'],
      bodyParts: ['upper legs'],
      equipments: ['barbell'],
      secondaryMuscles: ['glutes', 'spine'],
      instructions: [
        'Step:1 Sostené la barra frente a los muslos con rodillas levemente flexionadas.',
        'Step:2 Llevá la cadera hacia atrás manteniendo la espalda neutra.',
        'Step:3 Volvé a la posición inicial contrayendo glúteos e isquiotibiales.',
      ],
    },
    {
      externalId: '6mN9pLk',
      name: 'dumbbell seated shoulder press',
      gifUrl: 'https://static.exercisedb.dev/media/6mN9pLk.gif',
      targetMuscles: ['delts'],
      bodyParts: ['shoulders'],
      equipments: ['dumbbell'],
      secondaryMuscles: ['triceps'],
      instructions: [
        'Step:1 Sentate en un banco con respaldo a 90 grados con una mancuerna en cada mano.',
        'Step:2 Empujá las mancuernas sobre la cabeza hasta casi extender los brazos.',
        'Step:3 Bajá de forma controlada hasta la altura de las orejas.',
      ],
    },
    {
      externalId: '2zX5cVb',
      name: 'dumbbell Hammer Curl',
      gifUrl: 'https://static.exercisedb.dev/media/2zX5cVb.gif',
      targetMuscles: ['biceps'],
      bodyParts: ['upper arms'],
      equipments: ['dumbbell'],
      secondaryMuscles: ['forearms'],
      instructions: [
        'Step:1 De pie con las palmas enfrentadas (agarre neutro) y codos pegados al torso.',
        'Step:2 Flexioná los codos subiendo las mancuernas sin balancear el cuerpo.',
        'Step:3 Descendé de manera controlada a la posición inicial.',
      ],
    },
    {
      externalId: '9qW4eRt',
      name: 'cable pushdown',
      gifUrl: 'https://static.exercisedb.dev/media/9qW4eRt.gif',
      targetMuscles: ['triceps'],
      bodyParts: ['upper arms'],
      equipments: ['cable'],
      secondaryMuscles: [],
      instructions: [
        'Step:1 De pie frente a la polea alta, mantené los codos fijos a los costados.',
        'Step:2 Extendé los antebrazos hacia abajo hasta estirar los brazos.',
        'Step:3 Volvé despacio controlando el peso.',
      ],
    },
    {
      externalId: '3vB8nMq',
      name: 'front plank',
      gifUrl: 'https://static.exercisedb.dev/media/3vB8nMq.gif',
      targetMuscles: ['abs'],
      bodyParts: ['waist'],
      equipments: ['body weight'],
      secondaryMuscles: ['glutes', 'shoulders'],
      instructions: [
        'Step:1 Apoyá antebrazos y puntas de los pies en el suelo.',
        'Step:2 Alineá cabeza, espalda y cadera activando abdomen y glúteos.',
        'Step:3 Mantené la postura sin dejar caer la zona lumbar.',
      ],
    },
  ];

  await prisma.exerciseCache.createMany({ data: seedExercises });

  // ── Rutinas de ejemplo (solo alumnos con onboarding completo) ──
  const juan = createdMembers.get('juan.perez@gymtonic.local')!;
  const sofia = createdMembers.get('sofia.lopez@gymtonic.local')!;
  const martin = createdMembers.get('martin.diaz@gymtonic.local')!;

  const juanRoutine = await prisma.routine.create({
    data: {
      name: 'Fuerza e hipertrofia torso / pierna',
      description: 'Rutina de 3 días enfocada en progresión de cargas en básicos.',
      trainerId: laura.id,
      memberId: juan.id,
      startDate: daysFromToday(-14),
      active: true,
      days: {
        create: [
          {
            order: 1,
            dayOfWeek: 1,
            title: 'Día 1 · Torso fuerza',
            exercises: {
              create: [
                {
                  exerciseExternalId: 'EIeI8Vf',
                  order: 1,
                  sets: 4,
                  reps: '6-8',
                  restSec: 120,
                  weightKg: new Prisma.Decimal(70),
                  notes: 'Dejar 1 repetición en recámara.',
                },
                {
                  exerciseExternalId: '4dF3kQp',
                  order: 2,
                  sets: 4,
                  reps: '10',
                  restSec: 90,
                  weightKg: new Prisma.Decimal(55),
                },
                {
                  exerciseExternalId: '6mN9pLk',
                  order: 3,
                  sets: 3,
                  reps: '10-12',
                  restSec: 90,
                  weightKg: new Prisma.Decimal(18),
                },
              ],
            },
          },
          {
            order: 2,
            dayOfWeek: 3,
            title: 'Día 2 · Pierna completa',
            exercises: {
              create: [
                {
                  exerciseExternalId: '1gF7hJk',
                  order: 1,
                  sets: 4,
                  reps: '6-8',
                  restSec: 150,
                  weightKg: new Prisma.Decimal(90),
                },
                {
                  exerciseExternalId: '8wR2tYu',
                  order: 2,
                  sets: 3,
                  reps: '8-10',
                  restSec: 120,
                  weightKg: new Prisma.Decimal(80),
                },
                {
                  exerciseExternalId: '3vB8nMq',
                  order: 3,
                  sets: 3,
                  reps: '45s',
                  restSec: 60,
                },
              ],
            },
          },
          {
            order: 3,
            dayOfWeek: 5,
            title: 'Día 3 · Brazos y accesorios',
            exercises: {
              create: [
                {
                  exerciseExternalId: '2zX5cVb',
                  order: 1,
                  sets: 3,
                  reps: '12',
                  restSec: 60,
                  weightKg: new Prisma.Decimal(14),
                },
                {
                  exerciseExternalId: '9qW4eRt',
                  order: 2,
                  sets: 3,
                  reps: '12-15',
                  restSec: 60,
                  weightKg: new Prisma.Decimal(25),
                },
              ],
            },
          },
        ],
      },
    },
    include: { days: { include: { exercises: true } } },
  });

  // Checks de historial para el primer día de Juan
  const firstDay = juanRoutine.days[0]!;
  await prisma.routineCheck.createMany({
    data: firstDay.exercises.map((ex) => ({
      memberId: juan.id,
      routineDayId: firstDay.id,
      routineExerciseId: ex.id,
      completedAt: daysFromToday(-3),
    })),
  });

  await prisma.routine.create({
    data: {
      name: 'Full body 2 días',
      description: ' Plan general de fuerza y control postural.',
      trainerId: laura.id,
      memberId: sofia.id,
      startDate: daysFromToday(-7),
      active: true,
      days: {
        create: [
          {
            order: 1,
            dayOfWeek: 1,
            title: 'Día A · Empuje y dominante de rodilla',
            exercises: {
              create: [
                {
                  exerciseExternalId: '1gF7hJk',
                  order: 1,
                  sets: 3,
                  reps: '10',
                  restSec: 90,
                  weightKg: new Prisma.Decimal(45),
                },
                {
                  exerciseExternalId: 'EIeI8Vf',
                  order: 2,
                  sets: 3,
                  reps: '10',
                  restSec: 90,
                  weightKg: new Prisma.Decimal(30),
                },
              ],
            },
          },
          {
            order: 2,
            dayOfWeek: 4,
            title: 'Día B · Tracción y cadena posterior',
            exercises: {
              create: [
                {
                  exerciseExternalId: '8wR2tYu',
                  order: 1,
                  sets: 3,
                  reps: '10',
                  restSec: 90,
                  weightKg: new Prisma.Decimal(40),
                },
                {
                  exerciseExternalId: '4dF3kQp',
                  order: 2,
                  sets: 3,
                  reps: '12',
                  restSec: 75,
                  weightKg: new Prisma.Decimal(35),
                },
              ],
            },
          },
        ],
      },
    },
  });

  await prisma.routine.create({
    data: {
      name: 'Acondicionamiento funcional',
      description: 'Circuito metabólico y zona media.',
      trainerId: diego.id,
      memberId: martin.id,
      startDate: daysFromToday(-21),
      active: true,
      days: {
        create: [
          {
            order: 1,
            dayOfWeek: 2,
            title: 'Sesión funcional + core',
            exercises: {
              create: [
                {
                  exerciseExternalId: '6mN9pLk',
                  order: 1,
                  sets: 3,
                  reps: '12',
                  restSec: 60,
                  weightKg: new Prisma.Decimal(14),
                },
                {
                  exerciseExternalId: '3vB8nMq',
                  order: 2,
                  sets: 4,
                  reps: '40s',
                  restSec: 45,
                },
              ],
            },
          },
        ],
      },
    },
  });

  const counts = {
    usuarios: await prisma.user.count(),
    ejerciciosCache: await prisma.exerciseCache.count(),
    rutinas: await prisma.routine.count(),
    cuotas: await prisma.invoice.count(),
    turnos: await prisma.trainerShift.count(),
  };

  console.log('✅ Seed completo:', counts);
  console.log(`   Contraseña de todos los usuarios: ${DEFAULT_PASSWORD}`);
  console.log(`   Admin: ${ADMIN_EMAIL}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
