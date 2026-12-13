import { prisma } from '../../../src/db/prisma.js';

function assertTestDatabase(): void {
  const url = process.env.DATABASE_URL ?? '';
  const dbName = new URL(url).pathname.replace(/^\//, '');
  if (!dbName.endsWith('_test')) {
    throw new Error(`Abortado resetDatabase(): "${dbName}" no es una base de test (*_test).`);
  }
}

/**
 * Limpia todas las tablas de `public` (salvo `_prisma_migrations`) entre tests.
 * Usa `TRUNCATE ... RESTART IDENTITY CASCADE` en una sola sentencia.
 */
export async function resetDatabase(): Promise<void> {
  assertTestDatabase();
  const tables = await prisma.$queryRawUnsafe<{ tablename: string }[]>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`,
  );
  if (tables.length === 0) return;

  const quoted = tables.map((t) => `"public"."${t.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${quoted} RESTART IDENTITY CASCADE`);
}

export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
}
