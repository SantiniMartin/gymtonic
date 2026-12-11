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
  // IDs y datos reales de ExerciseDB (verificados: existen en la API y su GIF responde 200).
  // No inventar IDs: un ID inexistente deja el GIF roto en la app y sin imagen en el PDF.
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
        'Step:1 Settle onto a bench with your feet planted and your back pressed against the bench.',
        'Step:2 Hold the barbell with palms facing down just beyond shoulder width.',
        'Step:3 Brace the torso and align the wrists with the forearms.',
        'Step:4 Press the weight or handles away while keeping your trunk braced.',
        'Step:5 Keep the wrists stacked and use a shoulder path that feels natural.',
        'Step:6 Lower the weight to its starting height under control before pressing again.',
      ],
    },
    {
      externalId: 'LEprlgG',
      name: 'cable lat pulldown full range of motion',
      gifUrl: 'https://static.exercisedb.dev/media/LEprlgG.gif',
      targetMuscles: ['latissimus dorsi'],
      bodyParts: ['back'],
      equipments: ['cable'],
      secondaryMuscles: ['biceps', 'rhomboids', 'rear deltoids'],
      instructions: [
        'Step:1 Take a seat on the lat pulldown machine with your knees positioned under the pads.',
        'Step:2 Hold the cable bar with palms facing down, just beyond shoulder width.',
        'Step:3 Sit tall and set the shoulders before drawing the handle down.',
        'Step:4 Pull the handle down by driving your elbows toward your ribs; keep your torso steady.',
        'Step:5 Pull with the elbows rather than leaning far back to move the handle.',
        'Step:6 Let the handle rise steadily until the arms are long, then reset the shoulders.',
      ],
    },
    {
      externalId: 'qXTaZnJ',
      name: 'barbell full squat',
      gifUrl: 'https://static.exercisedb.dev/media/qXTaZnJ.gif',
      targetMuscles: ['glutes'],
      bodyParts: ['upper legs'],
      equipments: ['barbell'],
      secondaryMuscles: ['quadriceps', 'hamstrings', 'calves', 'core'],
      instructions: [
        'Step:1 Stand and set your feet about shoulder width, toes slightly turned out.',
        'Step:2 Rest the bar across the upper back and take a secure grip.',
        'Step:3 Brace the abdomen and spread pressure across the whole foot.',
        'Step:4 Bend at the hips and knees to lower, keeping your feet grounded and knees tracking with the toes.',
        'Step:5 Drive upward with the chest and hips rising together; keep the knees from collapsing inward.',
        'Step:6 Stand fully, reset your footing and breathing, then begin the next descent.',
      ],
    },
    {
      externalId: 'wQ2c4XD',
      name: 'barbell romanian deadlift',
      gifUrl: 'https://static.exercisedb.dev/media/wQ2c4XD.gif',
      targetMuscles: ['glutes'],
      bodyParts: ['upper legs'],
      equipments: ['barbell'],
      secondaryMuscles: ['hamstrings', 'erector spinae'],
      instructions: [
        'Step:1 Stand and set your feet about shoulder width and your toes pointing forward.',
        'Step:2 Take hold of the barbell with palms facing down, hands just beyond shoulder width.',
        'Step:3 Unlock the knees and brace the abdomen before moving the hips back.',
        'Step:4 Send your hips back with a soft knee bend, lowering the load close to your legs until the hamstrings stretch.',
        'Step:5 Keep the weight close to the legs and stop when the back would begin to round.',
        'Step:6 Drive the hips forward to stand tall without leaning back at the top.',
      ],
    },
    {
      externalId: 'znQUdHY',
      name: 'dumbbell seated shoulder press',
      gifUrl: 'https://static.exercisedb.dev/media/znQUdHY.gif',
      targetMuscles: ['deltoids'],
      bodyParts: ['shoulders'],
      equipments: ['dumbbell'],
      secondaryMuscles: ['triceps', 'upper back'],
      instructions: [
        'Step:1 Take a seat on a bench with a dumbbell in each hand, resting on your thighs.',
        'Step:2 Before moving, raise the dumbbells to shoulder height, palms facing forward.',
        'Step:3 Brace the torso and align the wrists with the forearms.',
        'Step:4 Press the weight or handles away while keeping your trunk braced.',
        'Step:5 Keep the wrists stacked and use a shoulder path that feels natural.',
        'Step:6 Lower the weight to its starting height under control before pressing again.',
      ],
    },
    {
      externalId: 'slDvUAU',
      name: 'dumbbell hammer curl',
      gifUrl: 'https://static.exercisedb.dev/media/slDvUAU.gif',
      targetMuscles: ['biceps'],
      bodyParts: ['upper arms'],
      equipments: ['dumbbell'],
      secondaryMuscles: ['forearms'],
      instructions: [
        'Step:1 Stand tall with a dumbbell in each hand, palms facing your torso.',
        'Step:2 Hold your elbows near your torso and rotate the palms of your hands until they are facing forward.',
        'Step:3 Set the shoulders and upper arms before bending the elbows.',
        'Step:4 Curl with palms facing each other and elbows near your sides; avoid rocking back.',
        'Step:5 Keep the palms facing each other and the wrists straight.',
        'Step:6 Lower until the elbows are nearly straight, keeping the upper arms still.',
      ],
    },
    {
      externalId: '3ZflifB',
      name: 'cable pushdown',
      gifUrl: 'https://static.exercisedb.dev/media/3ZflifB.gif',
      targetMuscles: ['triceps'],
      bodyParts: ['upper arms'],
      equipments: ['cable'],
      secondaryMuscles: ['forearms'],
      instructions: [
        'Step:1 Connect a straight bar to a high pulley cable machine.',
        'Step:2 Face the machine with your feet about shoulder width and a slight bend in your knees.',
        'Step:3 Stand far enough from the stack for the cable to stay taut.',
        'Step:4 Keep your elbows near your ribs and straighten your arms against the cable.',
        'Step:5 Keep the elbows close to the body instead of letting the shoulders swing.',
        'Step:6 Ease back to the start before repeating.',
      ],
    },
    {
      externalId: 'VBAWRPG',
      name: 'weighted front plank',
      gifUrl: 'https://static.exercisedb.dev/media/VBAWRPG.gif',
      targetMuscles: ['abdominals'],
      bodyParts: ['waist'],
      equipments: ['weighted'],
      secondaryMuscles: ['deltoids', 'erector spinae'],
      instructions: [
        'Step:1 Begin by lying face down on the floor.',
        'Step:2 Set your forearms on the ground, with your elbows directly under your shoulders.',
        'Step:3 Brace the abdomen and find a position you can maintain without holding your breath.',
        'Step:4 Brace your midsection and hold the position while breathing normally.',
        'Step:5 Keep breathing steadily as you maintain the same body line.',
        'Step:6 Keep the shape for the planned time, then come out of it with control.',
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
                  exerciseExternalId: 'LEprlgG',
                  order: 2,
                  sets: 4,
                  reps: '10',
                  restSec: 90,
                  weightKg: new Prisma.Decimal(55),
                },
                {
                  exerciseExternalId: 'znQUdHY',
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
                  exerciseExternalId: 'qXTaZnJ',
                  order: 1,
                  sets: 4,
                  reps: '6-8',
                  restSec: 150,
                  weightKg: new Prisma.Decimal(90),
                },
                {
                  exerciseExternalId: 'wQ2c4XD',
                  order: 2,
                  sets: 3,
                  reps: '8-10',
                  restSec: 120,
                  weightKg: new Prisma.Decimal(80),
                },
                {
                  exerciseExternalId: 'VBAWRPG',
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
                  exerciseExternalId: 'slDvUAU',
                  order: 1,
                  sets: 3,
                  reps: '12',
                  restSec: 60,
                  weightKg: new Prisma.Decimal(14),
                },
                {
                  exerciseExternalId: '3ZflifB',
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
                  exerciseExternalId: 'qXTaZnJ',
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
                  exerciseExternalId: 'wQ2c4XD',
                  order: 1,
                  sets: 3,
                  reps: '10',
                  restSec: 90,
                  weightKg: new Prisma.Decimal(40),
                },
                {
                  exerciseExternalId: 'LEprlgG',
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
                  exerciseExternalId: 'znQUdHY',
                  order: 1,
                  sets: 3,
                  reps: '12',
                  restSec: 60,
                  weightKg: new Prisma.Decimal(14),
                },
                {
                  exerciseExternalId: 'VBAWRPG',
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
