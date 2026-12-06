import { describe, expect, it, vi } from 'vitest';

const mockGuardPermission = vi.fn();

vi.mock('@/lib/permission-guard', () => ({
  guardPermission: (permission: string, scope?: string) => mockGuardPermission(permission, scope),
}));

import { Route } from './cursos-semestre';

describe('CourseOfferingsRoute (/cursos-semestre)', () => {
  it('requires academico.ver with GLOBAL scope', () => {
    expect(typeof Route.options.beforeLoad).toBe('function');

    (Route.options.beforeLoad as () => void)();

    expect(mockGuardPermission).toHaveBeenCalledWith('academico.ver', undefined);
  });
});
