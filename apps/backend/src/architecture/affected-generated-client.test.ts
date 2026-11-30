import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  createVirtualContentReader,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/affected/content-reader.mjs';
import {
  findGeneratedClientDirs,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/affected/generated-client.mjs';
import {
  buildGraph,
  toPosixPath,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/affected/graph.mjs';
import {
  loadRules,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/affected/rules.mjs';
import {
  selectAffected,
  // @ts-expect-error script ESM sin declaraciones .d.ts
} from '../../../../scripts/ci/affected/select.mjs';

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
generator client {
  provider = "prisma-client"
  output   = "../src/shared/prisma/generated"
}

model Widget {
  id   String @id
  name String
  @@map("widgets")
}

model OtherItem {
  id    String @id
  title String
  @@map("other_items")
}
`;

function buildFixtureFiles(): Record<string, string> {
  return {
    'apps/backend/prisma/schema.prisma': SAMPLE_SCHEMA,
    'apps/backend/src/shared/prisma/generated/client.ts': `
      export * from './models/Widget';
      export class PrismaClient {
        widget: any;
        otherItem: any;
      }
    `,
    'apps/backend/src/shared/prisma/generated/models/Widget.ts': `
      export const delegateRef = (prisma: any) => prisma.widget.findMany();
      export const otherRef = (prisma: any) => prisma.otherItem.findMany();
    `,
    'apps/backend/src/shared/prisma/prisma-client.ts': `
      import { PrismaClient } from './generated/client';
      export const prisma = new PrismaClient();
    `,
    'apps/backend/src/test/db/reset-database.ts': `
      import { prisma } from '../../shared/prisma/prisma-client';
      export async function resetDatabase() {
        return prisma;
      }
    `,
    'apps/backend/src/modules/widgets/widget-repo.ts': `
      import { prisma } from '../../shared/prisma/prisma-client';
      export async function listWidgets() {
        return prisma.widget.findMany();
      }
    `,
    'apps/backend/src/modules/widgets/widget-repo.test.ts': `
      import { listWidgets } from './widget-repo';
      export const run = listWidgets;
    `,
    'apps/backend/src/modules/widgets/widget.integration.test.ts': `
      import { listWidgets } from './widget-repo';
      export const run = listWidgets;
    `,
    'apps/backend/src/modules/other/unrelated.test.ts': `
      export const ok = true;
    `,
    'apps/backend/src/modules/other/unrelated.integration.test.ts': `
      export const ok = true;
    `,
    'apps/frontend/src/test/setup.ts': `
      export const setupDone = true;
    `,
    'apps/frontend/src/features/a.test.ts': `
      export const a = 1;
    `,
    'apps/frontend/src/features/b.test.ts': `
      export const b = 2;
    `,
  };
}

describe('affected generated prisma client exclusion (T-087-02, CA1, CA2)', () => {
  const rules = loadRules();

  it('does not widen to the whole backend through the generated client', () => {
    const migrationFile = 'apps/backend/prisma/migrations/20261130_add_note/migration.sql';
    const files = {
      ...buildFixtureFiles(),
      [migrationFile]: 'ALTER TABLE "widgets" ADD COLUMN "note" TEXT;',
    };
    const graph = buildGraph({
      root: '/repo',
      files: Object.keys(files),
      host: createVirtualHost(files),
    });

    expect(graph.generatedDirs).toEqual(['apps/backend/src/shared/prisma/generated']);
    for (const node of graph.nodes) {
      expect(node.startsWith('apps/backend/src/shared/prisma/generated')).toBe(false);
    }

    const result = selectAffected({
      changedFiles: [migrationFile],
      graph,
      rules,
      contentReader: createVirtualContentReader({ head: files }),
    });

    expect(result.mode).toBe('affected');
    expect(result.selection.backendUnit).toEqual([
      'apps/backend/src/modules/widgets/widget-repo.test.ts',
    ]);
    expect(result.selection.backendIntegration).toEqual([
      'apps/backend/src/modules/widgets/widget.integration.test.ts',
    ]);
    expect(result.selection.backendUnit).not.toContain(
      'apps/backend/src/modules/other/unrelated.test.ts',
    );
  });

  it('still widens to the whole app when a startup file changes', () => {
    const files = buildFixtureFiles();
    const graph = buildGraph({
      root: '/repo',
      files: Object.keys(files),
      host: createVirtualHost(files),
    });

    const backendResult = selectAffected({
      changedFiles: ['apps/backend/src/test/db/reset-database.ts'],
      graph,
      rules,
    });

    expect(backendResult.selection.backendUnit).toEqual([
      'apps/backend/src/modules/other/unrelated.test.ts',
      'apps/backend/src/modules/widgets/widget-repo.test.ts',
    ]);
    expect(backendResult.selection.backendIntegration).toEqual([
      'apps/backend/src/modules/other/unrelated.integration.test.ts',
      'apps/backend/src/modules/widgets/widget.integration.test.ts',
    ]);

    const frontendResult = selectAffected({
      changedFiles: ['apps/frontend/src/test/setup.ts'],
      graph,
      rules,
    });

    expect(frontendResult.selection.frontend).toEqual([
      'apps/frontend/src/features/a.test.ts',
      'apps/frontend/src/features/b.test.ts',
    ]);
  });

  it('explains the startup trigger', () => {
    const files = buildFixtureFiles();
    const graph = buildGraph({
      root: '/repo',
      files: Object.keys(files),
      host: createVirtualHost(files),
    });

    const backendResult = selectAffected({
      changedFiles: ['apps/backend/src/test/db/reset-database.ts'],
      graph,
      rules,
    });

    expect(
      backendResult.explain.some((entry: { reason: string }) =>
        entry.reason.includes(
          'archivo de arranque de backend (apps/backend/src/test/db/reset-database.ts)',
        ),
      ),
    ).toBe(true);

    const frontendResult = selectAffected({
      changedFiles: ['apps/frontend/src/test/setup.ts'],
      graph,
      rules,
    });

    expect(
      frontendResult.explain.some((entry: { reason: string }) =>
        entry.reason.includes('archivo de arranque de frontend (apps/frontend/src/test/setup.ts)'),
      ),
    ).toBe(true);
  });

  it('ignores the generated directory declared in the schema and keeps all nodes if output is missing', () => {
    const schemaWithQuotesAndBackslashes = `
      generator client {
        provider = 'prisma-client'
        output   = '..\\src\\custom\\generated'
      }
    `;
    const dirs = findGeneratedClientDirs(
      () => schemaWithQuotesAndBackslashes,
      'apps/backend/prisma/schema.prisma',
    );
    expect(dirs).toEqual(['apps/backend/src/custom/generated']);

    const schemaWithoutOutput = `
      generator client {
        provider = "prisma-client"
      }
      model Widget {
        id String @id
      }
    `;
    const filesWithoutOutput = {
      ...buildFixtureFiles(),
      'apps/backend/prisma/schema.prisma': schemaWithoutOutput,
    };
    const graphWithoutOutput = buildGraph({
      root: '/repo',
      files: Object.keys(filesWithoutOutput),
      host: createVirtualHost(filesWithoutOutput),
    });
    expect(graphWithoutOutput.generatedDirs).toEqual([]);
    expect(graphWithoutOutput.nodes.has('apps/backend/src/shared/prisma/generated/client.ts')).toBe(
      true,
    );

    const graphUnreadable = buildGraph({
      root: '/repo',
      files: Object.keys(buildFixtureFiles()),
      host: createVirtualHost({
        ...buildFixtureFiles(),
        'apps/backend/prisma/schema.prisma': '',
      }),
    });
    expect(graphUnreadable.generatedDirs).toEqual([]);
  });

  it('resolves the real repository generated directory under SCAN_ROOTS', () => {
    const repoRoot = fileURLToPath(new URL('../../../../', import.meta.url));
    const schemaRel = rules.prisma.schema;
    const dirs = findGeneratedClientDirs(
      (relPath: string) => fs.readFileSync(path.join(repoRoot, relPath), 'utf8'),
      schemaRel,
    );

    expect(dirs.length).toBeGreaterThan(0);
    for (const dir of dirs) {
      expect(dir.startsWith('apps/backend/src/')).toBe(true);
      const parentAbs = path.join(repoRoot, path.posix.dirname(dir));
      expect(fs.existsSync(parentAbs)).toBe(true);
    }
  });
});
