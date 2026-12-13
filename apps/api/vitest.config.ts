import { defineConfig } from 'vitest/config';

const testEnv = {
  NODE_ENV: 'test',
  DATABASE_URL:
    process.env.TEST_DATABASE_URL ?? 'postgresql://gymtonic:gymtonic@localhost:5432/gymtonic_test',
  JWT_ACCESS_SECRET: 'test-access-secret-at-least-32-characters',
  JWT_REFRESH_SECRET: 'test-refresh-secret-at-least-32-characters',
  LOG_LEVEL: 'silent',
};

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          environment: 'node',
          env: testEnv,
          include: ['test/unit/**/*.test.ts', 'test/integration/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'db',
          environment: 'node',
          env: testEnv,
          include: ['test/db/**/*.test.ts'],
          globalSetup: ['./test/db/global-setup.ts'],
          fileParallelism: false,
        },
      },
    ],
  },
});
