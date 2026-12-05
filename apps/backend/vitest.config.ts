import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { narrowCoverageInclude, narrowInclude } from '../../scripts/ci/vitest-file-list.mjs';
import { resolveWorkerCount } from './src/test/db/worker-databases.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Una base de datos por worker (HU-078): con 1 worker los archivos corren en serie como siempre.
const integrationWorkers = resolveWorkerCount();

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      reportsDirectory: 'coverage',
      include: narrowCoverageInclude(
        ['src/modules/*/domain/**/*.ts', 'src/modules/*/application/**/*.ts'],
        { cwd: __dirname },
      ),
      exclude: [
        'src/**/*.test.ts',
        'src/**/*.spec.ts',
        'src/**/*.integration.test.ts',
        'src/**/index.ts',
        'src/**/*.d.ts',
        'src/modules/*/domain/ports/**',
        'src/shared/prisma/generated/**',
      ],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80,
      },
    },
    projects: [
      {
        test: {
          name: 'unit',
          globals: true,
          environment: 'node',
          pool: 'threads',
          isolate: false,
          include: narrowInclude(['src/**/*.test.ts', 'openapi/**/*.test.ts'], {
            cwd: __dirname,
            exclude: ['src/**/*.integration.test.ts'],
          }),
          exclude: ['src/**/*.integration.test.ts'],
        },
      },
      {
        test: {
          name: 'integration',
          globals: true,
          environment: 'node',
          pool: 'forks',
          isolate: false,
          unstubEnvs: true,
          restoreMocks: true,
          include: narrowInclude(['src/**/*.integration.test.ts'], { cwd: __dirname }),
          fileParallelism: integrationWorkers > 1,
          maxWorkers: integrationWorkers,
          globalSetup: ['src/test/db/global-setup.ts'],
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
