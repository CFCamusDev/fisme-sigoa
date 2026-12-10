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
  analyzeSchemaDiff,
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

describe('affected prisma additive migrations with inverse relations (HU-094, CA4)', () => {
  const ACTION_SCHEMA_BASE = `
model Program {
  id   String @id
  code String
  @@map("programs")
}

model Semester {
  id   String @id
  code String
  @@map("semesters")
}
`;
  const ACTION_MODEL = `
model ImprovementAction {
  id        String   @id
  programId String
  program   Program  @relation(fields: [programId], references: [id])
  @@map("improvement_actions")
}
`;
  const ACTION_SCHEMA_HEAD = ACTION_SCHEMA_BASE.replace(
    '  code String\n  @@map("programs")',
    '  code String\n  improvementActions ImprovementAction[]\n  @@map("programs")',
  ).concat(ACTION_MODEL);
  const ACTION_MIGRATION = `
CREATE TABLE "improvement_actions" (
  "id" TEXT NOT NULL,
  "programId" TEXT NOT NULL,
  CONSTRAINT "improvement_actions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "improvement_actions_check" CHECK ("id" <> '')
);
CREATE INDEX "improvement_actions_programId_idx" ON "improvement_actions"("programId");
ALTER TABLE "improvement_actions" ADD CONSTRAINT "improvement_actions_programId_fkey" FOREIGN KEY ("programId") REFERENCES "programs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
`;
  const MIGRATION_FILE =
    'apps/backend/prisma/migrations/20261209000000_create_action/migration.sql';
  const SCHEMA_FILE = 'apps/backend/prisma/schema.prisma';
  const RESET_UNIT = 'apps/backend/src/database-reset/reset-tables.test.ts';
  const RESET_INTEGRATION =
    'apps/backend/src/database-reset/run-database-reset.integration.test.ts';

  function buildGraphWithActions() {
    const files = {
      'apps/backend/src/modules/programs/program.repository.ts': `
        import type { Program } from '../../shared/prisma/generated/client';
        export const p = (prisma: any): Promise<Program[]> => prisma.program.findMany();
      `,
      'apps/backend/src/modules/programs/program.repository.test.ts': `
        import { p } from './program.repository';
        export const t = p;
      `,
      'apps/backend/src/modules/improvement/action.repository.ts': `
        export const a = (prisma: any) => prisma.improvementAction.findMany();
      `,
      'apps/backend/src/modules/improvement/action.repository.test.ts': `
        import { a } from './action.repository';
        export const t = a;
      `,
      [RESET_UNIT]: `export const tables = ['programs'];`,
      [RESET_INTEGRATION]: `export const sql = 'TRUNCATE';`,
    };
    return buildGraph({
      root: '/repo',
      files: Object.keys(files),
      host: createVirtualHost(files),
    });
  }

  const rules = {
    ...loadRules(),
    prisma: { ...loadRules().prisma, newTableTests: [RESET_UNIT, RESET_INTEGRATION] },
  };

  function select(baseSchema: string, headSchema: string, sql: string) {
    return selectAffected({
      changedFiles: [SCHEMA_FILE, MIGRATION_FILE],
      graph: buildGraphWithActions(),
      rules,
      contentReader: createVirtualContentReader({
        base: { [SCHEMA_FILE]: baseSchema },
        head: { [SCHEMA_FILE]: headSchema, [MIGRATION_FILE]: sql },
      }),
    });
  }

  it('ignores inverse relation fields of existing models in an additive migration', () => {
    const res = select(ACTION_SCHEMA_BASE, ACTION_SCHEMA_HEAD, ACTION_MIGRATION);

    expect(res.mode).toBe('affected');
    expect(res.scopes.prismaTypes).toBe(true);
    expect(res.selection.backendUnit).toEqual([
      'apps/backend/src/database-reset/reset-tables.test.ts',
      'apps/backend/src/modules/improvement/action.repository.test.ts',
    ]);
    expect(res.selection.backendUnit).not.toContain(
      'apps/backend/src/modules/programs/program.repository.test.ts',
    );
    expect(res.selection.backendIntegration).toEqual([RESET_INTEGRATION]);
  });

  it('keeps the current rule for scalar fields, ALTER TABLE and non-additive statements', () => {
    const scalar = ACTION_SCHEMA_HEAD.replace(
      '  code String\n  improvementActions',
      '  code String\n  note String?\n  improvementActions',
    );
    const withScalar = select(ACTION_SCHEMA_BASE, scalar, ACTION_MIGRATION);
    expect(withScalar.selection.backendUnit).toContain(
      'apps/backend/src/modules/programs/program.repository.test.ts',
    );

    const withAlter = select(
      ACTION_SCHEMA_BASE,
      ACTION_SCHEMA_HEAD,
      `${ACTION_MIGRATION}ALTER TABLE "programs" ADD COLUMN "note" TEXT;`,
    );
    expect(withAlter.selection.backendUnit).toContain(
      'apps/backend/src/modules/programs/program.repository.test.ts',
    );

    const fkFromExisting = select(
      ACTION_SCHEMA_BASE,
      ACTION_SCHEMA_HEAD,
      `${ACTION_MIGRATION}ALTER TABLE "semesters" ADD CONSTRAINT "semesters_x_fkey" FOREIGN KEY ("id") REFERENCES "programs"("id");`,
    );
    expect(fkFromExisting.selection.backendUnit).toContain(
      'apps/backend/src/modules/programs/program.repository.test.ts',
    );

    const destructive = select(
      ACTION_SCHEMA_BASE,
      ACTION_SCHEMA_HEAD,
      `${ACTION_MIGRATION}ALTER TABLE "programs" DROP COLUMN "code";`,
    );
    expect(destructive.mode).toBe('all');
  });

  it('keeps the current rule when the base schema cannot be read', () => {
    const res = selectAffected({
      changedFiles: [SCHEMA_FILE, MIGRATION_FILE],
      graph: buildGraphWithActions(),
      rules,
      contentReader: createVirtualContentReader({
        head: { [SCHEMA_FILE]: ACTION_SCHEMA_HEAD, [MIGRATION_FILE]: ACTION_MIGRATION },
      }),
    });
    expect(res.selection.backendUnit).toContain(
      'apps/backend/src/modules/programs/program.repository.test.ts',
    );
  });

  it('classifies schema changes by model and field', () => {
    const virtual = analyzeSchemaDiff(ACTION_SCHEMA_BASE, ACTION_SCHEMA_HEAD);
    expect(virtual).toEqual({ ok: true, touchedModels: [] });

    const cases: Array<{ name: string; head: string; models: string[] }> = [
      {
        name: 'a scalar field',
        head: ACTION_SCHEMA_HEAD.replace(
          '  code String\n  improvementActions',
          '  code String\n  note String?\n  improvementActions',
        ),
        models: ['Program'],
      },
      {
        name: 'a removed field',
        head: ACTION_SCHEMA_HEAD.replace('  code String\n', ''),
        models: ['Program'],
      },
      {
        name: 'a mapped column',
        head: ACTION_SCHEMA_HEAD.replace(
          '  code String\n  improvementActions',
          '  code String\n  label String @map("lbl")\n  improvementActions',
        ),
        models: ['Program'],
      },
      {
        name: 'a model attribute',
        head: ACTION_SCHEMA_HEAD.replace(
          '  @@map("programs")',
          '  @@index([code])\n  @@map("programs")',
        ),
        models: ['Program'],
      },
      {
        name: 'a changed field line',
        head: ACTION_SCHEMA_HEAD.replace('  code String\n', '  code String @unique\n'),
        models: ['Program'],
      },
      {
        name: 'a forward relation with fields',
        head: ACTION_SCHEMA_HEAD.replace(
          '  code String\n  improvementActions ImprovementAction[]\n',
          '  code String\n  parent Program? @relation("tree", fields: [id], references: [id])\n',
        ),
        models: ['Program'],
      },
    ];
    for (const { name, head, models } of cases) {
      const result = analyzeSchemaDiff(ACTION_SCHEMA_BASE, head);
      expect(result.ok, name).toBe(true);
      expect(result.touchedModels, name).toEqual(models);
    }

    const withNewEnum = analyzeSchemaDiff(
      ACTION_SCHEMA_BASE,
      `${ACTION_SCHEMA_HEAD}
enum ActionKind {
  A
  B
}
`,
    );
    expect(withNewEnum).toEqual({ ok: true, touchedModels: [] });
    const changedEnum = analyzeSchemaDiff(
      `${ACTION_SCHEMA_BASE}
enum ActionKind {
  A
}
`,
      `${ACTION_SCHEMA_HEAD}
enum ActionKind {
  A
  B
}
`,
    );
    expect(changedEnum.ok).toBe(false);

    const generator = analyzeSchemaDiff(
      `generator client {\n  provider = "prisma-client-js"\n}\n${ACTION_SCHEMA_BASE}`,
      `generator client {\n  provider = "prisma-client"\n}\n${ACTION_SCHEMA_BASE}`,
    );
    expect(generator.ok).toBe(false);
  });

  it('does not record the tables referenced by a new table', () => {
    const schemaInfo = parsePrismaSchema(ACTION_SCHEMA_HEAD);
    const current = analyzeMigrationSql(ACTION_MIGRATION, schemaInfo);
    expect(current.tables).toContain('programs');

    const exempt = analyzeMigrationSql(ACTION_MIGRATION, schemaInfo, {
      exemptNewTableReferences: true,
    });
    expect(exempt.additive).toBe(true);
    expect(exempt.tables).toEqual(['improvement_actions']);
    expect(exempt.models).toEqual(['ImprovementAction']);
    expect(exempt.createdTables).toEqual(['improvement_actions']);
  });
});
