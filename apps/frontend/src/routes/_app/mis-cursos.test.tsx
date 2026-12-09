import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockGuardPermission } = vi.hoisted(() => ({
  mockGuardPermission: vi.fn(),
}));

vi.mock('@/lib/permission-guard', () => ({
  guardPermission: (permission: string, scope?: string) => mockGuardPermission(permission, scope),
}));

import { Route } from './mis-cursos';

describe('MyCoursesRoute (/mis-cursos)', () => {
  beforeEach(() => {
    mockGuardPermission.mockClear();
  });

  it('requires academico.ver with OWN scope', () => {
    expect(typeof Route.options.beforeLoad).toBe('function');

    (Route.options.beforeLoad as () => void)();

    expect(mockGuardPermission).toHaveBeenCalledWith('academico.ver', 'OWN');
  });
});
