import { describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from './shared/errors/app-error.js';
import { createDashboardPermissionChecker } from './dashboard-scope-adapter.js';

function build(scope: 'GLOBAL' | 'OWN' | null) {
  const assertAllowed = vi.fn().mockImplementation(async () => {
    if (scope === null) {
      throw new ForbiddenError('No tienes permiso para realizar esta acción.');
    }
  });
  const execute = vi.fn().mockResolvedValue({
    permissions: scope ? [{ code: 'reporte.ver', scope }] : [],
  });
  return {
    assertAllowed,
    execute,
    checker: createDashboardPermissionChecker({
      authorizer: { assertAllowed },
      myPermissions: { execute },
    }),
  };
}

describe('createDashboardPermissionChecker (HU-069)', () => {
  it('checks reporte.ver with minimum OWN scope in assertAllowed', async () => {
    const { checker, assertAllowed } = build('GLOBAL');

    await expect(
      checker.assertAllowed({ actorId: 'u1', permission: 'reporte.ver', scope: 'OWN' }),
    ).resolves.toBeUndefined();
    expect(assertAllowed).toHaveBeenCalledWith({
      actorId: 'u1',
      permission: 'reporte.ver',
      scope: 'OWN',
    });
  });

  it('propagates the denial from assertAllowed', async () => {
    const { checker } = build(null);

    await expect(
      checker.assertAllowed({ actorId: 'u1', permission: 'reporte.ver', scope: 'OWN' }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it.each(['GLOBAL', 'OWN'] as const)('returns the effective %s scope', async (scope) => {
    const { checker } = build(scope);

    await expect(checker.resolveScope({ actorId: 'u1' })).resolves.toBe(scope);
  });
});
