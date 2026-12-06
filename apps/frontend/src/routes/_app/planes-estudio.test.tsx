import { describe, expect, it, vi } from 'vitest';

const mockGuardPermission = vi.fn();

vi.mock('@/lib/permission-guard', () => ({
  guardPermission: (permission: string) => mockGuardPermission(permission),
}));

import { Route } from './planes-estudio';

describe('StudyPlansRoute (/planes-estudio)', () => {
  it('requires academico.ver', () => {
    expect(typeof Route.options.beforeLoad).toBe('function');

    (Route.options.beforeLoad as () => void)();

    expect(mockGuardPermission).toHaveBeenCalledWith('academico.ver');
  });
});
