import { describe, expect, it, vi } from 'vitest';

const mockGuardPermission = vi.fn();

vi.mock('@/lib/permission-guard', () => ({
  guardPermission: (permission: string, scope?: string) => mockGuardPermission(permission, scope),
}));

import { Route } from './cursos-semestre_.$offeringId.matricula';

describe('EnrollmentsRoute (/cursos-semestre/$offeringId/matricula)', () => {
  it('requires academico.ver permission', () => {
    expect(typeof Route.options.beforeLoad).toBe('function');

    (Route.options.beforeLoad as () => void)();

    expect(mockGuardPermission).toHaveBeenCalledWith('academico.ver', undefined);
  });
});
