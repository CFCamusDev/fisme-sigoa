import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  createVirtualContentReader,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/affected/content-reader.mjs';
import {
  buildGraph,
  toPosixPath,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/affected/graph.mjs';
import {
  analyzeMigrationSql,
  parsePrismaSchema,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/affected/prisma-impact.mjs';
import {
  classifyFile,
  loadRules,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/affected/rules.mjs';
import {
  selectAffected,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/affected/select.mjs';
import {
  applyScopeToPlan,
  buildExecutionPlan,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/verify-pr-local.mjs';

function createVirtualHost(files: Record<string, string>) {
  const normalized = new Map<string, string>();
  for (const [key, value] of Object.entries(files)) {
    normalized.set(toPosixPath(key), value);
  }
  return {
    fileExists(filePath: string) {
      return normalized.has(toPosixPath(filePath));
    },
    readFile(filePath: string) {
      return normalized.get(toPosixPath(filePath));
    },
  };
}

const SAMPLE_SCHEMA = `
enum ProgramStatus {
  ACTIVE
  INACTIVE
}

model Program {
  id     String        @id
  code   String
  status ProgramStatus @default(ACTIVE)
  @@map("programs")
}

model Semester {
  id   String @id
  code String
  @@map("semesters")
}
`;

function buildPrismaSampleGraph() {
  const files = {
    'apps/backend/src/modules/programs/program.repository.ts': `
      import type { Program } from '../../shared/prisma/generated/client';
      export class ProgramRepo {
        async findAll(prisma: any): Promise<Program[]> {
          return prisma.program.findMany();
        }
      }
    `,
    'apps/backend/src/modules/programs/program.repository.test.ts': `
      import { ProgramRepo } from './program.repository';
      export const t = ProgramRepo;
    `,
    'apps/backend/src/modules/programs/program-sql.integration.test.ts': `
      export const sql = 'SELECT id FROM "programs"';
    `,
    'apps/backend/src/modules/semesters/semester.repository.ts': `
      import { Prisma } from '../../shared/prisma/generated/client';
      export const where: Prisma.SemesterWhereInput = {};
    `,
    'apps/backend/src/modules/semesters/semester.repository.test.ts': `
      import { where } from './semester.repository';
      export const t = where;
    `,
  };
  return buildGraph({
    root: '/repo',
    files: Object.keys(files),
    host: createVirtualHost(files),
  });
}

describe('affected prisma rules (T-086-07b, CA5)', () => {
  const rules = loadRules();

  it('selects the tests of the touched models and types', () => {
    const graph = buildPrismaSampleGraph();
    const contentReader = createVirtualContentReader({
      head: {
        'apps/backend/prisma/schema.prisma': SAMPLE_SCHEMA,
        'apps/backend/prisma/migrations/20261130000000_add_note/migration.sql': `
          -- AlterTable
          ALTER TABLE "programs" ADD COLUMN "notes" TEXT;
          CREATE INDEX "programs_code_idx" ON "programs"("code");
        `,
      },
    });

    const res = selectAffected({
      changedFiles: [
        'apps/backend/prisma/schema.prisma',
        'apps/backend/prisma/migrations/20261130000000_add_note/migration.sql',
      ],
      graph,
      rules,
      contentReader,
    });

    expect(res.mode).toBe('affected');
    expect(res.scopes.prismaTypes).toBe(true);
    expect(res.selection.backendUnit).toEqual([
      'apps/backend/src/modules/programs/program.repository.test.ts',
    ]);
    expect(res.selection.backendIntegration).toEqual([
      'apps/backend/src/modules/programs/program-sql.integration.test.ts',
    ]);
    expect(res.selection.backendUnit).not.toContain(
      'apps/backend/src/modules/semesters/semester.repository.test.ts',
    );
    expect(res.selection.e2e.scope).toBe('none');
    expect(res.explain.some((item: { kind?: string }) => item.kind === 'model')).toBe(true);
  });

  it('selects type checks for the whole backend', () => {
    const plan = buildExecutionPlan('full');
    const selection = {
      mode: 'affected',
      reason: 'Migración aditiva',
      allReason: null,
      scopes: {
        tests: true,
        staticFull: false,
        deploy: false,
        frontend: false,
        workflows: false,
        prismaTypes: true,
      },
      selection: {
        backendUnit: ['apps/backend/src/modules/programs/program.repository.test.ts'],
        backendIntegration: [],
        frontend: [],
        shared: [],
        e2e: { scope: 'none', reason: 'Sin cambios E2E' },
        staticFiles: [],
      },
      totals: {
        backendUnit: { selected: 1, total: 2 },
        backendIntegration: { selected: 0, total: 1 },
        frontend: { selected: 0, total: 0 },
        shared: { selected: 0, total: 0 },
      },
      explain: [],
    };

    const scoped = applyScopeToPlan(plan, selection, {
      changedFiles: [
        'apps/backend/prisma/schema.prisma',
        'apps/backend/prisma/migrations/20261130000000_add_note/migration.sql',
      ],
    });
    const typecheckStep = scoped.find((s: { id: string }) => s.id === 'typecheck');
    expect(typecheckStep?.skippedByScope).toBeFalsy();
    expect(typecheckStep?.scopedCommand).toBeUndefined();
    expect(typecheckStep?.scopeReason).toMatch(/Prisma/i);
  });

  it('maps an enum value to its models', () => {
    const graph = buildPrismaSampleGraph();
    const contentReader = createVirtualContentReader({
      head: {
        'apps/backend/prisma/schema.prisma': SAMPLE_SCHEMA,
        'apps/backend/prisma/migrations/20261130000001_add_enum/migration.sql': `
          ALTER TYPE "ProgramStatus" ADD VALUE 'ARCHIVED';
        `,
      },
    });

    const res = selectAffected({
      changedFiles: ['apps/backend/prisma/migrations/20261130000001_add_enum/migration.sql'],
      graph,
      rules,
      contentReader,
    });

    expect(res.mode).toBe('affected');
    expect(res.selection.backendUnit).toEqual([
      'apps/backend/src/modules/programs/program.repository.test.ts',
    ]);
  });

  it('runs everything for drop rename and not null without default', () => {
    const graph = buildPrismaSampleGraph();
    const destructiveCases = [
      'ALTER TABLE "programs" DROP COLUMN "code";',
      'ALTER TABLE "programs" RENAME COLUMN "code" TO "shortCode";',
      'ALTER TABLE "programs" ALTER COLUMN "code" SET NOT NULL;',
      'ALTER TABLE "programs" ADD COLUMN "requiredField" TEXT NOT NULL;',
    ];

    for (const sql of destructiveCases) {
      const contentReader = createVirtualContentReader({
        head: {
          'apps/backend/prisma/schema.prisma': SAMPLE_SCHEMA,
          'apps/backend/prisma/migrations/20261130000002_destructive/migration.sql': sql,
        },
      });
      const res = selectAffected({
        changedFiles: ['apps/backend/prisma/migrations/20261130000002_destructive/migration.sql'],
        graph,
        rules,
        contentReader,
      });

      expect(res.mode).toBe('all');
      expect(res.allReason?.code).toBe('destructive-migration');
      expect(res.allReason?.file).toBe(
        'apps/backend/prisma/migrations/20261130000002_destructive/migration.sql',
      );
    }
  });

  it('runs everything for a schema change without a migration', () => {
    const graph = buildPrismaSampleGraph();
    const contentReader = createVirtualContentReader({
      head: { 'apps/backend/prisma/schema.prisma': SAMPLE_SCHEMA },
    });

    const res = selectAffected({
      changedFiles: ['apps/backend/prisma/schema.prisma'],
      graph,
      rules,
      contentReader,
    });

    expect(res.mode).toBe('all');
    expect(res.allReason?.code).toBe('destructive-migration');
    expect(res.allReason?.file).toBe('apps/backend/prisma/schema.prisma');
  });

  it('runs everything for data statements', () => {
    const graph = buildPrismaSampleGraph();
    const contentReader = createVirtualContentReader({
      head: {
        'apps/backend/prisma/schema.prisma': SAMPLE_SCHEMA,
        'apps/backend/prisma/migrations/20261130000003_data/migration.sql': `
          INSERT INTO "programs" ("id", "code") VALUES ('1', 'EPIS');
        `,
      },
    });

    const res = selectAffected({
      changedFiles: ['apps/backend/prisma/migrations/20261130000003_data/migration.sql'],
      graph,
      rules,
      contentReader,
    });

    expect(res.mode).toBe('all');
    expect(res.allReason?.code).toBe('destructive-migration');
  });

  it('runs everything when the migration cannot be read', () => {
    const graph = buildPrismaSampleGraph();
    const contentReader = createVirtualContentReader({
      head: { 'apps/backend/prisma/schema.prisma': SAMPLE_SCHEMA },
    });

    const res = selectAffected({
      changedFiles: ['apps/backend/prisma/migrations/20261130000004_missing/migration.sql'],
      graph,
      rules,
      contentReader,
    });

    expect(res.mode).toBe('all');
    expect(res.allReason?.code).toBe('destructive-migration');
  });

  it('runs everything for prisma config', () => {
    const cls = classifyFile('apps/backend/prisma.config.ts', rules);
    expect(cls.kind).toBe('global');

    const graph = buildPrismaSampleGraph();
    const res = selectAffected({
      changedFiles: ['apps/backend/prisma.config.ts'],
      graph,
      rules,
    });
    expect(res.mode).toBe('all');
    expect(res.allReason?.code).toBe('global-trigger');
    expect(res.allReason?.file).toBe('apps/backend/prisma.config.ts');
  });

  it('validates real repository migrations against the additive whitelist (R2)', () => {
    const repoRoot = fileURLToPath(new URL('../../../../', import.meta.url));
    const schemaPath = path.join(repoRoot, 'apps', 'backend', 'prisma', 'schema.prisma');
    const schemaInfo = parsePrismaSchema(fs.readFileSync(schemaPath, 'utf8'));

    const simpleAdditiveSql = fs.readFileSync(
      path.join(
        repoRoot,
        'apps',
        'backend',
        'prisma',
        'migrations',
        '20261122015301_add_void_reason_to_process_execution',
        'migration.sql',
      ),
      'utf8',
    );
    const addColRes = analyzeMigrationSql(simpleAdditiveSql, schemaInfo);
    expect(addColRes.additive).toBe(true);
    expect(addColRes.models).toContain('ProcessExecution');

    const checkSql = fs.readFileSync(
      path.join(
        repoRoot,
        'apps',
        'backend',
        'prisma',
        'migrations',
        '20261113232656_create_resolution',
        'migration.sql',
      ),
      'utf8',
    );
    const checkRes = analyzeMigrationSql(checkSql, schemaInfo);
    expect(checkRes.additive).toBe(true);
    expect(checkRes.models).toContain('Resolution');

    const existingTableCheckRes = analyzeMigrationSql(
      'ALTER TABLE "programs" ADD CONSTRAINT "programs_code_not_empty" CHECK ("code" IS NOT NULL);',
      schemaInfo,
    );
    expect(existingTableCheckRes.additive).toBe(false);
    expect(existingTableCheckRes.reason).toContain('Acción no aditiva en ALTER TABLE');

    const grantSql = fs.readFileSync(
      path.join(
        repoRoot,
        'apps',
        'backend',
        'prisma',
        'migrations',
        '20261027031542_audit_log_append_only',
        'migration.sql',
      ),
      'utf8',
    );
    const grantRes = analyzeMigrationSql(grantSql, schemaInfo);
    expect(grantRes.additive).toBe(false);
  });
});
