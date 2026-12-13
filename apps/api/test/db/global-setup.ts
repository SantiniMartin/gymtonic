import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';

const DEFAULT_TEST_DATABASE_URL = 'postgresql://gymtonic:gymtonic@localhost:5432/gymtonic_test';

function resolveTestDatabaseUrl(): { url: string; dbName: string; adminUrl: string } {
  const url = process.env.TEST_DATABASE_URL ?? DEFAULT_TEST_DATABASE_URL;
  const parsed = new URL(url);
  const dbName = parsed.pathname.replace(/^\//, '');

  if (!/^[a-zA-Z0-9_]+$/.test(dbName) || !dbName.endsWith('_test')) {
    throw new Error(
      `Nombre de base de test inválido ("${dbName}"). Debe ser alfanumérico y terminar en "_test".`,
    );
  }

  const adminParsed = new URL(url);
  adminParsed.pathname = '/postgres';
  adminParsed.search = '';

  return { url, dbName, adminUrl: adminParsed.toString() };
}

async function ensureDatabaseExists(adminUrl: string, dbName: string): Promise<void> {
  const adminPrisma = new PrismaClient({
    datasources: { db: { url: adminUrl } },
  });

  try {
    const existing = await adminPrisma.$queryRawUnsafe<{ exists: number }[]>(
      'SELECT 1 AS exists FROM pg_database WHERE datname = $1',
      dbName,
    );
    if (existing.length === 0) {
      await adminPrisma.$executeRawUnsafe(`CREATE DATABASE "${dbName}"`);
    }
  } finally {
    await adminPrisma.$disconnect();
  }
}

export async function setup(): Promise<void> {
  const { url, dbName, adminUrl } = resolveTestDatabaseUrl();
  process.env.DATABASE_URL = url;

  await ensureDatabaseExists(adminUrl, dbName);

  const apiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const prismaCli = path.join(apiRoot, 'node_modules', 'prisma', 'build', 'index.js');

  if (fs.existsSync(prismaCli)) {
    execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
      cwd: apiRoot,
      env: { ...process.env, DATABASE_URL: url },
      stdio: 'inherit',
    });
  } else {
    execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
      cwd: apiRoot,
      env: { ...process.env, DATABASE_URL: url },
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
  }
}
